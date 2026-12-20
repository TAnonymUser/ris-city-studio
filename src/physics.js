import { WORLD_W, WORLD_H } from './scenarios.js?v=7';
import { getWeatherRfFactors, computeUavPointingLossDb } from './weather.js?v=10';

const C_LIGHT = 3e8;
const GT_LIN = Math.pow(10, 10 / 10); // 10 dBi gNB antenna gain
const GR_LIN = Math.pow(10, 2 / 10);  // 2 dBi UE (Car/Person) gain
const BANDWIDTH_HZ = 20e6;            // 20 MHz
const NOISE_FIGURE_DB = 7;
export const NOISE_FLOOR_DBM = -174 + 10 * Math.log10(BANDWIDTH_HZ) + NOISE_FIGURE_DB; // ~ -94 dBm

export const ELEMENT_PRESETS = [
  { n: 16,   nx: 4,  ny: 4,  label: '16 (4×4)' },
  { n: 64,   nx: 8,  ny: 8,  label: '64 (8×8)' },
  { n: 256,  nx: 16, ny: 16, label: '256 (16×16)' },
  { n: 512,  nx: 32, ny: 16, label: '512 (32×16)' },
  { n: 1024, nx: 32, ny: 32, label: '1024 (32×32)' }
];

// Deterministic local scatterers for authentic Clarke/Jakes Rayleigh & Rician fading
const SCATTERERS = Array.from({ length: 12 }, (_, i) => {
  const angle = (i / 12) * Math.PI * 2 + 0.37 * Math.sin(i * 2.1);
  return {
    cosA: Math.cos(angle),
    sinA: Math.sin(angle),
    doppler: 0.7 + 1.9 * Math.abs(Math.sin(i * 1.7 + 0.4)),
    phase: (i * 2.399963) % (Math.PI * 2),
    weight: 0.75 + 0.5 * Math.cos(i * 1.3)
  };
});

const RANDOM_PHASES = Array.from({ length: 64 }, (_, i) => {
  const x = Math.sin(i * 12.9898 + 78.233) * 43758.5453;
  return (x - Math.floor(x)) * Math.PI * 2;
});

const TX_UCA_M = 12;
const TX_UCA_KR = 2 * Math.PI * 0.92; // R = 0.92 * lambda circular phased array
const TX_LUT_LEN = 720;               // 0.5-degree azimuth resolution

/**
 * Evaluate O(1) linear TX directional antenna gain multiplier at world azimuth angle (radians).
 */
export function evalTxGainLin(txCfg, azRad) {
  if (!txCfg) return 1.0;
  if (txCfg.isOff) return 0.0;
  if (txCfg.isOmni) return 1.0;
  let norm = azRad / (2 * Math.PI);
  norm -= Math.floor(norm);
  const idx = Math.min(TX_LUT_LEN - 1, Math.floor(norm * TX_LUT_LEN));
  return txCfg.gainLut[idx];
}

/**
 * Build per-transmitter directional beamforming / sector / omni lookup tables for params.txMode.
 * Modes: 'omni' | 'sector' | 'beam_ris' | 'beam_rx' | 'dual_beam' | 'tx_off'
 */
export function buildTxConfigs(world, params, selectedId, transmitters, rises) {
  const mode = params.txMode || 'omni';
  const configs = new Map();
  const receivers = world.receivers || [];
  const selRx = receivers.find((r) => r.id === selectedId) || receivers[0] || null;

  for (const tx of transmitters) {
    if (mode === 'tx_off') {
      configs.set(tx.id, { tx, mode, isOff: true, isOmni: false, gainLut: null, targetAngles: [] });
      continue;
    }
    if (mode === 'omni') {
      configs.set(tx.id, { tx, mode, isOff: false, isOmni: true, gainLut: null, targetAngles: [] });
      continue;
    }

    const lut = new Float32Array(TX_LUT_LEN);

    if (mode === 'sector') {
      // 3GPP 120-deg cellular sector antenna (+5.5 dB bore gain, 65-deg 3dB beamwidth, 22 dB F/B)
      const bore = tx.angle != null ? tx.angle : 0.73;
      const bw3dB = (65 * Math.PI) / 180;
      for (let i = 0; i < TX_LUT_LEN; i++) {
        const phi = (i / TX_LUT_LEN) * 2 * Math.PI;
        const dPhi = Math.atan2(Math.sin(phi - bore), Math.cos(phi - bore));
        const attDb = -Math.min(12 * ((dPhi / bw3dB) ** 2), 22);
        lut[i] = Math.pow(10, (5.5 + attDb) / 10);
      }
      configs.set(tx.id, { tx, mode, isOff: false, isOmni: false, gainLut: lut, targetAngles: [bore] });
      continue;
    }

    // Phased-Array Digital Beamforming ('beam_ris' | 'beam_rx' | 'dual_beam')
    let bestRis = null;
    let bestRisScore = -Infinity;
    for (const ris of rises) {
      const d = Math.max(2, Math.hypot(ris.x - tx.x, ris.y - tx.y, (ris.z || 14) - (tx.z || 18)));
      const blk = computePathBlockage3D(tx, ris, world.buildings, world.trees, params);
      const sc = -20 * Math.log10(d) - blk.lossDb;
      if (sc > bestRisScore) { bestRisScore = sc; bestRis = ris; }
    }

    const targetAngles = [];
    if (mode === 'beam_ris') {
      const tgt = bestRis || selRx;
      if (tgt) targetAngles.push(Math.atan2(tgt.y - tx.y, tgt.x - tx.x));
    } else if (mode === 'beam_rx') {
      const tgt = selRx || bestRis;
      if (tgt) targetAngles.push(Math.atan2(tgt.y - tx.y, tgt.x - tx.x));
    } else if (mode === 'dual_beam') {
      if (bestRis) targetAngles.push(Math.atan2(bestRis.y - tx.y, bestRis.x - tx.x));
      if (selRx) targetAngles.push(Math.atan2(selRx.y - tx.y, selRx.x - tx.x));
      else if (receivers[1]) targetAngles.push(Math.atan2(receivers[1].y - tx.y, receivers[1].x - tx.x));
    }

    if (targetAngles.length === 0) {
      targetAngles.push(tx.angle != null ? tx.angle : 0.73);
    }

    // Synthesize normalized M-element Uniform Circular Array (UCA) weights
    const wRe = new Float64Array(TX_UCA_M);
    const wIm = new Float64Array(TX_UCA_M);
    let wNormSq = 0;
    for (let m = 0; m < TX_UCA_M; m++) {
      const alphaM = (2 * Math.PI * m) / TX_UCA_M;
      let re = 0, im = 0;
      for (let t = 0; t < targetAngles.length; t++) {
        const ph = -TX_UCA_KR * Math.cos(targetAngles[t] - alphaM);
        re += Math.cos(ph);
        im += Math.sin(ph);
      }
      wRe[m] = re;
      wIm[m] = im;
      wNormSq += re * re + im * im;
    }
    const scaleW = Math.sqrt(TX_UCA_M / Math.max(1e-12, wNormSq));
    for (let m = 0; m < TX_UCA_M; m++) {
      wRe[m] *= scaleW;
      wIm[m] *= scaleW;
    }

    // Peak array directivity multiplier (+8.5 dB = 7.08x when coherent single beam; conserved power for dual beam)
    const peakGainLin = Math.pow(10, 8.5 / 10);
    const invM = 1 / TX_UCA_M;
    for (let i = 0; i < TX_LUT_LEN; i++) {
      const phi = (i / TX_LUT_LEN) * 2 * Math.PI;
      let sRe = 0, sIm = 0;
      for (let m = 0; m < TX_UCA_M; m++) {
        const alphaM = (2 * Math.PI * m) / TX_UCA_M;
        const propPh = TX_UCA_KR * Math.cos(phi - alphaM);
        const c = Math.cos(propPh), s = Math.sin(propPh);
        sRe += wRe[m] * c - wIm[m] * s;
        sIm += wRe[m] * s + wIm[m] * c;
      }
      const afSq = (sRe * sRe + sIm * sIm) * invM * invM; // in [0..1]
      lut[i] = Math.max(0.03, peakGainLin * afSq);
    }

    configs.set(tx.id, { tx, mode, isOff: false, isOmni: false, gainLut: lut, targetAngles });
  }

  return configs;
}

