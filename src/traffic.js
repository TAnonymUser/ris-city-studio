// Right-Hand Traffic Rules, Directed Lane Graph & 4-Way Traffic Light Controller
import { WORLD_W, WORLD_H, getRoadBounds, roadsCross, nextId } from './scenarios.js?v=4';

export const LANE_OFFSET = 2.6; // meters from road centerline (right-hand traffic)
const CYCLE_DURATION = 18.0;    // total signal cycle seconds
const GREEN_DUR = 6.8;
const YELLOW_DUR = 1.7;
const ALL_RED_DUR = 0.5;
// Half cycle = 6.8 + 1.7 + 0.5 = 9.0s (EW green phase), 9.0..18.0s (NS green phase)

export const DIR_VEC = {
  E: { dx: 1,  dy: 0,  angle: 0,             axis: 'ew' },
  W: { dx: -1, dy: 0,  angle: Math.PI,       axis: 'ew' },
  S: { dx: 0,  dy: 1,  angle: Math.PI / 2,   axis: 'ns' },
  N: { dx: 0,  dy: -1, angle: -Math.PI / 2,  axis: 'ns' }
};

const OPPOSITE_DIR = { E: 'W', W: 'E', N: 'S', S: 'N' };

function getLaneCoord(roadPos, dir) {
  // Right-hand traffic in +X = East, +Y = South coordinate system:
  // East (+X)  -> right side is South (+Y): roadPos + LANE_OFFSET
  // West (-X)  -> right side is North (-Y): roadPos - LANE_OFFSET
  // South (+Y) -> right side is West  (-X): roadPos - LANE_OFFSET
  // North (-Y) -> right side is East  (+X): roadPos + LANE_OFFSET
  if (dir === 'E' || dir === 'N') return roadPos + LANE_OFFSET;
  return roadPos - LANE_OFFSET;
}

/**
 * Build intersections, traffic lights, and directed right-hand lanes from world.roads.
 * Supports both preset city grids and arbitrary custom user-drawn road networks
 * (single streets, 1-intersection '+' crossroads, T-junctions, and multi-avenue grids).
 */
