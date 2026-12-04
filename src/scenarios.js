// Smart-City World Dimensions (meters)
export const WORLD_W = 140;
export const WORLD_H = 92;

export const MATERIALS = {
  concrete: { name: 'Concrete',   lossDb: 22, refl: 0.45, color: '#1e293b', topColor: '#334155', stroke: '#475569', defaultH: 20 },
  steel:    { name: 'Reinforced', lossDb: 28, refl: 0.62, color: '#172033', topColor: '#293548', stroke: '#64748b', defaultH: 30 },
  glass:    { name: 'Glass Tower',lossDb: 15, refl: 0.55, color: '#142c44', topColor: '#22476b', stroke: '#38bdf8', defaultH: 27 },
  brick:    { name: 'Brick',      lossDb: 18, refl: 0.36, color: '#2b1e25', topColor: '#442f39', stroke: '#8c6278', defaultH: 15 }
};

export const RX_PALETTE = ['#34d399', '#f472b6', '#fbbf24', '#a78bfa', '#22d3ee', '#fb7185'];

let uidCounter = 1;
export function nextId(prefix = 'id') {
  return `${prefix}_${uidCounter++}`;
}

export function makeBuilding(x, y, w, h, material = 'concrete', label = '', height = null) {
  const mat = MATERIALS[material] || MATERIALS.concrete;
  const seed = Math.abs(Math.round(x * 7 + y * 13 + w * 3));
  const autoH = Math.round(mat.defaultH + (seed % 9) - 3 + Math.min(8, (w * h) / 75));
  return {
    id: nextId('bldg'),
    x,
    y,
    w,
    h,
    height: height != null ? height : Math.max(12, Math.min(38, autoH)),
    material,
    lossDb: mat.lossDb,
    refl: mat.refl,
    label
  };
}

export function makeTree(x, y, kind = null, height = null) {
  const seed = Math.abs(Math.round(x * 11 + y * 17));
  const k = kind || (seed % 3 === 0 ? 'pine' : 'deciduous');
  const h = height != null ? height : (k === 'pine' ? 8.5 + (seed % 4) : 6.5 + (seed % 3.5));
  return {
    id: nextId('tree'),
    x,
    y,
    kind: k,
    height: h,
    radius: k === 'pine' ? 2.1 : 2.6 + (seed % 10) * 0.08
  };
}

export function makeTx(x, y, label = 'Tx 1', z = 18, angleDeg = 42) {
  return {
    id: nextId('tx'),
    kind: 'tx',
    label,
    x,
    y,
    z,
    angle: (angleDeg * Math.PI) / 180,
    powerOffsetDb: 0,
    active: true
  };
}

export function makeRis(x, y, angleDeg = 135, label = 'RIS 1', z = 14) {
  return {
    id: nextId('ris'),
    kind: 'ris',
    label,
    x,
    y,
    z,
    angle: (angleDeg * Math.PI) / 180,
    active: true
  };
}

export function makeUav(x, y, z = 30, role = 'ris', label = 'UAV 1', flightMode = 'orbit') {
  return {
    id: nextId('uav'),
    kind: 'uav',
    label,
    x,
    y,
    z,
    role, // 'ris' (Aerial RIS-UAV) or 'bs' (Aerial BS-UAV)
    flightMode, // 'hover' | 'orbit' | 'follow' | 'manual'
    angle: (135 * Math.PI) / 180,
    speed: 7.5,
    orbitCenter: { x, y },
    orbitRadius: 12,
    orbitPhase: 0,
    heading: 0,
    active: true
  };
}

export function makeReceiver(type, x, y, label, colorIdx = 0, route = null, heading = 0) {
  const isCar = type === 'car';
  return {
    id: nextId('rx'),
    kind: 'rx',
    rxType: isCar ? 'car' : 'person',
    label,
    x,
    y,
    z: isCar ? 1.5 : 1.65,
    heading,
    speed: isCar ? 10.5 : 2.2,
    currentSpeed: isCar ? 8.0 : 2.2,
    braking: false,
    autoMove: true,
    route: route || [
      { x, y },
      { x: Math.min(WORLD_W - 10, x + 20), y }
    ],
    routeProgress: 0,
    waypoint: null, // Manual click-to-move destination
    traffic: null,  // Managed by src/traffic.js for cars
    _justSpawned: false,
    color: RX_PALETTE[colorIdx % RX_PALETTE.length]
  };
}

