# Cross-repository reuse and integration audit

Review date: 2026-12-13 (America/Detroit). This is a source-grounded architecture audit, not hardware acceptance or an exhaustive audit of every external repository. FlightOps main baseline: ee31d840226bc0fc1d0eb7f282b3d28e61b89dd8. PR #9 pre-audit head: 50adc285abf0a8c32c2fbad8c452707fb9e510a6. GitHub test workflow reported success at that pre-audit head. Repository inventory reconstructed from four main commits; all identified main source, configuration, tests and planning files retrieved, lockfile parsed. Direct git clone unavailable in the review environment; no independent reviewer or full local build. Related repositories inspected at relevant source/documentation paths, not recursively audited in full.

## Preserve the existing FlightOps spine

- src/domain/types.ts: SurveyProject, Site, Drone, Operator, DesignZone, Mission, EvidenceRequirement, EvidenceItem, ChronicleEvent and WebODMHandoffManifest. Keep project/site/drone/operator/mission/zone identifiers, fleet[]/operators[]/missions[], existing manual status semantics and versioned migrations. Do not conflate administrative mission status with verified execution authority or hardware state.
- src/domain/missions.ts and components/MissionQueue.tsx: reusable pre/postflight checklists, assignment resolution and capture goals; current status changes are unrestricted manual bookkeeping and are not a launch gate.
- src/domain/evidence.ts, zones.ts and components/EvidenceQA.tsx: retain zone-based evidence completion and missing/partial evidence report. Captured media must be validated against requirements, not assumed complete on mission execution.
- src/domain/chronicle.ts and App.tsx: append-only-by-convention events; current actor is first operator, not necessarily assigned pilot. Checklist changes are not logged. Future flight events must preserve actual actor, event timestamps, source, session and mission identity. Keep high-rate telemetry in separate local append-oriented files. Current log is not tamper-proof.
- src/storage/projectStorage.ts: one localStorage project, shallow JSON checks, no schema migration or guaranteed durable log. Add robust runtime validation, versioned migration, import UI and separate durable media/telemetry storage before hardware use. Reject dangling identifiers and malformed arrays. Verify offline reload; no service worker found.
- src/data/sampleProject.ts: existing sample uses DJI Neo, not Mini 3; keep legacy sample identities and add explicit Mini 3 capability profile based on connected hardware, never infer capabilities from nickname or a demo.
- src/export/webodmManifestExporter.ts: folder layout raw_media/, flight_logs/, chronicle_events/, webodm/, notes/, exports/. Preserve and extend versioned manifests; current export does not upload to a processor. Keep capture media immutable and private.
- Existing Vitest tests cover domain helpers and exporters, not hardware or comprehensive UI. Existing lint is typecheck alias. npm ci CI preserved. PR #9's disturbance lab is only normalized single-axis offline teaching model; no real flight performance claim.

## Other branches worth preserving