export function buildTrafficNetwork(world) {
  const allRoads = world.roads || [];
  for (const r of allRoads) {
    if (!r.id) r.id = nextId('road');
  }

  const hRoads = allRoads.filter((r) => r.orient === 'h').sort((a, b) => a.pos - b.pos);
  const vRoads = allRoads.filter((r) => r.orient === 'v').sort((a, b) => a.pos - b.pos);

  const prevTime = world.trafficNet ? world.trafficNet.signalTime : 0;
  const prevShift = world.trafficNet ? world.trafficNet.manualPhaseShift : 0;

  const intersections = []; // True signalized road crossings (get 4-way traffic lights & crosswalks)
  const intByPair = new Map();

  for (let hi = 0; hi < hRoads.length; hi++) {
    for (let vi = 0; vi < vRoads.length; vi++) {
      const hr = hRoads[hi];
      const vr = vRoads[vi];
      if (!roadsCross(hr, vr)) continue;

      const hb = getRoadBounds(hr);
      const vb = getRoadBounds(vr);
      const inter = {
        id: `int_${vi}_${hi}`,
        vi,
        hi,
        x: vr.pos,
        y: hr.pos,
        wV: vr.width,
        wH: hr.width,
        isSignalized: true,
        arms: {
          W: vr.pos - hb.start > vr.width * 0.5 + 3.5,
          E: hb.end - vr.pos > vr.width * 0.5 + 3.5,
          N: hr.pos - vb.start > hr.width * 0.5 + 3.5,
          S: vb.end - hr.pos > hr.width * 0.5 + 3.5
        },
        phaseOffset: ((vi + hi) % 2) * (CYCLE_DURATION * 0.5),
        ewState: 'green',
        nsState: 'red',
        outgoing: []
      };
      intersections.push(inter);
      intByPair.set(`${hi}_${vi}`, inter);
    }
  }

  const lanes = [];
  const addLane = (fromNode, toNode, dir, roadWidth, crossStartW, crossEndW) => {
    const dv = DIR_VEC[dir];
    const startPad = fromNode.isSignalized ? crossStartW * 0.5 + 1.4 : 0.6;
    const endPad = toNode.isSignalized ? crossEndW * 0.5 + 1.4 : 0.6;

    let sx, sy, ex, ey;
    if (dir === 'E' || dir === 'W') {
      const ly = getLaneCoord(fromNode.y, dir);
      sx = fromNode.x + dv.dx * startPad;
      ex = toNode.x - dv.dx * endPad;
      sy = ly;
      ey = ly;
    } else {
      const lx = getLaneCoord(fromNode.x, dir);
      sx = lx;
      ex = lx;
      sy = fromNode.y + dv.dy * startPad;
      ey = toNode.y - dv.dy * endPad;
    }

    const signedSpan = (ex - sx) * dv.dx + (ey - sy) * dv.dy;
    if (signedSpan < 3.0) return;

    const len = signedSpan;
    const lane = {
      id: `lane_${fromNode.id}_${toNode.id}_${dir}`,
      fromInt: fromNode,
      toInt: toNode,
      dir,
      axis: dv.axis,
      dx: dv.dx,
      dy: dv.dy,
      angle: dv.angle,
      sx,
      sy,
      ex,
      ey,
      len,
      roadWidth,
      stopPos: Math.max(0.5, len - 2.6) // stop right behind white stop bar before crosswalk
    };
    lanes.push(lane);
    fromNode.outgoing.push(lane);
  };

  let termCounter = 1;
  const makeTerminal = (x, y, wV, wH) => ({
    id: `term_${termCounter++}`,
    x,
    y,
    wV,
    wH,
    isSignalized: false,
    outgoing: []
  });

  // Build horizontal road lane chains (connecting intersections + custom/dead-end road endpoints)
  for (let hi = 0; hi < hRoads.length; hi++) {
    const hr = hRoads[hi];
    const hb = getRoadBounds(hr);
    const roadNodes = [];

    for (let vi = 0; vi < vRoads.length; vi++) {
      const inter = intByPair.get(`${hi}_${vi}`);
      if (inter) roadNodes.push(inter);
    }
    roadNodes.sort((a, b) => a.x - b.x);

    const includeEnds = Boolean(hr.isCustom || world.isBlankMap || roadNodes.length < 2);
    if (includeEnds) {
      const westX = Math.max(4.5, hb.start + 3.0);
      const eastX = Math.min(WORLD_W - 4.5, hb.end - 3.0);
      if (roadNodes.length === 0) {
        if (eastX - westX >= 7.0) {
          roadNodes.push(makeTerminal(westX, hr.pos, 2, hr.width));
          roadNodes.push(makeTerminal(eastX, hr.pos, 2, hr.width));
        }
      } else {
        if (roadNodes[0].x - westX >= roadNodes[0].wV * 0.5 + 7.0) {
          roadNodes.unshift(makeTerminal(westX, hr.pos, 2, hr.width));
        }
        const last = roadNodes[roadNodes.length - 1];
        if (eastX - last.x >= last.wV * 0.5 + 7.0) {
          roadNodes.push(makeTerminal(eastX, hr.pos, 2, hr.width));
        }
      }
    }

    for (let k = 0; k < roadNodes.length - 1; k++) {
      const leftN = roadNodes[k];
      const rightN = roadNodes[k + 1];
      addLane(leftN, rightN, 'E', hr.width, leftN.wV, rightN.wV);
      addLane(rightN, leftN, 'W', hr.width, rightN.wV, leftN.wV);
    }
  }

  // Build vertical road lane chains (connecting intersections + custom/dead-end road endpoints)
  for (let vi = 0; vi < vRoads.length; vi++) {
    const vr = vRoads[vi];
    const vb = getRoadBounds(vr);
    const roadNodes = [];

    for (let hi = 0; hi < hRoads.length; hi++) {
      const inter = intByPair.get(`${hi}_${vi}`);
      if (inter) roadNodes.push(inter);
    }
    roadNodes.sort((a, b) => a.y - b.y);

    const includeEnds = Boolean(vr.isCustom || world.isBlankMap || roadNodes.length < 2);
    if (includeEnds) {
      const northY = Math.max(4.5, vb.start + 3.0);
      const southY = Math.min(WORLD_H - 4.5, vb.end - 3.0);
      if (roadNodes.length === 0) {
        if (southY - northY >= 7.0) {
          roadNodes.push(makeTerminal(vr.pos, northY, vr.width, 2));
          roadNodes.push(makeTerminal(vr.pos, southY, vr.width, 2));
        }
      } else {
        if (roadNodes[0].y - northY >= roadNodes[0].wH * 0.5 + 7.0) {
          roadNodes.unshift(makeTerminal(vr.pos, northY, vr.width, 2));
        }
        const last = roadNodes[roadNodes.length - 1];
        if (southY - last.y >= last.wH * 0.5 + 7.0) {
          roadNodes.push(makeTerminal(vr.pos, southY, vr.width, 2));
        }
      }
    }

    for (let k = 0; k < roadNodes.length - 1; k++) {
      const topN = roadNodes[k];
      const botN = roadNodes[k + 1];
      addLane(topN, botN, 'S', vr.width, topN.wH, botN.wH);
      addLane(botN, topN, 'N', vr.width, botN.wH, topN.wH);
    }
  }

  world.trafficNet = {
    intersections,
    lanes,
    signalTime: prevTime,
    manualPhaseShift: prevShift
  };

  updateTrafficLights(world, 0);

  // Assign every existing car to a clean right-hand lane if lanes exist
  const cars = world.receivers.filter((r) => r.rxType === 'car');
  if (lanes.length === 0) {
    cars.forEach((car) => { car.traffic = null; car.currentSpeed = 0; car.braking = false; });
  } else {
    cars.forEach((car, idx) => {
      if (car.autoMove) assignCarToLane(car, world.trafficNet, idx);
    });
  }
}

