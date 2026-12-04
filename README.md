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
- **Interactive Receiver Control & Pedestrian Obstacle Avoidance**: Select any **Car** or **Pedestrian** to drive/walk manually (`WASD` / Arrow Keys or D-Pad), set click-to-move destinations (`Alt + Click`), or adjust speed. Walking pedestrians physically detect **trees**, **lampposts**, and **buildings**—stopping on contact before turning onto a clear path.

### 3. Multi-Node Deployment, Drones (UAVs), Car POV & Drone POV
- Dynamically deploy additional **Base Stations (`+ Tx`)**, **RIS Panels (`+ RIS`)**, **Drones (`+ UAV`)**, **Cars (`+ 🚗`)**, **Pedestrians (`+ 🚶`)**, **Trees (`+ 🌳`)**, and **Buildings (`+ 🏢`)**.
- Each **UAV** can operate as either an **Aerial RIS-UAV** (belly-mounted downward-facing metasurface) or an **Aerial BS-UAV** (flying base station), with **Hover**, **Orbit Patrol**, **Auto-Follow Rx1**, and **Manual (`WASD` + `Q`/`E` altitude `2–46m`)** modes.
- **3D Obstacle Collision Halting**: Drones physically check 3D building volumes and 3D tree trunks/canopies—if a UAV hits any **building** or **tree**, it immediately **comes to a complete halt** with visual warning indicators until steered clear or climbed above the obstacle.
- **First-Person Car POV (`🚗 Car POV`)**: Ride inside any car's driver seat with a clear windshield hood view, free-look head turning, manual steering (`W`/`S` drive/reverse, `A`/`D` steer) or autonomous right-hand traffic driving, and a live V2X Connected-Vehicle AR HUD (speed in km/h, heading, braking state, Rx power, SNR, and data rate).
- **First-Person Drone POV (`✈ Drone POV`)**: Mount the 3D camera directly on the drone's onboard gimbal with a live aerospace FPV HUD (tilting artificial horizon, compass heading, altitude, ground speed, wind speed, collision halt banner, and turbulence/beam-jitter alerts).

### 4. Weather & Aerodynamics Physics
- 5 weather presets (**Clear**, **Windy**, **Rain**, **Snow**, **Storm**) plus custom **Wind Speed (`0–22 m/s`)**, **Wind Direction (`0°–360°`)**, and **Precipitation Intensity (`0–100%`)** controls.
- **Drone Aerodynamics**: Altitude wind-shear, turbulent gusts, rain/snow drag, downwind hover drift, and visible 3D pitch & roll banking.
- **RF Weather Impact**: Frequency-dependent rain/snow atmospheric attenuation (severe at 28 GHz mmWave), wet foliage loss, wind-driven Doppler increase, and wind-induced **UAV beam-pointing jitter loss**.

---

## Project Structure

```text
ris-city-studio/
├── index.html          # Main dashboard UI & viewport layout
├── style.css           # Dark RF-studio styling
└── src/
    ├── main.js         # App state, animation loop, keyboard/mouse controls
    ├── physics.js      # 3D blockage, multipath fading, multi-RIS optimization & heatmap
    ├── scenarios.js    # Urban districts, road layouts, parks, trees & random city generator
    ├── traffic.js      # Right-hand lane graph, smooth intersection turns & 4-way traffic lights
    ├── weather.js      # Wind turbulence, UAV aerodynamics, weather particles & RF rain/snow fade
    ├── renderer3d.js   # Zero-dependency WebGL 3D renderer & FPV Drone POV HUD
    ├── renderer2d.js   # Synchronized 2D top-down urban map & editor
    └── charts.js       # Phase profile strip, live fading waveform & throughput bar charts
```

---

## How to Run the Simulation

Because the app uses native browser ES modules with **zero build tools or external dependencies**, you just serve the folder with any lightweight static HTTP server.

### Option 1: Run Locally from GitHub (Clone & Serve)
```bash
git clone https://github.com/TAnonymUser/ris-city-studio.git
cd ris-city-studio
python3 -m http.server 8000
```
Then open **http://127.0.0.1:8000/** in Chrome, Safari, Firefox, or Edge.

### Option 2: Run Live Online (While Keeping This Repo Private)
- **Netlify / Vercel / Cloudflare Pages (Free with Private Repos)**:
  1. Sign in to [Netlify](https://app.netlify.com/), [Vercel](https://vercel.com/), or [Cloudflare Pages](https://pages.cloudflare.com/) with your GitHub account.
  2. Click **Add new project / Import from GitHub** and select your private `ris-city-studio` repo.
  3. Leave **Build command** blank and set **Publish directory** to `.` (root), then click **Deploy**.
  4. Your GitHub source repo remains **Private**, while you get a live `https://...` URL you can open from any browser or link in PowerPoint.
- **GitHub Pages** *(requires GitHub Pro/Team for private repos, or a public repo on Free tier)*:
  1. Go to **Settings → Pages** in your GitHub repository.
  2. Under **Build and deployment → Source**, select **Deploy from a branch**.
  3. Choose branch **`main`** and folder **`/ (root)`**, then click **Save**.
  4. Wait ~1 minute and open `https://tanonymuser.github.io/ris-city-studio/`.

---

## Controls Quick Reference

| Action | 3D View | Car POV (`🚗 Car POV`) | Drone POV (`✈ Drone POV`) | 2D Map |
| :--- | :--- | :--- | :--- | :--- |
| **Camera / Look** | Left-drag orbit • Shift/Right-drag pan • Scroll zoom | Drag to look around cabin • Scroll to zoom | Drag to pan/tilt gimbal • Scroll to zoom lens | — |
| **Move Selected Car / Person** | `W A S D` / Arrows • D-Pad • Drag • `Alt+Click` target | `W`/`S` drive/reverse • `A`/`D` steer (or Auto-Drive) | `W A S D` / Arrows (when selected) | `W A S D` / Arrows • Drag • `Alt+Click` target |
| **Fly Selected UAV** | `W A S D` / Arrows • `Q`/`E` altitude • Drag | — | `W A S D` (camera-aligned) • `Q`/`E` altitude | `W A S D` / Arrows • Drag |
| **Edit City** | Click `+ 🌳` to plant trees | — | — | Drag buildings • `+ 🏢` draw • Right-click delete |