export function getRoadBounds(r) {
  const maxSpan = r.orient === 'h' ? WORLD_W : WORLD_H;
  const start = r.start != null ? r.start : 0;
  const end = r.end != null ? r.end : maxSpan;
  return { start: Math.min(start, end), end: Math.max(start, end) };
}

export function roadsCross(hr, vr) {
  if (!hr || !vr || hr.orient !== 'h' || vr.orient !== 'v') return false;
  const hb = getRoadBounds(hr);
  const vb = getRoadBounds(vr);
  const padX = (vr.width || 10) * 0.5 + 1.0;
  const padY = (hr.width || 10) * 0.5 + 1.0;
  return (
    vr.pos >= hb.start - padX &&
    vr.pos <= hb.end + padX &&
    hr.pos >= vb.start - padY &&
    hr.pos <= vb.end + padY
  );
}

export function makeRoad(orient, pos, start = null, end = null, width = 10, isCustom = true) {
  const maxSpan = orient === 'h' ? WORLD_W : WORLD_H;
  const maxPos = orient === 'h' ? WORLD_H : WORLD_W;
  const s0 = start != null ? Math.max(0, Math.min(maxSpan, start)) : 0;
  const e0 = end != null ? Math.max(0, Math.min(maxSpan, end)) : maxSpan;
  return {
    id: nextId('road'),
    orient,
    pos: Math.max(7, Math.min(maxPos - 7, pos)),
    start: Math.min(s0, e0),
    end: Math.max(s0, e0),
    width,
    lanes: 2,
    isCustom
  };
}

export function generateStreetlamps(roads) {
  const lamps = [];
  const hRoads = (roads || []).filter((r) => r.orient === 'h');
  const vRoads = (roads || []).filter((r) => r.orient === 'v');

  for (const r of hRoads) {
    const { start, end } = getRoadBounds(r);
    const yTop = r.pos - r.width * 0.5 - 1.3;
    const yBot = r.pos + r.width * 0.5 + 1.3;
    for (let x = Math.max(8, start + 6); x <= Math.min(WORLD_W - 8, end - 6); x += 26) {
      const nearV = vRoads.some((vr) => roadsCross(r, vr) && Math.abs(x - vr.pos) < vr.width * 0.5 + 4.5);
      if (nearV) continue;
      if (yTop > 2) lamps.push({ x, y: yTop, dir: 1, axis: 'z' });
      const x2 = x + 13 <= Math.min(WORLD_W - 6, end - 4) ? x + 13 : x;
      const nearV2 = vRoads.some((vr) => roadsCross(r, vr) && Math.abs(x2 - vr.pos) < vr.width * 0.5 + 4.5);
      if (!nearV2 && yBot < WORLD_H - 2) lamps.push({ x: x2, y: yBot, dir: -1, axis: 'z' });
    }
  }

  for (const r of vRoads) {
    if (!r.isCustom) continue;
    const { start, end } = getRoadBounds(r);
    const xLeft = r.pos - r.width * 0.5 - 1.3;
    const xRight = r.pos + r.width * 0.5 + 1.3;
    for (let y = Math.max(8, start + 6); y <= Math.min(WORLD_H - 8, end - 6); y += 26) {
      const nearH = hRoads.some((hr) => roadsCross(hr, r) && Math.abs(y - hr.pos) < hr.width * 0.5 + 4.5);
      if (nearH) continue;
      if (xLeft > 2) lamps.push({ x: xLeft, y, dir: 1, axis: 'x' });
      const y2 = y + 13 <= Math.min(WORLD_H - 6, end - 4) ? y + 13 : y;
      const nearH2 = hRoads.some((hr) => roadsCross(hr, r) && Math.abs(y2 - hr.pos) < hr.width * 0.5 + 4.5);
      if (!nearH2 && xRight < WORLD_W - 2) lamps.push({ x: xRight, y: y2, dir: -1, axis: 'x' });
    }
  }
  return lamps;
}