/**
 * Advance all 4-way intersection traffic lights (Green -> Yellow -> All-Red -> Red).
 */
export function updateTrafficLights(world, dt) {
  const net = world.trafficNet;
  if (!net) return;
  net.signalTime += dt;

  const evalPhase = (t) => {
    const m = ((t % CYCLE_DURATION) + CYCLE_DURATION) % CYCLE_DURATION;
    if (m < GREEN_DUR) return { ew: 'green', ns: 'red' };
    if (m < GREEN_DUR + YELLOW_DUR) return { ew: 'yellow', ns: 'red' };
    if (m < GREEN_DUR + YELLOW_DUR + ALL_RED_DUR) return { ew: 'red', ns: 'red' };
    const m2 = m - (GREEN_DUR + YELLOW_DUR + ALL_RED_DUR);
    if (m2 < GREEN_DUR) return { ew: 'red', ns: 'green' };
    if (m2 < GREEN_DUR + YELLOW_DUR) return { ew: 'red', ns: 'yellow' };
    return { ew: 'red', ns: 'red' };
  };

  for (const inter of net.intersections) {
    const st = evalPhase(net.signalTime + inter.phaseOffset + net.manualPhaseShift);
    inter.ewState = st.ew;
    inter.nsState = st.ns;
  }
}

/**
 * Force-toggle all traffic lights to the opposite green phase (user interactive button).
 */
export function cycleTrafficLightsNow(world) {
  if (!world.trafficNet) return;
  world.trafficNet.manualPhaseShift += CYCLE_DURATION * 0.5;
  updateTrafficLights(world, 0);
}

/**
 * Snap/assign a car onto the best matching right-hand lane (or a distinct lane when spawning).
 */
export function assignCarToLane(car, net, spawnSlotIdx = null) {
  if (!net || net.lanes.length === 0) return;

  let chosenLane = null;
  let distAlong = 0;

  if (spawnSlotIdx != null && car._justSpawned) {
    // Spread newly spawned cars across opposing directions (E, W, S, N) cleanly!
    const preferredOrder = ['E', 'W', 'N', 'S'];
    const wantDir = preferredOrder[spawnSlotIdx % preferredOrder.length];
    const dirLanes = net.lanes.filter((l) => l.dir === wantDir);
    chosenLane = dirLanes.length > 0
      ? dirLanes[spawnSlotIdx % dirLanes.length]
      : net.lanes[spawnSlotIdx % net.lanes.length];
    distAlong = chosenLane.len * (0.25 + ((spawnSlotIdx * 0.23) % 0.5));
    car._justSpawned = false;
  } else {
    // Snap to closest valid lane segment to car's current (x, y)
    let bestScore = Infinity;
    for (const lane of net.lanes) {
      const proj = (car.x - lane.sx) * lane.dx + (car.y - lane.sy) * lane.dy;
      const clamped = Math.max(0, Math.min(lane.len, proj));
      const px = lane.sx + lane.dx * clamped;
      const py = lane.sy + lane.dy * clamped;
      const d = Math.hypot(car.x - px, car.y - py);
      // Small preference for lane aligned with current heading
      const headingDiff = Math.abs(Math.atan2(Math.sin(car.heading - lane.angle), Math.cos(car.heading - lane.angle)));
      const score = d + headingDiff * 1.2;
      if (score < bestScore) {
        bestScore = score;
        chosenLane = lane;
        distAlong = clamped;
      }
    }
  }

  if (!chosenLane) return;
  car.x = chosenLane.sx + chosenLane.dx * distAlong;
  car.y = chosenLane.sy + chosenLane.dy * distAlong;
  car.heading = chosenLane.angle;
  car.currentSpeed = car.currentSpeed != null ? car.currentSpeed : car.speed * 0.6;
  car.braking = false;
  car.traffic = {
    mode: 'lane',
    lane: chosenLane,
    s: distAlong,
    turn: null
  };
}

