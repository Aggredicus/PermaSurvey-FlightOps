# PermaSurvey FlightOps — software development roadmap

**Baseline:** 2026-12-14. **Status:** proposed roadmap for review, not flight authorization.  
**Mission:** turn an authorized property survey into complete, traceable, georeferenced evidence and design-ready digital twins using a single DJI Mini 3 and a supervising pilot.

This roadmap supersedes neither the current manual-only release boundary nor the hardware acceptance gates in [DJI Mini 3 automation](dji-mini-3-automation.md). Change operational scope only in a reviewed release after the relevant evidence is obtained. Preserve the manual workflow throughout. No swarm, BVLOS, unattended operation, geofence bypass or raw motor control is in scope.

## Baseline and evidence

- Main: ee31d840226bc0fc1d0eb7f282b3d28e61b89dd8; v0.1 field dashboard, typed missions/fleet/operators/zones/evidence, manual status, Chronicle, localStorage and WebODM manifest exports.
- [PR #9](https://github.com/Aggredicus/PermaSurvey-FlightOps/pull/9) was open at pre-roadmap head 6dd586f42bd5d4a6859f5952f4ee4345b9c6d3f4; GitHub test workflow completed successfully at that exact head. Offline disturbance lab and cross-repository audit are on that review branch, not main. No DJI hardware or Android app verified.
- [Cross-repository audit](cross-repository-integration-audit.md) contains source findings, reuse constraints and licensing issues. Use it as the dependency inventory.
- [Docker QA branch](https://github.com/Aggredicus/PermaSurvey-FlightOps/tree/devops/7-dockerized-qa-preview) exists but is not consolidated. No local Docker validation claimed.

## Release milestones

Status is evidence-based, not a percent estimate. Version numbers and ordering are proposed; dates depend on hardware access, review and tests. Each milestone retains backward compatibility and can be delivered as smaller pull requests.

| Release | Deliverable | Dependencies | Status |
| --- | --- | --- | --- |
| v0.1 | Manual field operations foundation | — | Implemented on main |
| v0.2 | Offline disturbance lab, reproducible QA and architecture | v0.1 | Initial work in PR #9 |
| v0.3 | Validated geospatial project and mission preview | v0.2 | [Polygon preview implemented](polygon-survey.md). Exclusions, registered terrain and migrations pending. |
| v0.4 | Read-only Mini 3 Android connection and telemetry | v0.2, shared contract from v0.3 | [Android builds and bench adapter](field-and-bench.md) implemented. Hardware validation pending. |
| v0.5 | Calibrated simulation, replay and fault injection | v0.3; v0.4 logs for calibration | Rehearsal, interruption tests and observation replay implemented. Physical calibration pending. |
| v0.6 | Reviewed, pilot-supervised survey execution | v0.3–0.5; S1–S4 gates | Planned, hardware-gated |
| v0.7 | Adaptive disturbance research and quality evaluation | v0.5; v0.6 for authorized comparison trials | Planned |
| v0.8 | WebODM and Capture Studio evidence pipeline | v0.3 contract; original media, licenses | [Local ODM and optional Capture Studio adapter](polygon-survey.md). Real imagery validation pending |
| v0.9 | Terrain Explorer and landscape design integration | v0.8; verified registration | Planned |
| v1.0 | Production field release and support | all required gates | Target, not scheduled |

### v0.2 — Foundation consolidation (P0)
- Review PR #9 and reconcile Docker QA branch with main; do not create competing stacks. Verify npm ci, typecheck, lint, tests, build and mobile browser preview; replace lint alias with a real lint gate in a reviewed change.
- Add test fixtures and documentation of experimental model limits. Existing single-axis lab is INDI-inspired; not a Mini 3 model, CFD or NMPC. Preserve failure cases.
- Plan dependency/license inventory and private data storage. Define release evidence format.
- Exit: green exact-commit CI; reproducible documented local preview; no live-flight API; regression coverage preserved; reviewed merge.

### v0.3 — Geospatial mission planning (P0)
- Version the existing SurveyProject contract; runtime schema checks, migrations, import/export UI and durable local storage. Keep existing identifiers and old projects readable.
- Import geographic boundaries from property-intake GeoJSON, with independently reviewed survey areas/exclusions, source consent and provenance. Property boundary is not legal airspace permission.
- Read Terrain Explorer ground-grid and preparation metadata; preserve observed and proposed layers, native CRS, units, vertical datum and origin. Never infer clearance from stale terrain or unregistered imagery.
- Offline map/mission preview with camera coverage estimates, mapping/inspection/capture templates, explicit no-photo areas and evidence requirements. Treat all previews as non-executable until later gates.
- Exit: fixture round-trips with stable IDs, rejected malformed data and ambiguous datum, mobile usability and offline reload. No operational route approved by import alone.

### v0.4 — Android connectivity (P0; parallel with GIS once shared schema agreed)
- Create separate native Android companion using official DJI MSDK V5; verify current supported version, exact Mini 3/controller/firmware/phone compatibility and SDK registration. RC-N1 pathway is provisional until device verification; integrated-screen controller is not assumed supported.
- Read-only connection, model/capability discovery, battery/navigation/position/attitude status where accessible, camera status, timestamps, session logs and reconnection handling. Missing data is unknown, not zero or healthy.
- Keep SDK credentials and client logs out of Git. Export a portable, versioned telemetry record to FlightOps; no remote command endpoint in web app.
- Exit S1: reproducible APK, physical Android install and read-only connection demonstrated by owner on safely immobilized aircraft, logs exported and replayed, no launch commands.

### v0.5 — Digital twin and simulation (P0)
- Extend offline lab to a model with explicitly documented degrees of freedom, reference trajectories, sensor noise, latency, wind/gust/disturbance scenarios, actuator limitations and reproducible seeded tests.
- Compare baseline tracking and INDI-inspired concepts in simulation; characterize limitations and uncertainty. Use measured authorized telemetry to estimate supported dynamics. Differential-flatness and NMPC remain research candidates; do not claim implementation or suitability without evidence.
- Show planned vs measured/simulated path, capture estimate, error and saturation metrics, fault/replay timelines. Simulator data must be conspicuously distinct from aircraft data.
- Exit S2: deterministic replay, verified frame/unit conventions, boundary and data-quality checks, failure visibility and independently reviewed simulated acceptance. No inference of physical safety from simulation alone.

### v0.6 — Supervised flight capability (P0, conditional)
- Follow official SDK and verified runtime capabilities; DJI retains aircraft stabilization. Preserve pilot control, independently reviewed flight area, current legal/airspace preflight, and visible clear corridors. Mini 3 is not assumed to provide comprehensive obstacle avoidance.
- Separate execution authority from editable mission status; fail closed on missing prerequisites. Specify and verify operator override, stale/lost telemetry, link/authority loss, low battery, GNSS faults and aircraft-specific recovery behavior. No automatic resume after abort.
- Require reviewed S3 hardware/simulator fault and authority acceptance before S4 controlled, lawful open-field trials by qualified pilot with VLOS and no uninvolved people. First release only for demonstrated survey workflows, not blanket automation.
- Exit S5: reviewed evidence of S1–S4, documented operational envelope and measured capture/flight results; release approval. Commercial operations require applicable pilot certification, aircraft registration/Remote ID and airspace authorization. No unvalidated flight code is enabled.

### v0.7 — Adaptive flight intelligence (P1)
- Offline compare disturbance estimation, system identification, model-predictive and flatness-based reference methods against a fixed baseline using reproducible cases and measured telemetry where available.
- Distinguish predictable drag/mass mismatch from unmodeled disturbances; model residuals and quantify noise, delay, uncertainty and degraded-control cases. Do not infer unavailable angular acceleration or direct motor authority from SDK.
- Gate any aircraft-facing change behind repeatable improvement, adverse-case analysis and renewed v0.6 safety review. Reject unsupported extrapolations and show negative results.
- Exit: documented comparison dataset, validation protocol and honest results; any real-flight adoption requires separate authorization and reviewed evidence.

### v0.8 — Reconstruction pipeline (P1; parallel path from v0.3)
- Extend existing WebODM folder layout with a versioned survey evidence packet: project/site/mission/zone/capture IDs, consent, source, timestamps, camera calibration/pose frame, media references and hashes, logs and quality flags.
- Keep raw media unchanged. Support local file handoff first; evaluate installed WebODM version/API and AGPL obligations before optional service adapter. Do not assume legacy ODM endpoints or engine.
- Resolve Capture Studio branch license removal before reuse; validate actual original footage, PLY/ZIP manifests, quality and scale. CPU initialized Gaussians and trained splats must be distinct. No silent georeferencing of arbitrary-scale outputs.
- Exit: one authorized manual or supervised survey processed through chosen pipeline; exported artifacts load, provenance remains intact, failed/missing media is visible. No requirement to wait for autonomous capability.

### v0.9 — Digital twin and design handoff (P1)
- Import orthophoto/point cloud/splat and independently registered terrain into existing Terrain Explorer; use its existing project archives, observed/proposed layers and source provenance.
- Provide GeoJSON/KML and verified imagery handoff to Sacred Geometry Garden Templates and Hex Map Editor. Preserve scale and registration uncertainty; screenshots alone are not metric products.
- Add capture-to-zone evidence traceability and follow-up gap survey suggestions. No automatic declaration of design readiness from mission completion.
- Exit: real authorized property dataset moves from boundary to registered digital twin and design, with round-trip export, evidence review and explicit uncertainty.

### v1.0 — Field-ready release (P0 release gate)
- Document install/setup, compatibility, operator workflows, privacy/data retention, backups, license/notice obligations, troubleshooting and rollback. Publish versioned web build and signed Android distribution only after approved validation.
- Review all field safety gates, independent QA, mobile accessibility, offline recovery, malformed import and security tests, release evidence and operating limitations.
- Exit: approved repeatable end-to-end field workflow and agreed acceptance metrics. No promise of survey-grade accuracy or unrestricted autonomy.

## Proposed subsystem ownership and interfaces

Manual role plan; no existing ownership policy or independent agent execution is asserted. Each change should have a focused owner and a distinct reviewer where available.

| Responsibility | Proposed scope | Handoff |
| --- | --- | --- |
| Domain and storage | existing src/domain, src/storage, project contract | validated project/mission records to GIS, Android and evidence |
| GIS and registration | new isolated GIS adapters, Terrain Explorer/GeoJSON contracts | validated preview + provenance to simulation; no flight authority |
| Android/SDK | proposed android/ companion | read-only capability and telemetry artifacts to replay/domain; future reviewed authority boundary |
| Simulation and research | existing disturbanceLab and new offline simulation module | evidence, comparisons and known limits to QA |
| Evidence and reconstruction | existing src/export and adapters, external processors | hashed media and reconstruction records to Terrain Explorer |
| QA/release/compliance | existing tests, CI, Docker and release docs | exact-commit evidence, scope checks and reviewed release decisions |

The proposed folders are design assignments, not already implemented. Do not move existing modules without migration/testing.

## Quality metrics and release evidence

Record measured values with units, dataset/fixture, version, uncertainty, acceptance threshold and result. Agree numeric thresholds with pilot/use-case owner before trials rather than inventing them.
- GIS: coordinate round-trip error, datum/source completeness, invalid import rejection.
- Simulation: RMS/peak tracking error, saturation, stability/fault outcomes, deterministic replay.
- Android: compatibility and registration, telemetry freshness, dropout/recovery behavior, complete log export.
- Field: cross-track/altitude deviation, capture coverage and usable image rate, battery reserve, abort/override and actual anomalies within approved scope.
- Reconstruction: registered image fraction, reprojection and control-point errors where measurable, artifact completeness, verified georeferencing status.
- Product: successful offline save/reopen, successful handoffs, accessibility, exact-commit CI and unresolved defects.

Do not use synthetic metrics as physical-aircraft measurements. Report not tested, blocked or failed rather than treating missing evidence as a pass.

## First implementation sprint

1. Review current PR and Docker QA reconciliation; check green exact-commit CI.
2. Specify shared schema and migration test fixtures; implement validated offline project and GeoJSON intake before operational flight.
3. Define capability/telemetry contract and build read-only Android companion as a separate reviewable workstream.
4. Add a portable evidence packet example using manual survey media to unblock reconstruction interoperability.
5. Record decisions, test results, limitations and review requests in each PR. No merge or operational release without required approval.

## Blocking decisions and external dependencies

- Exact DJI remote/controller, firmware, Android version and SDK app registration; owner device tests.
- Appropriate local storage technology and data retention; preserve privacy and offline access.
- Current survey sources, legal permissions, clearance, surveyed coordinate control and pilot qualification for field trials.
- Capture Studio license resolution, WebODM API/license compatibility and source-data rights.
- Independent review availability, actual physical tests and measurable acceptance thresholds.

Related: [integration audit](cross-repository-integration-audit.md), [aircraft automation and acceptance gates](dji-mini-3-automation.md). This roadmap is a planning document, not a test report or a claim that any planned milestone has been implemented.
