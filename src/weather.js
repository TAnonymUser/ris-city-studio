import { WORLD_W, WORLD_H } from './scenarios.js?v=7';

export const WEATHER_PRESETS = {
  clear: {
    label: 'Clear',
    icon: '☀',
    windSpeed: 2.0,
    windAngleDeg: 45,
    precip: 0.0,
    type: 'clear',
    skyRgb: [0.020, 0.035, 0.071],
    fogRgb: [0.020, 0.035, 0.071],
    fogStrength: 0.70,
    ambientMult: 1.0
  },
  windy: {
    label: 'Windy',
    icon: '💨',
    windSpeed: 15.0,
    windAngleDeg: 35,
    precip: 0.0,
    type: 'windy',
    skyRgb: [0.028, 0.048, 0.088],
    fogRgb: [0.032, 0.055, 0.098],
    fogStrength: 0.78,
    ambientMult: 0.96
  },
  rain: {
    label: 'Rain',
    icon: '🌧',
    windSpeed: 9.0,
    windAngleDeg: 65,
    precip: 0.65,
    type: 'rain',
    skyRgb: [0.024, 0.038, 0.068],
    fogRgb: [0.035, 0.052, 0.085],
    fogStrength: 0.92,
    ambientMult: 0.82
  },
  snow: {
    label: 'Snow',
    icon: '❄',
    windSpeed: 10.5,
    windAngleDeg: 115,
    precip: 0.70,
    type: 'snow',
    skyRgb: [0.055, 0.078, 0.125],
    fogRgb: [0.085, 0.115, 0.175],
    fogStrength: 1.05,
    ambientMult: 1.08
  },
  storm: {
    label: 'Storm',
    icon: '⛈',
    windSpeed: 19.5,
    windAngleDeg: 50,
    precip: 1.0,
    type: 'storm',
    skyRgb: [0.015, 0.022, 0.045],
    fogRgb: [0.024, 0.034, 0.062],
    fogStrength: 1.15,
    ambientMult: 0.70
  }
};

export function createWeatherState() {
  return {
    preset: 'clear',
    type: 'clear',
    windSpeed: 2.0,       // m/s at 10m reference altitude
    windAngleDeg: 45,     // direction wind blows TOWARD (degrees in world XY)
    precip: 0.0,          // 0..1 intensity
    lightningFlash: 0.0   // 0..1 instantaneous storm lightning flash
  };
}

export function applyWeatherPreset(weather, key) {
  const p = WEATHER_PRESETS[key] || WEATHER_PRESETS.clear;
  weather.preset = key;
  weather.type = p.type;
  weather.windSpeed = p.windSpeed;
  weather.windAngleDeg = p.windAngleDeg;
  weather.precip = p.precip;
}

/**
 * Compute local 3D turbulent wind vector (wx, wy, wz) at position (x, y, z) and time t.
 * Includes atmospheric boundary-layer altitude shear (wind is stronger higher up above rooftops).
 */
export function getLocalWind3D(x, y, z, timeSec, weather) {
  const baseSpeed = weather.windSpeed || 0;
  if (baseSpeed < 0.05) return { wx: 0, wy: 0, wz: 0, gustMag: 0 };

  const rad = ((weather.windAngleDeg || 0) * Math.PI) / 180;
  // Wind shear profile: stronger at UAV altitudes (25-45m) than street level
  const altFactor = Math.pow(Math.max(0.4, z / 12.0), 0.24);
  const steady = baseSpeed * altFactor;

  // Multi-frequency turbulent gusts & urban building-wake eddies
  const g1 = Math.sin(timeSec * 1.45 + x * 0.06 + y * 0.04);
  const g2 = Math.cos(timeSec * 2.75 - x * 0.09 + z * 0.12);
  const g3 = Math.sin(timeSec * 4.1 + y * 0.11 - z * 0.08);

  const turbScale = baseSpeed * (weather.type === 'storm' ? 0.42 : 0.28);
  const alongGust = (g1 * 0.55 + g2 * 0.45) * turbScale;
  const crossGust = (g2 * 0.6 + g3 * 0.4) * turbScale * 0.72;
  const vertGust = (g3 * 0.65 + g1 * 0.35) * turbScale * 0.42;

  const cosA = Math.cos(rad);
  const sinA = Math.sin(rad);
  const totalAlong = steady + alongGust;

  const wx = totalAlong * cosA - crossGust * sinA;
  const wy = totalAlong * sinA + crossGust * cosA;
  const wz = vertGust;

  return { wx, wy, wz, gustMag: Math.hypot(wx, wy, wz) };
}