/**
 * Compute 360-deg polar radiation pattern samples for a Transmitter (for 2D & 3D visualization).
 */
export function computeTxPolarPattern(tx, txCfg, numSamples = 120) {
  if (!txCfg || txCfg.isOff) return null;
  const samples = [];
  let maxVal = 1e-9;
  for (let i = 0; i <= numSamples; i++) {
    const ang = (i / numSamples) * Math.PI * 2;
    const gLin = evalTxGainLin(txCfg, ang);
    const amp = Math.sqrt(gLin);
    if (amp > maxVal) maxVal = amp;
    samples.push({ worldAngle: ang, val: amp });
  }
  // Scale omni slightly compact (0.62) vs directional mainlobe (1.0) so directional gain jump is visually clear!
  const omniScale = txCfg.isOmni ? 0.60 : 1.0;
  for (let i = 0; i < samples.length; i++) {
    samples[i].norm = Math.pow(samples[i].val / maxVal, 0.85) * omniScale;
  }
  return samples;
}

/**
 * True 3D segment vs axis-aligned building box [b.x..b.x+b.w] x [b.y..b.y+b.h] x [0..b.height].
 * Enables elevated UAVs flying above rooftops to achieve genuine 3D LOS!
 */
export function segmentIntersectsBuilding3D(x1, y1, z1, x2, y2, z2, b) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const dz = z2 - z1;
  let t0 = 1e-4;
  let t1 = 1 - 1e-4;

  const bh = b.height || 20;
  const slabs = [
    [-dx, x1 - b.x],
    [dx,  b.x + b.w - x1],
    [-dy, y1 - b.y],
    [dy,  b.y + b.h - y1],
    [-dz, z1],
    [dz,  bh - z1]
  ];

  for (let i = 0; i < 6; i++) {
    const p = slabs[i][0];
    const q = slabs[i][1];
    if (Math.abs(p) < 1e-9) {
      if (q < 0) return false;
    } else {
      const r = q / p;
      if (p < 0) {
        if (r > t1) return false;
        if (r > t0) t0 = r;
      } else {
        if (r < t0) return false;
        if (r < t1) t1 = r;
      }
    }
  }
  return t0 <= t1;
}

/**
 * Check if 3D segment passes through a tree's foliage canopy cylinder (z in [1.8m, tree.height]).
 */
export function segmentIntersectsTree3D(x1, y1, z1, x2, y2, z2, tree) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const l2 = dx * dx + dy * dy;
  if (l2 < 1e-6) return false;
  let t = ((tree.x - x1) * dx + (tree.y - y1) * dy) / l2;
  if (t <= 0.01 || t >= 0.99) return false;
  const px = x1 + t * dx;
  const py = y1 + t * dy;
  const distSq = (px - tree.x) ** 2 + (py - tree.y) ** 2;
  if (distSq > tree.radius * tree.radius) return false;
  const pz = z1 + t * (z2 - z1);
  return pz >= 1.5 && pz <= tree.height;
}

/**
 * Compute total 3D shadowing loss along segment P1 -> P2 from buildings + tree foliage.
 */
export function computePathBlockage3D(p1, p2, buildings, trees, params) {
  let crossings = 0;
  let treeHits = 0;
  let lossDb = 0;
  const freqScale = params.freqGhz > 10 ? 1.45 : 1.0;
  const wf = getWeatherRfFactors(params.freqGhz, params.weather || {});

  const z1 = p1.z != null ? p1.z : 1.6;
  const z2 = p2.z != null ? p2.z : 1.6;

  for (let i = 0; i < buildings.length; i++) {
    const b = buildings[i];
    if (segmentIntersectsBuilding3D(p1.x, p1.y, z1, p2.x, p2.y, z2, b)) {
      crossings++;
      lossDb += b.lossDb * freqScale;
    }
  }

  if (params.foliageLoss && trees && trees.length > 0) {
    const foliagePerTree = (params.freqGhz > 10 ? 7.0 : 3.2) * wf.foliageMult;
    for (let i = 0; i < trees.length; i++) {
      if (segmentIntersectsTree3D(p1.x, p1.y, z1, p2.x, p2.y, z2, trees[i])) {
        treeHits++;
        lossDb += foliagePerTree;
      }
    }
  }

  // Atmospheric rain/snow path attenuation along segment length
  const segDist = Math.hypot(p2.x - p1.x, p2.y - p1.y, z2 - z1);
  const weatherLossDb = (segDist / 100.0) * wf.attenPer100mDb;

  const maxLoss = params.freqGhz > 10 ? 64 : 48;
  return {
    blocked: crossings > 0,
    foliageBlocked: treeHits > 0,
    crossings,
    treeHits,
    weatherLossDb,
    lossDb: Math.min(lossDb, maxLoss) + weatherLossDb
  };
}

/**
 * 1st-order unblocked specular reflections off building facades in 3D.
 */
