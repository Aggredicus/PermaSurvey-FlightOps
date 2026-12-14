"""Synthetic contracts only. No Docker, images of a real site or aircraft required."""

import json
import os
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from PIL import TiffImagePlugin
from process_survey import (
    CLOUD,
    CRS,
    DSM,
    ORTHO,
    Image,
    Transformer,
    laspy,
    np,
    process,
    rasterio,
    read_packet,
    write,
)
from rasterio.transform import from_origin


class Fixture(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.photos = self.root / "photos"
        self.photos.mkdir()
        self.file = self.root / "survey.json"
        self.out = self.root / "output"
        self.job = self.root / "odm"
        ring = [[-140, 43], [-139.999, 43], [-140, 43.001], [-140, 43]]
        self.packet = {
            "schema": "permasurvey.capture/1",
            "executable": False,
            "crs": "OGC:CRS84",
            "siteId": "test",
            "projectId": "project",
            "estimates": {"nadirGsdCm": 2},
            "draft": {"boundary": {"type": "Polygon", "coordinates": [ring]}},
            "strips": [
                {
                    "captures": [
                        {"id": "1", "lonLat": [-140, 43]},
                        {"id": "2", "lonLat": [-140, 43.0009]},
                    ]
                }
            ],
        }
        write(self.file, self.packet)
        rat = TiffImagePlugin.IFDRational
        for i in range(3):
            exif = Image.Exif()
            exif[34853] = {
                1: "N",
                2: (rat(43), rat(0), rat(i, 2)),
                3: "W",
                4: (rat(140), rat(0), rat(0)),
            }
            Image.new("RGB", (32, 32), (i * 30, 50, 80)).save(
                self.photos / f"{i}.jpg", exif=exif
            )

    def make_job(self):
        crs = CRS.from_epsg(32607)
        x, y = Transformer.from_crs(4326, crs, always_xy=True).transform(-140, 43)
        for path in (ORTHO, DSM):
            dest = self.job / path
            dest.parent.mkdir(parents=True)
            with rasterio.open(
                dest,
                "w",
                driver="GTiff",
                width=150,
                height=150,
                count=1,
                dtype="uint8",
                crs=crs,
                transform=from_origin(x - 20, y + 130, 1, 1),
            ) as out:
                out.write(np.full((1, 150, 150), 200, dtype=np.uint8))
        mesh = self.job / "odm_texturing/odm_textured_model_geo.obj"
        mesh.parent.mkdir()
        mesh.write_text("v 0 0 0\n")
        (self.job / CLOUD).parent.mkdir()
        cloud = laspy.create(point_format=3)
        cloud.header.add_crs(crs)
        cloud.x = x + np.array([5, 15, 25, 78])
        cloud.y = y + np.array([5, 15, 25, 90])
        cloud.z = np.array([100, 101, 103, 108])
        cloud.red = np.full(4, 64000)
        cloud.write(self.job / CLOUD)

    def test_gps_gaps_and_no_writes(self):
        report = process(self.file, self.photos, self.out, check=True)
        self.assertEqual(report["targetsWithoutPhotoWithin5m"], ["2"])
        self.assertFalse(self.out.exists())

    def test_coverage_without_docker(self):
        with patch("process_survey.subprocess.run") as docker:
            process(self.file, self.photos, self.out, coverage_only=True)
            docker.assert_not_called()
        coverage = json.loads((self.out / "coverage.json").read_text())
        self.assertEqual(coverage["imageCount"], 3)
        self.assertGreater(coverage["targets"][1]["distanceM"], 5)
        self.assertFalse((self.out / "site").exists())
        self.assertNotIn(".jpg", json.dumps(coverage))

    def test_reject_invalid(self):
        self.packet["executable"] = True
        write(self.file, self.packet)
        with self.assertRaises(ValueError):
            read_packet(self.file)
        self.packet["executable"] = False
        write(self.file, self.packet)
        Image.new("RGB", (20, 20)).save(self.photos / "missing.jpg")
        with self.assertRaisesRegex(ValueError, "GPS"):
            process(self.file, self.photos, self.out, check=True)

    def test_docker_handoff(self):
        self.job = self.out / "site"
        with patch("process_survey.subprocess.run") as run:
            run.side_effect = lambda *a, **k: self.make_job()
            process(self.file, self.photos, self.out)
            gap_data = json.loads((self.out / "gaps.geojson").read_text())
            self.assertEqual(gap_data["features"][0]["properties"]["target"], "2")
            self.assertIn("--boundary", run.call_args.args[0])
            self.assertTrue(run.call_args.kwargs["check"])
            self.assertEqual(len(list((self.job / "images").iterdir())), 3)
            with rasterio.open(self.out / "orthophoto.tif") as ds:
                self.assertEqual(ds.crs.to_epsg(), 32607)
                self.assertTrue(ds.read(1, masked=True).mask.any())

    @unittest.skipUnless(
        os.environ.get("STUDIO_DIR"), "Set STUDIO_DIR to the pinned checkout"
    )
    def test_real_studio_writer(self):
        self.make_job()
        data = process(
            self.file,
            self.photos,
            self.out,
            studio=Path(os.environ["STUDIO_DIR"]),
            existing=self.job,
        )
        self.assertEqual(data["gaussians"]["points"], 3)
        self.assertFalse(data["gaussians"]["trained"])
        header, body = (self.out / "scene.ply").read_bytes().split(b"end_header\n")
        self.assertIn(b"property float scale_0", header)
        self.assertEqual(len(body), 3 * 17 * 4)
        np.testing.assert_allclose(
            np.frombuffer(body, "<f4").reshape(-1, 17)[0, :3], [-10, -1, 10], atol=0.01
        )


if __name__ == "__main__":
    unittest.main()