/**
 * Compute RF weather propagation impacts (ITU-R P.838-inspired rain/snow fade + scattering + wind Doppler).
 * Scales realistically with carrier frequency: mild at 2.4/3.5 GHz, severe at 28 GHz mmWave!
 */
export function getWeatherRfFactors(freqGhz, weather) {
  const isMmWave = freqGhz > 10;
  const isRain = weather.type === 'rain' || weather.type === 'storm';
  const isSnow = weather.type === 'snow';
  const precip = weather.precip || 0;
  const wind = weather.windSpeed || 0;

  // Specific attenuation in dB per 100 meters (calibrated so rain/snow effects are physically ordered & visible):
  // 28 GHz mmWave suffers dramatically stronger hydrometeor attenuation than sub-6 GHz.
  let attenPer100mDb = 0;
  if (isRain && precip > 0.01) {
    attenPer100mDb = isMmWave
      ? (6.5 + 11.5 * precip) * precip    // up to ~18 dB / 100m in extreme mmWave storm
      : (1.2 + 2.6 * precip) * precip;    // up to ~3.8 dB / 100m at 3.5 GHz
  } else if (isSnow && precip > 0.01) {
    // Wet snow causes noticeable absorption & heavy scattering
    attenPer100mDb = isMmWave
      ? (5.0 + 8.5 * precip) * precip     // up to ~13.5 dB / 100m at 28 GHz
      : (1.0 + 2.1 * precip) * precip;    // up to ~3.1 dB / 100m at 3.5 GHz
  }

  // Wet foliage & snow-laden canopy increases tree attenuation
  const foliageMult = 1.0 + precip * (isSnow ? 0.65 : isRain ? 0.50 : 0.0);

  // Hydrometeor scattering & wind-blown foliage increase small-scale fading & Doppler speed
  const fadingBoost = 1.0 + precip * (isSnow ? 0.45 : 0.35) + Math.min(0.35, wind * 0.018);
  const windDopplerAdd = wind * 0.09 + precip * (isSnow ? 0.45 : 0.75);

  return {
    attenPer100mDb,
    foliageMult,
    fadingBoost,
    windDopplerAdd
  };
}

/**
 * Compute extra beam-pointing misalignment loss (dB) on a UAV-mounted RIS or BS due to wind-induced tilt/wobble.
 * Narrower beams (more RIS elements Nx) are more sensitive to drone roll/pitch jitter!
 */
export function computeUavPointingLossDb(uav, nx, freqGhz) {
  if (!uav) return 0;
  const tilt = uav.tiltRad || 0;
  if (tilt < 0.01) return 0;
  // Sensitivity scales with horizontal array size Nx and carrier frequency
  const beamSensitivity = Math.sqrt(Math.max(4, nx) / 8) * (freqGhz > 10 ? 1.55 : 1.0);
  // Up to ~12 dB loss under extreme storm buffeting
  return Math.min(13.0, 26.0 * tilt * tilt * beamSensitivity);
}

export const UAV_COLLISION_RADIUS = 1.75; // meters (quadcopter rotor-tip radius)
export const UAV_HALF_HEIGHT = 0.85;      // meters (belly RIS panel to top rotors)

/**
 * Check if a UAV centered at (x, y, z) collides with any 3D building or 3D tree.
 * Returns { hit: true, kind: 'building'|'tree', label, topZ } or null if clear.
 */
export function checkUavCollision(x, y, z, world) {
  if (!world) return null;

  // 1. Buildings: [b.x .. b.x+b.w] x [b.y .. b.y+b.h] x [0 .. b.height]
  const buildings = world.buildings || [];
  for (let i = 0; i < buildings.length; i++) {
    const b = buildings[i];
    const bh = b.height || 20;
    if (z - UAV_HALF_HEIGHT < bh) {
      if (
        x >= b.x - UAV_COLLISION_RADIUS &&
        x <= b.x + b.w + UAV_COLLISION_RADIUS &&
        y >= b.y - UAV_COLLISION_RADIUS &&
        y <= b.y + b.h + UAV_COLLISION_RADIUS
      ) {
        return {
          hit: true,
          kind: 'building',
          label: b.label || 'Building',
          topZ: bh + UAV_HALF_HEIGHT + 0.05,
          cx: Math.max(b.x, Math.min(b.x + b.w, x)),
          cy: Math.max(b.y, Math.min(b.y + b.h, y))
        };
      }
    }
  }

  // 2. Trees: trunk + foliage canopy [0 .. tr.height]
  const trees = world.trees || [];
  for (let i = 0; i < trees.length; i++) {
    const tr = trees[i];
    const th = tr.height || 8;
    if (z - UAV_HALF_HEIGHT < th) {
      const rTree = (z + UAV_HALF_HEIGHT < th * 0.34)
        ? 0.55 + UAV_COLLISION_RADIUS
        : (tr.radius || 2.4) * 0.88 + UAV_COLLISION_RADIUS * 0.72;
      if (Math.hypot(x - tr.x, y - tr.y) <= rTree) {
        return {
          hit: true,
          kind: 'tree',
          label: 'Tree',
          topZ: th + UAV_HALF_HEIGHT + 0.05,
          cx: tr.x,
          cy: tr.y
        };
      }
    }
  }

  return null;
}

