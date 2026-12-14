# From a property boundary to a map and 3D scene

This preview automates photo planning and desktop processing. A pilot is responsible for operating the aircraft, including takeoff, height, transitions, camera operation and landing. No connection to DJI hardware is present. Use the preview with existing authorized surveys first.

## 1. Define the survey

Run `npm ci` and `npm run dev` locally and open the displayed address. The survey preview uses a Mini 3 camera estimate independently of the legacy demo fleet. The demo workspace keeps its original project and site identifiers. Each newly drawn or imported area gets its own survey ID. Do not use demo identifiers as client records.

- Import a WGS84 GeoJSON Polygon, Feature or single-feature collection from property intake. Use longitude then latitude, a closed ring of 3–500 vertices, ±80° latitude, ≥10 m² and ≤5 km from the first vertex. Holes, multi-polygons and custom CRS overrides are rejected. Keep exclusions intact and use another planning method for those sites.
- Alternatively choose **Draw boundary**, enter a center or request the device position, set the width and tap vertices on the north-up grid. Its center is a drawing anchor. GPS uncertainty and the absence of an imagery basemap limit precision.
- Confirm coordinates, permissions and actual extent independently. New boundaries reset settings. The current draft is saved locally in this browser. Download the boundary and survey packet before resetting the demo or replacing the site. Treat exports as private.

## 2. Inspect the preview

**Map + 3D** uses alternating strips at −90° and a perpendicular set at −65°. Angled targets face along the indicated heading. Select a layer and scrub through its strips. **Find bearing with fewest strips** compares 36 orientations in 5° steps, breaking ties by target count. It ignores wind, corridor access, excluded airspace, turns and repositioning. Separate strips have no implied connection.

