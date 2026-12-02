# Third Layer

**Esports Production Automated Lower-Third Graphics Controller**

![Version](https://img.shields.io/badge/version-4.0.1-334155) ![Node.js](https://img.shields.io/badge/Node.js-20%2B-43853d) ![Unit tests](https://img.shields.io/badge/unit_tests-12%2F12_passed-15803d) ![Status](https://img.shields.io/badge/status-source_handover-64748b)

Third Layer is a locally hosted, web-based broadcast graphics controller designed for esports productions using OBS Studio. It centralizes participant information, animated lower-thirds, team introductions, match scoreboards and configurable automation in one operator dashboard.

The project originated as a dedicated lower-third controller and evolved into a broader broadcast graphics prototype through a six-phase educational development roadmap. Its purpose is to simplify graphical management in smaller productions without requiring an external database or commercial graphics platform.

> **Release status:** v4.0.1 is a source handover and testing candidate, dated 8 November 2026. Automated checks pass; full runtime and OBS acceptance testing are not yet verified. Complete the manual test plan before relying on the system for a live event.

## Contents

- [Features](#features)
- [Requirements and installation](#requirements-and-installation)
- [OBS Studio setup](#obs-studio-setup)
- [Operator workflow](#operator-workflow)
- [Configuration](#configuration)
- [Keyboard shortcuts](#keyboard-shortcuts)
- [Architecture](#architecture)
- [Project structure](#project-structure)
- [Testing and quality assurance](#testing-and-quality-assurance)
- [Troubleshooting](#troubleshooting)
- [Development roadmap](#development-roadmap)
- [Further improvements](#further-improvements)
- [Documentation and project evidence](#documentation-and-project-evidence)

## Features

| Feature | Functionality |
| --- | --- |
| Player lower-thirds | Animated participant information with name, team, role, number and subtitle/stat field. |
| Roster manager | Create, edit, delete and select players; search and filter by team. |
| Team introductions | Animated team presentation using the existing roster, with up to eight players. |
| Match scoreboard | Two teams, manual score controls, match title and map/round label. |
| Graphic customization | Electric Indigo, Championship Gold and Arctic Ice themes; bottom-left or bottom-right placement; editable headline. |
| Presets | Save, apply and delete up to 12 reusable appearance configurations. |
| Output preview | Scaled 1920 × 1080 live-state preview with optional safe-zone guides. |
| Auto-hide | Configurable 0–120 second duration for player and team graphics; scoreboard excluded. |
| OBS integration | Retrieve scenes, switch program scenes and configure scene-linked graphical actions. |
| Operator assistance | Keyboard shortcuts, connection indicators, recent activity messages and reconnection logic. |
| Persistence | Local JSON storage for roster, presets, match information and automation settings. |

The current overlay displays one graphical mode at a time. It does not support simultaneous independent graphics or automatically retrieve scores from game APIs.

## Requirements and installation

### Prerequisites

- [Node.js](https://nodejs.org/) **20 or later**, with npm.
- A modern web browser.
- [OBS Studio](https://obsproject.com/) with obs-websocket 5.x for OBS scene control and scene-linked automation.
- Internet access to download npm dependencies if they are not already available locally.

OBS is not required to inspect the dashboard or browser overlay. Use the following steps from the extracted **v4.0.1 project root**, which contains `package.json`.

```bash
npm install
npm run check
npm start
```

Open the dashboard at **http://127.0.0.1:3000**.

Select a player and click **Take Live** to inspect the preview. Use **Hide** to return the output to its transparent state. Stop the server with `Ctrl+C` in the terminal.

For development with automatic server restart, run `npm run dev` instead of `npm start`.

The initial GitHub repository is [Fahrifu/Personal-Project](https://github.com/Fahrifu/Personal-Project). The distributed v4.0.1 archive is the source baseline for this README; the older GitHub history should not be assumed to contain the same version.

## OBS Studio setup

### 1. Add the broadcast overlay

Start Third Layer, then open OBS Studio and add a **Browser** source to the desired scene.

| Setting | Value |
| --- | --- |
| URL | `http://127.0.0.1:3000/overlay.html` |
| Width | `1920` |
| Height | `1080` |
| Layer position | Above the relevant gameplay or camera source |

The overlay is transparent while off-air. If using a different broadcast canvas size, verify scaling and placement in OBS. For multiple scenes, reuse the existing source where appropriate.

### 2. Enable OBS WebSocket (optional for rendering)

In OBS Studio, open **Tools → WebSocket Server Settings** and enable the WebSocket server. The default port is `4455`.

Copy `.env.example` to `.env` in the project root. On Windows PowerShell:

```powershell
Copy-Item .env.example .env
```

On macOS/Linux:

```bash
cp .env.example .env
```

Set `OBS_PASSWORD` to the password configured in OBS, save the file and restart Third Layer. Use **Connect OBS** in the dashboard if needed.

The Browser Source renders graphics independently of OBS WebSocket. The separate OBS connection is used for scene control and automation.

## Operator workflow

### Preparation

1. Open the dashboard and inspect the connection indicators.
2. Review the roster, update player information and select the appropriate teams.
3. Configure the match title, round/map label and scores, then save match details.
4. Choose a theme, position and headline. Save reusable configurations in Broadcast presets.
5. Configure auto-hide duration and, if needed, scene-linked automation.
6. Verify the Browser Source and graphical output before the broadcast.

### During a broadcast

- **Player:** select a participant and click **Take Live**.
- **Team:** select the intended team and click **Take Intro Live**.
- **Scoreboard:** save the match details and click **Take Score Live**. Adjust scores with the dedicated plus/minus controls.
- **Hide:** remove the active graphical element.
- **Replay:** trigger the animation again, subject to the selected-player requirement of the current implementation.

**Important:** The dashboard preview reflects the same state as the output. It is not a separate preview/program staging system. Selecting a different active player or changing appearance settings can update an already visible graphic. Saving a player also selects that player. Hide the current graphic before preparing changes that must not appear on air.

### Automation

Set an auto-hide duration and save the automation settings. A duration of `0` disables automatic removal. The timer is intended for player and team graphics, not scoreboards.

When OBS is connected, configure a scene rule using a program scene and one of the available actions: do nothing, hide graphic, show player, show team introduction or show scoreboard. Save the configuration and verify the action by changing the active OBS program scene. Rules are not a substitute for operator monitoring.

### After a broadcast

Hide graphical content, preserve required configuration data and back up the `config/` directory. Recent application activity is held in memory and is not a permanent audit log.

## Configuration

The server reads `.env` automatically if present. Existing environment variables take precedence over values in that file.

```dotenv
PORT=3000
HOST=127.0.0.1
OBS_URL=ws://127.0.0.1:4455
OBS_PASSWORD=
OBS_AUTO_CONNECT=true
```

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `3000` | Local HTTP and application WebSocket port. |
| `HOST` | `127.0.0.1` | Local server binding. |
| `OBS_URL` | `ws://127.0.0.1:4455` | OBS WebSocket server address. |
| `OBS_PASSWORD` | Empty | OBS authentication password, if required. |
| `OBS_AUTO_CONNECT` | `true` | Set to `false` to disable automatic connection attempts at startup. |

Never commit the `.env` file or publish real OBS credentials. Keep the default localhost binding: the application has no built-in login or authorization system and must not be directly exposed to the public internet.

### Persistent data

| File | Contents |
| --- | --- |
| `config/roster.json` | Teams and player records. |
| `config/presets.json` | Saved graphical appearances. |
| `config/match.json` | Match configuration and scores. |
| `config/automation.json` | Auto-hide duration and scene rules. |

Use the dashboard to manage supported settings. Team definitions are supplied in the roster configuration; there is no dedicated team creation/deletion interface. If editing JSON directly, stop the server first and back up the original files. Configuration files must contain valid JSON and consistent identifiers.

The selected player, active mode, visibility, countdown and connection status are runtime state. The overlay starts hidden after a server restart.

## Keyboard shortcuts

| Shortcut | Action |
| --- | --- |
| `Ctrl + Shift + 1` | Display selected player lower-third. |
| `Ctrl + Shift + 2` | Display selected team introduction. |
| `Ctrl + Shift + 3` | Display match scoreboard. |
| `Ctrl + Shift + 0` | Hide active graphic. |
| `Ctrl + Shift + R` | Replay animation. |

Shortcuts require dashboard focus and may conflict with browser or operating system shortcuts. Verify them before a broadcast.

## Architecture

Third Layer uses a lightweight client-server architecture. The Node.js/Express backend owns application state, validates incoming commands, distributes state snapshots and manages OBS communication. The dashboard and overlay are separate browser clients connected to the same application WebSocket.

```mermaid
flowchart TD
    Operator[Broadcast operator] --> Dashboard[Operator dashboard]
    Dashboard <-->|Application WebSocket| Server[Node.js / Express backend]
    Server <-->|Read and write| Config[Local JSON configuration]
    Server -->|State snapshots| Overlay[Browser overlay]
    Overlay -->|Browser Source| OBS[OBS Studio]
    Server <-->|OBS WebSocket| OBS
```

The stack consists of Node.js, Express, `ws`, `obs-websocket-js`, HTML, CSS, vanilla JavaScript and JSON. The backend processes commands through a shared promise queue, while the overlay uses visibility, graphical mode and an animation key to coordinate rendering.

### Local endpoints

| Endpoint | Purpose |
| --- | --- |
| `GET /` | Operator dashboard. |
| `GET /overlay.html` | Transparent graphical output. |
| `GET /api/health` | Server response and OBS connection status. |
| `GET /api/state` | Current application state snapshot. |
| `/ws` | Application WebSocket endpoint. |

Application WebSocket URL: `ws://127.0.0.1:3000/ws`.

Example operator command:

```json
{"type":"command","action":"show"}
```

This is a local, unauthenticated protocol; do not expose it to untrusted clients.

## Project structure

```text
Third-Layer/
├── config/
│   ├── automation.json
│   ├── match.json
│   ├── presets.json
│   └── roster.json
├── public/
│   ├── dashboard.js
│   ├── index.html
│   ├── overlay.css
│   ├── overlay.html
│   ├── overlay.js
│   └── style.css
├── src/
│   ├── automation.js
│   ├── server.js
│   └── state.js
├── tests/
│   ├── automation.test.js
│   ├── match.test.js
│   └── state.test.js
├── .env.example
├── .gitignore
├── package.json
└── README.md
```

- `src/server.js`: HTTP and WebSocket services, command processing, persistence, timers and OBS connectivity.
- `src/state.js`: initial state, snapshots and roster/preset/match validation.
- `src/automation.js`: automation validation, scene-rule selection and auto-hide policy.
- `public/`: operator interface and graphics renderer.
- `config/`: persistent local configuration.
- `tests/`: automated tests of core logic.

## Testing and quality assurance

| Command | Purpose |
| --- | --- |
| `npm install` | Install runtime dependencies. |
| `npm start` | Start the application. |
| `npm run dev` | Start with Node.js watch mode. |
| `npm test` | Execute the automated unit tests. |
| `npm run check` | Check JavaScript syntax and run the unit tests. |

### Verified results

The original 8 November 2026 handover reports 12 passing unit tests, successful syntax checks, valid JSON and successful archive CRC checks. On 2 December 2026, `npm run check` was reproduced against the supplied source archive with Node.js v22.16.0: **12 passed, 0 failed**, and all five JavaScript syntax checks passed.

The test suite covers state initialization, player and preset validation, match configuration, score limits, scene-rule validation and auto-hide policy. A 100% test pass rate is not a code coverage measurement.

### Manual acceptance testing

The original packaging environment lacked installed runtime packages and a running OBS session. This README revision reruns dependency-independent checks only; it does not certify installation, full runtime behavior or OBS integration. Record actual results and evidence instead of marking tests passed from source inspection.

## Troubleshooting

| Problem | Suggested action |
| --- | --- |
| `npm install` fails | Confirm Node.js 20+ and network availability; inspect npm error output. |
| Dashboard does not open | Check that `npm start` is running and visit `/api/health`. Inspect terminal errors. |
| Port is already in use | Change `PORT` in `.env`, restart, and update the dashboard and Browser Source URLs. |
| Overlay appears blank | Verify the overlay URL and activate a graphic. Off-air output is intentionally transparent. |
| OBS is disconnected | Enable OBS WebSocket, check address, port and password, then reconnect. |
| Graphic does not appear in OBS | Check the Browser Source URL, source visibility, source order and dimensions. |
| Scene rule does not run | Verify OBS connectivity, the configured scene name, saved rule and actual program-scene change. |
| Shortcuts do not respond | Focus the dashboard outside text-entry fields and check for browser conflicts. |
| Configuration errors at startup | Stop the server, check JSON syntax and identifiers, and restore from a backup if necessary. |

## Development roadmap

The educational development plan allocates 50 hours across six phases. These are planned allocations, not verified timesheets.

| Phase | Planned hours | Main deliverable |
| --- | ---: | --- |
| 1. Architecture and technical foundation | 8 | Initial architecture, configuration and OBS technical prototype. |
| 2. Backend development and OBS integration | 10 | Centralized state, HTTP/WebSocket infrastructure and validation. |
| 3. Operator dashboard development | 10 | Roster filtering, presets and preview. |
| 4. Advanced graphics development | 10 | Player lower-thirds, team introductions and scoreboard. |
| 5. Automation and system refinement | 7 | Timers, scene rules, shortcuts and recovery logic. |
| 6. Testing and documentation | 5 | Automated verification, manual test plan and source handover. |
| **Total** | **50** | |

The original Phase 1 GitHub log records five hours on 3 September 2026. Later planned allocations do not prove actual hours or individual contributions. Keep those records in the accompanying academic development log.

## Further improvements

1. **Acceptance testing:** execute the full manual plan in OBS, document defects and resolve critical issues before live use.
2. **Reliability:** strengthen timer cancellation tests, connection recovery, persistence safety and long-session stability.
3. **Quality assurance:** add runtime integration tests, continuous integration, coverage reporting and dependency checks.
4. **Operator experience:** evaluate workflows with independent operators; introduce independent preview/program states and improved shortcut accessibility.
5. **Graphics and automation:** support concurrent layers, custom templates, team branding and optional external match-data integration.
6. **Distribution:** synchronize the source repository, improve release management and provide a simpler installation or desktop packaging workflow.
7. **Security and diagnostics:** add persistent logs and appropriate authentication, authorization and protected communication before any networked multi-operator deployment.

## License and attribution

The supplied v4.0.1 archive is marked private in `package.json` and contains no project license file. Do not assume permission to redistribute it under an open-source license. Third-party dependencies retain their respective licenses.

---

**Third Layer v4.0.1** — educational esports broadcast graphics prototype · source handover, 8 November 2026 · README revision, 2 December 2026.