/**
 * Pick legal next outgoing lane from an intersection (prefers straight / right / left; avoids U-turns).
 */
function chooseNextLane(inter, incomingDir) {
  const opp = OPPOSITE_DIR[incomingDir];
  const legal = inter.outgoing.filter((l) => l.dir !== opp);
  if (legal.length === 0) return inter.outgoing[0] || null;
  if (legal.length === 1) return legal[0];
  // Slight preference for going straight if available, otherwise balanced random turn
  const straight = legal.find((l) => l.dir === incomingDir);
  if (straight && Math.random() < 0.45) return straight;
  return legal[Math.floor(Math.random() * legal.length)];
}

/**
 * Create smooth quadratic Bezier turn path from incoming lane exit to outgoing lane entry.
 */
function buildTurnCurve(fromLane, toLane) {
  const p0 = { x: fromLane.ex, y: fromLane.ey };
  const p2 = { x: toLane.sx, y: toLane.sy };
  // Control point: smooth cul-de-sac arc for 180-deg dead-end U-turns, or 90-deg corner intersection
  let p1;
  if (toLane.dir === OPPOSITE_DIR[fromLane.dir]) {
    p1 = {
      x: 0.5 * (p0.x + p2.x) + fromLane.dx * 3.4,
      y: 0.5 * (p0.y + p2.y) + fromLane.dy * 3.4
    };
  } else if (fromLane.dir === toLane.dir) {
    p1 = { x: 0.5 * (p0.x + p2.x), y: 0.5 * (p0.y + p2.y) };
  } else if (fromLane.axis === 'ew') {
    p1 = { x: p2.x, y: p0.y };
  } else {
    p1 = { x: p0.x, y: p2.y };
  }
  const approxLen =
    0.5 * (Math.hypot(p2.x - p0.x, p2.y - p0.y) + Math.hypot(p1.x - p0.x, p1.y - p0.y) + Math.hypot(p2.x - p1.x, p2.y - p1.y));
  return { p0, p1, p2, len: Math.max(2.0, approxLen), dist: 0, toLane };
}

function evalQuadBezier(p0, p1, p2, t) {
  const u = 1 - t;
  const x = u * u * p0.x + 2 * u * t * p1.x + t * t * p2.x;
  const y = u * u * p0.y + 2 * u * t * p1.y + t * t * p2.y;
  const tx = 2 * u * (p1.x - p0.x) + 2 * t * (p2.x - p1.x);
  const ty = 2 * u * (p1.y - p0.y) + 2 * t * (p2.y - p1.y);
  return { x, y, heading: Math.atan2(ty, tx) };
}

/**
 * Check minimum safe distance to any vehicle or pedestrian directly ahead of this car.
 */
function computeFrontObstacleGap(car, world) {
  const fx = Math.cos(car.heading);
  const fy = Math.sin(car.heading);
  const rx = -fy;
  const ry = fx;
  let minGap = Infinity;

  for (const other of world.receivers) {
    if (other.id === car.id) continue;
    const dx = other.x - car.x;
    const dy = other.y - car.y;
    const ahead = dx * fx + dy * fy;
    const lateral = Math.abs(dx * rx + dy * ry);

    if (other.rxType === 'car') {
      // Same-lane car ahead (or blocking intersection directly in front)
      if (ahead > 0.5 && ahead < 18.0 && lateral < 2.3) {
        // Ignore oncoming cars in opposite direction unless actually intersecting head-on
        const dotDir = fx * Math.cos(other.heading) + fy * Math.sin(other.heading);
        if (dotDir > -0.25 || lateral < 1.5) {
          const gap = ahead - 6.8; // safe bumper-to-bumper spacing
          if (gap < minGap) minGap = gap;
        }
      }
    } else {
      // Yield to pedestrian crossing right in front of car!
      if (ahead > 0.5 && ahead < 9.5 && lateral < 2.2) {
        const gap = ahead - 4.2;
        if (gap < minGap) minGap = gap;
      }
    }
  }
  return minGap;
}