function pointInAnyRect(x, y, rects, pad = 0) {
  for (const r of rects) {
    if (x >= r.x - pad && x <= r.x + r.w + pad && y >= r.y - pad && y <= r.y + r.h + pad) return true;
  }
  return false;
}

export function pointOnRoad(x, y, roads, pad = 2.0) {
  for (const r of roads || []) {
    const hw = r.width * 0.5 + pad;
    const { start, end } = getRoadBounds(r);
    if (r.orient === 'h' && Math.abs(y - r.pos) <= hw && x >= start - pad && x <= end + pad) return true;
    if (r.orient === 'v' && Math.abs(x - r.pos) <= hw && y >= start - pad && y <= end + pad) return true;
  }
  return false;
}

export function getScenario(key) {
  uidCounter = 1;

  if (key === 'blank') {
    return {
      name: 'Blank Map (Custom City Builder)',
      isBlankMap: true,
      mapRevision: 1,
      roads: [],
      parks: [],
      buildings: [],
      trees: [],
      lamps: [],
      transmitters: [makeTx(10, 10, 'Tx 1 (gNB)', 18)],
      rises: [makeRis(130, 10, 135, 'RIS 1', 14)],
      uavs: [],
      receivers: [
        makeReceiver('car', 24, 48, 'Car 1', 0, null, 0),
        makeReceiver('person', 18, 62, 'Person 1', 1, [
          { x: 14, y: 58 }, { x: 28, y: 58 }, { x: 28, y: 70 }, { x: 14, y: 70 }
        ], 0)
      ]
    };
  }

  // Common clean multi-avenue city grid for Downtown & Highway
  if (key === 'highway') {
    const roads = [
      { orient: 'h', pos: 20, width: 11, lanes: 2 },
      { orient: 'h', pos: 70, width: 12, lanes: 2 },
      { orient: 'v', pos: 22, width: 10, lanes: 2 },
      { orient: 'v', pos: 116, width: 10, lanes: 2 }
    ];
    const parks = [
      { x: 32, y: 3, w: 32, h: 9, name: 'North Promenade' },
      { x: 76, y: 80, w: 32, h: 9, name: 'South Green' }
    ];
    const buildings = [
      // Massive central skyline canyon between North & South highways
      makeBuilding(32, 30, 18, 28, 'steel', 'Apex Tower', 34),
      makeBuilding(54, 30, 20, 28, 'glass', 'Skyline Plaza', 31),
      makeBuilding(78, 30, 20, 26, 'steel', 'Metro Center', 33),
      makeBuilding(100, 32, 8, 24, 'concrete', 'East Annex', 22),
      // North perimeter blocks
      makeBuilding(68, 2, 18, 10, 'concrete', 'N-Block 1', 18),
      makeBuilding(90, 2, 18, 10, 'glass', 'N-Glass', 24),
      makeBuilding(3, 2, 11, 10, 'brick', 'NW Hall', 16),
      makeBuilding(124, 2, 13, 11, 'concrete', 'NE Tower', 22),
      // West & East canyon walls
      makeBuilding(3, 30, 11, 16, 'brick', 'West 1', 17),
      makeBuilding(3, 49, 11, 12, 'concrete', 'West 2', 19),
      makeBuilding(125, 30, 12, 16, 'steel', 'East 1', 26),
      makeBuilding(125, 49, 12, 13, 'glass', 'East 2', 24),
      // South perimeter
      makeBuilding(32, 80, 18, 9, 'concrete', 'South A', 18),
      makeBuilding(54, 80, 18, 9, 'brick', 'South B', 15),
      makeBuilding(125, 80, 12, 9, 'concrete', 'SE Block', 19)
    ];

    const trees = [
      // Avenue tree lines & parks
      ...[35, 43, 51, 59].map((x) => makeTree(x, 7.5)),
      ...[80, 88, 96, 104].map((x) => makeTree(x, 84.5)),
      ...[34, 48, 62, 76, 90, 104].map((x) => makeTree(x, 27.2, 'deciduous', 7)),
      ...[34, 48, 62, 76, 90, 104].map((x) => makeTree(x, 61.8, 'pine', 8.5)),
      makeTree(15, 79, 'deciduous'),
      makeTree(29, 79, 'pine')
    ];

    return {
      name: 'Highway Canyon + Aerial UAV',
      roads,
      parks,
      buildings,
      trees,
      lamps: generateStreetlamps(roads),
      transmitters: [makeTx(17, 17, 'Tx 1 (gNB)', 18)],
      rises: [makeRis(114, 15, 132, 'RIS 1', 14)],
      uavs: [makeUav(72, 66, 34, 'ris', 'UAV 1', 'orbit')],
      receivers: [
        makeReceiver('car', 56, 72.5, 'Car 1', 0, [
          { x: 24, y: 72.5 }, { x: 114, y: 72.5 }, { x: 114, y: 67.5 }, { x: 24, y: 67.5 }
        ], 0),
        makeReceiver('car', 98, 67.5, 'Car 2', 1, [
          { x: 118.5, y: 68 }, { x: 118.5, y: 20 }, { x: 113.5, y: 20 }, { x: 113.5, y: 68 }
        ], -Math.PI / 2),
        makeReceiver('person', 82, 77.5, 'Person 1', 2, [
          { x: 64, y: 77.5 }, { x: 106, y: 77.5 }
        ], 0)
      ]
    };
  }

  if (key === 'park') {
    const roads = [
      { orient: 'h', pos: 18, width: 10, lanes: 2 },
      { orient: 'h', pos: 74, width: 10, lanes: 2 },
      { orient: 'v', pos: 20, width: 10, lanes: 2 },
      { orient: 'v', pos: 118, width: 10, lanes: 2 }
    ];
    const parks = [
      { x: 56, y: 28, w: 34, h: 36, name: 'Central Park' }
    ];
    const buildings = [
      makeBuilding(29, 28, 22, 16, 'steel', 'West Tower', 30),
      makeBuilding(29, 48, 22, 16, 'concrete', 'Civic Hall', 22),
      makeBuilding(94, 28, 16, 16, 'glass', 'Parkview A', 28),
      makeBuilding(94, 48, 16, 16, 'brick', 'Parkview B', 18),
      // Perimeter city blocks
      makeBuilding(30, 2, 20, 9, 'glass', 'North 1', 24),
      makeBuilding(56, 2, 26, 9, 'concrete', 'North 2', 20),
      makeBuilding(88, 2, 22, 9, 'brick', 'North 3', 16),
      makeBuilding(30, 82, 22, 8, 'concrete', 'South 1', 17),
      makeBuilding(60, 82, 28, 8, 'glass', 'South 2', 22),
      makeBuilding(94, 82, 18, 8, 'concrete', 'South 3', 19),
      makeBuilding(3, 28, 10, 18, 'brick', 'W1', 16),
      makeBuilding(3, 50, 10, 16, 'concrete', 'W2', 20),
      makeBuilding(126, 28, 11, 18, 'steel', 'E1', 27),
      makeBuilding(126, 50, 11, 16, 'glass', 'E2', 25)
    ];

    const trees = [
      // Lush Central Park canopy (creates real foliage attenuation!)
      makeTree(61, 33, 'deciduous', 9), makeTree(70, 32, 'pine', 10), makeTree(79, 34, 'deciduous', 8.5), makeTree(86, 33, 'pine', 9.5),
      makeTree(60, 43, 'pine', 10),     makeTree(69, 45, 'deciduous', 9), makeTree(78, 43, 'deciduous', 8), makeTree(85, 45, 'deciduous', 9),
      makeTree(62, 55, 'deciduous', 8.5), makeTree(72, 57, 'pine', 10), makeTree(82, 56, 'deciduous', 9), makeTree(86, 60, 'pine', 9),
      // Street boulevard trees
      ...[32, 46, 98, 108].map((x) => makeTree(x, 25.2, 'deciduous', 7)),
      ...[32, 46, 98, 108].map((x) => makeTree(x, 66.5, 'deciduous', 7)),
      makeTree(13, 82, 'pine'), makeTree(128, 10, 'deciduous')
    ];

    return {
      name: 'Central Park & Foliage Fading',
      roads,
      parks,
      buildings,
      trees,
      lamps: generateStreetlamps(roads),
      transmitters: [makeTx(16, 16, 'Tx 1 (gNB)', 18)],
      rises: [makeRis(115, 14, 134, 'RIS 1', 15)],
      uavs: [],
      receivers: [
        makeReceiver('person', 73, 50, 'Person 1', 0, [
          { x: 64, y: 38 }, { x: 82, y: 38 }, { x: 82, y: 60 }, { x: 64, y: 60 }
        ], 0),
        makeReceiver('car', 86, 76.2, 'Car 1', 1, [
          { x: 22, y: 76.2 }, { x: 116, y: 76.2 }, { x: 116, y: 71.8 }, { x: 22, y: 71.8 }
        ], 0)
      ]
    };
  }

  if (key === 'midtown') {
    const roads = [
      { orient: 'h', pos: 18, width: 10, lanes: 2 },
      { orient: 'h', pos: 50, width: 10, lanes: 2 },
      { orient: 'h', pos: 80, width: 9,  lanes: 2 },
      { orient: 'v', pos: 24, width: 10, lanes: 2 },
      { orient: 'v', pos: 72, width: 10, lanes: 2 },
      { orient: 'v', pos: 118, width: 10, lanes: 2 }
    ];
    const parks = [
      { x: 81, y: 58, w: 28, h: 14, name: 'Midtown Plaza' }
    ];
    const buildings = [
      makeBuilding(33, 26, 15, 16, 'steel', 'Mid A1', 30),
      makeBuilding(51, 26, 13, 16, 'glass', 'Mid A2', 26),
      makeBuilding(81, 26, 14, 16, 'concrete', 'Mid B1', 24),
      makeBuilding(98, 26, 12, 16, 'steel', 'Mid B2', 32),
      makeBuilding(33, 58, 16, 14, 'brick', 'Loft 1', 17),
      makeBuilding(52, 58, 12, 14, 'concrete', 'Loft 2', 21),
      // Perimeter blocks
      makeBuilding(34, 2, 28, 9, 'glass', 'N-Row 1', 23),
      makeBuilding(82, 2, 26, 9, 'concrete', 'N-Row 2', 19),
      makeBuilding(3, 26, 13, 16, 'concrete', 'W-Block 1', 18),
      makeBuilding(3, 58, 13, 14, 'brick', 'W-Block 2', 15),
      makeBuilding(126, 26, 11, 16, 'glass', 'E-Tower 1', 27),
      makeBuilding(126, 58, 11, 14, 'steel', 'E-Tower 2', 25)
    ];

    const trees = [
      makeTree(84, 62, 'deciduous', 7.5), makeTree(92, 61, 'pine', 9), makeTree(101, 62, 'deciduous', 8),
      makeTree(86, 69, 'pine', 8.5),      makeTree(96, 69, 'deciduous', 7.5), makeTree(106, 68, 'deciduous', 8),
      makeTree(14, 10, 'deciduous'), makeTree(66, 9, 'pine'), makeTree(112, 9, 'deciduous'),
      makeTree(38, 88, 'deciduous'), makeTree(60, 88, 'pine'), makeTree(95, 88, 'deciduous')
    ];

    return {
      name: 'Dense Midtown Grid (2 RIS)',
      roads,
      parks,
      buildings,
      trees,
      lamps: generateStreetlamps(roads),
      transmitters: [makeTx(18, 14, 'Tx 1 (gNB)', 19)],
      rises: [
        makeRis(74, 14, 115, 'RIS 1', 14),
        makeRis(115, 47, 142, 'RIS 2', 14)
      ],
      uavs: [],
      receivers: [
        makeReceiver('car', 56, 52.2, 'Car 1', 0, [
          { x: 26, y: 52.2 }, { x: 116, y: 52.2 }, { x: 116, y: 47.8 }, { x: 26, y: 47.8 }
        ], 0),
        makeReceiver('person', 94, 65, 'Person 1', 1, [
          { x: 83, y: 65 }, { x: 106, y: 65 }, { x: 106, y: 73 }, { x: 83, y: 73 }
        ], 0)
      ]
    };
  }

  // Default: 'downtown' — Smart-City Downtown Avenue
  const roads = [
    { orient: 'h', pos: 20, width: 11, lanes: 2 },
    { orient: 'h', pos: 70, width: 11, lanes: 2 },
    { orient: 'v', pos: 20, width: 10, lanes: 2 },
    { orient: 'v', pos: 114, width: 11, lanes: 2 }
  ];
  const parks = [
    { x: 64, y: 48, w: 22, h: 14, name: 'Civic Park' },
    { x: 30, y: 3,  w: 24, h: 9,  name: 'North Plaza' }
  ];
  const buildings = [
    // Central downtown skyscraper cluster blocking direct Tx -> Car & Person
    makeBuilding(30, 30, 19, 17, 'steel', 'Horizon Tower', 32),
    makeBuilding(53, 30, 17, 15, 'glass', 'Vertex HQ', 28),
    makeBuilding(30, 50, 16, 12, 'brick', 'Old Exchange', 16),
    makeBuilding(49, 49, 12, 13, 'concrete', 'Metro Annex', 21),
    makeBuilding(89, 32, 15, 16, 'glass', 'East Atrium', 25),
    // North avenue blocks
    makeBuilding(58, 2, 22, 10, 'concrete', 'North 1', 19),
    makeBuilding(84, 2, 20, 10, 'glass', 'North 2', 23),
    makeBuilding(3, 2, 9, 10, 'brick', 'NW Corner', 15),
    makeBuilding(124, 2, 13, 10, 'concrete', 'NE Corner', 21),
    // West flank blocks
    makeBuilding(3, 30, 10, 16, 'concrete', 'West 1', 18),
    makeBuilding(3, 49, 10, 13, 'brick', 'West 2', 15),
    // South avenue reflectors
    makeBuilding(29, 80, 22, 9, 'concrete', 'South 1', 18),
    makeBuilding(55, 80, 24, 9, 'glass', 'South 2', 22),
    makeBuilding(84, 80, 22, 9, 'brick', 'South 3', 16),
    // East flank blocks
    makeBuilding(124, 30, 13, 17, 'steel', 'East Tower', 27),
    makeBuilding(124, 50, 13, 13, 'concrete', 'East Hall', 20)
  ];

  const trees = [
    // Civic Park trees
    makeTree(67, 52, 'deciduous', 8.5), makeTree(74, 51, 'pine', 9.5), makeTree(82, 53, 'deciduous', 8),
    makeTree(68, 59, 'pine', 9),        makeTree(78, 59, 'deciduous', 8),
    // North Plaza trees
    makeTree(34, 7.5, 'deciduous', 7.5), makeTree(42, 7.5, 'pine', 9), makeTree(50, 7.5, 'deciduous', 7.5),
    // Boulevard street trees along main avenues
    ...[32, 46, 62, 78, 94].map((x) => makeTree(x, 27.2, 'deciduous', 7.0)),
    ...[32, 46, 94, 103].map((x) => makeTree(x, 62.6, 'deciduous', 7.0)),
    ...[38, 66, 96].map((x) => makeTree(x, 77.6, 'pine', 8.0)),
    makeTree(12, 81, 'deciduous', 7.5),
    makeTree(129, 82, 'pine', 8.5)
  ];

  return {
    name: 'Smart-City Downtown',
    roads,
    parks,
    buildings,
    trees,
    lamps: generateStreetlamps(roads),
    transmitters: [makeTx(15, 17, 'Tx 1 (gNB)', 18)],
    rises: [makeRis(110, 14, 132, 'RIS 1', 14)],
    uavs: [makeUav(96, 56, 28, 'ris', 'UAV 1', 'hover')],
    receivers: [
      makeReceiver('car', 52, 72.6, 'Car 1', 0, null, 0),
      makeReceiver('person', 96, 61.5, 'Person 1', 1, [
        { x: 66, y: 62.5 }, { x: 105, y: 62.5 }, { x: 105, y: 52 }, { x: 86, y: 52 }
      ], Math.PI),
      makeReceiver('car', 92, 67.4, 'Car 2', 2, null, Math.PI)
    ]
  };
}

