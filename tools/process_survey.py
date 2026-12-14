"""Local-only FlightOps processor. Run with --help for arguments."""

import argparse
import hashlib
import json
import math
import shutil
import subprocess
from pathlib import Path

import laspy
import numpy as np
import rasterio
from PIL import Image
from pyproj import CRS, Transformer
from rasterio.features import geometry_mask, geometry_window
from rasterio.windows import Window
from scipy.spatial import cKDTree
from shapely import contains_xy, transform
from shapely.geometry import Point, Polygon, mapping

STUDIO_SHA256 = "ce7927dcd174bb08f718be32994e2b178c5cec385dc29105c6ee8185cf15366c"
ORTHO = "odm_orthophoto/odm_orthophoto.tif"
DSM = "odm_dem/dsm.tif"
CLOUD = "odm_georeferencing/odm_georeferenced_model.laz"


def sha(path):
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def write(path, obj):
    path.write_text(json.dumps(obj, indent=2, allow_nan=False), encoding="utf-8")


def read_packet(path):
    if path.stat().st_size > 5_000_000:
        raise ValueError("Oversize packet")
    p = json.loads(path.read_text(encoding="utf-8"))
    if (
        p.get("schema") != "permasurvey.capture/1"
        or p.get("executable") is not False
        or p.get("crs") != "OGC:CRS84"
    ):
        raise ValueError("Expected a FlightOps capture/1 planning packet")
    g = p["draft"]["boundary"]
    if g["type"] != "Polygon" or len(g["coordinates"]) != 1:
        raise ValueError("Expected one ring")
    ring = g["coordinates"][0]
    if (
        not 4 <= len(ring) <= 501
        or ring[0] != ring[-1]
        or not all(-180 <= x <= 180 and -80 <= y <= 80 for x, y in ring)
    ):
        raise ValueError("Invalid WGS84 coordinates or open ring")
    poly = Polygon(ring)
    if not poly.is_valid or poly.area <= 0 or poly.bounds[2] - poly.bounds[0] > 1:
        raise ValueError("Invalid polygon")
    center = poly.centroid
    crs = CRS.from_proj4(
        f"+proj=aeqd +lat_0={center.y} +lon_0={center.x} +datum=WGS84 +units=m"
    )
    project = Transformer.from_crs(4326, crs, always_xy=True).transform
    site = transform(poly, project, interleaved=False)
    if site.area < 9 or site.hausdorff_distance(Point(*site.exterior.coords[0])) > 5010:
        raise ValueError("Site size outside planner limits")
    targets = [
        (c["id"], project(*c["lonLat"])) for s in p["strips"] for c in s["captures"]
    ]
    tolerance = site.buffer(0.1)
    if not 1 <= len(targets) <= 10000 or any(
        not tolerance.covers(Point(*xy)) for _, xy in targets
    ):
        raise ValueError("Invalid capture locations")
    return p, poly, project, site, targets


def photo_gps(path):
    with Image.open(path) as im:
        if im.format != "JPEG":
            raise ValueError(f"Expected original JPEG: {path.name}")
        gps = im.getexif().get_ifd(34853)
        im.verify()

    def degrees(key, refs, maximum):
        d, m, s = map(float, gps[key])
        ref = gps[key - 1]
        v = d + m / 60 + s / 3600
        if ref not in list(refs) or not (
            0 <= d and 0 <= m < 60 and 0 <= s < 60 and v <= maximum
        ):
            raise ValueError("Invalid EXIF GPS")
        return -v if ref == refs[1] else v

    try:
        return degrees(4, "EW", 180), degrees(2, "NS", 90)
    except (KeyError, ValueError, TypeError, ZeroDivisionError) as exc:
        raise ValueError(f"Missing or invalid GPS: {path.name}") from exc


def inventory(folder, project, site, targets):
    files = sorted(f for f in folder.iterdir() if f.suffix.lower() in (".jpg", ".jpeg"))
    if len(files) < 3:
        raise ValueError("Need at least three overlapping geotagged JPEGs")
    seen, records, coords = set(), [], []
    for i, f in enumerate(files):
        if f.is_symlink() or not f.is_file():
            raise ValueError("Use regular files")
        digest = sha(f)
        if digest in seen:
            raise ValueError(f"Duplicate image: {f.name}")
        seen.add(digest)
        gps = photo_gps(f)
        xy = project(*gps)
        if not all(map(math.isfinite, xy)) or site.distance(Point(*xy)) > 100:
            raise ValueError(
                f"Image more than 100 m outside site or bad coordinates: {f.name}"
            )
        coords.append(xy)
        records.append(
            {
                "original": f.name,
                "staged": f"photo_{i:06}.jpg",
                "sha256": digest,
                "lonLat": gps,
            }
        )
    if len(set(coords)) < 3:
        raise ValueError("Insufficient distinct GPS positions")
    distance, nearest = cKDTree(coords).query([xy for _, xy in targets])
    gaps = [targets[i][0] for i, v in enumerate(distance) if v > 5]
    return files, {
        "images": records,
        "matches": [
            {"id": target[0], "distanceM": float(delta), "image": int(photo)}
            for target, delta, photo in zip(targets, distance, nearest)
        ],
        "targetsWithoutPhotoWithin5m": gaps,
        "note": "Proximity only. Does not confirm pitch, timing, overlap or usable coverage.",
    }