export function findSpecularReflections3D(tx, rx, buildings) {
  const rays = [];
  const zTx = tx.z != null ? tx.z : 18;
  const zRx = rx.z != null ? rx.z : 1.6;

  for (let i = 0; i < buildings.length; i++) {
    const b = buildings[i];
    const walls = [
      { axis: 'y', c: b.y,       min: b.x, max: b.x + b.w, n: -1 },
      { axis: 'y', c: b.y + b.h, min: b.x, max: b.x + b.w, n:  1 },
      { axis: 'x', c: b.x,       min: b.y, max: b.y + b.h, n: -1 },
      { axis: 'x', c: b.x + b.w, min: b.y, max: b.y + b.h, n:  1 }
    ];

    for (let w = 0; w < 4; w++) {
      const wall = walls[w];
      let reflX, reflY;

      if (wall.axis === 'y') {
        const sideTx = (tx.y - wall.c) * wall.n;
        const sideRx = (rx.y - wall.c) * wall.n;
        if (sideTx <= 0.5 || sideRx <= 0.5) continue;
        const imgY = 2 * wall.c - tx.y;
        const t = (wall.c - imgY) / (rx.y - imgY);
        if (t <= 0 || t >= 1) continue;
        reflX = tx.x + t * (rx.x - tx.x);
        reflY = wall.c + wall.n * 0.06;
        if (reflX < wall.min + 0.2 || reflX > wall.max - 0.2) continue;
      } else {
        const sideTx = (tx.x - wall.c) * wall.n;
        const sideRx = (rx.x - wall.c) * wall.n;
        if (sideTx <= 0.5 || sideRx <= 0.5) continue;
        const imgX = 2 * wall.c - tx.x;
        const t = (wall.c - imgX) / (rx.x - imgX);
        if (t <= 0 || t >= 1) continue;
        reflX = wall.c + wall.n * 0.06;
        reflY = tx.y + t * (rx.y - tx.y);
        if (reflY < wall.min + 0.2 || reflY > wall.max - 0.2) continue;
      }

      const d1h = Math.hypot(reflX - tx.x, reflY - tx.y);
      const d2h = Math.hypot(rx.x - reflX, rx.y - reflY);
      const frac = d1h / Math.max(0.1, d1h + d2h);
      const reflZ = zTx + (zRx - zTx) * frac;

      // Reflection point must actually hit the building facade (below rooftop!)
      if (reflZ > b.height || reflZ < 0.5) continue;

      let occluded = false;
      for (let j = 0; j < buildings.length; j++) {
        const ob = buildings[j];
        if (
          segmentIntersectsBuilding3D(tx.x, tx.y, zTx, reflX, reflY, reflZ, ob) ||
          segmentIntersectsBuilding3D(reflX, reflY, reflZ, rx.x, rx.y, zRx, ob)
        ) {
          occluded = true;
          break;
        }
      }
      if (occluded) continue;

      const d1 = Math.hypot(reflX - tx.x, reflY - tx.y, reflZ - zTx);
      const d2 = Math.hypot(rx.x - reflX, rx.y - reflY, zRx - reflZ);
      rays.push({
        x: reflX,
        y: reflY,
        z: reflZ,
        dist: d1 + d2,
        refl: b.refl,
        buildingId: b.id,
        txId: tx.id
      });
    }
  }

  rays.sort((a, b) => a.dist - b.dist);
  return rays.slice(0, 6);
}

/**
 * Collect all active transmitters (ground BS + aerial BS-UAVs) and active RIS surfaces (ground RIS + aerial RIS-UAVs).
 */
export function getActiveNodes(world) {
  const transmitters = [
    ...world.transmitters.filter((t) => t.active !== false).map((t) => ({ ...t, isUav: false })),
    ...world.uavs.filter((u) => u.active !== false && u.role === 'bs').map((u) => ({ ...u, isUav: true }))
  ];
  const rises = [
    ...world.rises.filter((r) => r.active !== false).map((r) => ({ ...r, isAerial: false })),
    ...world.uavs.filter((u) => u.active !== false && u.role === 'ris').map((u) => ({ ...u, isAerial: true }))
  ];
  return { transmitters, rises };
}

function evalScatterFading(px, py, baseAmp, kWave, timeSec, dynamicFading, fadingIntensity, speedBoost = 1.0) {
  if (fadingIntensity <= 0.001) return { re: 0, im: 0 };
  const kSpatial = Math.min(kWave, 2.2);
  let re = 0;
  let im = 0;
  let norm = 0;

  for (let i = 0; i < SCATTERERS.length; i++) {
    const s = SCATTERERS[i];
    const phase =
      kSpatial * (px * s.cosA + py * s.sinA) +
      (dynamicFading ? s.doppler * timeSec * speedBoost : 0) +
      s.phase;
    re += s.weight * Math.cos(phase);
    im += s.weight * Math.sin(phase);
    norm += s.weight * s.weight;
  }

  const scale = (baseAmp * fadingIntensity) / Math.sqrt(norm);
  return { re: re * scale, im: im * scale };
}

/**
 * Evaluate direct + specular reflection + small-scale scatterer channel h_d from one Tx to Rx.
 */
export function evaluateDirectChannel(tx, rx, world, params, includeRays = false, txCfg = null) {
  const lambda = C_LIGHT / (params.freqGhz * 1e9);
  const kWave = (2 * Math.PI) / lambda;
  const wf = getWeatherRfFactors(params.freqGhz, params.weather || {});
  const z1 = tx.z != null ? tx.z : 18;
  const z2 = rx.z != null ? rx.z : 1.6;
  const dist = Math.max(2.0, Math.hypot(rx.x - tx.x, rx.y - tx.y, z2 - z1));

  const azDirect = Math.atan2(rx.y - tx.y, rx.x - tx.x);
  const txDirAmp = Math.sqrt(evalTxGainLin(txCfg, azDirect));
  const fsAmp = (lambda / (4 * Math.PI * dist)) * Math.sqrt(GT_LIN * GR_LIN) * txDirAmp;
  const blk = computePathBlockage3D(tx, rx, world.buildings, world.trees, params);
  const uavBsLossDb = tx.isUav ? computeUavPointingLossDb(tx, 8, params.freqGhz) * 0.45 : 0;
  const directAmp = fsAmp * Math.pow(10, -(blk.lossDb + uavBsLossDb) / 20);
  const directPhase = -kWave * dist;

  let hRe = directAmp * Math.cos(directPhase);
  let hIm = directAmp * Math.sin(directPhase);

  let reflRays = [];
  if ((includeRays || params.fadingIntensity > 0) && !(txCfg && txCfg.isOff)) {
    reflRays = findSpecularReflections3D(tx, rx, world.buildings);
    for (let i = 0; i < reflRays.length; i++) {
      const ray = reflRays[i];
      const azRefl = Math.atan2(ray.y - tx.y, ray.x - tx.x);
      const reflTxAmp = Math.sqrt(evalTxGainLin(txCfg, azRefl));
      const reflWeatherLoss = (ray.dist / 100.0) * wf.attenPer100mDb;
      const rAmp =
        ray.refl *
        reflTxAmp *
        (lambda / (4 * Math.PI * Math.max(2, ray.dist))) *
        Math.sqrt(GT_LIN * GR_LIN) *
        Math.pow(10, -reflWeatherLoss / 20) *
        (0.35 + 0.65 * params.fadingIntensity);
      const rPhase = -kWave * ray.dist + Math.PI;
      hRe += rAmp * Math.cos(rPhase);
      hIm += rAmp * Math.sin(rPhase);
    }
  }

  // Velocity-dependent + wind/precipitation Doppler speed factor
  const instSpeed = rx.currentSpeed != null ? rx.currentSpeed : (rx.speed || 0);
  const rxSpeed = params.trafficEnabled && rx.autoMove ? instSpeed : 0;
  const speedBoost = 1.0 + Math.min(2.6, rxSpeed * 0.14) + wf.windDopplerAdd;

  const clutterScale = blk.blocked ? 0.14 : 0.18;
  const scatterBaseAmp =
    fsAmp *
    clutterScale *
    wf.fadingBoost *
    Math.pow(10, -blk.weatherLossDb / 20) *
    (blk.blocked ? Math.pow(10, -Math.min(blk.lossDb, 26) / 20) * 2.2 : 1.0);
  const scat = evalScatterFading(
    rx.x,
    rx.y,
    scatterBaseAmp,
    kWave,
    params.timeSec,
    params.dynamicFading,
    params.fadingIntensity,
    speedBoost
  );

  hRe += scat.re;
  hIm += scat.im;

  return {
    re: hRe,
    im: hIm,
    mag: Math.hypot(hRe, hIm),
    blocked: blk.blocked,
    foliageBlocked: blk.foliageBlocked,
    lossDb: blk.lossDb,
    dist,
    reflRays
  };
}

