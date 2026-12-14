# PermaSurvey FlightOps

**[Open the PermaSurvey FlightOps browser demo](https://aggredicus.github.io/PermaSurvey-FlightOps/)** — survey planning and rehearsal only; no aircraft control. The public demo is for synthetic examples only; it does not persist projects. Use the offline field app or a dedicated private local installation for real surveys.

**[Android builds, rehearsal and field testing](docs/field-and-bench.md)** · [Survey workflow](docs/polygon-survey.md) · [Development roadmap](docs/ROADMAP.md)

Rehearse a survey without a drone, test how the planner responds to interruptions, and check original JPEG locations on site. The offline Android app runs the same planner as the browser. A separate read-only DJI bench build adds telemetry logging, an optional camera preview and temporary directional thumbnails. Neither app commands an aircraft.

**[Try the polygon survey planner and desktop reconstruction workflow](docs/polygon-survey.md)**

Draw or import a GPS boundary, compare capture directions and preview straight-down and angled photo passes. After a manual flight, use original geotagged JPEGs to request an OpenDroneMap orthomosaic, surface model and textured mesh. An optional local Capture Studio adapter converts the same colored point cloud to an initialized Gaussian scene. Full field validation is pending.

PermaSurvey FlightOps is a mobile-first, local-first field operations dashboard for organizing drone-assisted permaculture site surveys.

**Pilot review** includes an adjustable 33 m high-ground example, separate survey and return height checks, an eight-direction observation log, and a pilot decision export. A review records human judgment. The aircraft remains disconnected.

The field workflow keeps these limits.

- one drone
- one human operator
- manual flight workflows only
- no autonomous flight control
- no swarm behavior
- optional read-only DJI bench connection, separate from flight operations

The core goal is to help a designer leave every site with complete, organized, WebODM-ready evidence.

```text
Plan → Fly manually → Verify evidence → Capture gaps → Export → Process → Design
```

## Development roadmap

**[View the software roadmap](docs/ROADMAP.md)** — release milestones, dependencies, acceptance criteria, and the path from manual survey management to validated, supervised DJI Mini 3 surveying and digital-twin integration.

## Next direction: supervised DJI Mini 3 automated surveying

The [DJI Mini 3 automation roadmap](docs/dji-mini-3-automation.md) describes an Android SDK companion, simulation, staged hardware verification and supervised flight release gates. The offline disturbance lab compares baseline feedback and INDI-inspired incremental correction. No aircraft commands are implemented; the current manual-flight safety boundary remains in force until hardware acceptance and review.

See the [cross-repository integration audit](docs/cross-repository-integration-audit.md) before implementing further flight, GIS, capture or reconstruction features.

## v0.1 Foundation

The first implementation establishes:

- Vite + React + TypeScript frontend scaffold
- mobile-first field dashboard
- fleet-ready data model using `fleet[]`, `operators[]`, and `missions[]`
- site/project setup form
- design zones and evidence requirements
- one-drone manual mission queue
- flight cards and field checklists
- evidence QA / missing-evidence-before-departure list
- immutable chronicle events for major actions
- local-first save/load through a storage abstraction
- JSON/Markdown/WebODM handoff exports
- Vitest coverage for core domain helpers and exporters

## Safety Boundary

This repository is for field operations planning and evidence management. It must not implement or imply autonomous drone control, single-pilot multi-drone control, beyond-visual-line-of-sight operation, or swarm behavior.

Use language like:

- manual flight
- survey mission card
- capture checklist
- field evidence verification
- WebODM handoff

Avoid language like:

- autonomous control
- swarm control
- single-pilot multi-drone control
- automatic drone operation

## Local Development

Install dependencies for local development:

```bash
npm install
```

Run the development server:

```bash
npm run dev
```

Run checks:

```bash
npm run typecheck
npm run lint
npm run test
npm run build
```

## Reproducible CI Installs

The repository commits `package-lock.json` so automated validation can install the exact dependency tree with:

```bash
npm ci
```

GitHub Actions uses `npm ci`, then runs typecheck, lint, tests, and production build.

## Project Structure

```text
src/
  components/      Mobile-first dashboard sections
  data/            Sample survey project
  domain/          Typed project model and workflow helpers
  export/          JSON, Markdown, and WebODM manifest exporters
  storage/         Local project persistence abstraction
  test/            Vitest setup
```

## Issue Tracking

Initial setup is tracked in Issue #1:

```text
https://github.com/Aggredicus/PermaSurvey-FlightOps/issues/1
```

Quality patch tracking is in Issue #3:

```text
https://github.com/Aggredicus/PermaSurvey-FlightOps/issues/3
```

Reproducible CI hardening is tracked in Issue #4:

```text
https://github.com/Aggredicus/PermaSurvey-FlightOps/issues/4
```

## Privacy and security

The bundled project and geometry are synthetic training fixtures, not client records or a real survey. Do not commit actual names, site descriptions, GPS boundaries, photos, telemetry, credentials, exports, or reconstruction products. Keep real survey data outside the checkout. The GitHub Pages demo uses in-memory project state because Pages projects under one account share an origin; do not use it for confidential work. Export only non-sensitive examples before refreshing. Previously stored browser data is not automatically erased: after backing up anything you need, clear FlightOps site data on the old browser origin. The offline Android app retains local project storage. Exported project files and original photographs may contain sensitive data; handle them as private records.

Report security or privacy issues privately to the repository maintainer; do not include sensitive values in public issues or pull requests. Removing files from the latest version does not remove them from past commits, artifacts, forks or downloads.
