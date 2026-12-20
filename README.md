<div align="center">
  <br />
  <a href="https://tanonymuser.github.io/ris-city-studio/?v=simris">
    <img src="assets/simris-banner.svg" alt="SimRIS" width="420" />
  </a>

  <p>
    <strong>An interactive 3D smart-city platform for Reconfigurable Intelligent Surface (RIS), UAV, and 6G wireless propagation simulation.</strong>
  </p>

  <p>
    <a href="https://tanonymuser.github.io/ris-city-studio/?v=simris"><img src="https://img.shields.io/badge/%E2%96%B6%20LIVE%20DEMO-LAUNCH%20SIMRIS-15B8C9?style=for-the-badge&labelColor=262B33" alt="Launch SimRIS Live Demo" /></a>
    <a href="https://github.com/TAnonymUser/ris-city-studio"><img src="https://img.shields.io/badge/HOMEPAGE-SIMRIS-3B82F6?style=for-the-badge&labelColor=262B33&logo=github&logoColor=white" alt="SimRIS GitHub Repository" /></a>
    <a href="#daylight-3d-rendering--model-boundaries"><img src="https://img.shields.io/badge/ENGINE-3D%20WEBGL%20%26%202D-7E4BFF?style=for-the-badge&labelColor=262B33" alt="3D WebGL & 2D Engine" /></a>
  </p>
</div>

---

**SimRIS** is an open-source, interactive, zero-dependency 3D WebGL & 2D wireless communication simulation platform designed to explore **Reconfigurable Intelligent Surfaces (RIS)** in realistic smart-city environments. Running directly in the browser with native ES modules, it integrates multi-transmitter beamforming, passive and multi-user RIS phase optimization, 3D ray-box blockage, specular reflections, multipath Doppler fading, and live telemetry charts.

It supports digital-twin urban scene construction, multi-node deployment of base stations, ground RIS panels, and aerial **UAV** relays, autonomous right-hand vehicle traffic with 4-way traffic lights, sidewalk- and crosswalk-constrained pedestrian routing, dynamic weather aerodynamics, first-person **Car** and **Drone** POVs, and HD scene video recording.

<p align="center">
  <a href="https://tanonymuser.github.io/ris-city-studio/?v=simris">
    <img src="assets/simris-preview.jpg" alt="SimRIS — 3D Smart-City RIS & UAV Wireless Simulation" width="100%" />
  </a>
</p>

## Contents