/**
 * Compute per-column RIS cascaded channel vector from Tx -> RIS (ground or Aerial RIS-UAV) -> target.
 */
export function computeRisElementVector(tx, ris, target, world, params, txCfg = null) {
  if (txCfg && txCfg.isOff) {
    const preset = ELEMENT_PRESETS[params.elementPresetIdx];
    return { active: false, nx: preset.nx, ny: preset.ny, aCol: 0, phases: null, blocked: true, cosIn: 0, cosOut: 0 };
  }
  const preset = ELEMENT_PRESETS[params.elementPresetIdx];
  const { nx, ny } = preset;
  const lambda = C_LIGHT / (params.freqGhz * 1e9);
  const kWave = (2 * Math.PI) / lambda;
  const dElem = lambda / 2;

  const zTx = tx.z != null ? tx.z : 18;
  const zRis = ris.z != null ? ris.z : 14;
  const zTgt = target.z != null ? target.z : 1.6;

  const d1 = Math.max(2.0, Math.hypot(tx.x - ris.x, tx.y - ris.y, zTx - zRis));
  const d2 = Math.max(2.0, Math.hypot(target.x - ris.x, target.y - ris.y, zTgt - zRis));

  const uInX = (tx.x - ris.x) / d1;
  const uInY = (tx.y - ris.y) / d1;
  const uInZ = (zTx - zRis) / d1;

  const uOutX = (target.x - ris.x) / d2;
  const uOutY = (target.y - ris.y) / d2;
  const uOutZ = (zTgt - zRis) / d2;

  let cosIn, cosOut, sinIn, sinOut;

  if (ris.isAerial) {
    // Aerial RIS-UAV: belly-mounted downward-facing metasurface (normal = -Z, full 360° street coverage!)
    // Slight gimbal acceptance so horizontal/elevated BS waves can also illuminate the RIS-UAV cleanly
    cosIn = Math.max(0.28, Math.min(1.0, Math.abs(uInZ) + 0.35));
    cosOut = Math.max(0.0, -uOutZ * 0.92 + 0.18);
    if (zRis <= zTgt + 1.0 || cosOut <= 0.04) {
      return { active: false, nx, ny, aCol: 0, phases: null, blocked: true, cosIn, cosOut };
    }
    const tX = -Math.sin(ris.angle || 0);
    const tY = Math.cos(ris.angle || 0);
    sinIn = uInX * tX + uInY * tY;
    sinOut = uOutX * tX + uOutY * tY;
  } else {
    // Ground / Facade RIS: vertical metasurface with horizontal normal (cos(angle), sin(angle), 0)
    const nX = Math.cos(ris.angle);
    const nY = Math.sin(ris.angle);
    const tX = -nY;
    const tY = nX;
    cosIn = uInX * nX + uInY * nY;
    cosOut = uOutX * nX + uOutY * nY;
    if (cosIn <= 0.02 || cosOut <= 0.02) {
      return { active: false, nx, ny, aCol: 0, phases: null, blocked: true, cosIn, cosOut };
    }
    sinIn = uInX * tX + uInY * tY;
    sinOut = uOutX * tX + uOutY * tY;
  }

  const blk1 = computePathBlockage3D(tx, ris, world.buildings, world.trees, params);
  const blk2 = computePathBlockage3D(ris, target, world.buildings, world.trees, params);
  // Wind-induced drone attitude wobble causes beam-pointing jitter loss on Aerial RIS-UAVs!
  const uavJitterDb = ris.isAerial ? computeUavPointingLossDb(ris, nx, params.freqGhz) : 0;
  const totalLossDb = blk1.lossDb + blk2.lossDb + uavJitterDb;

  const beta = 0.92;
  // Aerial RIS-UAV uses slightly smaller physical payload aperture (0.75x) unless N is large
  const uavScale = ris.isAerial ? 0.88 : 1.0;
  const azToRis = Math.atan2(ris.y - tx.y, ris.x - tx.x);
  const txToRisAmp = Math.sqrt(evalTxGainLin(txCfg, azToRis));
  const aCol =
    txToRisAmp *
    uavScale *
    ny *
    beta *
    ((lambda * lambda * Math.sqrt(GT_LIN * GR_LIN * cosIn * cosOut)) / (16 * Math.PI * d1 * d2)) *
    Math.pow(10, -totalLossDb / 20);

  const basePhase = -kWave * (d1 + d2);
  const phaseSlope = kWave * dElem * (sinIn + sinOut);

  const phases = new Float64Array(nx);
  const center = (nx - 1) / 2;
  for (let m = 0; m < nx; m++) {
    phases[m] = basePhase + (m - center) * phaseSlope;
  }

  return {
    active: true,
    nx,
    ny,
    aCol,
    phases,
    sinIn,
    sinOut,
    cosIn,
    cosOut,
    d1,
    d2,
    txBlocked: blk1.blocked,
    rxBlocked: blk2.blocked,
    blocked: blk1.blocked || blk2.blocked,
    isAerial: Boolean(ris.isAerial)
  };
}

function quantizePhase(angle, bits) {
  let a = angle % (2 * Math.PI);
  if (a < 0) a += 2 * Math.PI;
  if (!bits || bits <= 0) return a;
  const levels = 1 << bits;
  const step = (2 * Math.PI) / levels;
  return (Math.round(a / step) % levels) * step;
}

export function evalRisFromVector(vec, theta) {
  if (!vec || !vec.active || !theta) return { re: 0, im: 0, mag: 0 };
  let re = 0;
  let im = 0;
  const { nx, aCol, phases } = vec;
  for (let m = 0; m < nx; m++) {
    const p = phases[m] + theta[m];
    re += Math.cos(p);
    im += Math.sin(p);
  }
  re *= aCol;
  im *= aCol;
  return { re, im, mag: Math.hypot(re, im) };
}

/**
 * Pick primary illuminating transmitter for a given RIS panel (strongest unblocked link).
 */
function pickPrimaryTxForRis(ris, transmitters, world, params, txConfigs = null) {
  if (transmitters.length === 0) return null;
  let best = transmitters[0];
  let bestScore = -Infinity;
  for (const tx of transmitters) {
    const d = Math.max(2, Math.hypot(tx.x - ris.x, tx.y - ris.y, (tx.z || 18) - (ris.z || 14)));
    const blk = computePathBlockage3D(tx, ris, world.buildings, world.trees, params);
    const txCfg = txConfigs ? txConfigs.get(tx.id) : null;
    const txGainDb = txCfg ? 10 * Math.log10(Math.max(1e-6, evalTxGainLin(txCfg, Math.atan2(ris.y - tx.y, ris.x - tx.x)))) : 0;
    const score = -20 * Math.log10(d) - blk.lossDb + txGainDb;
    if (score > bestScore) {
      bestScore = score;
      best = tx;
    }
  }
  return best;
}

