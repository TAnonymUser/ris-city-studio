// Right-Hand Traffic Rules, Directed Lane Graph & 4-Way Traffic Light Controller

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
 */
export function buildTrafficNetwork(world) {
  const hRoads = (world.roads || []).filter((r) => r.orient === 'h').sort((a, b) => a.pos - b.pos);
  const vRoads = (world.roads || []).filter((r) => r.orient === 'v').sort((a, b) => a.pos - b.pos);

  const intersections = [];
  const intGrid = []; // intGrid[hi][vi]

  for (let hi = 0; hi < hRoads.length; hi++) {
    intGrid[hi] = [];
    for (let vi = 0; vi < vRoads.length; vi++) {
      const hr = hRoads[hi];
      const vr = vRoads[vi];
      const inter = {
        id: `int_${vi}_${hi}`,
        vi,
        hi,
        x: vr.pos,
        y: hr.pos,
        wV: vr.width,
        wH: hr.width,
        phaseOffset: ((vi + hi) % 2) * (CYCLE_DURATION * 0.5),
        ewState: 'green',
        nsState: 'red',
        outgoing: []
      };
      intersections.push(inter);
      intGrid[hi][vi] = inter;
    }
  }

  const lanes = [];
  const addLane = (fromInt, toInt, dir, roadWidth, crossStartW, crossEndW) => {
    const dv = DIR_VEC[dir];
    const startPad = crossStartW * 0.5 + 1.4;
    const endPad = crossEndW * 0.5 + 1.4;

    let sx, sy, ex, ey;
    if (dir === 'E' || dir === 'W') {
      const ly = getLaneCoord(fromInt.y, dir);
      sx = fromInt.x + dv.dx * startPad;
      ex = toInt.x - dv.dx * endPad;
      sy = ly;
      ey = ly;
    } else {
      const lx = getLaneCoord(fromInt.x, dir);
      sx = lx;
      ex = lx;
      sy = fromInt.y + dv.dy * startPad;
      ey = toInt.y - dv.dy * endPad;
    }

    const len = Math.max(1, Math.hypot(ex - sx, ey - sy));
    const lane = {
      id: `lane_${fromInt.id}_${dir}`,
      fromInt,
      toInt,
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
    fromInt.outgoing.push(lane);
  };

  // Horizontal lanes between adjacent vertical intersections
  for (let hi = 0; hi < hRoads.length; hi++) {
    for (let vi = 0; vi < vRoads.length - 1; vi++) {
      const leftInt = intGrid[hi][vi];
      const rightInt = intGrid[hi][vi + 1];
      addLane(leftInt, rightInt, 'E', hRoads[hi].width, vRoads[vi].width, vRoads[vi + 1].width);
      addLane(rightInt, leftInt, 'W', hRoads[hi].width, vRoads[vi + 1].width, vRoads[vi].width);
    }
  }

  // Vertical lanes between adjacent horizontal intersections
  for (let vi = 0; vi < vRoads.length; vi++) {
    for (let hi = 0; hi < hRoads.length - 1; hi++) {
      const topInt = intGrid[hi][vi];
      const botInt = intGrid[hi + 1][vi];
      addLane(topInt, botInt, 'S', vRoads[vi].width, hRoads[hi].width, hRoads[hi + 1].width);
      addLane(botInt, topInt, 'N', vRoads[vi].width, hRoads[hi + 1].width, hRoads[hi].width);
    }
  }

  world.trafficNet = {
    intersections,
    lanes,
    signalTime: 0,
    manualPhaseShift: 0
  };

  updateTrafficLights(world, 0);

  // Assign every existing car to a clean right-hand lane with varied directions
  const cars = world.receivers.filter((r) => r.rxType === 'car');
  cars.forEach((car, idx) => {
    assignCarToLane(car, world.trafficNet, idx);
  });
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
  // Control point: intersection of incoming ray and outgoing ray (or midpoint if straight)
  let p1;
  if (fromLane.dir === toLane.dir) {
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

  // 2. Lane mode: obey traffic light at upcoming intersection stop bar
  if (tr.mode === 'lane') {
    const lane = tr.lane;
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