def studio_writer(folder):
    # Never import a module or command named by an untrusted survey packet.
    source = (folder / "reconstruct.py").read_bytes().replace(b"\r\n", b"\n")
    if hashlib.sha256(source).hexdigest() != STUDIO_SHA256:
        raise ValueError(
            "Unexpected Capture Studio version. Use the documented commit."
        )
    # Load only the verified bytes, without resolving user-supplied imports or cached bytecode.
    import importlib.util
    import tempfile

    with tempfile.TemporaryDirectory() as tmp:
        path = Path(tmp) / "capture_studio_writer.py"
        path.write_bytes(source)
        spec = importlib.util.spec_from_file_location("capture_studio_writer", path)
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        return module.write_ply


def project_polygon(poly, crs):
    if not crs:
        raise ValueError("Missing product CRS")
    return transform(
        poly,
        Transformer.from_crs(4326, crs, always_xy=True).transform,
        interleaved=False,
    )


def clip_raster(source, dest, poly):
    with rasterio.open(source) as src:
        footprint = project_polygon(poly, src.crs)
        shapes = [mapping(footprint)]
        bounds = geometry_window(src, shapes)
        affine = src.window_transform(bounds)
        profile = src.profile.copy()
        profile.update(
            width=bounds.width,
            height=bounds.height,
            transform=affine,
            tiled=True,
            blockxsize=512,
            blockysize=512,
            BIGTIFF="IF_SAFER",
        )
        valid = 0
        with (
            rasterio.Env(GDAL_TIFF_INTERNAL_MASK=True),
            rasterio.open(dest, "w", **profile) as out,
        ):
            for _, block in out.block_windows(1):
                window = Window(
                    bounds.col_off + block.col_off,
                    bounds.row_off + block.row_off,
                    block.width,
                    block.height,
                )
                data = src.read(window=window)
                good = geometry_mask(
                    shapes,
                    out_shape=data.shape[1:],
                    transform=src.window_transform(window),
                    invert=True,
                )
                good &= src.dataset_mask(window=window) != 0
                data[:, ~good] = 0
                valid += int(good.sum())
                out.write(data, window=block)
                out.write_mask(good, window=block)
        if not valid:
            raise ValueError(f"No mapped pixels in {source.name}")
        fraction = valid * abs(affine.determinant) / footprint.area
        return {
            "crs": src.crs.to_string(),
            "approximateMappedFraction": min(1.0, float(fraction)),
        }


def convert_cloud(path, dest, poly, writer, limit=500000):
    chunks, colors = [], []
    with laspy.open(path) as cloud:
        crs = cloud.header.parse_crs()
        if (
            not crs
            or not crs.is_projected
            or any(axis.unit_conversion_factor != 1 for axis in crs.axis_info[:2])
        ):
            raise ValueError("Require projected metric LAZ with embedded CRS")
        footprint = project_polygon(poly, crs)
        stride = max(1, math.ceil(cloud.header.point_count / limit))
        offset = 0
        for chunk in cloud.chunk_iterator(200000):
            part = chunk[(-offset) % stride :: stride]
            offset += len(chunk)
            keep = contains_xy(footprint, part.x, part.y)
            if not keep.any():
                continue
            chunks.append(np.column_stack([part.x, part.y, part.z])[keep])
            colors.append(np.column_stack([part.red, part.green, part.blue])[keep])
    if not chunks or sum(map(len, chunks)) < 3:
        raise ValueError("Insufficient in-bound 3D points")
    xyz, rgb = np.vstack(chunks), np.vstack(colors)
    if rgb.max() > 255:
        rgb = np.rint(rgb / 257.0)
    # Preserve double precision until after translation. Terrain Explorer uses east/up/south.
    origin = np.median(xyz, axis=0)
    local = (xyz - origin)[:, [0, 2, 1]] * [1, 1, -1]
    writer(dest / "cloud.ply", local, rgb)
    writer(dest / "scene.ply", local, rgb, True)
    info = {
        "crs": crs.to_string(),
        "originXYZ": origin.tolist(),
        "axes": ["east", "up", "south"],
        "inverse": "source XYZ = originXYZ + [x, -z, y]",
        "verticalDatum": "unverified",
        "points": len(xyz),
        "stride": stride,
        "trained": False,
        "studioWriterSHA256": STUDIO_SHA256,
    }
    write(dest / "registration.json", info)
    return info