/**
 * Optimize phases for EVERY active RIS (ground RIS + Aerial RIS-UAV).
 */
export function optimizeAllRises(world, params, selectedId, txConfigs = null) {
  const { transmitters, rises } = getActiveNodes(world);
  const tCfgs = txConfigs || buildTxConfigs(world, params, selectedId, transmitters, rises);
  const receivers = world.receivers;
  const preset = ELEMENT_PRESETS[params.elementPresetIdx];
  const nx = preset.nx;

  const risConfigs = new Map();
  let effectiveSplit = params.splitRatio;

  if (params.risMode === 'off' || params.txMode === 'tx_off' || transmitters.length === 0 || receivers.length === 0) {
    for (const ris of rises) {
      risConfigs.set(ris.id, { ris, primaryTx: transmitters[0] || null, theta: new Float64Array(nx) });
    }
    return { risConfigs, effectiveSplit };
  }

  for (const ris of rises) {
    const primaryTx = pickPrimaryTxForRis(ris, transmitters, world, params, tCfgs);
    const pTxCfg = primaryTx ? tCfgs.get(primaryTx.id) : null;
    const theta = new Float64Array(nx);

    if (params.risMode === 'specular') {
      theta.fill(0);
      risConfigs.set(ris.id, { ris, primaryTx, theta });
      continue;
    }

    if (params.risMode === 'random') {
      for (let m = 0; m < nx; m++) {
        theta[m] = quantizePhase(RANDOM_PHASES[m % RANDOM_PHASES.length], params.quantBits);
      }
      risConfigs.set(ris.id, { ris, primaryTx, theta });
      continue;
    }

    const hds = receivers.map((rx) => evaluateDirectChannel(primaryTx, rx, world, params, false, pTxCfg));
    const vecs = receivers.map((rx) => computeRisElementVector(primaryTx, ris, rx, world, params, pTxCfg));
    const phiDs = hds.map((h) => Math.atan2(h.im, h.re));

    // Focus single receiver (Rx1, Rx2, or Selected Rx)
    let focusIdx = -1;
    if (params.risMode === 'rx1') focusIdx = 0;
    else if (params.risMode === 'rx2') focusIdx = Math.min(1, receivers.length - 1);
    else if (params.risMode === 'focus_selected') {
      const idx = receivers.findIndex((r) => r.id === selectedId);
      focusIdx = idx >= 0 ? idx : 0;
    }

    if (focusIdx >= 0) {
      const vec = vecs[focusIdx];
      if (vec && vec.active) {
        for (let m = 0; m < nx; m++) {
          theta[m] = quantizePhase(phiDs[focusIdx] - vec.phases[m], params.quantBits);
        }
      }
      risConfigs.set(ris.id, { ris, primaryTx, theta });
      continue;
    }

    // Multi-User / Dual-Beam coherent superposition across all receivers
    if (params.risMode === 'dual') {
      const K = receivers.length;
      if (K === 1) {
        if (vecs[0].active) {
          for (let m = 0; m < nx; m++) theta[m] = quantizePhase(phiDs[0] - vecs[0].phases[m], params.quantBits);
        }
      } else if (K === 2) {
        const build2 = (w1, outArr) => {
          const s1 = Math.sqrt(Math.max(0, w1));
          const s2 = Math.sqrt(Math.max(0, 1 - w1));
          for (let m = 0; m < nx; m++) {
            let re = 0, im = 0;
            if (vecs[0].active) { const p = phiDs[0] - vecs[0].phases[m]; re += s1 * Math.cos(p); im += s1 * Math.sin(p); }
            if (vecs[1].active) { const p = phiDs[1] - vecs[1].phases[m]; re += s2 * Math.cos(p); im += s2 * Math.sin(p); }
            outArr[m] = quantizePhase(Math.atan2(im, re), params.quantBits);
          }
        };
        let w1 = params.splitRatio;
        if (params.autoMaxMinFair && vecs[0].active && vecs[1].active) {
          let lo = 0.02, hi = 0.98;
          const tmp = new Float64Array(nx);
          for (let it = 0; it < 12; it++) {
            const mid = 0.5 * (lo + hi);
            build2(mid, tmp);
            const r0 = evalRisFromVector(vecs[0], tmp);
            const r1 = evalRisFromVector(vecs[1], tmp);
            const p0 = (hds[0].re + r0.re) ** 2 + (hds[0].im + r0.im) ** 2;
            const p1 = (hds[1].re + r1.re) ** 2 + (hds[1].im + r1.im) ** 2;
            if (p0 < p1) lo = mid; else hi = mid;
          }
          w1 = 0.5 * (lo + hi);
          effectiveSplit = w1;
        }
        build2(w1, theta);
      } else {
        // K >= 3 receivers: inverse-channel-strength fair weighting
        const weights = receivers.map((_, i) => {
          if (!vecs[i].active) return 0;
          const baseStrength = hds[i].mag + vecs[i].aCol * nx * 0.35;
          return params.autoMaxMinFair ? 1 / (baseStrength + 1e-12) : 1;
        });
        const wSum = weights.reduce((a, b) => a + b, 0) || 1;
        for (let m = 0; m < nx; m++) {
          let re = 0, im = 0;
          for (let i = 0; i < K; i++) {
            if (!vecs[i].active) continue;
            const s = Math.sqrt(weights[i] / wSum);
            const p = phiDs[i] - vecs[i].phases[m];
            re += s * Math.cos(p);
            im += s * Math.sin(p);
          }
          theta[m] = quantizePhase(Math.atan2(im, re), params.quantBits);
        }
      }
      risConfigs.set(ris.id, { ris, primaryTx, theta });
      continue;
    }

    // Sub-Array Spatial Partitioning
    if (params.risMode === 'subarray') {
      const K = receivers.length;
      for (let m = 0; m < nx; m++) {
        let idx = 0;
        if (K === 2) {
          const splitIdx = Math.round(params.splitRatio * nx);
          idx = m < splitIdx ? 0 : 1;
        } else {
          idx = Math.min(K - 1, Math.floor((m / nx) * K));
        }
        if (vecs[idx] && vecs[idx].active) {
          theta[m] = quantizePhase(phiDs[idx] - vecs[idx].phases[m], params.quantBits);
        }
      }
      risConfigs.set(ris.id, { ris, primaryTx, theta });
      continue;
    }

    // Focus Rx1 while placing a deep destructive interference null at Rx2
    if (params.risMode === 'null_rx2') {
      const vec1 = vecs[0];
      const vec2 = vecs[1] || null;
      const vRe = new Float64Array(nx);
      const vIm = new Float64Array(nx);
      for (let m = 0; m < nx; m++) {
        const initP = vec1 && vec1.active ? phiDs[0] - vec1.phases[m] : 0;
        vRe[m] = Math.cos(initP);
        vIm[m] = Math.sin(initP);
      }

      if (vec2 && vec2.active) {
        const a2NormSq = nx * vec2.aCol * vec2.aCol + 1e-30;
        const a1Norm = Math.sqrt(nx) * (vec1 && vec1.active ? vec1.aCol : 1e-15) + 1e-30;
        for (let iter = 0; iter < 36; iter++) {
          let r2Re = hds[1].re;
          let r2Im = hds[1].im;
          for (let m = 0; m < nx; m++) {
            const c = Math.cos(vec2.phases[m]);
            const s = Math.sin(vec2.phases[m]);
            r2Re += vec2.aCol * (c * vRe[m] - s * vIm[m]);
            r2Im += vec2.aCol * (c * vIm[m] + s * vRe[m]);
          }
          const stepNull = 0.92;
          const stepBoost = iter < 24 ? 0.10 : 0.0;
          for (let m = 0; m < nx; m++) {
            const a2c = vec2.aCol * Math.cos(vec2.phases[m]);
            const a2s = vec2.aCol * Math.sin(vec2.phases[m]);
            const gRe = (r2Re * a2c + r2Im * a2s) / a2NormSq;
            const gIm = (r2Im * a2c - r2Re * a2s) / a2NormSq;

            let bRe = 0, bIm = 0;
            if (vec1 && vec1.active) {
              const p1 = phiDs[0] - vec1.phases[m];
              bRe = (stepBoost * Math.cos(p1) * vec1.aCol) / a1Norm;
              bIm = (stepBoost * Math.sin(p1) * vec1.aCol) / a1Norm;
            }
            const nr = vRe[m] - stepNull * gRe + bRe;
            const ni = vIm[m] - stepNull * gIm + bIm;
            const mag = Math.hypot(nr, ni) || 1;
            vRe[m] = nr / mag;
            vIm[m] = ni / mag;
          }
        }
      }

      for (let m = 0; m < nx; m++) {
        theta[m] = quantizePhase(Math.atan2(vIm[m], vRe[m]), params.quantBits);
      }
      risConfigs.set(ris.id, { ris, primaryTx, theta });
    }
  }

  return { risConfigs, effectiveSplit };
}

