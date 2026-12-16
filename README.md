# RIS City Studio — 3D Smart-City RIS & UAV Wireless Simulator

[![Launch Live 3D Demo](https://img.shields.io/badge/%E2%96%B6%20Launch%20Live%203D%20Demo-38BDF8?style=for-the-badge&logoColor=0B1120)](https://tanonymuser.github.io/ris-city-studio/)

**Live Simulation:** https://tanonymuser.github.io/ris-city-studio/

[![RIS City Studio 3D Simulation](assets/preview.jpg)](https://tanonymuser.github.io/ris-city-studio/)

**RIS City Studio** is an interactive, zero-dependency 3D WebGL & 2D wireless communications simulator demonstrating the capabilities of **Reconfigurable Intelligent Surfaces (RIS)** in realistic 6G smart-city environments.

It models multi-transmitter, multi-RIS, and aerial drone (**UAV**) links serving moving **cars** and **pedestrians** across urban street canyons with buildings, trees, traffic rules, traffic lights, and dynamic weather physics.

---

## Key Capabilities

### 1. Transmitter (TX) & Reconfigurable Intelligent Surface (RIS) RF Physics
- **TX Operating Modes**:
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
  - **Multi-User (Dual-Beam)** — Simultaneous multi-receiver boosting with **Auto Max-Min SNR Fairness** or manual priority split
  - **Sub-Array Split** — Spatial aperture partitioning across users
  - **Focus Rx1 / Null Rx2** — Physical-layer interference cancellation / security nulling
- **Hardware Scaling & Impairments**:
  - Configurable planar element array size: $N = 16, 64, 256, 512, 1024$ ($N_x \times N_y$) demonstrating $N^2$ gain scaling and beam narrowing
  - Phase quantization: **Continuous**, **3-bit**, **2-bit**, and **1-bit** discrete phase shifters
  - Live **Meta-Element Phase Profile ($\theta_n$)** strip and 3D/2D **Polar Array Radiation Pattern**
- **Realistic 3D Propagation & Fading**:
  - Carrier frequencies: **2.4 GHz (Sub-6)**, **3.5 GHz (5G Mid-Band)**, and **28 GHz (mmWave)**
  - True **3D ray-box building blockage** (concrete, reinforced steel, glass, brick) allowing elevated UAVs to achieve 3D LOS over rooftops
  - **1st-order specular building wall reflections** + **Rayleigh/Rician small-scale fading** with velocity-dependent **Doppler** shifts
  - **Tree foliage attenuation** (stronger at 28 GHz mmWave and in wet/snowy weather)
  - Real-time **RF Signal Coverage Heatmap**, animated volumetric 3D beams, and interactive hover RF probe

### 2. Realistic 3D Smart-City Map, Custom Map Builder & Traffic Rules
- 4 built-in city districts (*Smart-City Downtown*, *Highway Canyon + UAV*, *Central Park & Foliage*, *Dense Midtown 2-RIS*), a **Random City** generator, plus a **📐 Blank Map (Custom City Builder)** mode.
- **Custom Map Builder (3D & 2D)**: Start from empty `140m × 92m` map boundaries (or customize any city) by drawing **Roads (`🛣 Road`)**, constructing **Buildings (`🏢 Building`)** with selectable materials & heights (`10–40m`), planting **Trees (`🌳 Tree`)**, or erasing items (`🗑 Erase`).
- **Automatic Intersections, Crosswalks & Traffic Lights**: Whenever two user-drawn roads cross, the simulator automatically installs a **4-way intersection** complete with **4 zebra crosswalks**, **white stop bars**, **cantilevered 3D/2D traffic lights**, streetlamps, and connected right-hand vehicle lanes.
- **Right-Hand Traffic Rules**: Opposing lanes move in opposite directions, perform smooth curved turns at intersections (and U-turns at road ends), maintain safe car-following distance, and yield to pedestrians.
- **Working 4-Way Traffic Lights**: Staggered Green → Yellow → All-Red → Red signals at every intersection with glowing brake lights on stopping cars and an interactive **Switch Lights** button.
- **Sidewalk-Only Pedestrian Mobility, Crosswalk Routing & Obstacle Avoidance**: Pedestrians walk **exclusively on concrete sidewalks** (never jaywalking on asphalt lanes) and cross to the opposite side of a street **only via intersection zebra crosswalks** in coordination with the 4-way traffic signals. Select any **Car** or **Pedestrian** to drive/walk manually (`WASD` / Arrow Keys or D-Pad), or `Alt + Click` across a street to watch pedestrians automatically route along the sidewalk and cross via the nearest crosswalk. Walking pedestrians also physically detect **trees**, **lampposts**, and **buildings**—stopping on contact before reversing/turning along the sidewalk.

### 3. Multi-Node Deployment, Drones (UAVs), Car POV & Drone POV
- Dynamically deploy additional **Base Stations (`+ Tx`)**, **RIS Panels (`+ RIS`)**, **Drones (`+ UAV`)**, **Cars (`+ 🚗`)**, **Pedestrians (`+ 🚶`)**, **Trees (`+ 🌳`)**, and **Buildings (`+ 🏢`)**.
- Each **UAV** can operate as either an **Aerial RIS-UAV** (belly-mounted downward-facing metasurface) or an **Aerial BS-UAV** (flying base station), with **Hover**, **Orbit Patrol**, **Auto-Follow Rx1**, and **Manual (`WASD` + `Q`/`E` altitude `2–46m`)** modes.
- **3D Obstacle Collision Halting**: Drones physically check 3D building volumes and 3D tree trunks/canopies—if a UAV hits any **building** or **tree**, it immediately **comes to a complete halt** with visual warning indicators until steered clear or climbed above the obstacle.
- **First-Person Car POV (`🚗 Car POV`)**: Ride inside any car's driver seat with a clear windshield hood view, free-look head turning, manual steering (`W`/`S` drive/reverse, `A`/`D` steer) or autonomous right-hand traffic driving, and a live V2X Connected-Vehicle AR HUD (speed in km/h, heading, braking state, Rx power, SNR, and data rate).
- **First-Person Drone POV (`✈ Drone POV`)**: Mount the 3D camera directly on the drone's onboard gimbal with a live aerospace FPV HUD (tilting artificial horizon, compass heading, altitude, ground speed, wind speed, collision halt banner, and turbulence/beam-jitter alerts).

### 4. Weather & Aerodynamics Physics
- 5 weather presets (**Clear**, **Windy**, **Rain**, **Snow**, **Storm**) plus custom **Wind Speed (`0–22 m/s`)**, **Wind Direction (`0°–360°`)**, and **Precipitation Intensity (`0–100%`)** controls.
- **Drone Aerodynamics**: Altitude wind-shear, turbulent gusts, rain/snow drag, downwind hover drift, and visible 3D pitch & roll banking.
- **Wind-Induced RF Impact**: Frequency-dependent rain/snow atmospheric attenuation (severe at 28 GHz mmWave), wet foliage loss, wind-driven Doppler increase, and wind-induced **UAV beam-pointing jitter loss**.

### 5. Per-Value Interactive Live Charts, HD Scene Video Recording & Full-Screen Mode
- **Click-Any-Value Live Chart Inspector**: Every displayed telemetry metric and physics parameter across the dashboard features an inline chart option—clicking any value (or its chart icon) opens a draggable real-time oscilloscope chart pre-populated with rolling history, live **Current / Avg / Min / Max** statistics, dashed baseline reference curves, `10s / 20s / 40s` time windows, hover crosshairs, pause/freeze, and one-click **PNG** export.
- **HD Scene Video Recording (`⏺ Record Scene`)**: Record the live 3D WebGL simulation (including `🚗 Car POV`, `✈ Drone POV`, floating dBm tags, RF colorbar, and live telemetry caption—or the `2D Map`) directly to a downloadable **MP4 / WebM** video file with zero external plugins.
- **Full-Screen Studio & Edge-to-Edge Full-Scene Mode (`⛶ Full Screen` / `⛶ Full Scene` / `F`)**: Launch the entire dashboard in native full-screen mode (`⛶ Full Screen` in the top bar or press `F`), or expand the 3D/2D simulation viewport edge-to-edge across `100%` of the display (`⛶ Full Scene` in the viewport) for immersive presentations.

---

## Project Structure

```text
ris-city-studio/
├── index.html          # Main dashboard UI, Custom Map Builder, TX & RIS mode controls
├── style.css           # Dark RF-studio styling
├── assets/
│   └── preview.jpg     # Simulation preview banner
└── src/
    ├── main.js         # App state, 2D/3D map builder tools, per-value live charts, HD scene video recorder & controls
    ├── physics.js      # TX beamforming, 3D blockage, multipath fading, multi-RIS optimization & heatmap
    ├── scenarios.js    # Preset urban districts, blank map builder, custom road helpers & random city
    ├── traffic.js      # Dynamic intersection graph, 4-way traffic lights, right-hand lanes, sidewalk/crosswalk pedestrian routing & obstacle avoidance
    ├── weather.js      # Wind turbulence, 3D UAV aerodynamics, building/tree collision halting & RF rain/snow fade
    ├── renderer3d.js   # Zero-dependency WebGL 3D renderer, Car Driver POV HUD & Drone FPV HUD
    ├── renderer2d.js   # Synchronized 2D top-down urban map & custom city editor
    └── charts.js       # Phase profile strip, live fading waveform, throughput bars & per-value interactive time-series charts
```

---

## How to Run the Simulation

Because the simulator uses native browser ES modules with **zero build tools or external dependencies**, you can either launch it directly online or serve the folder locally.

### Option 1: Launch Live in Your Browser (GitHub Pages)
Open the live hosted simulation directly:
👉 **https://tanonymuser.github.io/ris-city-studio/**

### Option 2: Run Locally from GitHub (Clone & Serve)
```bash
git clone https://github.com/TAnonymUser/ris-city-studio.git
cd ris-city-studio
python3 -m http.server 8000
```
Then open **http://127.0.0.1:8000/** in Chrome, Safari, Firefox, or Edge.

---

## Controls Quick Reference

| Action | 3D View | Car POV (`🚗 Car POV`) | Drone POV (`✈ Drone POV`) | 2D Map |
| :--- | :--- | :--- | :--- | :--- |
| **Camera / Look** | Left-drag orbit • Shift/Right-drag pan • Scroll zoom | Drag to look around cabin • Scroll to zoom | Drag to pan/tilt gimbal • Scroll to zoom lens | — |
| **Custom Map Builder** | `📐 Blank Map` • Drag `🛣 Road` & `🏢 Building` • Click `🌳 Tree` • Click `🗑 Erase` | — | — | `📐 Blank Map` • Drag `🛣 Road` & `🏢 Building` • Click `🌳 Tree` • `🗑 Erase` / Right-click |
| **Move Selected Car / Person** | `W A S D` / Arrows • D-Pad • Drag • `Alt+Click` target | `W`/`S` drive/reverse • `A`/`D` steer (or Auto-Drive) | `W A S D` / Arrows (when selected) | `W A S D` / Arrows • Drag • `Alt+Click` target |
| **Fly Selected UAV** | `W A S D` / Arrows • `Q`/`E` altitude (`2–46m`) • Drag | — | `W A S D` (camera-aligned) • `Q`/`E` altitude | `W A S D` / Arrows • Drag |
| **Inspect Value Charts** | Click any value or inline chart icon (`📈`) in either sidebar • Drag popup • `10s/20s/40s` • `📸` PNG | Same | Same | Same |
| **Record Scene Video** | `⏺ Record Scene` (top bar) or `⏺ Rec` (camera bar) • Auto-downloads MP4/WebM | Records Driver POV + V2X HUD | Records Drone FPV + Aerospace HUD | `⏺ Record Scene` (top bar) |
| **Full-Screen Mode** | `⛶ Full Screen` (top bar / `F` key) or `⛶ Full Scene` (edge-to-edge 3D/2D) • `Esc` to exit | Edge-to-edge Driver POV | Edge-to-edge Drone FPV | `⛶ Full Screen` / `⛶ Full Scene` |