/**
 * Step all autonomous cars obeying right-hand lanes, traffic lights, smooth turns, and safe spacing!
 */
export function stepCarTraffic(car, world, dt) {
  const net = world.trafficNet;
  if (!net || net.lanes.length === 0) return false;

  if (!car.traffic) {
    assignCarToLane(car, net);
    if (!car.traffic) return false;
  }

  const maxSpeed = Math.max(0, car.speed || 0);
  if (maxSpeed < 0.05) {
    car.currentSpeed = 0;
    car.braking = false;
    return false;
  }

  const tr = car.traffic;
  let desiredSpeed = maxSpeed;
  let mustStop = false;

  // 1. Check safe spacing to car/pedestrian directly ahead
  const frontGap = computeFrontObstacleGap(car, world);
  if (frontGap < 9.5) {
    if (frontGap <= 0.35) {
      desiredSpeed = 0;
      mustStop = true;
    } else {
      desiredSpeed = Math.min(desiredSpeed, maxSpeed * Math.max(0, frontGap / 9.5));
    }
  }

  // 2. Lane mode: obey traffic light at upcoming signalized intersection stop bar
  if (tr.mode === 'lane') {
    const lane = tr.lane;
    if (lane.toInt && lane.toInt.isSignalized) {
      const distToStop = lane.stopPos - tr.s;
      const light = lane.axis === 'ew' ? lane.toInt.ewState : lane.toInt.nsState;

      // Stop cleanly before stop line on RED, or on YELLOW if we have room to brake comfortably
      if ((light === 'red' || (light === 'yellow' && distToStop > 2.2)) && distToStop >= -0.8 && distToStop < 16.0) {
        if (distToStop <= 0.4) {
          desiredSpeed = 0;
          mustStop = true;
        } else {
          // Smooth deceleration curve v = sqrt(2 * a * d)
          const vBrake = Math.sqrt(2 * 4.5 * distToStop);
          desiredSpeed = Math.min(desiredSpeed, vBrake);
        }
      }
    }
  } else if (tr.mode === 'turn') {
    // Slow down gently while turning corners
    desiredSpeed = Math.min(desiredSpeed, Math.max(4.5, maxSpeed * 0.72));
  }

  // 3. Smooth acceleration / braking dynamics
  const prevV = car.currentSpeed != null ? car.currentSpeed : 0;
  const accel = 5.5;  // m/s^2
  const decel = 11.0; // m/s^2
  let v = prevV;
  if (desiredSpeed > v) {
    v = Math.min(desiredSpeed, v + accel * dt);
    car.braking = false;
  } else {
    v = Math.max(desiredSpeed, v - decel * dt);
    car.braking = mustStop || (prevV - desiredSpeed > 1.2) || v < 0.3;
  }
  car.currentSpeed = v;

  if (v < 0.01) return false;
  const ds = v * dt;

  // 4. Advance position along lane or smooth intersection turn curve
  if (tr.mode === 'lane') {
    tr.s += ds;
    const lane = tr.lane;
    if (tr.s >= lane.len) {
      const nextLane = chooseNextLane(lane.toInt, lane.dir);
      if (nextLane) {
        tr.mode = 'turn';
        tr.turn = buildTurnCurve(lane, nextLane);
        tr.turn.dist = Math.min(tr.turn.len, tr.s - lane.len);
        const pt = evalQuadBezier(tr.turn.p0, tr.turn.p1, tr.turn.p2, tr.turn.dist / tr.turn.len);
        car.x = pt.x;
        car.y = pt.y;
        car.heading = pt.heading;
      } else {
        tr.s = 0;
      }
    } else {
      car.x = lane.sx + lane.dx * tr.s;
      car.y = lane.sy + lane.dy * tr.s;
      car.heading = lane.angle;
    }
  } else if (tr.mode === 'turn') {
    tr.turn.dist += ds;
    if (tr.turn.dist >= tr.turn.len) {
      const overflow = tr.turn.dist - tr.turn.len;
      const nextLane = tr.turn.toLane;
      tr.mode = 'lane';
      tr.lane = nextLane;
      tr.s = Math.min(nextLane.len, overflow);
      tr.turn = null;
      car.x = nextLane.sx + nextLane.dx * tr.s;
      car.y = nextLane.sy + nextLane.dy * tr.s;
      car.heading = nextLane.angle;
    } else {
      const t = tr.turn.dist / tr.turn.len;
      const pt = evalQuadBezier(tr.turn.p0, tr.turn.p1, tr.turn.p2, t);
      car.x = pt.x;
      car.y = pt.y;
      car.heading = pt.heading;
    }
  }

  return true;
}