export function dbmFromWatts(pWatts) {
  if (pWatts <= 1e-22) return -150;
  return 10 * Math.log10(pWatts * 1000);
}

export function shannonMbps(rxPowerDbm) {
  if (rxPowerDbm <= -145) return 0;
  const snrDb = rxPowerDbm - NOISE_FLOOR_DBM;
  const snrLin = Math.pow(10, snrDb / 10);
  return (BANDWIDTH_HZ * Math.log2(1 + Math.max(0, snrLin))) / 1e6;
}

/**
 * Full multi-Tx, multi-RIS, multi-UAV, multi-receiver system evaluation.
 */
export function evaluateSystem(world, params, selectedId) {
  const { transmitters, rises } = getActiveNodes(world);
  const txConfigs = buildTxConfigs(world, params, selectedId, transmitters, rises);
  const { risConfigs, effectiveSplit } = optimizeAllRises(world, params, selectedId, txConfigs);
  const risOff = params.risMode === 'off';
  const txOff = params.txMode === 'tx_off';

  const rxResults = [];
  let sumRateMbps = 0;
  let baseSumRateMbps = 0;

  for (let rIdx = 0; rIdx < world.receivers.length; rIdx++) {
    const rx = world.receivers[rIdx];
    let totalWatts = 0;
    let directWatts = 0;
    let risOnlyWatts = 0;
    let anyUnblockedDirect = false;
    let anyUavBoost = false;
    let totalPaths = 0;

    const directLinks = [];
    const risLinks = [];

    if (!txOff) {
      for (const tx of transmitters) {
        const txCfg = txConfigs.get(tx.id);
        const txPowerW = Math.pow(10, ((params.txPowerDbm + (tx.powerOffsetDb || 0)) - 30) / 10);
        const direct = evaluateDirectChannel(tx, rx, world, params, true, txCfg);
        if (!direct.blocked) anyUnblockedDirect = true;
        totalPaths += 1 + direct.reflRays.length;
        directLinks.push({ tx, direct });

        let sumRe = direct.re;
        let sumIm = direct.im;
        let risSumRe = 0;
        let risSumIm = 0;

        if (!risOff) {
          for (const ris of rises) {
            const cfg = risConfigs.get(ris.id);
            const vec = computeRisElementVector(tx, ris, rx, world, params, txCfg);
            const rCh = evalRisFromVector(vec, cfg ? cfg.theta : null);
            sumRe += rCh.re;
            sumIm += rCh.im;
            risSumRe += rCh.re;
            risSumIm += rCh.im;

            if (vec.active) {
              if (!vec.blocked) totalPaths++;
              const risPathDbm = dbmFromWatts(txPowerW * rCh.mag * rCh.mag);
              if (ris.isAerial && risPathDbm > -86) anyUavBoost = true;
              // Record beam ray for primary Tx->RIS->Rx visualization
              if (cfg && cfg.primaryTx && cfg.primaryTx.id === tx.id) {
                risLinks.push({ tx, ris, vec, risPathDbm });
              }
            }
          }
        }

        directWatts += txPowerW * (direct.re * direct.re + direct.im * direct.im);
        risOnlyWatts += txPowerW * (risSumRe * risSumRe + risSumIm * risSumIm);
        totalWatts += txPowerW * (sumRe * sumRe + sumIm * sumIm);
      }
    }

    const directDbm = dbmFromWatts(directWatts);
    const risOnlyDbm = dbmFromWatts(risOnlyWatts);
    const totalDbm = dbmFromWatts(totalWatts);
    const snrDb = totalDbm - NOISE_FLOOR_DBM;
    const rateMbps = shannonMbps(totalDbm);
    const baseRateMbps = shannonMbps(directDbm);
    const gainDb = totalDbm - directDbm;

    let status = 'LOS';
    if (snrDb < 0) {
      status = gainDb < -5 && params.risMode === 'null_rx2' && rIdx === 1 ? 'NULLED' : 'OUTAGE';
    } else if (!risOff && risOnlyWatts > directWatts * 1.15) {
      status = anyUavBoost ? 'UAV-RIS LINK' : 'RIS-ASSISTED';
    } else if (!anyUnblockedDirect) {
      status = 'NLOS FADING';
    }

    sumRateMbps += rateMbps;
    baseSumRateMbps += baseRateMbps;

    rxResults.push({
      rx,
      directLinks,
      risLinks,
      directDbm,
      risOnlyDbm,
      totalDbm,
      snrDb,
      rateMbps,
      baseRateMbps,
      gainDb,
      status,
      numPaths: totalPaths
    });
  }

  const preset = ELEMENT_PRESETS[params.elementPresetIdx];
  const wf = getWeatherRfFactors(params.freqGhz, params.weather || {});
  let maxUavJitterDb = 0;
  for (const u of world.uavs) {
    const j = computeUavPointingLossDb(u, preset.nx, params.freqGhz);
    if (j > maxUavJitterDb) maxUavJitterDb = j;
  }

  return {
    transmitters,
    rises,
    txConfigs,
    risConfigs,
    effectiveSplit,
    rxResults,
    sumRateMbps,
    baseSumRateMbps,
    weatherInfo: {
      attenPer100mDb: wf.attenPer100mDb,
      maxUavJitterDb
    }
  };
}