export function generateRandomCity() {
  uidCounter = 1;
  const roads = [
    { orient: 'h', pos: 20, width: 11, lanes: 2 },
    { orient: 'h', pos: 70, width: 11, lanes: 2 },
    { orient: 'v', pos: 22, width: 10, lanes: 2 },
    { orient: 'v', pos: 116, width: 10, lanes: 2 }
  ];
  const parkX = 52 + Math.round(Math.random() * 28);
  const parks = [{ x: parkX, y: 46, w: 22, h: 15, name: 'City Park' }];

  const tx = makeTx(16, 16, 'Tx 1 (gNB)', 18);
  const ris = makeRis(112, 15, 128 + Math.round(Math.random() * 14), 'RIS 1', 14);
  const uav = makeUav(70 + Math.round(Math.random() * 28), 54, 30, 'ris', 'UAV 1', 'orbit');
  const car1 = makeReceiver('car', 56 + Math.round(Math.random() * 26), 72.4, 'Car 1', 0, [
    { x: 24, y: 72.4 }, { x: 114, y: 72.4 }, { x: 114, y: 67.6 }, { x: 24, y: 67.6 }
  ], 0);
  const person1 = makeReceiver('person', parkX + 11, 61.5, 'Person 1', 1, [
    { x: parkX + 2, y: 61.5 }, { x: parkX + 20, y: 61.5 }, { x: parkX + 20, y: 48 }, { x: parkX + 2, y: 48 }
  ], 0);

  const buildings = [];
  const mats = Object.keys(MATERIALS);
  // 2 guaranteed downtown blockers between Tx and southern road
  buildings.push(makeBuilding(32, 30, 17, 17, 'steel', 'Tower 1', 31));
  buildings.push(makeBuilding(54, 29, 16, 14, 'glass', 'Tower 2', 27));

  let tries = 0;
  while (buildings.length < 15 && tries < 360) {
    tries++;
    const w = 10 + Math.round(Math.random() * 12);
    const h = 8 + Math.round(Math.random() * 11);
    const x = 3 + Math.round(Math.random() * (WORLD_W - w - 6));
    const y = 3 + Math.round(Math.random() * (WORLD_H - h - 6));

    // Stay off roads & parks
    let bad = false;
    for (const r of roads) {
      const hw = r.width * 0.5 + 2.2;
      if (r.orient === 'h' && y < r.pos + hw && y + h > r.pos - hw) { bad = true; break; }
      if (r.orient === 'v' && x < r.pos + hw && x + w > r.pos - hw) { bad = true; break; }
    }
    if (bad) continue;
    for (const pk of parks) {
      if (x < pk.x + pk.w + 2 && x + w + 2 > pk.x && y < pk.y + pk.h + 2 && y + h + 2 > pk.y) { bad = true; break; }
    }
    if (bad) continue;
    for (const b of buildings) {
      if (x < b.x + b.w + 3 && x + w + 3 > b.x && y < b.y + b.h + 3 && y + h + 3 > b.y) { bad = true; break; }
    }
    if (bad) continue;

    buildings.push(makeBuilding(x, y, w, h, mats[buildings.length % mats.length], `B${buildings.length + 1}`));
  }

  // Scatter trees in park and along avenues
  const trees = [];
  for (let i = 0; i < 6; i++) {
    trees.push(makeTree(parkX + 3 + (i % 3) * 7.5, 49 + Math.floor(i / 3) * 8));
  }
  for (let i = 0; i < 18; i++) {
    const txPos = 8 + Math.random() * (WORLD_W - 16);
    const tyPos = 8 + Math.random() * (WORLD_H - 16);
    if (!pointOnRoad(txPos, tyPos, roads, 2.2) && !pointInAnyRect(txPos, tyPos, buildings, 2.2)) {
      trees.push(makeTree(txPos, tyPos));
    }
  }

  return {
    name: 'Random Smart City',
    roads,
    parks,
    buildings,
    trees,
    lamps: generateStreetlamps(roads),
    transmitters: [tx],
    rises: [ris],
    uavs: [uav],
    receivers: [car1, person1]
  };
}