/**
 * Sweep segment (x0,y0,z0) -> (x1,y1,z1) and return last collision-free point + hit info if blocked.
 */
export function sweepUavMove(x0, y0, z0, x1, y1, z1, world) {
  const endHit = checkUavCollision(x1, y1, z1, world);
  if (!endHit) {
    // Also check midpoint to prevent high-speed corner tunneling
    const midHit = checkUavCollision(0.5 * (x0 + x1), 0.5 * (y0 + y1), 0.5 * (z0 + z1), world);
    if (!midHit) return { x: x1, y: y1, z: z1, hit: null };
  }

  // If start was clear, binary search for exact contact surface
  if (!checkUavCollision(x0, y0, z0, world)) {
    let lo = 0.0;
    let hi = 1.0;
    let lastHit = endHit;
    for (let iter = 0; iter < 10; iter++) {
      const mid = 0.5 * (lo + hi);
      const mx = x0 + (x1 - x0) * mid;
      const my = y0 + (y1 - y0) * mid;
      const mz = z0 + (z1 - z0) * mid;
      const h = checkUavCollision(mx, my, mz, world);
      if (h) {
        hi = mid;
        lastHit = h;
      } else {
        lo = mid;
      }
    }
    const safeT = Math.max(0, lo - 0.025);
    return {
      x: x0 + (x1 - x0) * safeT,
      y: y0 + (y1 - y0) * safeT,
      z: z0 + (z1 - z0) * safeT,
      hit: lastHit || { hit: true, kind: 'building', label: 'Obstacle', topZ: z0 }
    };
  }

  // Start was already overlapping (e.g. user planted tree on drone): allow only if end is clear
  if (!endHit) {
    return { x: x1, y: y1, z: z1, hit: null };
  }
  return { x: x0, y: y0, z: z0, hit: endHit };
}

/**
 * Step realistic 3D aerodynamic quadcopter physics for a single UAV:
 * - Wind load & turbulent gusts
 * - Onboard station-keeping controller with wind-rejection thrust: Hover holds position, Orbit Patrol
 *   slows against headwinds, neither drifts downwind (the airframe visibly tilts into the wind)
 * - Rain/snow aerodynamic drag slowing max cruise speed
 * - Vertical altitude bobbing in turbulence
 * - Hard 3D obstacle collision: hitting any building or tree brings the UAV to a complete halt!
 */