The camera estimate uses [DJI Mini 3 specifications](https://www.dji.com/mini-3/specs), an assumed diagonal 82.1° field of view and a nominal 4000 × 3000 landscape frame. At minimum height h over terrain the modeled diagonal is 2h tan(82.1° / 2). Multiply by 0.8 and 0.6 for width and depth. Each spacing uses the corresponding dimension times one minus fractional overlap. The angled pass reuses that grid as a heuristic. No oblique overlap guarantee, canopy correction, optical calibration or terrain following is implied. Thin protrusions can be missed. Image footprints may extend beyond the site. The timed JPEG warning checks a two-second minimum, with no camera synchronization or trigger guarantee.

**Review terrain & height limits** compares one constant height above launch with entered terrain extremes. Lower bound is maximum rise plus the larger of 5 m or obstacle height plus margin. Upper bound is the lesser of the planner's 120 m input cap and entered ground-relative limit minus maximum drop. All heights and limits are user estimates. The displayed range cannot establish a safe altitude. Account for uncertainty, changing conditions, people, privacy, power lines, trees, airspace, launch and return corridors, battery reserves and visual line of sight. Check [FAA commercial operations guidance](https://www.faa.gov/uas/commercial_operators) and [airspace authorizations](https://www.faa.gov/uas/commercial_operators/part_107_airspace_authorizations) for US work. The sample values are illustrative.

Export **survey.json**. This file carries an explicit non-executable flag, boundary, survey identity, settings, warnings and photo target IDs. It can be exported even with warnings for planning and postflight analysis. It cannot be uploaded as a waypoint mission.

### Pilot review and the 33 m option

Enter the maximum terrain rise and drop relative to takeoff, including the return path. **Try 33 m** sets an illustrative height of 33 m above the highest ground you entered. You can type another value. For example, 5 m of rise means 38 m above launch. If a tree on that rise is 30 m tall, only 3 m remains before uncertainty. A 15 m example margin would fail. Changing terrain rise later keeps the launch-relative height fixed. No live altitude or terrain sensing is connected.

Open **Pilot review** after defining a real survey area. Check the launch area, clearance along all paths, site constraints, and a separate DJI Fly return height. Include all return routes in the conservative terrain and obstacle bounds. Both entered heights must fit the same limits. This simplified comparison cannot predict actual RTH behavior. Confirm the Home Point, link-loss settings and alternate landing options with the aircraft. DJI Fly has separate controls for Auto Takeoff, Auto Landing and Return to Home. Straight-line RTH may stay at a higher current altitude, and the Mini 3 can hover within 20 m of home. See the [DJI Mini 3 manual, sections on Return to Home, Vision Systems and Auto Takeoff/Landing](https://dl.djicdn.com/downloads/DJI_Mini_3/UM/20240125/DJI_Mini_3_User_Manual_EN_v1.2.pdf).

Record eight overlapping directional observations independently. A forward camera sweep from one position can miss wires, branches and terrain-hidden obstacles. A launch corridor must be assessed before any climb. The planner does not rotate the drone, process camera imagery, detect obstacles or verify visual contact.

**Hold & export** preserves concerns. **Approve plan & export** requires a valid non-example plan, the checks, eight reviewed sectors and pilot identification. Both save a non-executable packet with a time-stamped, self-reported decision. Conditions can change. Reassess before use. Editing the plan or reloading resets the review. Previous downloads remain historical records. The regular survey.json export omits the decision and stays available for postflight work. The desktop processor accepts either packet as its first argument. It has no flight-control function.

## 3. Prepare a local workstation

Use Python 3.11 or 3.12 and Docker with Linux containers. From the FlightOps directory, create a virtual environment and activate it. On Windows PowerShell use `.venv\\Scripts\\Activate.ps1` and on Linux use `source .venv/bin/activate` after creating it.

```sh
python -m venv .venv
```

After activation run the following. The Docker image is pulled once. Processing uses a local container with networking disabled.

```sh
python -m pip install -r tools/requirements.txt
docker pull opendronemap/odm:3.6.2
```

For the optional Gaussian scene, install the [Capture Studio review revision](https://github.com/Aggredicus/Gaussian-Splat-Capture-Studio/tree/cb9867c663b5f52e72dcc4cd7ab8f2c5485f8efc) in a new sibling folder. The processor verifies the writer's source hash before loading it. Never replace an existing checkout. Review the unresolved Capture Studio branch licensing before distribution. This repository includes no copied Studio implementation.

```sh
git clone --branch studio-v0.2-reconstruction https://github.com/Aggredicus/Gaussian-Splat-Capture-Studio.git ../Gaussian-Splat-Capture-Studio
git -C ../Gaussian-Splat-Capture-Studio checkout --detach cb9867c663b5f52e72dcc4cd7ab8f2c5485f8efc
python -m pip install -r ../Gaussian-Splat-Capture-Studio/requirements.txt
```

## 4. Process original photos

Place the exported packet and a folder of original overlapping geotagged JPEGs in a private directory. The examples assume the current directory contains survey.json and photos. Use absolute paths outside Git for client work. Allow disk space for copies and reconstruction intermediates. The first command verifies inputs without starting Docker. The second creates a fresh output directory. Omit the final option for map, surface and mesh only.

```sh
python tools/process_survey.py survey.json photos result --check
python tools/process_survey.py survey.json photos result --studio ../Gaussian-Splat-Capture-Studio
```

Use a new destination on every attempt. To reuse an existing full ODM dataset, append `--existing path/to/odm-dataset`. This skips Docker. Confirm that the dataset came from those originals yourself. Use the full project including the DSM, georeferenced LAZ and textured mesh. An arbitrary WebODM download may have a different layout.

The processor rejects duplicate files, invalid or missing GPS, fewer than three distinct locations and images over 100 m beyond the boundary. These checks catch input mistakes. Adequate overlap, sharpness and image count require manual inspection. Review gaps before relying on a reconstruction.

## 5. Review results

| File | Meaning |
| --- | --- |
| evidence.json and gaps.geojson | Original filenames, SHA-256 hashes, positions and planned targets with no photo GPS within 5 m. Proximity does not confirm heading, sharpness, unique matches or coverage. |
| orthophoto.tif and surface.tif | Polygon-masked georeferenced orthomosaic and digital surface model. Vegetation and roofs are included in the surface. |
| site/odm_texturing and site/odm_georeferencing | ODM textured OBJ with companion textures and full-resolution LAZ. Keep these files together. Inspect the actual mesh extents before sharing. |
| scene.ply and cloud.ply | Optional initialized Gaussian and RGB previews, sampled up to 500,000 points from the same colored LAZ and filtered to the polygon. No photometric training. |
| registration.json | Local east/up/south axes for Terrain Explorer, origin, projected CRS and inverse coordinate conversion. Vertical datum remains unverified. Keep this alongside the PLY. |
| products.json | Completion record, output hashes, approximate mapped fractions and processing provenance. A failed run can leave intermediates. |

Inspect the GeoTIFFs and gap layer in QGIS. Try the PLY in [Terrain Explorer](https://aggredicus.github.io/Permaculture-Terrain-Explorer/studio/). Verify its orientation and scale independently before design work. Geotags alone cannot establish survey accuracy. Compare known independent checkpoints and inspect seams, missing areas and height offsets.

## Validation status

Run `npm test` and `python -m unittest discover -s tools`. Set the STUDIO_DIR environment variable to the pinned sibling folder to exercise the actual Gaussian writer. Fixtures cover polygon geometry, JPEG metadata, a mocked Docker handoff, GeoTIFF masks and metric LAZ-to-PLY conversion. The full ODM reconstruction with original Mini 3 photos, physical phone/controller, live flight and downstream viewer registration still need validation. See the [hardware roadmap](dji-mini-3-automation.md) before any aircraft integration.
