# DJI Mini 3 supervised automated surveying — development proposal

Status: user-requested next product direction; current shipped manual-only boundary remains until a reviewed release passes hardware acceptance. The separate [Android bench variant](field-and-bench.md) implements read-only SDK registration, telemetry and camera display. Physical operation remains unverified. No aircraft commands are present.

## Hardware/API compatibility
- DJI Mini 3 (not Mini 3 Pro), DJI RC-N1, supported 64-bit Android device, USB connection. Confirm exact controller, Android version, firmware and SDK registration before integration.
- DJI Mobile SDK V5 lists Mini 3 and RC-N1. DJI RC with integrated display is not the supported third-party app pathway.
- Use official Virtual Stick APIs for supervised higher-level reference commands; do not assume native waypoint upload or direct motor/torque access. Verify runtime capability, telemetry availability, SDK rate limits, and authority behavior.
- Mini 3 has downward sensing; never rely on obstacle avoidance. Require visually verified clear corridors.

Sources:
- https://developer.dji.com/doc/mobile-sdk-tutorial/en/index.html
- https://developer.dji.com/api-reference-v5/android-api/Components/IVirtualStickManager/IVirtualStickManager.html
- https://www.dji.com/mini-3/specs
- https://support.dronelink.com/hc/en-us/articles/15304402363411-Mini-3-Mini-3-Pro-Support-Overview
- https://www.faa.gov/newsroom/small-unmanned-aircraft-systems-uas-regulations-part-107

## Separation of responsibilities
1. Existing web planner: project, polygon/exclusions, camera footprint, overlap, trajectory preview, evidence QA, mission export; no hardware connection from browser.
2. Android companion: official SDK registration, USB discovery, firmware/model checks, telemetry and camera status. Keep credentials out of git. First milestone is read-only hardware connection.
3. Offline simulation: deterministic replay, baseline vs incremental disturbance rejection, tracking metrics and adverse cases. Existing lab is a normalized one-axis teaching model, not a Mini 3 digital twin.
4. Future supervised executor: constrained smooth references, bounded outer-loop correction using measured position/velocity and verified SDK features. DJI retains inner stabilization. No raw torque commands; no claims of full INDI or NMPC until validated.
5. Safety supervisor: default disconnected; explicit pilot authorization, clear corridor, airspace and legal preflight, approved mission, fresh telemetry, navigation confidence, reserve battery, authority monitoring, operator override and aircraft-specific loss-of-link policy. Do not resume automatically after abort, link loss or authority loss. No geofence bypass.
6. Capture pipeline: camera trigger and capture acknowledgement, position/timestamp association, coverage QA, image handoff to WebODM and optional Gaussian Splat Capture Studio.

## Acceptance gates
- S0: deterministic simulation and failure visibility, test suite and browser UI.
- S1: native APK builds, registers, discovers correct aircraft and records read-only telemetry with propellers removed; no launch commands.
- S2: validate mission schema, coordinate transforms, altitude datum, bounds and replay; reject invalid missions and unavailable capabilities.
- S3: hardware/simulator authority transitions, command expiry, lost link, low battery, GNSS/telemetry faults, physical override; verify behavior instead of assuming hover/RTH.
- S4: qualified pilot approves controlled open-field trials in legal airspace, visual line of sight, no uninvolved people; incremental scope and measured tracking/capture outcomes.
- S5: supervised survey pilot release only after review and demonstrated S1-S4. Preserve manual workflows. For US business use, Part 107 certification, registration/Remote ID where applicable, airspace authorization where required, and VLOS are release/operation considerations.

## Research
- Sun et al., comparative NMPC and differential-flatness-based control: https://sihaosun.github.io/publication/comparativestudy/
- INDI and differential flatness: https://dspace.mit.edu/entities/publication/498faf9c-d27c-4307-aab7-03aefcd639fd

Evaluate drag identification only from appropriately calibrated logs, and compare adaptive outer-loop tracking to baseline. Do not equate simulated angular acceleration with accessible DJI telemetry. No physical aircraft, native APK or flight performance has been validated in this change.