export function stepUavAerodynamics(uav, dt, world, params, weather, manualCmd) {
  if (uav.vx == null) {
    uav.vx = 0; uav.vy = 0; uav.vz = 0;
    uav.pitch = 0; uav.roll = 0; uav.tiltRad = 0;
    uav.targetZ = uav.z || 28;
  }

  // Sync desired altitude targetZ if user dragged altitude slider
  if (uav._altSliderDirty) {
    uav.targetZ = uav.z;
    uav._altSliderDirty = false;
  }

  const hasManualInput = Boolean(manualCmd && (manualCmd.fx !== 0 || manualCmd.fy !== 0 || manualCmd.dz !== 0));

  // If halted against a building or tree, hold completely stationary until steered away into clear air!
  if (uav.halted) {
    uav.vx = 0; uav.vy = 0; uav.vz = 0;
    uav.pitch *= 0.8; uav.roll *= 0.8;
    uav.tiltRad = Math.hypot(uav.pitch, uav.roll);

    if (!hasManualInput) {
      return false;
    }

    // Test if the manual command moves away from the obstacle into clear airspace
    const probeDist = 0.45;
    const testX = Math.max(4, Math.min(WORLD_W - 4, uav.x + manualCmd.fx * probeDist));
    const testY = Math.max(4, Math.min(WORLD_H - 4, uav.y + manualCmd.fy * probeDist));
    const testZ = Math.max(2, Math.min(48, uav.z + manualCmd.dz * probeDist));
    if (checkUavCollision(testX, testY, testZ, world)) {
      // Still pushing into the obstacle -> stay completely halted!
      return false;
    }
    // Path is clear -> release halt and give crisp initial escape velocity away from obstacle!
    uav.halted = false;
    uav.haltedObstacle = null;
    uav._justChangedHalt = true;
    if (manualCmd.fx === 0 && manualCmd.fy === 0 && uav.haltNormal) {
      const nx = Math.max(4, Math.min(WORLD_W - 4, uav.x + uav.haltNormal.x * 0.45));
      const ny = Math.max(4, Math.min(WORLD_H - 4, uav.y + uav.haltNormal.y * 0.45));
      if (!checkUavCollision(nx, ny, testZ, world)) {
        uav.x = nx;
        uav.y = ny;
        uav.orbitCenter = { x: nx, y: ny };
      }
    }
    uav.vx = manualCmd.fx * 4.2;
    uav.vy = manualCmd.fy * 4.2;
    uav.vz = manualCmd.dz * 5.0;
  }

  const wind = getLocalWind3D(uav.x, uav.y, uav.z, params.animTime, weather);
  const precipDrag = 1.0 + (weather.precip || 0) * (weather.type === 'snow' ? 0.45 : 0.28);
  const dragCoeff = 0.42 * precipDrag;
  // Snow/rain downdraft adds subtle downward push
  const precipDown = -(weather.precip || 0) * (weather.type === 'snow' ? 1.8 : 2.6);

  // Desired target point based on flight mode or manual input
  let axCmd = 0, ayCmd = 0, azCmd = 0;
  // Station-keeping flight controller: the onboard GNSS/IMU loop estimates the wind load and
  // cancels it with extra thrust, so autonomous modes hold position instead of drifting downwind.
  // Only free manual WASD flight is left exposed to the wind.
  let windRejection = true;

  if (hasManualInput) {
    const maxManualSpd = 15.5 / precipDrag;
    if (manualCmd.fx === 0 && manualCmd.fy === 0) {
      // Pure vertical climb/descent (Q/E): hold XY position firmly against wind!
      const holdX = uav.orbitCenter ? uav.orbitCenter.x : uav.x;
      const holdY = uav.orbitCenter ? uav.orbitCenter.y : uav.y;
      axCmd = (holdX - uav.x) * 6.5 - uav.vx * 5.0;
      ayCmd = (holdY - uav.y) * 6.5 - uav.vy * 5.0;
    } else {
      const desVx = manualCmd.fx * maxManualSpd;
      const desVy = manualCmd.fy * maxManualSpd;
      axCmd = (desVx - uav.vx) * 4.2;
      ayCmd = (desVy - uav.vy) * 4.2;
      uav.orbitCenter = { x: uav.x, y: uav.y };
      uav.heading = Math.atan2(manualCmd.fy, manualCmd.fx);
      windRejection = false;
    }
    uav._pauseHold = null;
    uav.targetZ = Math.max(2, Math.min(46, uav.targetZ + manualCmd.dz * 12.5 * dt));
  } else if (params.trafficEnabled) {
    uav._pauseHold = null;
    let goalX = uav.orbitCenter ? uav.orbitCenter.x : uav.x;
    let goalY = uav.orbitCenter ? uav.orbitCenter.y : uav.y;
    let kp = 2.1;
    let kd = 2.4;

    if (uav.flightMode === 'orbit') {
      const c = uav.orbitCenter || { x: uav.x, y: uav.y };
      const r = uav.orbitRadius || 12;
      const phase = uav.orbitPhase || 0;
      // Headwind resistance: the patrol slows down in strong wind (most when flying straight into it),
      // but a tailwind never speeds it up, so the drone keeps its circuit instead of being carried off.
      const tanX = -Math.sin(phase) * r;
      const tanY = Math.cos(phase) * r * 0.72;
      const tanLen = Math.hypot(tanX, tanY) || 1;
      const windH = Math.hypot(wind.wx, wind.wy);
      const windStrength = Math.min(1, windH / 22);
      const headwind = windH > 0.05 ? Math.max(0, -(tanX * wind.wx + tanY * wind.wy) / (tanLen * windH)) : 0;
      const windResistance = Math.max(0.35, 1 - windStrength * (0.22 + 0.45 * headwind));
      uav.orbitResistance = windResistance;
      const orbitRate = (0.45 / precipDrag) * windResistance;
      uav.orbitPhase = phase + dt * orbitRate;
      goalX = Math.max(8, Math.min(WORLD_W - 8, c.x + Math.cos(uav.orbitPhase) * r));
      goalY = Math.max(8, Math.min(WORLD_H - 8, c.y + Math.sin(uav.orbitPhase) * r * 0.72));
    } else if (uav.flightMode === 'follow' && world.receivers[0]) {
      goalX = world.receivers[0].x;
      goalY = world.receivers[0].y;
    } else {
      // Hover Stationary: stiffer station-keeping loop locks the drone onto its hold point.
      kp = 3.2;
      kd = 3.0;
    }
    if (uav.flightMode !== 'orbit') uav.orbitResistance = 1;

    axCmd = (goalX - uav.x) * kp - uav.vx * kd;
    ayCmd = (goalY - uav.y) * kp - uav.vy * kd;

    if (Math.hypot(uav.vx, uav.vy) > 0.6) {
      uav.heading = Math.atan2(uav.vy, uav.vx);
    }
  } else {
    // Traffic paused: freeze the drone in place (position hold), never let the wind carry it away
    if (!uav._pauseHold) uav._pauseHold = { x: uav.x, y: uav.y };
    axCmd = (uav._pauseHold.x - uav.x) * 3.2 - uav.vx * 3.0;
    ayCmd = (uav._pauseHold.y - uav.y) * 3.2 - uav.vy * 3.0;
  }

  // Altitude PID controller
  azCmd = (uav.targetZ - uav.z) * 3.8 - uav.vz * 2.8;

  // Aerodynamic wind drag force pushing the UAV!
  const relWx = wind.wx - uav.vx;
  const relWy = wind.wy - uav.vy;
  const relWz = wind.wz - uav.vz;

  // Wind-rejection feed-forward thrust (cancels the wind + precipitation load in autonomous modes)
  const compX = windRejection ? -wind.wx * dragCoeff : 0;
  const compY = windRejection ? -wind.wy * dragCoeff : 0;
  const compZ = windRejection ? -(wind.wz * dragCoeff * 0.75 + precipDown) : 0;
  // Total rotor thrust the airframe must produce (drives the visible tilt into the wind)
  const thrustX = axCmd + compX;
  const thrustY = ayCmd + compY;

  const ax = thrustX + relWx * dragCoeff;
  const ay = thrustY + relWy * dragCoeff;
  const az = azCmd + compZ + relWz * dragCoeff * 0.75 + precipDown;

  // Clamp thrust acceleration for realism
  const clampA = (v, lim) => Math.max(-lim, Math.min(lim, v));
  uav.vx += clampA(ax, 22) * dt;
  uav.vy += clampA(ay, 22) * dt;
  uav.vz += clampA(az, 14) * dt;

  // Velocity caps
  const maxSpd = 20 / precipDrag;
  const hSpd = Math.hypot(uav.vx, uav.vy);
  if (hSpd > maxSpd) {
    uav.vx = (uav.vx / hSpd) * maxSpd;
    uav.vy = (uav.vy / hSpd) * maxSpd;
  }

  const nextX = Math.max(4, Math.min(WORLD_W - 4, uav.x + uav.vx * dt));
  const nextY = Math.max(4, Math.min(WORLD_H - 4, uav.y + uav.vy * dt));
  const nextZ = Math.max(2, Math.min(48, uav.z + uav.vz * dt));

  // Hard 3D Building & Tree Collision Check: stop immediately on impact!
  const swept = sweepUavMove(uav.x, uav.y, uav.z, nextX, nextY, nextZ, world);
  uav.x = swept.x;
  uav.y = swept.y;
  uav.z = swept.z;

  if (swept.hit) {
    uav.vx = 0;
    uav.vy = 0;
    uav.vz = 0;
    uav.pitch = 0;
    uav.roll = 0;
    uav.tiltRad = 0;
    uav.targetZ = uav.z;
    uav.orbitCenter = { x: uav.x, y: uav.y };
    if (swept.hit.cx != null && swept.hit.cy != null) {
      const dnx = uav.x - swept.hit.cx;
      const dny = uav.y - swept.hit.cy;
      const dnl = Math.hypot(dnx, dny) || 1;
      uav.haltNormal = { x: dnx / dnl, y: dny / dnl };
    }
    if (uav.flightMode === 'orbit' || uav.flightMode === 'follow') {
      uav.flightMode = 'hover';
    }
    uav.halted = true;
    uav.haltedObstacle = swept.hit.label;
    uav._justChangedHalt = true;
    return true;
  }

  // Realistic quadcopter attitude (pitch & roll tilt into thrust/wind + gust vibration!)
  const gustVibX = Math.sin(params.animTime * 9.5 + uav.x * 0.3) * weather.windSpeed * 0.008;
  const gustVibY = Math.cos(params.animTime * 11.2 + uav.y * 0.3) * weather.windSpeed * 0.008;
  const leanX = windRejection ? thrustX * 0.028 : (axCmd - relWx * 0.22) * 0.028;
  const leanY = windRejection ? thrustY * 0.028 : (ayCmd - relWy * 0.22) * 0.028;
  const desiredTiltX = Math.max(-0.42, Math.min(0.42, leanX + gustVibX));
  const desiredTiltY = Math.max(-0.42, Math.min(0.42, leanY + gustVibY));

  const attK = 1 - Math.exp(-dt * 10);
  uav.pitch += (desiredTiltX - uav.pitch) * attK;
  uav.roll += (desiredTiltY - uav.roll) * attK;
  uav.tiltRad = Math.hypot(uav.pitch, uav.roll);
  uav.windLoad = wind.gustMag;

  return Math.hypot(uav.vx, uav.vy, uav.vz) > 0.05 || uav.tiltRad > 0.015;
}