/**
 * Check if a pedestrian at (x, y) collides with any Building, Tree, Lamppost, or Map Boundary.
 * Returns { hit: true, kind: 'Building'|'Tree'|'Lamppost'|'Boundary', nx, ny } or null if clear.
 */
export function checkPersonCollision(x, y, world, pad = 0.78) {
  if (!world) return null;

  // 1. Buildings
  for (const b of world.buildings || []) {
    if (x >= b.x - pad && x <= b.x + b.w + pad && y >= b.y - pad && y <= b.y + b.h + pad) {
      const cx = Math.max(b.x, Math.min(b.x + b.w, x));
      const cy = Math.max(b.y, Math.min(b.y + b.h, y));
      let dx = x - cx;
      let dy = y - cy;
      if (Math.hypot(dx, dy) < 1e-4) {
        // Point is strictly inside building footprint -> push toward nearest facade
        const dL = Math.abs(x - b.x), dR = Math.abs(b.x + b.w - x);
        const dT = Math.abs(y - b.y), dB = Math.abs(b.y + b.h - y);
        const m = Math.min(dL, dR, dT, dB);
        if (m === dL) { dx = -1; dy = 0; }
        else if (m === dR) { dx = 1; dy = 0; }
        else if (m === dT) { dx = 0; dy = -1; }
        else { dx = 0; dy = 1; }
      }
      const len = Math.hypot(dx, dy) || 1;
      return { hit: true, kind: 'Building', nx: dx / len, ny: dy / len };
    }
  }

  // 2. Trees
  for (const tr of world.trees || []) {
    const rTree = Math.max(1.45, Math.min(2.05, (tr.radius || 2.4) * 0.56 + 0.35));
    const dx = x - tr.x;
    const dy = y - tr.y;
    const d = Math.hypot(dx, dy);
    if (d <= rTree) {
      const len = d > 1e-4 ? d : 1;
      return { hit: true, kind: 'Tree', nx: d > 1e-4 ? dx / len : 1, ny: d > 1e-4 ? dy / len : 0 };
    }
  }

  // 3. Street Lampposts
  for (const l of world.lamps || []) {
    const dx = x - l.x;
    const dy = y - l.y;
    const d = Math.hypot(dx, dy);
    if (d <= 1.25) {
      const len = d > 1e-4 ? d : 1;
      return { hit: true, kind: 'Lamppost', nx: d > 1e-4 ? dx / len : 0, ny: d > 1e-4 ? dy / len : 1 };
    }
  }

  // 4. World Map Boundaries
  if (x < 2.2) return { hit: true, kind: 'Boundary', nx: 1, ny: 0 };
  if (x > WORLD_W - 2.2) return { hit: true, kind: 'Boundary', nx: -1, ny: 0 };
  if (y < 2.2) return { hit: true, kind: 'Boundary', nx: 0, ny: 1 };
  if (y > WORLD_H - 2.2) return { hit: true, kind: 'Boundary', nx: 0, ny: -1 };

  return null;
}

/**
 * Pick a guaranteed clear new walking direction away from a collided Tree, Lamppost, or Building.
 */