def process(
    packet, photos, output, studio=None, check=False, existing=None, coverage_only=False
):
    p, poly, project, site, targets = read_packet(packet)
    files, report = inventory(photos, project, site, targets)
    print(
        f"{len(files)} JPEGs. {len(report['targetsWithoutPhotoWithin5m'])}/{len(targets)} targets lack a photo within 5 m."
    )
    if check:
        print(
            "Targets without nearby GPS:",
            ", ".join(report["targetsWithoutPhotoWithin5m"]) or "none",
        )
        return report
    writer = studio_writer(studio) if studio and not coverage_only else None
    output.mkdir(parents=True, exist_ok=False)
    write(output / "survey.json", p)
    write(output / "evidence.json", report)
    missing = set(report["targetsWithoutPhotoWithin5m"])
    features = [
        {
            "type": "Feature",
            "geometry": {"type": "Point", "coordinates": c["lonLat"]},
            "properties": {"target": c["id"], "reason": "No photo GPS within 5 m"},
        }
        for strip in p["strips"]
        for c in strip["captures"]
        if c["id"] in missing
    ]
    write(output / "gaps.geojson", {"type": "FeatureCollection", "features": features})
    # Do not put filenames or absolute media paths in the viewer report.
    planned = [
        (strip.get("pitch"), c["lonLat"])
        for strip in p["strips"]
        for c in strip["captures"]
    ]
    write(
        output / "coverage.json",
        {
            "schema": "permasurvey.coverage/1",
            "surveyId": p.get("surveyId", "example"),
            "imageCount": len(files),
            "targets": [
                {**match, "pitch": pitch, "lonLat": location}
                for match, (pitch, location) in zip(report["matches"], planned)
            ],
        },
    )
    if coverage_only:
        print("Photo GPS review saved. Open coverage.json in FlightOps.")
        return report
    job = existing or output / "site"
    if existing is None:
        images = job / "images"
        images.mkdir(parents=True)
        for src, meta in zip(files, report["images"]):
            target = images / meta["staged"]
            shutil.copyfile(src, target)
            if sha(target) != meta["sha256"]:
                raise ValueError("Image changed while staging")
        write(
            job / "boundary.geojson",
            {
                "type": "FeatureCollection",
                "features": [
                    {"type": "Feature", "properties": {}, "geometry": mapping(poly)}
                ],
            },
        )
        resolution = max(1, min(10, float(p["estimates"]["nadirGsdCm"])))
        command = [
            "docker",
            "run",
            "--rm",
            "--network=none",
            "-v",
            f"{output.resolve()}:/datasets",
            "opendronemap/odm:3.6.2",
            "--project-path",
            "/datasets",
            "site",
            "--dsm",
            "--orthophoto-resolution",
            f"{resolution:.2f}",
            "--boundary",
            "/datasets/site/boundary.geojson",
        ]
        subprocess.run(command, check=True)
    mesh = next(
        (
            f
            for f in [
                job / "odm_texturing/odm_textured_model_geo.obj",
                job / "odm_texturing/odm_textured_model.obj",
            ]
            if f.is_file() and f.stat().st_size
        ),
        None,
    )
    if mesh is None or not (job / CLOUD).is_file():
        raise ValueError(
            "Incomplete ODM job. Expected a textured OBJ and georeferenced LAZ."
        )
    products = {
        "schema": "permasurvey.products/1",
        "siteId": p["siteId"],
        "projectId": p["projectId"],
        "inputSHA256": sha(packet),
        "mesh": str(mesh.relative_to(job)),
        "cloud": CLOUD,
        "origin": "external ODM job, media association unverified"
        if existing
        else "site/",
        "surveyAccuracyVerified": False,
    }
    for key, rel in [("orthophoto", ORTHO), ("surface", DSM)]:
        products[key] = clip_raster(job / rel, output / (key + ".tif"), poly)
    if writer:
        products["gaussians"] = convert_cloud(job / CLOUD, output, poly, writer)
    products["surveyId"] = p.get("surveyId")
    products["sha256"] = {f.name: sha(f) for f in output.iterdir() if f.is_file()}
    write(output / "products.json", products)
    print(f"Completed. Review {output / 'products.json'} and gaps.geojson.")
    return products


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("packet", type=Path)
    parser.add_argument("photos", type=Path)
    parser.add_argument("output", type=Path, help="A new directory")
    parser.add_argument(
        "--studio",
        type=Path,
        help="Pinned local Capture Studio folder to enable Gaussian output",
    )
    parser.add_argument(
        "--check",
        action="store_true",
        help="Check inputs without writing or running Docker",
    )
    parser.add_argument(
        "--existing",
        type=Path,
        help="Reuse a completed ODM dataset instead of running Docker",
    )
    parser.add_argument(
        "--coverage-only",
        action="store_true",
        help="Write the GPS coverage report without Docker, image copies or 3D processing",
    )
    process(**vars(parser.parse_args()))