/**
 * Lightweight 3D particle system for Rain streaks, swirling Snowflakes, and Wind air-streamlines.
 */
export class WeatherParticles {
  constructor(count = 420) {
    this.count = count;
    this.items = Array.from({ length: count }, (_, i) => ({
      x: (Math.random() - 0.5) * (WORLD_W + 30),
      y: Math.random() * 54,
      z: (Math.random() - 0.5) * (WORLD_H + 30),
      phase: Math.random() * Math.PI * 2,
      speedScale: 0.75 + Math.random() * 0.55,
      id: i
    }));
  }

  step(dt, weather, animTime) {
    // Occasional dramatic lightning flicker during severe Storm
    if (weather.type === 'storm') {
      weather.lightningFlash = Math.max(0, weather.lightningFlash - dt * 3.8);
      if (Math.random() < dt * 0.22) {
        weather.lightningFlash = 0.85 + Math.random() * 0.15;
      }
    } else {
      weather.lightningFlash = 0;
    }

    const rad = ((weather.windAngleDeg || 0) * Math.PI) / 180;
    const wx = Math.cos(rad) * (weather.windSpeed || 0);
    const wz = Math.sin(rad) * (weather.windSpeed || 0);

    const isRain = weather.type === 'rain' || weather.type === 'storm';
    const isSnow = weather.type === 'snow';
    const isWindy = weather.type === 'windy' || (weather.windSpeed >= 8 && !isRain && !isSnow);

    if (!isRain && !isSnow && !isWindy) return;

    const halfW = WORLD_W * 0.5 + 15;
    const halfH = WORLD_H * 0.5 + 15;

    for (let i = 0; i < this.count; i++) {
      const p = this.items[i];
      if (isRain) {
        p.x += wx * 0.9 * dt * p.speedScale;
        p.z += wz * 0.9 * dt * p.speedScale;
        p.y -= (34 + weather.precip * 18) * dt * p.speedScale;
      } else if (isSnow) {
        const swirl = Math.sin(animTime * 2.4 + p.phase) * 2.8;
        const swirlZ = Math.cos(animTime * 2.1 + p.phase * 1.3) * 2.8;
        p.x += (wx * 0.72 + swirl) * dt * p.speedScale;
        p.z += (wz * 0.72 + swirlZ) * dt * p.speedScale;
        p.y -= (4.8 + weather.precip * 3.4) * dt * p.speedScale;
      } else {
        // Horizontal wind streamlines
        p.x += wx * 1.65 * dt * p.speedScale;
        p.z += wz * 1.65 * dt * p.speedScale;
        p.y += Math.sin(animTime * 3.0 + p.phase) * 0.9 * dt;
      }

      if (p.y < 0.2) p.y = 48 + Math.random() * 8;
      if (p.y > 56) p.y = 4 + Math.random() * 20;
      if (p.x < -halfW) p.x += halfW * 2;
      if (p.x > halfW) p.x -= halfW * 2;
      if (p.z < -halfH) p.z += halfH * 2;
      if (p.z > halfH) p.z -= halfH * 2;
    }
  }
}