- [Studio Workspace & Controls Guide](#studio-workspace--controls-guide)
- [Daylight 3D Rendering & Model Boundaries](#daylight-3d-rendering--model-boundaries)
- [Key Capabilities](#key-capabilities)
  - [1. Transmitter (TX) & Reconfigurable Intelligent Surface (RIS) RF Physics](#1-transmitter-tx--reconfigurable-intelligent-surface-ris-rf-physics)
  - [2. 3D Smart-City Scenarios, Custom Map Builder & Traffic Rules](#2-3d-smart-city-scenarios-custom-map-builder--traffic-rules)
  - [3. Multi-Node Deployment, Drones (UAVs), Car POV & Drone POV](#3-multi-node-deployment-drones-uavs-car-pov--drone-pov)
  - [4. Weather & Aerodynamics Physics](#4-weather--aerodynamics-physics)
  - [5. Per-Value Live Charts, Scene Video Recording & Presentation Modes](#5-per-value-live-charts-scene-video-recording--presentation-modes)
- [Project Structure](#project-structure)
- [How to Run the Simulation](#how-to-run-the-simulation)
- [Keyboard and Pointer Controls](#keyboard-and-pointer-controls)

---

## Studio Workspace & Controls Guide

- **Radio** groups carrier frequency, transmitter power & antenna modes, RIS configuration, array hardware, and RF channel settings. Manual priority split applies to two receivers; with three or more receivers, **Multi-User** automatically indicates equal or inverse-channel max-min SNR weighting.
- **Scene** groups entity movement inspection, deploying new nodes and receivers (`Transmitter`, `RIS panel`, `Drone`, `Car`, `Pedestrian`), traffic-light switching, and weather/wind physics. Click any 3D/2D node or floating label to inspect it, or drag the object on the map to reposition it.
- **Build** contains the interactive `Road`, `Building`, `Tree`, and `Erase` map-building tools along with a live **Map inventory** (`Roads`, `Intersections`, `Buildings`, `Trees`). Choose **Blank map** in the scenario menu (or inside **Build**) to design a city from scratch, and click **Done** or press `Esc` to finish an active tool.
- **Layers & Viewport Controls** let you switch between **3D View** and **2D Map**, open the **Layers** popover to adjust **RF coverage** and its **Opacity (`5%–100%`)** or toggle **Signal paths**, **Radiation patterns**, and **Node labels**, use `+ / − / Reset` zoom controls, or pick from the camera dock (**Overview**, **Street**, **Iso**, **Top**, **Car**, **Drone**, and automatic **Orbit**).
- **Live Telemetry** displays real-time network throughput, average RIS gain, dynamic auto-scaling received-power traces (tracking the first four receivers against the Without-RIS baseline), per-receiver cards, and throughput comparison bars. Click **any displayed value** across the studio to open its detailed interactive time-series chart.
- **Pause Traffic & Live Clock**: **Pause traffic** freezes autonomous vehicle routes, pedestrian walking, and drone patrol patterns while live RF propagation, multipath fading, weather effects, and the simulation clock (`Live 00:00`) continue running.
- **Responsive Layout & Help Guide**: On narrow or mobile screens, a bottom workspace bar switches cleanly between **Controls**, **City**, and **Telemetry**. Click `?` in the top bar at any time to open the **Studio controls** shortcut reference.

## Daylight 3D Rendering & Model Boundaries

The default **3D View** features procedural daylight and dynamic weather sky exposure, a real-time `1536×1536` sun shadow map, material-specific architectural facades (concrete, steel fins, reflective glass curtain walls, and brick storefronts), rooftop mechanical/greenery details, and multi-lobe low-poly trees. Muted city blocks beyond the editable `140 m × 92 m` boundary, rooftop equipment, and decorative perimeter plantings provide visual urban context only—only objects inside the active `140 m × 92 m` scene participate in RF ray propagation and obstacle collisions. If WebGL cannot initialize on a device, the simulator automatically falls back to the synchronized **2D Map**.

---

## Key Capabilities

### 1. Transmitter (TX) & Reconfigurable Intelligent Surface (RIS) RF Physics
- **TX Antenna Modes**:
  - **Omnidirectional (`360°`)** — Uniform cell broadcast baseline
  - **Sector `120°`** — Steerable 3GPP directional sector antenna (`+5.5 dB` bore-sight gain)
  - **Beam → RIS** — Active gNB phased-array backhaul beam focused directly onto the RIS (`+8.5 dB` array gain)
  - **Track Selected Rx** — Maximum Ratio Transmission (MRT) beam tracking moving vehicles or pedestrians
  - **Joint RIS + Rx** — Simultaneous multi-lobe precoding illuminating both RIS panels and receivers
  - **TX Off** — Base station standby / mute
- **RIS Operating Modes**:
  - **RIS Off** — Baseline urban shadowing & multipath fading
  - **Passive Mirror ($\theta_n = 0$)** — Specular reflection obeying Snell's law
  - **Random Phase** — Unoptimized diffuse scattering
  - **Focus Rx1 / Focus Rx2 / Track Selected** — Coherent single-user beamforming with direct-path phase alignment
  - **Multi-User (Dual-Beam)** — Simultaneous multi-receiver boosting with **Auto-balance SNR (max-min)** or manual `Rx1 / Rx2` split
  - **Sub-Array Split** — Spatial aperture partitioning across users
  - **Focus Rx1 / Null Rx2** — Physical-layer interference cancellation / security nulling
- **Array Hardware Scaling & Impairments**:
  - Configurable planar element array size: $N = 16, 64, 256, 512, 1024$ ($N_x \times N_y$) demonstrating $N^2$ gain scaling and beam narrowing
  - Phase quantization: **Continuous (ideal)**, **3-bit (8 states)**, **2-bit (4 states)**, and **1-bit (2 states: $0, \pi$)** discrete phase shifters
  - Live **RIS Phase Profile ($\theta_n$)** strip and 3D/2D **Polar Radiation Patterns**
- **Realistic 3D Propagation & Fading**:
  - Carrier frequencies: **2.4 GHz (Sub-6 / Wi-Fi)**, **3.5 GHz (5G Mid-Band)**, and **28 GHz (mmWave 5G/6G)**
  - True **3D ray-box building blockage** (concrete, reinforced steel, glass, brick) allowing elevated UAVs to achieve 3D LOS over rooftops
  - **1st-order specular building wall reflections** + **Rayleigh/Rician small-scale fading** with velocity-dependent **Doppler** shifts
  - **Tree foliage attenuation** (stronger at 28 GHz mmWave and in wet/snowy weather)
  - Real-time **RF Coverage Heatmap** (with adjustable opacity), animated 3D signal paths, and live hover signal-power probe

### 2. 3D Smart-City Scenarios, Custom Map Builder & Traffic Rules
- 4 built-in city scenarios (*Smart-City Downtown*, *Highway Canyon*, *Central Park*, *Dense Midtown*), a **Random city** generator button, plus a **Blank map** mode.
- **Custom Map Builder (`Build` Tab in 3D & 2D)**: Start from empty `140 m × 92 m` map boundaries (or edit any preset city) by drawing **Roads** (`10 m` 2-lane street or `13 m` boulevard, with optional boundary-to-boundary span), constructing **Buildings** with selectable materials & heights (`10–40 m`), planting **Trees** (broadleaf deciduous, conifer pine, or auto-mix), or removing objects with **Erase**.
- **Automatic Intersections, Crosswalks & Traffic Lights**: Whenever two roads cross, the simulator automatically generates a **4-way intersection** with **4 zebra crosswalks**, **white stop bars**, **cantilevered 3D/2D traffic lights**, streetlamps, and connected right-hand lanes.
- **Right-Hand Traffic & 4-Way Signals**: Vehicles drive in opposing right-hand lanes, execute smooth intersection turns and dead-end U-turns, maintain safe car-following distance, brake at staggered Green → Yellow → All-Red → Red signals (with glowing brake lights), yield to pedestrians, and respond to **Switch traffic lights**.
- **Sidewalk-Only Pedestrian Mobility, Crosswalk Routing & Obstacle Avoidance**: Pedestrians walk **exclusively on concrete sidewalks** (never jaywalking across asphalt lanes) and cross streets **only via intersection zebra crosswalks** in coordination with traffic lights. Select any **Car** or **Pedestrian** to steer manually (`W A S D` / Arrow Keys or D-Pad), or `Alt + Click` to route automatically along sidewalks and crosswalks. Pedestrians physically detect **trees**, **lampposts**, and **buildings**, stopping on contact before turning along the sidewalk.

### 3. Multi-Node Deployment, Drones (UAVs), Car POV & Drone POV
- Use **Scene → Add to scene** to deploy extra **Transmitters**, **RIS panels**, **Drones**, **Cars**, and **Pedestrians** dynamically.
- Each **UAV** operates as either an **Aerial RIS-UAV** (downward-facing metasurface) or an **Aerial BS-UAV** (flying base station), supporting **Hover**, **Orbit Patrol**, **Auto-Follow Rx1**, and **Manual (`W A S D` + `Q`/`E` altitude `2–46 m`)** flight modes.
- **3D Obstacle Collision Halting**: Drones continuously test against 3D building volumes and tree trunks/canopies—on contact with a **building** or **tree**, the UAV immediately **halts** with visual collision warnings until steered clear or climbed above the obstacle.
- **First-Person Driver POV (`Car`)**: Sit inside any car with a clear windshield hood view, free-look camera drag, manual or autonomous driving, and a live V2X Connected-Vehicle HUD (speed in km/h, heading, braking state, Rx power, SNR, and throughput).
- **First-Person Drone POV (`Drone`)**: View from the drone's onboard gimbal with a live aerospace FPV HUD (tilting artificial horizon, compass heading, altitude, ground speed, wind speed, collision halt alert, and beam-jitter readout).

### 4. Weather & Aerodynamics Physics
- 5 weather presets (**Clear**, **Windy**, **Rain**, **Snow**, **Storm**) plus continuous **Wind speed (`0–22 m/s`)**, **Wind direction (`0°–360°`)**, and **Precipitation (`0–100%`)** sliders.
- **Drone Aerodynamics & RF Impact**: Models altitude wind-shear, turbulent gusts, precipitation drag, visible 3D UAV pitch/roll banking into the wind, frequency-dependent rain/snow atmospheric attenuation (severe at 28 GHz), wet foliage loss, wind-driven Doppler spread, and **UAV beam-pointing jitter loss**.
- **Wind-Rejecting Station Keeping**: An onboard flight controller cancels the wind load with extra rotor thrust. In **Hover Stationary** mode the drone stays locked in place even in storm-force wind (it only tilts into the wind). In **Orbit Patrol** the drone slows down in strong wind, most of all when flying into a headwind, but it is never carried downwind off its patrol circle. Pausing traffic also freezes drones in place. Only free manual `W A S D` flight is pushed by the wind.

### 5. Per-Value Live Charts, Scene Video Recording & Presentation Modes
- **Click-Any-Value Chart Inspector**: Click any displayed metric or control value to open a draggable live time-series chart with `10s / 20s / 40s` windows, **Current / Avg / Min / Max** readouts, dashed reference traces, hover crosshair inspection, pause/freeze, and one-click **PNG** download.
- **HD Scene Video Recording (`Record`)**: Click **Record** (in the top bar or camera dock) and then **Stop** to capture the live 3D WebGL scene (including `Car` POV, `Drone` POV, non-overlapping HUD labels, RF colorbar, and telemetry caption—or the `2D Map`) directly to a downloadable **WebM / MP4** video file.
- **Full-Screen & Expanded Scene (`F`)**: Press `F` (or click the top-bar **Full screen** button) for native full-screen presentation mode, or click the **Expand scene** icon beside **Layers** to hide both sidebars for an edge-to-edge city viewport.

---

## Project Structure

```text
ris-city-studio/
├── index.html          # Tabbed Studio workspace (Radio, Scene, Build), viewport overlays, telemetry & help dialog
├── style.css           # Responsive dark RF-studio theme, floating glass toolbars & mobile workspace layout
├── assets/
│   ├── simris-banner.svg  # Vector SimRIS hero wordmark banner
│   └── simris-preview.jpg # Widescreen daylight 3D SimRIS simulation preview
└── src/
    ├── main.js         # App state, 2D/3D custom map builder tools, per-value chart registry, HD video recorder & bindings
    ├── studio.js       # Crisp vector SVG icon system, tabbed panels, Layers popover, zoom hooks & mobile navigation
    ├── physics.js      # TX beamforming, 3D building/foliage blockage, multipath fading, multi-RIS optimization & heatmap
    ├── scenarios.js    # Preset urban scenarios, blank map builder, custom road helpers & random city generator
    ├── traffic.js      # Dynamic intersection graph, 4-way traffic lights, right-hand lanes & sidewalk/crosswalk routing
    ├── weather.js      # Wind turbulence, 3D UAV aerodynamics, building/tree collision halting & rain/snow RF attenuation
    ├── renderer3d.js   # Daylight & shadow-mapped WebGL 3D city engine, architectural facades, Car POV & Drone FPV HUDs
    ├── renderer2d.js   # Synchronized 2D top-down urban map, adjustable-opacity heatmap & non-overlapping node pills
    └── charts.js       # Phase profile strip, auto-scaling received-power waveform, throughput bars & per-value live charts
```

---

## How to Run the Simulation

The simulator uses native browser ES modules with **zero external dependencies, package installs, or build steps**.

### Option 1: Launch Live in Your Browser (GitHub Pages)
Open the hosted simulation directly:
👉 **https://tanonymuser.github.io/ris-city-studio/?v=simris**

### Option 2: Clone & Run Locally
```bash
git clone https://github.com/TAnonymUser/ris-city-studio.git
cd ris-city-studio
python3 -m http.server 8000
```
Then open **[http://127.0.0.1:8000/](http://127.0.0.1:8000/)** in Chrome, Safari, Firefox, or Edge. *(If you exported the single-file standalone HTML bundle, you can also open that `.html` file directly in any modern browser.)*

---

## Keyboard and Pointer Controls

| Action | Control |
| :--- | :--- |
| **Orbit the 3D city / look around in Car or Drone POV** | Drag |
| **Pan the city camera** | `Shift + Drag` or Right-drag |
| **Zoom in / out / reset view** | Scroll wheel or `+` / `−` / `Reset` buttons |
| **Select or reposition a node / receiver** | Click its 3D label or icon • Drag object on the map |
| **Drive, walk, or fly selected receiver / drone** | `W A S D` or Arrow keys (or Scene D-Pad) |
| **Drone altitude (descend / climb `2–46 m`)** | `Q` / `E` |
| **Set autonomous street or sidewalk destination** | `Alt + Click` on a road or sidewalk |
| **Inspect live time-series chart for any metric** | Click any displayed value |
| **Toggle native full-screen mode** | `F` (or top-bar Full screen button) |
| **Finish map-builder tool / close chart or expanded scene** | `Esc` (or click `Done`) |