/**
 * Compute polar radiation pattern for a specific RIS panel (for 2D/3D lobe visualization).
 */
export function computeRisPolarPattern(ris, primaryTx, params, theta, numSamples = 140) {
  if (params.risMode === 'off' || !primaryTx || !theta) return null;
  const preset = ELEMENT_PRESETS[params.elementPresetIdx];
  const { nx } = preset;
  const lambda = C_LIGHT / (params.freqGhz * 1e9);
  const kWave = (2 * Math.PI) / lambda;
  const dElem = lambda / 2;

  const nX = Math.cos(ris.angle || 0);
  const nY = Math.sin(ris.angle || 0);
  const tX = -nY;
  const tY = nX;

  const d1 = Math.max(2, Math.hypot(primaryTx.x - ris.x, primaryTx.y - ris.y, (primaryTx.z || 18) - (ris.z || 14)));
  const uInX = (primaryTx.x - ris.x) / d1;
  const uInY = (primaryTx.y - ris.y) / d1;
  const cosIn = ris.isAerial ? 0.8 : uInX * nX + uInY * nY;
  if (cosIn <= 0.02) return null;

  const sinIn = uInX * tX + uInY * tY;
  const center = (nx - 1) / 2;
  const samples = [];
  let maxVal = 1e-9;

  const span = ris.isAerial ? Math.PI * 2 : Math.PI;
  const startPsi = ris.isAerial ? -Math.PI : -Math.PI / 2;

  for (let i = 0; i <= numSamples; i++) {
    const psi = startPsi + (i / numSamples) * span;
    const cosOut = ris.isAerial ? 0.85 : Math.cos(psi);
    const sinOut = Math.sin(psi);
    const slope = kWave * dElem * (sinIn + sinOut);

    let re = 0, im = 0;
    for (let m = 0; m < nx; m++) {
      const p = (m - center) * slope + theta[m];
      re += Math.cos(p);
      im += Math.sin(p);
    }
    const val = Math.hypot(re, im) * Math.sqrt(Math.max(0, cosOut));
    if (val > maxVal) maxVal = val;
    samples.push({ worldAngle: (ris.angle || 0) + psi, val });
  }

  for (let i = 0; i < samples.length; i++) {
    samples[i].norm = Math.pow(samples[i].val / maxVal, 0.85);
  }
  return samples;
}

/**
 * Evaluate exact received power at any hover probe coordinate (px, py, z=1.6m).
 */
export function evaluatePointDbm(px, py, world, params, telemetry) {
  const pt = { x: px, y: py, z: 1.6 };
  const { transmitters, rises, txConfigs } = telemetry;
  const risOff = params.risMode === 'off';
  if (params.txMode === 'tx_off') {
    return { totalDbm: -150, directDbm: -150, gainDb: 0, blocked: true };
  }

  let totW = 0;
  let dirW = 0;
  let allBlocked = true;

  for (const tx of transmitters) {
    const txCfg = txConfigs ? txConfigs.get(tx.id) : null;
    const txW = Math.pow(10, ((params.txPowerDbm + (tx.powerOffsetDb || 0)) - 30) / 10);
    const direct = evaluateDirectChannel(tx, pt, world, params, false, txCfg);
    if (!direct.blocked) allBlocked = false;

    let re = direct.re;
    let im = direct.im;
    if (!risOff) {
      for (const ris of rises) {
        const cfg = telemetry.risConfigs.get(ris.id);
        const vec = computeRisElementVector(tx, ris, pt, world, params, txCfg);
        if (vec.active) {
          const rCh = evalRisFromVector(vec, cfg ? cfg.theta : null);
          re += rCh.re;
          im += rCh.im;
        }
      }
    }
    dirW += txW * (direct.re * direct.re + direct.im * direct.im);
    totW += txW * (re * re + im * im);
  }

  const totalDbm = dbmFromWatts(totW);
  const directDbm = dbmFromWatts(dirW);
  return { totalDbm, directDbm, gainDb: totalDbm - directDbm, blocked: allBlocked };
}

/**
 * Fast multi-Tx, multi-RIS, 3D-building + foliage-aware RF heatmap evaluator at street height z=1.6m.
 */