- [FlightOps Docker QA branch](https://github.com/Aggredicus/PermaSurvey-FlightOps/tree/devops/7-dockerized-qa-preview): five commits ahead of main at review, Dockerfile multi-stage Node 22 dev/qa/build and Nginx preview, compose.yaml, docs/qa/docker-qc-workflow.md. Reconcile rather than duplicate. For client data, bind development ports to loopback by default or explicitly configure trusted LAN. No Docker run performed in this audit.
- [Capture Studio reconstruction branch](https://github.com/Aggredicus/Gaussian-Splat-Capture-Studio/tree/studio-v0.2-reconstruction): two commits ahead of main, app.py local server, reconstruct.py CPU multiview/stereo/PLY, optional GPU pipeline, HTTP synthetic-video test and browser test. Current main is README plus initial license. Branch diff removes LICENSE: resolve intended license before reuse/release. Do not silently import its code. CPU exports scene.ply, cloud.ply, source-camera-poses.json and manifest.json in scene.zip; units arbitrary, georeferenced=false. Original drone footage and physical Android/GPU acceptance remain unverified. Use portable file handoff first, not shared HTTP pairing or an assumed network integration.

## Reuse map

| Repository | Inspected source | Integration and boundary |
| --- | --- | --- |
| [Permaculture Terrain Explorer](https://github.com/Aggredicus/Permaculture-Terrain-Explorer/tree/d8bb5c197c6ee8acd805b89840da9197e7445cd8) | README, docs/DigitalTwinStudio.md, docs/LidarAcquisition.md, lidar/sources.json, ground-grid.js, prepare-site.js, kent-subset.js, reconstruction/worker.py interfaces, LICENSE/NOTICE | Import gsl-ground-grid and preparation provenance; use existing studio to visualize observed vs proposed terrain and registered captures. Its local axes are east-up-south; native CRS/vertical datum/units/origin are explicit. Nominal or outdated surface is not a certified obstacle map; never fly based solely on it. Preserve Apache-2.0/upstream and third-party notices. |
| [Property intake](https://github.com/Aggredicus/permaculture-works-website/blob/main/integrations/property-intake/Index.html) | GeoJSON export/validation functions, client-drawn polygon, download | Import client-drawn GeoJSON Feature Polygon in longitude,latitude order, with user-confirmed flight area, exclusions and independent review. Client boundary is not legal parcel, airspace approval, or clearance. No PNG-to-flight-coordinate inference. |
| [Sacred Geometry Garden Templates](https://github.com/Aggredicus/Sacred-Geometry-Garden-Templates) | README: map tools, KML/GeoJSON, MiSAIL/NAIP, 3DEP terrain | Reuse supported geographic interchange; retain imagery provider terms and view-only restrictions. No assumption of live terrain accuracy. |
| [Permaculture Hex Map Editor](https://github.com/Aggredicus/permaculture-hex-map-editor) | README: image overlay, local design JSON, PermaGrid dictionary | Downstream imagery/design output, not flight-coordinate authority. Pixel overlay scale is not metric georeferencing. |
| [WebODM](https://github.com/Aggredicus/WebODM) | README, LICENSE.md | Existing processing fork supports maps, point clouds, elevation, 3D and splats; README identifies ODX/LGT engines, not assumed legacy ODM. Separate local service or file handoff, verify actual installed version/API and AGPL obligations before integrating. No API tests performed. |
| [Orthophoto Maps](https://github.com/Aggredicus/Orthophoto_Maps) | README, main_dg.py | Direct georeferencing/GeoTIFF reference only. Old Python/Ubuntu assumptions; hardcoded sensor width 6.3 mm, EPSG:5186 and flat ground must not be reused for Mini 3/Michigan. LICENSE not found at root; rights not cleared. |
| [3D Terrain Analyzer](https://github.com/Aggredicus/3D-Terrain-Analyzer) | Initial commit inventory only LICENSE | No implemented terrain code identified; avoid creating parallel terrain engine. |
| [DroneSploit](https://github.com/Aggredicus/dronesploit) | README | Security-testing toolkit only; explicitly excluded from operational software, no exploit or bypass dependencies. |

## Proposed shared data contract (not implemented)

Use a versioned survey evidence packet with project/site/mission IDs, source boundary, source provenance and consent, capture IDs/timestamps, camera/lens/pose metadata with frame and units, optional telemetry references, original media filenames/hashes and reconstruction quality/georeferencing flags. Do not infer metric registration from arbitrary-scale splats. Separate observed ground, proposed design, no-fly/no-photo and independently reviewed operational constraints. Prefer portable file interchange before services; never publish private addresses, raw media, logs or DJI credentials in Git. Preserve manual workflows and keep all live operations disconnected until reviewed hardware acceptance.

## Recommended next sprint

1. Reconcile Docker QA branch and verify current PR; avoid competing QA stacks.
2. Extend schema with validated offline GeoJSON and terrain provenance imports; test coordinate and datum mismatches, invalid IDs and backwards-compatible project migration.
3. Define read-only DJI Android connection/capability/telemetry contract keyed to existing IDs; verify actual controller and firmware on authorized hardware before any execution work.
4. Connect evidence packet export to existing WebODM folders and Capture Studio portable assets; verify real capture ingestion, reconstruction and Terrain Explorer registration.
5. Keep simulation and live execution independent; validate safety supervisor and pilot override, then gate future supervised surveying on reviewed testing. No direct control added by this audit.

Manual coordination: domain/storage, GIS/registration, reconstruction/export, Android capability, QA and compliance. No independent agents, no physical aircraft, no external processor or end-to-end cross-repository import test used. Proposed ownership is not an existing policy.
