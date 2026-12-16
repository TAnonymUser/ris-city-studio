// Right-Hand Traffic Rules, Directed Lane Graph & 4-Way Traffic Light Controller
import { WORLD_W, WORLD_H, getRoadBounds, roadsCross, nextId } from './scenarios.js?v=6';

export const LANE_OFFSET = 2.6;  // meters from road centerline (right-hand traffic)
export const SIDEWALK_GAP = 1.45; // meters outside road curb (aligns with zebra crosswalks)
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

  // Build sidewalk + zebra-crosswalk pedestrian network and snap pedestrians onto sidewalks
  world.pedNet = buildPedestrianNetwork(world, hRoads, vRoads, intersections, intByPair);
  const people = world.receivers.filter((r) => r.rxType === 'person');
  if (world.pedNet.edges.length === 0) {
    people.forEach((p) => {
      p.ped = null;
      p.waitingCrosswalk = false;
      p.onCrosswalk = false;
    });
  } else {
    people.forEach((p, idx) => {
      assignPersonToSidewalk(p, world, idx);
    });
  }
}

/**
 * Build a connected graph of Concrete Sidewalk segments and Intersection Zebra Crosswalks.
 * Pedestrians walk exclusively on sidewalk edges and cross streets exclusively via crosswalk edges.
 */
