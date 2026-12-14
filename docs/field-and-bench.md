# FlightOps field and bench guide

FlightOps has one survey planner and two Android builds. The phone can plan, rehearse, check original photo GPS and review observations without a server. Full image reconstruction runs on a separate workstation. No variant commands an aircraft.

## First trial without a drone

1. Open the Field app or start the web planner with `npm ci` and `npm run dev`. Try the example, then import your own simple GPS polygon. **Open survey** restores a previously exported capture packet. The app regenerates the photo targets from its settings and rejects a mismatch. It discards earlier pilot decisions. Restore replaces the current draft, so export it first.
2. Choose **Mission rehearsal & field data → Rehearse**. Start at 10× or 60×. Watch the simulated climb, compass sweep, separate nadir and angled strips, return placeholder and descent. Only the photo strips have geographic positions. The compass is a timing illustration, independent of the pilot review.
3. Try a link loss or override. Each interruption stops the rehearsal until you reset. The log contains stage times and simulated target IDs. It is labeled as simulation and cannot serve as a bench log or as evidence of actual capture. Positions never interpolate between strips.
4. Export a survey. The browser saves a download. Android uses the system document picker. The existing chronicle event records export generation, even if a subsequent save is canceled. Keep backups of any client data outside the repository.
5. Open **Photo gaps** and select original location-tagged JPEGs. The app checks the first 512 KiB per file for EXIF GPS using exifr, one file at a time. It counts unreadable tags. A target without an image location within 5 m appears orange. **Save gap map** exports the points to GeoJSON. A nearby geotag cannot verify overlap, correct camera pitch, sharpness or a unique photo per target. Check the images and observe site restrictions before considering additional capture.

The rehearsal uses illustrative 2 m/s climb, 1.5 m/s descent, 24 s rotation, 5 s reposition placeholders, 10 s return placeholder and user-entered speed along each capture strip. These numbers are for UI timing only. They cannot predict a battery reserve, flight dynamics, route feasibility or DJI behavior. Fault injection tests the software stop state. It does not simulate the aircraft's physical response.

## Build the phone apps

Use JDK 17, Android SDK Platform 35, Build Tools 35.0.0, Gradle 8.11.1 and Node 22 or 24. Set ANDROID_HOME for the SDK. From the repository root, run the following in order. The web production output is packaged into both apps. Rebuild it after every web change.

```sh
npm ci
npm run build
gradle -p android :app:assembleFieldDebug :app:assembleDjiDebug
```

| Build | Purpose and output |
| --- | --- |
| Field | Offline planner with no DJI dependency or Android network permission. Install the debug APK from `android/app/build/outputs/apk/field/debug/app-field-debug.apk`. |
| DJI bench | Read-only DJI Mobile SDK 5.21.0 integration for arm64. Output is `android/app/build/outputs/apk/dji/debug/app-dji-debug.apk`. Without a registered key, connection is disabled. |

These are debug builds with different application IDs and separate storage. Export and reopen the same survey to transfer between them. Debug signatures can differ across workstations or CI runs. Back up drafts before changing installations. The file picker supports multiple JPEGs. Android's location prompt is optional for centering a drawing. Manual GPS entry is available. Selecting cloud-backed documents may cause the document provider to fetch them.

## DJI bench validation

Use a registered DJI Android application for package `works.permaculture.flightops`. Set DJI_APP_KEY in your private user Gradle properties or environment and rebuild the DJI variant locally. Keep the key out of source, commit messages and shared APKs. The resulting app embeds it in its manifest. The offline APK does not need it. See [DJI Mobile SDK](https://developer.dji.com/doc/mobile-sdk-tutorial/en/index.html) and [the Android sample](https://github.com/dji-sdk/Mobile-SDK-Android-V5). Verify exact device and firmware compatibility. The candidate configuration is a Mini 3, USB-connected RC-N1 and a supported arm64 Android phone. The integrated-screen RC is untested.

- For bench testing only, keep the aircraft immobilized with propellers removed. Use the same saved survey on both devices. Open **Mission rehearsal & field data → Bench log → Open DJI bench**. Select **Connect read-only**. SDK registration can use DJI network services. This is not a simultaneous companion to an active DJI Fly session.
- Verify registration, Mini 3 identity, controller and firmware values against the hardware. An unavailable key remains unknown. The app displays cached observations and age since the local callback, which can differ from measurement age. The operator must independently verify every critical condition. Camera display is restricted to reported DJI Mini 3 identity. A blank screen is not evidence of clearance.
- Optional directional thumbnails use the displayed preview surface, approximate aircraft yaw in 45° bins and reported gimbal pitch within 12° of level. Both callback ages must be within 1.5 s. No motors or gimbal are commanded. The frames can be delayed or obscured. Tiles are temporary, are cleared when the view pauses or disconnects, and never mark an inspection complete. There is no automatic obstacle classification.
- Verify disconnect and reconnect handling, callback ages, camera state and the absence of phantom positions. Export recent observations before leaving the screen. The foreground display samples about once per second and keeps up to 3,600 entries in memory. A one-second snapshot can miss a shutter event. The JSON contains sensitive GPS and device information. Keep it private.
- In the matching survey, open **Bench log** and select the exported file. Scrub samples and compare with your own bench notes. The display omits position on loss of link or when a position callback is older than 3 s. Both ages are diagnostic display cutoffs. Logs do not establish navigation readiness. A survey ID ties logs to the area, not a cryptographically signed flight revision.

## After manual capture

Use the [polygon and reconstruction guide](polygon-survey.md). For just the GPS review, the following writes a new directory with a survey copy, evidence hashes, gap GeoJSON and coverage.json. It does not require Docker or a Studio checkout. Use the Python dependencies in tools/requirements.txt.

```sh
python tools/process_survey.py survey.json photos gps-review --coverage-only
```

Load coverage.json in **Photo gaps**. A mismatched survey ID, target count, position or pitch is rejected. The desktop processor checks the originals more strictly than the phone, and uses a different local projection. Results close to 5 m can differ. For full processing use a different output directory.

## Release boundaries

Android packaging, the planner and synthetic data checks can be exercised without a controller. The [hardware acceptance plan](dji-mini-3-automation.md) still requires physical registration, camera and link tests, calibration and fault-response evidence. No autonomous takeoff, camera triggering, aircraft rotation, waypoint execution, return or landing is enabled. Pilot approval only records a review. Neither the simulator nor the bench app can issue an aircraft command.