export function computeHeatmapGrid(world, params, telemetry, cols = 104, rows = 68) {
  const grid = new Float32Array(cols * rows);
  const { transmitters, rises, risConfigs } = telemetry;
  const buildings = world.buildings;
  const trees = params.foliageLoss ? world.trees : [];
  const numB = buildings.length;
  const numT = trees.length;

  const preset = ELEMENT_PRESETS[params.elementPresetIdx];
  const { nx, ny } = preset;
  const lambda = C_LIGHT / (params.freqGhz * 1e9);
  const kWave = (2 * Math.PI) / lambda;
  const dElem = lambda / 2;
  const kSpatial = Math.min(kWave, 2.2);
  const sqrtGtGr = Math.sqrt(GT_LIN * GR_LIN);
  const lamOver4Pi = lambda / (4 * Math.PI);
  const center = (nx - 1) / 2;
  const freqScale = params.freqGhz > 10 ? 1.45 : 1.0;
  const maxLoss = params.freqGhz > 10 ? 64 : 48;
  const wf = getWeatherRfFactors(params.freqGhz, params.weather || {});
  const foliagePerTree = (params.freqGhz > 10 ? 7.0 : 3.2) * wf.foliageMult;
  const attenPerMeter = wf.attenPer100mDb / 100.0;

  // Precompute scatterer temporal terms
  const scatPhaseT = new Float64Array(6);
  let scatNormSq = 0;
  for (let s = 0; s < 6; s++) {
    scatPhaseT[s] = (params.dynamicFading ? SCATTERERS[s].doppler * params.timeSec * (1 + wf.windDopplerAdd) : 0) + SCATTERERS[s].phase;
    scatNormSq += SCATTERERS[s].weight * SCATTERERS[s].weight;
  }
  const scatInvNorm = (params.fadingIntensity * wf.fadingBoost) / Math.sqrt(scatNormSq);

  // Precompute Tx-to-RIS constants for fast inner loop
  const risOff = params.risMode === 'off';
  const txOff = params.txMode === 'tx_off';
  const txConfigs = telemetry.txConfigs;
  const txPrep = txOff ? [] : transmitters.map((tx) => {
    const txCfg = txConfigs ? txConfigs.get(tx.id) : null;
    const txW = Math.pow(10, ((params.txPowerDbm + (tx.powerOffsetDb || 0)) - 30) / 10);
    const zTx = tx.z != null ? tx.z : 18;
    const txUavLoss = tx.isUav ? computeUavPointingLossDb(tx, 8, params.freqGhz) * 0.45 : 0;
    const risEntries = [];

    if (!risOff) {
      for (const ris of rises) {
        const cfg = risConfigs.get(ris.id);
        if (!cfg || !cfg.theta) continue;
        const zRis = ris.z != null ? ris.z : 14;
        const d1 = Math.max(2, Math.hypot(tx.x - ris.x, tx.y - ris.y, zTx - zRis));
        const uInX = (tx.x - ris.x) / d1;
        const uInY = (tx.y - ris.y) / d1;
        const uInZ = (zTx - zRis) / d1;
        const nX = Math.cos(ris.angle || 0);
        const nY = Math.sin(ris.angle || 0);
        const tX = -nY;
        const tY = nX;
        const cosIn = ris.isAerial ? Math.max(0.28, Math.min(1.0, Math.abs(uInZ) + 0.35)) : uInX * nX + uInY * nY;
        if (cosIn <= 0.02) continue;
        const sinIn = uInX * tX + uInY * tY;
        const blk1 = computePathBlockage3D(tx, ris, buildings, trees, params);
        const uavJitter = ris.isAerial ? computeUavPointingLossDb(ris, nx, params.freqGhz) : 0;
        const uavScale = ris.isAerial ? 0.88 : 1.0;
        const txToRisAmp = Math.sqrt(evalTxGainLin(txCfg, Math.atan2(ris.y - tx.y, ris.x - tx.x)));
        const risConst =
          txToRisAmp *
          uavScale *
          ny *
          0.92 *
          ((lambda * lambda * sqrtGtGr * Math.sqrt(cosIn)) / (16 * Math.PI * d1)) *
          Math.pow(10, -(blk1.lossDb + uavJitter) / 20);
        risEntries.push({
          ris,
          zRis,
          d1,
          nX,
          nY,
          tX,
          tY,
          sinIn,
          risConst,
          theta: cfg.theta
        });
      }
    }
    return { tx, txCfg, txW, zTx, txUavLoss, risEntries };
  });

  const cellW = WORLD_W / cols;
  const cellH = WORLD_H / rows;
  const pz = 1.6;

  for (let r = 0; r < rows; r++) {
    const py = (r + 0.5) * cellH;
    for (let c = 0; c < cols; c++) {
      const px = (c + 0.5) * cellW;

      let inside = false;
      for (let b = 0; b < numB; b++) {
        const bld = buildings[b];
        if (px >= bld.x && px <= bld.x + bld.w && py >= bld.y && py <= bld.y + bld.h) {
          inside = true;
          break;
        }
      }
      if (inside) {
        grid[r * cols + c] = NaN;
        continue;
      }

      // Compute small-scale scatterer wave sum once per cell
      let sRe = 0, sIm = 0;
      if (params.fadingIntensity > 0.01) {
        for (let s = 0; s < 6; s++) {
          const sc = SCATTERERS[s];
          const ph = kSpatial * (px * sc.cosA + py * sc.sinA) + scatPhaseT[s];
          sRe += sc.weight * Math.cos(ph);
          sIm += sc.weight * Math.sin(ph);
        }
      }

      let totalWatts = 0;

      for (let ti = 0; ti < txPrep.length; ti++) {
        const { tx, txCfg, txW, zTx, txUavLoss, risEntries } = txPrep[ti];
        const dist = Math.max(2, Math.hypot(px - tx.x, py - tx.y, pz - zTx));
        const txCellAmp = txCfg && !txCfg.isOmni ? Math.sqrt(evalTxGainLin(txCfg, Math.atan2(py - tx.y, px - tx.x))) : 1.0;
        const fsAmp = (lamOver4Pi / dist) * sqrtGtGr * txCellAmp;

        let lossDb = 0;
        let blocked = false;
        for (let b = 0; b < numB; b++) {
          if (segmentIntersectsBuilding3D(tx.x, tx.y, zTx, px, py, pz, buildings[b])) {
            blocked = true;
            lossDb += buildings[b].lossDb * freqScale;
          }
        }
        if (numT > 0) {
          for (let t = 0; t < numT; t++) {
            if (segmentIntersectsTree3D(tx.x, tx.y, zTx, px, py, pz, trees[t])) {
              lossDb += foliagePerTree;
            }
          }
        }
        if (lossDb > maxLoss) lossDb = maxLoss;
        lossDb += dist * attenPerMeter + txUavLoss;

        const dAmp = fsAmp * Math.pow(10, -lossDb / 20);
        const dPhase = -kWave * dist;
        let hRe = dAmp * Math.cos(dPhase);
        let hIm = dAmp * Math.sin(dPhase);

        if (params.fadingIntensity > 0.01) {
          const clutterBase = fsAmp * (blocked ? 0.14 * Math.pow(10, -Math.min(lossDb, 26) / 20) * 2.2 : 0.18);
          const scScale = clutterBase * scatInvNorm;
          hRe += sRe * scScale;
          hIm += sIm * scScale;
        }

        for (let ri = 0; ri < risEntries.length; ri++) {
          const reObj = risEntries[ri];
          const ris = reObj.ris;
          const dx2 = px - ris.x;
          const dy2 = py - ris.y;
          const dz2 = pz - reObj.zRis;
          const d2 = Math.max(2, Math.hypot(dx2, dy2, dz2));
          const uOutX = dx2 / d2;
          const uOutY = dy2 / d2;
          const uOutZ = dz2 / d2;

          let cosOut;
          if (ris.isAerial) {
            if (reObj.zRis <= pz + 1.0) continue;
            cosOut = Math.max(0.0, -uOutZ * 0.92 + 0.18);
          } else {
            cosOut = uOutX * reObj.nX + uOutY * reObj.nY;
          }
          if (cosOut <= 0.03) continue;

          let loss2 = 0;
          for (let b = 0; b < numB; b++) {
            if (segmentIntersectsBuilding3D(ris.x, ris.y, reObj.zRis, px, py, pz, buildings[b])) {
              loss2 += buildings[b].lossDb * freqScale;
            }
          }
          if (numT > 0) {
            for (let t = 0; t < numT; t++) {
              if (segmentIntersectsTree3D(ris.x, ris.y, reObj.zRis, px, py, pz, trees[t])) {
                loss2 += foliagePerTree;
              }
            }
          }
          if (loss2 > maxLoss) loss2 = maxLoss;
          loss2 += d2 * attenPerMeter;

          const sinOut = uOutX * reObj.tX + uOutY * reObj.tY;
          const basePhase = -kWave * (reObj.d1 + d2);
          const slope = kWave * dElem * (reObj.sinIn + sinOut);

          let rr = 0, rim = 0;
          const theta = reObj.theta;
          for (let m = 0; m < nx; m++) {
            const p = basePhase + (m - center) * slope + theta[m];
            rr += Math.cos(p);
            rim += Math.sin(p);
          }

          const aCol = (reObj.risConst * Math.sqrt(cosOut) / d2) * Math.pow(10, -loss2 / 20);
          hRe += rr * aCol;
          hIm += rim * aCol;
        }

        totalWatts += txW * (hRe * hRe + hIm * hIm);
      }

      grid[r * cols + c] = dbmFromWatts(totalWatts);
    }
  }

  return { grid, cols, rows };
}