function buildPedestrianNetwork(world, hRoads, vRoads, intersections, intByPair) {
  const prevRev = world.pedNet ? (world.pedNet.rev || 0) : 0;
  const nodes = [];
  const edges = [];
  const crosswalks = [];
  const cornerMap = new Map();

  const addNode = (x, y, tag = 'sidewalk') => {
    const cx = Math.max(2.3, Math.min(WORLD_W - 2.3, x));
    const cy = Math.max(2.3, Math.min(WORLD_H - 2.3, y));
    const node = { id: `pnode_${nodes.length}`, x: cx, y: cy, tag, edges: [] };
    nodes.push(node);
    return node;
  };

  const connectUndirected = (nA, nB, kind, meta = {}) => {
    if (!nA || !nB) return null;
    const dx = nB.x - nA.x;
    const dy = nB.y - nA.y;
    const len = Math.hypot(dx, dy);
    if (len < 0.25) return null;

    const fwd = {
      id: `pedge_${edges.length}`,
      from: nA,
      to: nB,
      dx: dx / len,
      dy: dy / len,
      len,
      angle: Math.atan2(dy, dx),
      kind, // 'sidewalk' | 'crosswalk'
      inter: meta.inter || null,
      trafficAxis: meta.trafficAxis || null,
      rev: null
    };
    edges.push(fwd);

    const rev = {
      id: `pedge_${edges.length}`,
      from: nB,
      to: nA,
      dx: -dx / len,
      dy: -dy / len,
      len,
      angle: Math.atan2(-dy, -dx),
      kind,
      inter: meta.inter || null,
      trafficAxis: meta.trafficAxis || null,
      rev: fwd
    };
    fwd.rev = rev;
    edges.push(rev);

    nA.edges.push(fwd);
    nB.edges.push(rev);
    return { fwd, rev };
  };

  // 1. Create 4 sidewalk corner nodes & 4 zebra crosswalk edges at every signalized intersection
  for (const inter of intersections) {
    const offX = inter.wV * 0.5 + SIDEWALK_GAP;
    const offY = inter.wH * 0.5 + SIDEWALK_GAP;

    const nw = addNode(inter.x - offX, inter.y - offY, 'corner');
    const ne = addNode(inter.x + offX, inter.y - offY, 'corner');
    const se = addNode(inter.x + offX, inter.y + offY, 'corner');
    const sw = addNode(inter.x - offX, inter.y + offY, 'corner');

    cornerMap.set(`${inter.hi}_${inter.vi}_-1_-1`, nw);
    cornerMap.set(`${inter.hi}_${inter.vi}_1_-1`, ne);
    cornerMap.set(`${inter.hi}_${inter.vi}_1_1`, se);
    cornerMap.set(`${inter.hi}_${inter.vi}_-1_1`, sw);

    // West & East crosswalks cross horizontal road (conflict with E-W car traffic)
    connectUndirected(nw, sw, 'crosswalk', { inter, trafficAxis: 'ew' });
    crosswalks.push({
      inter,
      side: 'W',
      trafficAxis: 'ew',
      x0: inter.x - inter.wV * 0.5 - 2.75,
      x1: inter.x - inter.wV * 0.5 - 0.30,
      y0: inter.y - offY - 0.90,
      y1: inter.y + offY + 0.90
    });

    connectUndirected(ne, se, 'crosswalk', { inter, trafficAxis: 'ew' });
    crosswalks.push({
      inter,
      side: 'E',
      trafficAxis: 'ew',
      x0: inter.x + inter.wV * 0.5 + 0.30,
      x1: inter.x + inter.wV * 0.5 + 2.75,
      y0: inter.y - offY - 0.90,
      y1: inter.y + offY + 0.90
    });

    // North & South crosswalks cross vertical road (conflict with N-S car traffic)
    connectUndirected(nw, ne, 'crosswalk', { inter, trafficAxis: 'ns' });
    crosswalks.push({
      inter,
      side: 'N',
      trafficAxis: 'ns',
      x0: inter.x - offX - 0.90,
      x1: inter.x + offX + 0.90,
      y0: inter.y - inter.wH * 0.5 - 2.75,
      y1: inter.y - inter.wH * 0.5 - 0.30
    });

    connectUndirected(sw, se, 'crosswalk', { inter, trafficAxis: 'ns' });
    crosswalks.push({
      inter,
      side: 'S',
      trafficAxis: 'ns',
      x0: inter.x - offX - 0.90,
      x1: inter.x + offX + 0.90,
      y0: inter.y + inter.wH * 0.5 + 0.30,
      y1: inter.y + inter.wH * 0.5 + 2.75
    });
  }

  // 2. Connect North & South sidewalks along every horizontal road
  for (let hi = 0; hi < hRoads.length; hi++) {
    const hr = hRoads[hi];
    const hb = getRoadBounds(hr);
    const offY = hr.width * 0.5 + SIDEWALK_GAP;
    const crossings = [];
    for (let vi = 0; vi < vRoads.length; vi++) {
      const inter = intByPair.get(`${hi}_${vi}`);
      if (inter) crossings.push(inter);
    }
    crossings.sort((a, b) => a.x - b.x);

    for (const sy of [-1, 1]) {
      const y = hr.pos + sy * offY;
      if (y < 2.2 || y > WORLD_H - 2.2) continue;
      const westEnd = Math.max(2.6, hb.start + 1.2);
      const eastEnd = Math.min(WORLD_W - 2.6, hb.end - 1.2);

      if (crossings.length === 0) {
        if (eastEnd - westEnd >= 2.5) {
          connectUndirected(addNode(westEnd, y, 'end'), addNode(eastEnd, y, 'end'), 'sidewalk');
        }
      } else {
        const c0 = crossings[0];
        const c0West = cornerMap.get(`${hi}_${c0.vi}_-1_${sy}`);
        if (c0West && c0West.x - westEnd >= 3.2) {
          connectUndirected(addNode(westEnd, y, 'end'), c0West, 'sidewalk');
        }
        for (let k = 0; k < crossings.length - 1; k++) {
          const cA = crossings[k];
          const cB = crossings[k + 1];
          const nEastA = cornerMap.get(`${hi}_${cA.vi}_1_${sy}`);
          const nWestB = cornerMap.get(`${hi}_${cB.vi}_-1_${sy}`);
          connectUndirected(nEastA, nWestB, 'sidewalk');
        }
        const cLast = crossings[crossings.length - 1];
        const cLastEast = cornerMap.get(`${hi}_${cLast.vi}_1_${sy}`);
        if (cLastEast && eastEnd - cLastEast.x >= 3.2) {
          connectUndirected(cLastEast, addNode(eastEnd, y, 'end'), 'sidewalk');
        }
      }
    }
  }

  // 3. Connect West & East sidewalks along every vertical road
  for (let vi = 0; vi < vRoads.length; vi++) {
    const vr = vRoads[vi];
    const vb = getRoadBounds(vr);
    const offX = vr.width * 0.5 + SIDEWALK_GAP;
    const crossings = [];
    for (let hi = 0; hi < hRoads.length; hi++) {
      const inter = intByPair.get(`${hi}_${vi}`);
      if (inter) crossings.push(inter);
    }
    crossings.sort((a, b) => a.y - b.y);

    for (const sx of [-1, 1]) {
      const x = vr.pos + sx * offX;
      if (x < 2.2 || x > WORLD_W - 2.2) continue;
      const northEnd = Math.max(2.6, vb.start + 1.2);
      const southEnd = Math.min(WORLD_H - 2.6, vb.end - 1.2);

      if (crossings.length === 0) {
        if (southEnd - northEnd >= 2.5) {
          connectUndirected(addNode(x, northEnd, 'end'), addNode(x, southEnd, 'end'), 'sidewalk');
        }
      } else {
        const c0 = crossings[0];
        const c0North = cornerMap.get(`${c0.hi}_${vi}_${sx}_-1`);
        if (c0North && c0North.y - northEnd >= 3.2) {
          connectUndirected(addNode(x, northEnd, 'end'), c0North, 'sidewalk');
        }
        for (let k = 0; k < crossings.length - 1; k++) {
          const cA = crossings[k];
          const cB = crossings[k + 1];
          const nSouthA = cornerMap.get(`${cA.hi}_${vi}_${sx}_1`);
          const nNorthB = cornerMap.get(`${cB.hi}_${vi}_${sx}_-1`);
          connectUndirected(nSouthA, nNorthB, 'sidewalk');
        }
        const cLast = crossings[crossings.length - 1];
        const cLastSouth = cornerMap.get(`${cLast.hi}_${vi}_${sx}_1`);
        if (cLastSouth && southEnd - cLastSouth.y >= 3.2) {
          connectUndirected(cLastSouth, addNode(x, southEnd, 'end'), 'sidewalk');
        }
      }
    }
  }

  return {
    rev: prevRev + 1,
    nodes,
    edges,
    crosswalks
  };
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
      // Yield to pedestrian crossing on crosswalk or standing directly ahead
      const latLim = other.onCrosswalk ? 4.6 : 2.3;
      if (ahead > -0.4 && ahead < 11.5 && lateral < latLim) {
        const gap = ahead - 4.4;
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
 * Return matching zebra crosswalk corridor if (x, y) is inside any intersection crosswalk, else null.
 */
export function isPointInCrosswalk(x, y, world) {
  const cws = world && world.pedNet ? world.pedNet.crosswalks : null;
  if (!cws || cws.length === 0) return null;
  for (const cw of cws) {
    if (x >= cw.x0 && x <= cw.x1 && y >= cw.y0 && y <= cw.y1) {
      return cw;
    }
  }
  return null;
}

/**
 * Return true if (x, y) is on any asphalt roadbed OUTSIDE a painted zebra crosswalk.
 */
export function isPointOnForbiddenRoadbed(x, y, world, pad = 0.32) {
  if (!world || !world.roads || world.roads.length === 0) return false;
  let onAsphalt = false;

  for (const r of world.roads) {
    const { start, end } = getRoadBounds(r);
    const hw = r.width * 0.5 + pad;
    if (r.orient === 'h') {
      if (Math.abs(y - r.pos) < hw && x >= start - pad && x <= end + pad) {
        onAsphalt = true;
        break;
      }
    } else {
      if (Math.abs(x - r.pos) < hw && y >= start - pad && y <= end + pad) {
        onAsphalt = true;
        break;
      }
    }
  }

  if (!onAsphalt && world.trafficNet && world.trafficNet.intersections) {
    for (const inter of world.trafficNet.intersections) {
      if (
        Math.abs(x - inter.x) < inter.wV * 0.5 + pad &&
        Math.abs(y - inter.y) < inter.wH * 0.5 + pad
      ) {
        onAsphalt = true;
        break;
      }
    }
  }

  if (!onAsphalt) return false;
  return !isPointInCrosswalk(x, y, world);
}

/**
 * Return true if (x, y) lies on a concrete sidewalk band along any road or intersection corner apron.
 */
export function isPointOnSidewalkBand(x, y, world) {
  if (!world || !world.roads || world.roads.length === 0) return true;

  for (const r of world.roads) {
    const { start, end } = getRoadBounds(r);
    const hw = r.width * 0.5;
    const minOff = hw + 0.28;
    const maxOff = hw + 2.38;
    if (r.orient === 'h') {
      const d = Math.abs(y - r.pos);
      const s0 = Math.max(1.8, start - 2.35);
      const s1 = Math.min(WORLD_W - 1.8, end + 2.35);
      if (d >= minOff && d <= maxOff && x >= s0 && x <= s1) return true;
    } else {
      const d = Math.abs(x - r.pos);
      const s0 = Math.max(1.8, start - 2.35);
      const s1 = Math.min(WORLD_H - 1.8, end + 2.35);
      if (d >= minOff && d <= maxOff && y >= s0 && y <= s1) return true;
    }
  }

  if (world.trafficNet && world.trafficNet.intersections) {
    for (const inter of world.trafficNet.intersections) {
      const dx = Math.abs(x - inter.x);
      const dy = Math.abs(y - inter.y);
      if (
        dx >= inter.wV * 0.5 + 0.28 && dx <= inter.wV * 0.5 + 2.75 &&
        dy >= inter.wH * 0.5 + 0.28 && dy <= inter.wH * 0.5 + 2.75
      ) {
        return true;
      }
    }
  }

  return false;
}

/**
 * Return true if a pedestrian is permitted to stand/walk at (x, y):
 * - No collision with Buildings, Trees, Lampposts, or Map Boundaries
 * - When roads exist: strictly on Concrete Sidewalks or Zebra Crosswalks (never on the roadbed!)
 */
export function isPointWalkableForPerson(x, y, world) {
  if (checkPersonCollision(x, y, world)) return false;
  if (!world || !world.roads || world.roads.length === 0) return true;
  if (isPointOnForbiddenRoadbed(x, y, world, 0.30)) return false;
  return isPointOnSidewalkBand(x, y, world) || Boolean(isPointInCrosswalk(x, y, world));
}

/**
 * Check if a pedestrian at (x, y) collides with any Building, Tree, Lamppost, or Map Boundary.
 * Returns { hit: true, kind: 'Building'|'Tree'|'Lamppost'|'Boundary', nx, ny } or null if clear.
 */
export function checkPersonCollision(x, y, world, pad = 0.62) {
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

  // 2. Trees (trunk + low-canopy pedestrian clearance)
  for (const tr of world.trees || []) {
    const rTree = Math.max(1.05, Math.min(1.42, (tr.radius || 2.4) * 0.42 + 0.22));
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
    if (d <= 0.54) {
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
 * Snap an arbitrary (x, y) point onto the closest edge in pedNet.
 */
export function snapPointToPedNet(x, y, pedNet, preferredHeading = null, sidewalkOnly = false) {
  if (!pedNet || !pedNet.edges || pedNet.edges.length === 0) return null;
  let best = null;
  let bestScore = Infinity;

  for (const edge of pedNet.edges) {
    if (sidewalkOnly && edge.kind !== 'sidewalk') continue;
    const proj = (x - edge.from.x) * edge.dx + (y - edge.from.y) * edge.dy;
    const clamped = Math.max(0, Math.min(edge.len, proj));
    const px = edge.from.x + edge.dx * clamped;
    const py = edge.from.y + edge.dy * clamped;
    const dist = Math.hypot(x - px, y - py);
    let hdgPenalty = 0;
    if (preferredHeading != null) {
      hdgPenalty = Math.abs(Math.atan2(Math.sin(preferredHeading - edge.angle), Math.cos(preferredHeading - edge.angle))) * 0.35;
    }
    const cwPenalty = edge.kind === 'crosswalk' ? 0.25 : 0;
    const score = dist + hdgPenalty + cwPenalty;
    if (score < bestScore) {
      bestScore = score;
      best = { edge, s: clamped, x: px, y: py, dist };
    }
  }
  return best || snapPointToPedNet(x, y, pedNet, preferredHeading, false);
}

/**
 * Place or snap a pedestrian cleanly onto a concrete sidewalk segment in world.pedNet.
 */
export function assignPersonToSidewalk(person, world, spawnSlotIdx = null) {
  const pedNet = world && world.pedNet;
  if (!pedNet || pedNet.edges.length === 0) {
    person.ped = null;
    return;
  }

  let chosenEdge = null;
  let s = 0;

  if (spawnSlotIdx != null && person._justSpawned) {
    const swEdges = pedNet.edges.filter((e) => e.kind === 'sidewalk' && e.len >= 6.0);
    const pool = swEdges.length > 0 ? swEdges : pedNet.edges;
    chosenEdge = pool[(spawnSlotIdx * 3) % pool.length];
    const fracs = [0.5, 0.3, 0.7, 0.2, 0.8];
    s = chosenEdge.len * 0.5;
    for (const f of fracs) {
      const candS = chosenEdge.len * f;
      const cx = chosenEdge.from.x + chosenEdge.dx * candS;
      const cy = chosenEdge.from.y + chosenEdge.dy * candS;
      if (!checkPersonCollision(cx, cy, world)) {
        s = candS;
        break;
      }
    }
    person._justSpawned = false;
  } else {
    const inCw = Boolean(isPointInCrosswalk(person.x, person.y, world));
    const snap = snapPointToPedNet(person.x, person.y, pedNet, person.heading, !inCw);
    if (!snap) return;
    chosenEdge = snap.edge;
    s = snap.s;
  }

  person.x = chosenEdge.from.x + chosenEdge.dx * s;
  person.y = chosenEdge.from.y + chosenEdge.dy * s;
  person.heading = chosenEdge.angle;
  person.waitingCrosswalk = false;
  person.onCrosswalk = chosenEdge.kind === 'crosswalk';
  person.ped = {
    netRev: pedNet.rev,
    edge: chosenEdge,
    s,
    edgeQueue: null,
    finalS: null,
    waitingCrosswalk: false
  };
}

function isPedEdgeBlocked(edge, world) {
  const samples = Math.max(2, Math.ceil(edge.len / 2.2));
  for (let i = 1; i < samples; i++) {
    const d = (i / samples) * edge.len;
    if (checkPersonCollision(edge.from.x + edge.dx * d, edge.from.y + edge.dy * d, world)) {
      return true;
    }
  }
  return false;
}

/**
 * Plan a sidewalk-and-crosswalk-only shortest path (Dijkstra) to a clicked destination!
 * Pedestrians walk along the sidewalk, cross streets ONLY at zebra crosswalks, and reach the target sidewalk.
 */
export function planPersonWaypoint(person, targetX, targetY, world) {
  const pedNet = world && world.pedNet;
  if (!pedNet || pedNet.edges.length === 0) {
    person.waypoint = {
      x: Math.max(2.5, Math.min(WORLD_W - 2.5, targetX)),
      y: Math.max(2.5, Math.min(WORLD_H - 2.5, targetY))
    };
    return;
  }

  if (!person.ped || person.ped.netRev !== pedNet.rev) {
    assignPersonToSidewalk(person, world);
  }
  const startEdge = person.ped.edge;
  const startS = person.ped.s;
  const goal = snapPointToPedNet(targetX, targetY, pedNet, null, true) || snapPointToPedNet(targetX, targetY, pedNet);
  if (!goal) return;

  person.waypoint = { x: goal.x, y: goal.y };
  person.ped.waitingCrosswalk = false;
  person.waitingCrosswalk = false;

  // Same physical sidewalk/crosswalk segment
  if (goal.edge.id === startEdge.id) {
    if (goal.s >= startS) {
      person.ped.edge = startEdge;
      person.ped.s = startS;
      person.ped.edgeQueue = [];
      person.ped.finalS = goal.s;
    } else {
      person.ped.edge = startEdge.rev;
      person.ped.s = Math.max(0, startEdge.len - startS);
      person.ped.edgeQueue = [];
      person.ped.finalS = Math.max(0, startEdge.len - goal.s);
    }
    person.heading = person.ped.edge.angle;
    return;
  }
  if (goal.edge.id === startEdge.rev.id) {
    const goalSOnStart = startEdge.len - goal.s;
    if (goalSOnStart >= startS) {
      person.ped.edge = startEdge;
      person.ped.s = startS;
      person.ped.edgeQueue = [];
      person.ped.finalS = goalSOnStart;
    } else {
      person.ped.edge = startEdge.rev;
      person.ped.s = Math.max(0, startEdge.len - startS);
      person.ped.edgeQueue = [];
      person.ped.finalS = goal.s;
    }
    person.heading = person.ped.edge.angle;
    return;
  }

  // Dijkstra shortest path over pedNet nodes
  const dist = new Map();
  const prevEdge = new Map();
  const firstChoice = new Map(); // node.id -> { edge, s }
  const visited = new Set();

  const seedA = startEdge.to;
  const costA = Math.max(0, startEdge.len - startS) + (isPedEdgeBlocked(startEdge, world) ? 5000 : 0);
  dist.set(seedA.id, costA);
  firstChoice.set(seedA.id, { edge: startEdge, s: startS });

  const seedB = startEdge.from;
  const costB = Math.max(0, startS) + (isPedEdgeBlocked(startEdge.rev, world) ? 5000 : 0);
  if (!dist.has(seedB.id) || costB < dist.get(seedB.id)) {
    dist.set(seedB.id, costB);
    firstChoice.set(seedB.id, { edge: startEdge.rev, s: Math.max(0, startEdge.len - startS) });
  }

  while (visited.size < pedNet.nodes.length) {
    let u = null;
    let bestD = Infinity;
    for (const node of pedNet.nodes) {
      if (visited.has(node.id)) continue;
      const d = dist.get(node.id);
      if (d !== undefined && d < bestD) {
        bestD = d;
        u = node;
      }
    }
    if (!u) break;
    visited.add(u.id);

    for (const e of u.edges) {
      const penalty = isPedEdgeBlocked(e, world) ? 5000 : 0;
      const nd = bestD + e.len + penalty;
      const cur = dist.get(e.to.id);
      if (cur === undefined || nd < cur) {
        dist.set(e.to.id, nd);
        prevEdge.set(e.to.id, e);
        firstChoice.set(e.to.id, firstChoice.get(u.id));
      }
    }
  }

  // Evaluate arriving at goal via goal.edge.from (-> goal.edge) vs goal.edge.to (-> goal.edge.rev)
  const cand1Cost = (dist.has(goal.edge.from.id) ? dist.get(goal.edge.from.id) : Infinity) + goal.s;
  const cand2Cost = (dist.has(goal.edge.to.id) ? dist.get(goal.edge.to.id) : Infinity) + (goal.edge.len - goal.s);

  let endNode = null;
  let lastEdge = null;
  let finalS = 0;

  if (cand1Cost <= cand2Cost && cand1Cost < Infinity) {
    endNode = goal.edge.from;
    lastEdge = goal.edge;
    finalS = goal.s;
  } else if (cand2Cost < Infinity) {
    endNode = goal.edge.to;
    lastEdge = goal.edge.rev;
    finalS = Math.max(0, goal.edge.len - goal.s);
  } else {
    // Disconnected custom road island: walk to closest point on current connected component
    person.waypoint = null;
    return;
  }

  const starter = firstChoice.get(endNode.id);
  const chain = [];
  let curId = endNode.id;
  while (prevEdge.has(curId)) {
    const e = prevEdge.get(curId);
    chain.unshift(e);
    curId = e.from.id;
  }
  chain.push(lastEdge);

  person.ped.edge = starter.edge;
  person.ped.s = starter.s;
  person.ped.edgeQueue = chain;
  person.ped.finalS = finalS;
  person.heading = starter.edge.angle;
}

/**
 * True when pedestrian has a safe WALK phase across a zebra crosswalk (conflicting car signal is RED or 0 cars).
 */
function canCrossCrosswalk(edge, world) {
  if (!edge || edge.kind !== 'crosswalk' || !edge.inter) return true;
  const hasCars = (world.receivers || []).some((r) => r.rxType === 'car');
  if (!hasCars) return true;
  const carLight = edge.trafficAxis === 'ew' ? edge.inter.ewState : edge.inter.nsState;
  return carLight === 'red';
}

/**
 * Pick the next sidewalk or zebra-crosswalk edge when an autonomous pedestrian reaches a node.
 */
function chooseNextPedEdge(inEdge, world) {
  const node = inEdge.to;
  if (!node || node.edges.length === 0) return inEdge.rev;
  if (node.edges.length === 1) return node.edges[0];

  let candidates = node.edges.filter((e) => e.id !== inEdge.rev.id);
  const clearCands = candidates.filter(
    (e) => !checkPersonCollision(e.from.x + e.dx * Math.min(1.4, e.len * 0.5), e.from.y + e.dy * Math.min(1.4, e.len * 0.5), world)
  );
  if (clearCands.length > 0) candidates = clearCands;
  if (candidates.length === 0) return inEdge.rev;

  const weights = candidates.map((e) => {
    if (inEdge.kind === 'crosswalk') {
      // Just finished crossing a crosswalk -> prefer strolling down a sidewalk on this new side!
      return e.kind === 'sidewalk' ? 4.2 : 0.45;
    }
    if (e.kind === 'crosswalk') {
      return canCrossCrosswalk(e, world) ? 2.9 : 0.65;
    }
    return 1.5;
  });

  const total = weights.reduce((a, b) => a + b, 0);
  let r = Math.random() * total;
  for (let i = 0; i < candidates.length; i++) {
    r -= weights[i];
    if (r <= 0) return candidates[i];
  }
  return candidates[candidates.length - 1];
}

/**
 * Pick a guaranteed clear new walking direction away from a collided Tree, Lamppost, or Building
 * while respecting sidewalk-only / crosswalk-only rules when roads exist.
 */
export function chooseClearPersonHeading(person, hit, world) {
  const inHdg = person.heading || 0;
  const hasRoads = Boolean(world && world.roads && world.roads.length > 0);
  if (hasRoads && person.ped && person.ped.edge && person.ped.edge.rev) {
    return person.ped.edge.rev.angle;
  }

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
    inHdg + Math.PI,
    reflAng + sign * 0.45,
    reflAng - sign * 0.45,
    awayAng + sign * 0.72,
    awayAng - sign * 0.72,
    reflAng,
    awayAng + sign * 1.25,
    awayAng - sign * 1.25,
    awayAng
  ];

  for (const cand of candidates) {
    const diff = Math.abs(Math.atan2(Math.sin(cand - inHdg), Math.cos(cand - inHdg)));
    if (diff < 0.35) continue;
    const tx1 = person.x + Math.cos(cand) * 1.2;
    const ty1 = person.y + Math.sin(cand) * 1.2;
    const tx2 = person.x + Math.cos(cand) * 2.2;
    const ty2 = person.y + Math.sin(cand) * 2.2;
    if (isPointWalkableForPerson(tx1, ty1, world) && isPointWalkableForPerson(tx2, ty2, world)) {
      return Math.atan2(Math.sin(cand), Math.cos(cand));
    }
  }
  return Math.atan2(Math.sin(inHdg + Math.PI), Math.cos(inHdg + Math.PI));
}

/**
 * Step autonomous or waypoint pedestrian walking:
 * - When roads exist: walks STRICTLY on concrete sidewalks and crosses streets EXCLUSIVELY on zebra crosswalks!
 * - Whenever a person hits a Tree, Lamppost, or Building, they STOP and CHANGE DIRECTION along the sidewalk!
 */
export function stepPersonWalking(person, world, dt) {
  if (person.turnNoticeTimer > 0) {
    person.turnNoticeTimer = Math.max(0, person.turnNoticeTimer - dt);
  }

  const pedNet = world && world.pedNet;
  const useSidewalkNet = Boolean(pedNet && pedNet.edges && pedNet.edges.length > 0);

  if (useSidewalkNet) {
    if (!person.ped || person.ped.netRev !== pedNet.rev) {
      assignPersonToSidewalk(person, world);
      if (!person.ped) return false;
    }

    const ped = person.ped;

    // If a newly placed obstacle overlaps current sidewalk position, slide along sidewalk & reverse!
    const curHit = checkPersonCollision(person.x, person.y, world);
    if (curHit) {
      const e = ped.edge;
      let cleared = false;
      for (const dirSign of [-1, 1]) {
        for (let stepM = 0.4; stepM <= 3.6; stepM += 0.4) {
          const testS = Math.max(0, Math.min(e.len, ped.s + dirSign * stepM));
          const tx = e.from.x + e.dx * testS;
          const ty = e.from.y + e.dy * testS;
          if (!checkPersonCollision(tx, ty, world)) {
            ped.s = testS;
            person.x = tx;
            person.y = ty;
            cleared = true;
            break;
          }
        }
        if (cleared) break;
      }
      ped.edge = e.rev;
      ped.s = Math.max(0, e.len - ped.s);
      ped.edgeQueue = null;
      ped.finalS = null;
      ped.waitingCrosswalk = false;
      person.waypoint = null;
      person.waitingCrosswalk = false;
      person.currentSpeed = 0;
      person.pauseTimer = 0.55;
      person.lastObstacleHit = curHit.kind;
      person.turnNoticeTimer = 1.8;
      person.heading = ped.edge.angle;
      return true;
    }

    // Hold complete stop while pausing at a Tree, Lamppost, or Building before reversing along sidewalk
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

    // Wait at sidewalk curb if about to enter a zebra crosswalk while conflicting cars have green/yellow
    if (ped.waitingCrosswalk) {
      if (canCrossCrosswalk(ped.edge, world)) {
        ped.waitingCrosswalk = false;
        person.waitingCrosswalk = false;
      } else {
        person.x = ped.edge.from.x;
        person.y = ped.edge.from.y;
        person.heading = ped.edge.angle;
        person.currentSpeed = 0;
        person.waitingCrosswalk = true;
        person.onCrosswalk = false;
        return false;
      }
    }

    const edge = ped.edge;
    const isFinalWaypointEdge = Boolean(
      person.waypoint && (!ped.edgeQueue || ped.edgeQueue.length === 0) && ped.finalS != null
    );
    const limitS = isFinalWaypointEdge ? ped.finalS : edge.len;
    const nextS = Math.min(limitS, ped.s + spd * dt);
    const nx = edge.from.x + edge.dx * nextS;
    const ny = edge.from.y + edge.dy * nextS;

    // Obstacle check along sidewalk (Tree, Lamppost, Building, Boundary) -> STOP and reverse along sidewalk!
    const hit = checkPersonCollision(nx, ny, world);
    if (hit) {
      person.currentSpeed = 0;
      person.pauseTimer = 0.55;
      person.lastObstacleHit = hit.kind;
      person.turnNoticeTimer = 1.8;
      ped.edge = edge.rev;
      ped.s = Math.max(0, edge.len - ped.s);
      ped.edgeQueue = null;
      ped.finalS = null;
      ped.waitingCrosswalk = false;
      person.waitingCrosswalk = false;
      person.onCrosswalk = ped.edge.kind === 'crosswalk';
      person.waypoint = null;
      person.heading = ped.edge.angle;
      return true;
    }

    ped.s = nextS;
    person.x = nx;
    person.y = ny;
    person.heading = edge.angle;
    person.currentSpeed = spd;
    person.waitingCrosswalk = false;
    person.onCrosswalk = edge.kind === 'crosswalk';

    if (nextS >= limitS - 1e-4) {
      if (isFinalWaypointEdge) {
        person.waypoint = null;
        ped.finalS = null;
        ped.edgeQueue = null;
        if (!person.autoMove) person.currentSpeed = 0;
      } else if (ped.edgeQueue && ped.edgeQueue.length > 0) {
        const nextEdge = ped.edgeQueue.shift();
        ped.edge = nextEdge;
        ped.s = 0;
        person.heading = nextEdge.angle;
        if (nextEdge.kind === 'crosswalk' && !canCrossCrosswalk(nextEdge, world)) {
          ped.waitingCrosswalk = true;
          person.waitingCrosswalk = true;
          person.onCrosswalk = false;
          person.currentSpeed = 0;
        }
      } else {
        const nextEdge = chooseNextPedEdge(edge, world);
        ped.edge = nextEdge;
        ped.s = 0;
        person.heading = nextEdge.angle;
        if (nextEdge.kind === 'crosswalk' && !canCrossCrosswalk(nextEdge, world)) {
          ped.waitingCrosswalk = true;
          person.waitingCrosswalk = true;
          person.onCrosswalk = false;
          person.currentSpeed = 0;
        }
      }
    }
    return true;
  }

  // Fallback ONLY for an empty Blank Map before any roads/sidewalks have been drawn:
  person.waitingCrosswalk = false;
  person.onCrosswalk = false;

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