export function chooseClearPersonHeading(person, hit, world) {
  const inHdg = person.heading || 0;
  const vx = Math.cos(inHdg);
  const vy = Math.sin(inHdg);
  const awayAng = Math.atan2(hit.ny, hit.nx);
  const dot = vx * hit.nx + vy * hit.ny;
  let reflAng = awayAng;
  if (dot < -0.05) {
    reflAng = Math.atan2(vy - 2 * dot * hit.ny, vx - 2 * dot * hit.nx);
  }

  person._turnCount = (person._turnCount || 0) + 1;
  const sign = person._turnCount % 2 === 0 ? 1 : -1;

  const candidates = [
    reflAng + sign * 0.45,
    reflAng - sign * 0.45,
    awayAng + sign * 0.72,
    awayAng - sign * 0.72,
    reflAng,
    awayAng + sign * 1.25,
    awayAng - sign * 1.25,
    awayAng,
    inHdg + Math.PI
  ];

  for (const cand of candidates) {
    // Ensure the heading genuinely changes direction relative to incoming blocked heading
    const diff = Math.abs(Math.atan2(Math.sin(cand - inHdg), Math.cos(cand - inHdg)));
    if (diff < 0.35) continue;
    const tx1 = person.x + Math.cos(cand) * 1.35;
    const ty1 = person.y + Math.sin(cand) * 1.35;
    const tx2 = person.x + Math.cos(cand) * 2.65;
    const ty2 = person.y + Math.sin(cand) * 2.65;
    if (!checkPersonCollision(tx1, ty1, world) && !checkPersonCollision(tx2, ty2, world)) {
      return Math.atan2(Math.sin(cand), Math.cos(cand));
    }
  }
  return awayAng;
}

/**
 * Step autonomous or waypoint pedestrian walking:
 * Whenever a person hits a Tree, Lamppost, or Building, they STOP and CHANGE DIRECTION!
 */
export function stepPersonWalking(person, world, dt) {
  if (person.turnNoticeTimer > 0) {
    person.turnNoticeTimer = Math.max(0, person.turnNoticeTimer - dt);
  }

  // If newly placed obstacle overlaps current position, push gently outside & stop/turn
  const curHit = checkPersonCollision(person.x, person.y, world);
  if (curHit) {
    for (let k = 0; k < 10; k++) {
      person.x = Math.max(2.3, Math.min(WORLD_W - 2.3, person.x + curHit.nx * 0.4));
      person.y = Math.max(2.3, Math.min(WORLD_H - 2.3, person.y + curHit.ny * 0.4));
      if (!checkPersonCollision(person.x, person.y, world)) break;
    }
    person.currentSpeed = 0;
    person.pauseTimer = 0.55;
    person.lastObstacleHit = curHit.kind;
    person.turnNoticeTimer = 1.8;
    person.heading = chooseClearPersonHeading(person, curHit, world);
    person.freeWalk = true;
    person.waypoint = null;
    return true;
  }

  // Hold complete stop while pausing at a Tree, Lamppost, or Building before walking in new direction
  if (person.pauseTimer > 0) {
    person.pauseTimer = Math.max(0, person.pauseTimer - dt);
    person.currentSpeed = 0;
    return false;
  }

  const spd = person.speed || 0;
  if (spd < 0.05) {
    person.currentSpeed = 0;
    return false;
  }

  // Steer toward manual waypoint or initial sidewalk route if not deflected into free-walk
  if (person.waypoint) {
    const dx = person.waypoint.x - person.x;
    const dy = person.waypoint.y - person.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 1.0) {
      person.waypoint = null;
      person.currentSpeed = 0;
      return false;
    }
    person.heading = Math.atan2(dy, dx);
  } else if (!person.freeWalk && person.route && person.route.length >= 2) {
    if (person.routeIdx == null) person.routeIdx = 1 % person.route.length;
    const tgt = person.route[person.routeIdx];
    const dx = tgt.x - person.x;
    const dy = tgt.y - person.y;
    if (Math.hypot(dx, dy) < 1.1) {
      person.routeIdx = (person.routeIdx + 1) % person.route.length;
      const nextTgt = person.route[person.routeIdx];
      person.heading = Math.atan2(nextTgt.y - person.y, nextTgt.x - person.x);
    } else {
      person.heading = Math.atan2(dy, dx);
    }
  }

  const step = spd * dt;
  const nx = person.x + Math.cos(person.heading) * step;
  const ny = person.y + Math.sin(person.heading) * step;

  const hit = checkPersonCollision(nx, ny, world);
  if (hit) {
    // Hit a Tree, Lamppost, Building, or Map Boundary -> STOP and CHANGE DIRECTION!
    person.currentSpeed = 0;
    person.pauseTimer = 0.55;
    person.lastObstacleHit = hit.kind;
    person.turnNoticeTimer = 1.8;
    person.heading = chooseClearPersonHeading(person, hit, world);
    person.freeWalk = true;
    person.waypoint = null;
    return true;
  }

  person.x = nx;
  person.y = ny;
  person.currentSpeed = spd;
  return true;
}
