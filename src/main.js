import {
  WORLD_W,
  WORLD_H,
  getScenario,
  generateRandomCity,
  makeRoad,
  getRoadBounds,
  generateStreetlamps,
  makeBuilding,
  makeTree,
  makeTx,
  makeRis,
  makeUav,
  makeReceiver
} from './scenarios.js?v=5';
import {
  ELEMENT_PRESETS,
  evaluateSystem,
  computeTxPolarPattern,
  computeRisPolarPattern,
  computeHeatmapGrid,
  evaluatePointDbm
} from './physics.js?v=5';
import { SimRenderer2D } from './renderer2d.js?v=5';
import { SimRenderer3D } from './renderer3d.js?v=5';
import { drawPhaseStrip, drawFadingChart, drawThroughputBars } from './charts.js?v=5';
import {
  buildTrafficNetwork,
  updateTrafficLights,
  cycleTrafficLightsNow,
  assignCarToLane,
  stepCarTraffic,
  isPointInCrosswalk,
  isPointWalkableForPerson,
  assignPersonToSidewalk,
  planPersonWaypoint,
  checkPersonCollision,
  chooseClearPersonHeading,
  stepPersonWalking
} from './traffic.js?v=5';
import {
  WEATHER_PRESETS,
  createWeatherState,
  applyWeatherPreset,
  checkUavCollision,
  sweepUavMove,
  stepUavAerodynamics,
  WeatherParticles
} from './weather.js?v=5';

// --- DOM Elements ---
const simCanvas = document.getElementById('simCanvas');
const simCanvas3D = document.getElementById('simCanvas3D');
const hudCanvas3D = document.getElementById('hudCanvas3D');
const camToolbar3D = document.getElementById('camToolbar3D');
const btnAutoOrbit = document.getElementById('btnAutoOrbit');
const btnView2D = document.getElementById('btnView2D');
const btnView3D = document.getElementById('btnView3D');

const scenarioSelect = document.getElementById('scenarioSelect');
const btnBlankMap = document.getElementById('btnBlankMap');
const btnRandomCity = document.getElementById('btnRandomCity');
const btnAddRoad = document.getElementById('btnAddRoad');
const btnAddBuilding = document.getElementById('btnAddBuilding');
const btnEraseMap = document.getElementById('btnEraseMap');
const btnCycleLights = document.getElementById('btnCycleLights');
const btnTraffic = document.getElementById('btnTraffic');
const trafficIcon = document.getElementById('trafficIcon');

const mapBuilderCard = document.getElementById('mapBuilderCard');
const builderModeBadge = document.getElementById('builderModeBadge');
const builderRoadOpts = document.getElementById('builderRoadOpts');
const builderBldgOpts = document.getElementById('builderBldgOpts');
const builderTreeOpts = document.getElementById('builderTreeOpts');
const roadWidthSelect = document.getElementById('roadWidthSelect');
const chkRoadFullSpan = document.getElementById('chkRoadFullSpan');
const bldgMatSelect = document.getElementById('bldgMatSelect');
const bldgHeightSlider = document.getElementById('bldgHeightSlider');
const bldgHeightVal = document.getElementById('bldgHeightVal');
const treeKindSelect = document.getElementById('treeKindSelect');
const btnStartBlankInside = document.getElementById('btnStartBlankInside');
const btnClearMapAll = document.getElementById('btnClearMapAll');
const builderStatsLine = document.getElementById('builderStatsLine');

const weatherGrid = document.getElementById('weatherGrid');
const weatherBadge = document.getElementById('weatherBadge');
const windSpeedSlider = document.getElementById('windSpeedSlider');
const windSpeedVal = document.getElementById('windSpeedVal');
const windDirSlider = document.getElementById('windDirSlider');
const windDirVal = document.getElementById('windDirVal');
const precipSlider = document.getElementById('precipSlider');
const precipVal = document.getElementById('precipVal');
const weatherAtmVal = document.getElementById('weatherAtmVal');
const weatherJitterVal = document.getElementById('weatherJitterVal');

const entityChipsEl = document.getElementById('entityChips');
const entityInspectorEl = document.getElementById('entityInspector');
const selectedBadgeEl = document.getElementById('selectedBadge');
const controlBanner = document.getElementById('controlBanner');
const interactionHint = document.getElementById('interactionHint');
const probeReadout = document.getElementById('probeReadout');
const colorbarOverlay = document.getElementById('colorbarOverlay');

const cntTx = document.getElementById('cntTx');
const cntRis = document.getElementById('cntRis');
const cntUav = document.getElementById('cntUav');
const cntRx = document.getElementById('cntRx');
const cntRoad = document.getElementById('cntRoad');
const cntInt = document.getElementById('cntInt');
const cntTree = document.getElementById('cntTree');

const txModeGrid = document.getElementById('txModeGrid');
const txStatusBadge = document.getElementById('txStatusBadge');
const txSectorControlGroup = document.getElementById('txSectorControlGroup');
const txSectorSlider = document.getElementById('txSectorSlider');
const txSectorVal = document.getElementById('txSectorVal');

const risModeGrid = document.getElementById('risModeGrid');
const risStatusBadge = document.getElementById('risStatusBadge');
const splitControlGroup = document.getElementById('splitControlGroup');
const splitSlider = document.getElementById('splitSlider');
const splitVal = document.getElementById('splitVal');
const chkMaxMinFair = document.getElementById('chkMaxMinFair');

const elementsSlider = document.getElementById('elementsSlider');
const elementsVal = document.getElementById('elementsVal');
const quantSelect = document.getElementById('quantSelect');
const quantVal = document.getElementById('quantVal');
const phaseCanvas = document.getElementById('phaseCanvas');
const phaseStripLabel = document.getElementById('phaseStripLabel');

const freqSelect = document.getElementById('freqSelect');
const freqVal = document.getElementById('freqVal');
const txPowerSlider = document.getElementById('txPowerSlider');
const txPowerVal = document.getElementById('txPowerVal');
const fadingSlider = document.getElementById('fadingSlider');
const fadingVal = document.getElementById('fadingVal');

const chkDynamicFading = document.getElementById('chkDynamicFading');
const chkFoliage = document.getElementById('chkFoliage');
const chkHeatmap = document.getElementById('chkHeatmap');
const chkRays = document.getElementById('chkRays');
const chkBeamPattern = document.getElementById('chkBeamPattern');

const sumRateVal = document.getElementById('sumRateVal');
const sumRateBase = document.getElementById('sumRateBase');
const sumGainBadge = document.getElementById('sumGainBadge');
const avgGainVal = document.getElementById('avgGainVal');
const activeSummary = document.getElementById('activeSummary');
const rxCardsContainer = document.getElementById('rxCardsContainer');
const fadingChartCanvas = document.getElementById('fadingChart');
const barChartCanvas = document.getElementById('barChart');

// --- State ---
let world = getScenario('downtown');

const params = {
  txMode: 'omni',
  risMode: 'dual',
  splitRatio: 0.5,
  autoMaxMinFair: true,
  elementPresetIdx: 2,
  quantBits: 0,
  freqGhz: 3.5,
  txPowerDbm: 30,
  fadingIntensity: 0.65,
  dynamicFading: true,
  foliageLoss: true,
  showHeatmap: true,
  showRays: true,
  showBeamPattern: true,
  trafficEnabled: true,
  weather: createWeatherState(),
  timeSec: 0,
  animTime: 0
};

const weatherParticles = new WeatherParticles(420);

const uiState = {
  viewMode: '3d',
  selectedId: null,
  toolMode: null, // null | 'addRoad' | 'addBuilding' | 'addTree' | 'erase' | 'setWaypoint'
  dragTarget: null,
  drag3D: null,
  hoveredBuildingId: null,
  hoveredRoadId: null,
  draftBuilding: null,
  draftRoad: null,
  roadWidth: 10,
  roadFullSpan: false,
  buildMat: 'concrete',
  buildHeight: 22,
  treeKind: 'auto',
  hoverWorld: null
};

const keysHeld = new Set();
const dpadHeld = { up: false, down: false, left: false, right: false };

const HISTORY_LEN = 120;
const fadingHistory = [];
let lastHistoryPush = 0;

let lastTelemetry = null;
let lastHeatmap = null;
let lastPolarPatterns = [];
let heatmapDirty = true;
let lastHeatmapTime = 0;

const renderer2D = new SimRenderer2D(simCanvas);
const renderer3D = new SimRenderer3D(simCanvas3D, hudCanvas3D);

// --- Helpers ---
function getAllEntities() {
  return [...world.receivers, ...world.uavs, ...world.rises, ...world.transmitters];
}

function getSelectedEntity() {
  return getAllEntities().find((e) => e.id === uiState.selectedId) || world.receivers[0] || world.rises[0] || world.transmitters[0] || null;
}

function pointHitsBuilding(x, y, pad = 1.2) {
  for (const b of world.buildings) {
    if (x >= b.x - pad && x <= b.x + b.w + pad && y >= b.y - pad && y <= b.y + b.h + pad) return true;
  }
  return false;
}

function pointHitsGroundObstacle(x, y, pad = 1.0) {
  if (pointHitsBuilding(x, y, pad)) return true;
  for (const tr of world.trees) {
    if (Math.hypot(x - tr.x, y - tr.y) <= 0.85 + pad) return true;
  }
  for (const l of world.lamps || []) {
    if (Math.hypot(x - l.x, y - l.y) <= 0.45 + pad) return true;
  }
  return false;
}

function syncUavHaltBox(uav) {
  if (!uav || uiState.selectedId !== uav.id) return;
  const box = document.getElementById('inspHaltBox');
  const txt = document.getElementById('inspHaltText');
  if (!box || !txt) return;
  if (uav.halted) {
    box.style.display = 'flex';
    txt.textContent = `🛑 Halted: Hit ${uav.haltedObstacle || 'Obstacle'}`;
  } else {
    box.style.display = 'none';
  }
}

function updateCountsUI() {
  const numRoads = (world.roads || []).length;
  const numInts = world.trafficNet && world.trafficNet.intersections ? world.trafficNet.intersections.length : 0;
  cntTx.textContent = world.transmitters.length;
  cntRis.textContent = world.rises.length;
  cntUav.textContent = world.uavs.length;
  cntRx.textContent = world.receivers.length;
  if (cntRoad) cntRoad.textContent = numRoads;
  if (cntInt) cntInt.textContent = numInts;
  cntTree.textContent = world.trees.length;
  activeSummary.textContent = `${world.transmitters.length} Tx • ${world.rises.length} RIS • ${world.uavs.length} UAV`;
  if (builderStatsLine) {
    builderStatsLine.textContent = `${numRoads} Road${numRoads === 1 ? '' : 's'} • ${numInts} 🚦 Intersection${numInts === 1 ? '' : 's'} • ${world.buildings.length} Bldg${world.buildings.length === 1 ? '' : 's'} • ${world.trees.length} Tree${world.trees.length === 1 ? '' : 's'}`;
  }
}

function rebuildCityInfrastructure() {
  world.mapRevision = (world.mapRevision || 0) + 1;
  world.lamps = generateStreetlamps(world.roads);
  buildTrafficNetwork(world);
  for (const uav of world.uavs) {
    if (uav.halted && !checkUavCollision(uav.x, uav.y, uav.z, world)) {
      uav.halted = false;
      uav.haltedObstacle = null;
      syncUavHaltBox(uav);
    }
  }
  updateCountsUI();
  updateHintAndBanner();
  heatmapDirty = true;
}

function computeDraftRoad(startX, startY, curX, curY) {
  const dx = curX - startX;
  const dy = curY - startY;
  const orient = Math.abs(dx) >= Math.abs(dy) ? 'h' : 'v';
  const maxSpan = orient === 'h' ? WORLD_W : WORLD_H;
  const maxPos = orient === 'h' ? WORLD_H : WORLD_W;

  let pos = Math.max(7, Math.min(maxPos - 7, Math.round(orient === 'h' ? startY : startX)));
  // Snap centerline to nearby collinear road so extending streets aligns cleanly
  for (const r of world.roads || []) {
    if (r.orient === orient && Math.abs(r.pos - pos) <= 5.5) {
      pos = r.pos;
      break;
    }
  }

  let s, e;
  if (uiState.roadFullSpan) {
    s = 0;
    e = maxSpan;
  } else {
    const a0 = orient === 'h' ? startX : startY;
    const a1 = orient === 'h' ? curX : curY;
    s = Math.max(0, Math.min(maxSpan, Math.round(Math.min(a0, a1))));
    e = Math.max(0, Math.min(maxSpan, Math.round(Math.max(a0, a1))));
    if (s <= 8) s = 0;
    if (e >= maxSpan - 8) e = maxSpan;

    // Auto-extend cleanly across any perpendicular road near the start/end so full crosswalks & signals install!
    for (const pr of world.roads || []) {
      if (pr.orient === orient) continue;
      const pb = getRoadBounds(pr);
      if (pos >= pb.start - 5 && pos <= pb.end + 5) {
        if (Math.abs(s - pr.pos) <= pr.width * 0.5 + 5) {
          s = Math.max(0, Math.min(s, Math.round(pr.pos - pr.width * 0.5 - 4)));
        }
        if (Math.abs(e - pr.pos) <= pr.width * 0.5 + 5) {
          e = Math.min(maxSpan, Math.max(e, Math.round(pr.pos + pr.width * 0.5 + 4)));
        }
      }
    }
  }

  return { orient, pos, start: s, end: e, width: uiState.roadWidth || 10 };
}

function commitDraftRoad(dr) {
  if (!dr) return false;
  let { orient, pos, start, end, width } = dr;
  if (uiState.roadFullSpan) {
    start = 0;
    end = orient === 'h' ? WORLD_W : WORLD_H;
  }
  if (end - start < 9) return false;

  // Merge with overlapping collinear road if drawn along the same street line
  let merged = false;
  for (const r of world.roads) {
    if (r.orient === orient && Math.abs(r.pos - pos) < Math.max(r.width, width) * 0.82) {
      const rb = getRoadBounds(r);
      if (start <= rb.end + 4 && end >= rb.start - 4) {
        r.start = Math.min(rb.start, start);
        r.end = Math.max(rb.end, end);
        r.width = Math.max(r.width, width);
        r.isCustom = true;
        merged = true;
        break;
      }
    }
  }
  if (!merged) {
    world.roads.push(makeRoad(orient, pos, start, end, width, true));
  }

  // Also ensure any perpendicular road that touches this new road extends cleanly across the new intersection
  for (const pr of world.roads) {
    if (pr.orient === orient) continue;
    const pb = getRoadBounds(pr);
    if (pr.pos >= start - pr.width * 0.5 - 1 && pr.pos <= end + pr.width * 0.5 + 1) {
      if (Math.abs(pb.start - pos) <= width * 0.5 + 4.5 && pb.start > 0) {
        pr.start = Math.max(0, Math.min(pb.start, Math.round(pos - width * 0.5 - 4)));
      }
      const pMax = pr.orient === 'h' ? WORLD_W : WORLD_H;
      if (Math.abs(pb.end - pos) <= width * 0.5 + 4.5 && pb.end < pMax) {
        pr.end = Math.min(pMax, Math.max(pb.end, Math.round(pos + width * 0.5 + 4)));
      }
    }
  }

  rebuildCityInfrastructure();
  return true;
}

function commitDraftBuilding(b) {
  if (!b || b.w < 3 || b.h < 3) return false;
  world.buildings.push(
    makeBuilding(
      Math.round(b.x),
      Math.round(b.y),
      Math.round(b.w),
      Math.round(b.h),
      uiState.buildMat || 'concrete',
      `B${world.buildings.length + 1}`,
      uiState.buildHeight || 22
    )
  );
  updateCountsUI();
  heatmapDirty = true;
  return true;
}

function hitTestRoad(wx, wy) {
  for (let i = (world.roads || []).length - 1; i >= 0; i--) {
    const r = world.roads[i];
    const { start, end } = getRoadBounds(r);
    const hw = r.width * 0.5 + 1.0;
    if (r.orient === 'h' && Math.abs(wy - r.pos) <= hw && wx >= start - 1 && wx <= end + 1) return r;
    if (r.orient === 'v' && Math.abs(wx - r.pos) <= hw && wy >= start - 1 && wy <= end + 1) return r;
  }
  return null;
}

function deleteMapFeature3D(sx, sy) {
  // Check 3D trees (canopy + base) so clicking tree tops in 3D deletes accurately
  for (let i = world.trees.length - 1; i >= 0; i--) {
    const tr = world.trees[i];
    for (const zTest of [tr.height * 0.55, 0]) {
      const p = renderer3D.screenToPlaneWorld(sx, sy, zTest);
      if (p && Math.hypot(p.x - tr.x, p.y - tr.y) <= tr.radius + 1.5) {
        return deleteMapFeatureAt(tr.x, tr.y);
      }
    }
  }
  // Check 3D buildings (roof, mid-facade, and ground footprint)
  for (let i = world.buildings.length - 1; i >= 0; i--) {
    const b = world.buildings[i];
    for (const zTest of [b.height * 0.85, b.height * 0.45, 0]) {
      const p = renderer3D.screenToPlaneWorld(sx, sy, zTest);
      if (p && p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) {
        world.buildings.splice(i, 1);
        for (const uav of world.uavs) {
          if (uav.halted && !checkUavCollision(uav.x, uav.y, uav.z, world)) {
            uav.halted = false; uav.haltedObstacle = null; syncUavHaltBox(uav);
          }
        }
        updateCountsUI();
        updateHintAndBanner();
        heatmapDirty = true;
        return true;
      }
    }
  }
  const gp = renderer3D.screenToPlaneWorld(sx, sy, 0);
  if (gp) return deleteMapFeatureAt(gp.x, gp.y);
  return false;
}

function deleteMapFeatureAt(wx, wy) {
  for (let i = world.trees.length - 1; i >= 0; i--) {
    const tr = world.trees[i];
    if (Math.hypot(wx - tr.x, wy - tr.y) <= tr.radius + 1.4) {
      world.trees.splice(i, 1);
      for (const uav of world.uavs) {
        if (uav.halted && !checkUavCollision(uav.x, uav.y, uav.z, world)) {
          uav.halted = false; uav.haltedObstacle = null; syncUavHaltBox(uav);
        }
      }
      updateCountsUI();
      updateHintAndBanner();
      heatmapDirty = true;
      return true;
    }
  }
  for (let i = world.buildings.length - 1; i >= 0; i--) {
    const b = world.buildings[i];
    if (wx >= b.x && wx <= b.x + b.w && wy >= b.y && wy <= b.y + b.h) {
      world.buildings.splice(i, 1);
      for (const uav of world.uavs) {
        if (uav.halted && !checkUavCollision(uav.x, uav.y, uav.z, world)) {
          uav.halted = false; uav.haltedObstacle = null; syncUavHaltBox(uav);
        }
      }
      updateCountsUI();
      updateHintAndBanner();
      heatmapDirty = true;
      return true;
    }
  }
  for (let i = (world.parks || []).length - 1; i >= 0; i--) {
    const pk = world.parks[i];
    if (wx >= pk.x && wx <= pk.x + pk.w && wy >= pk.y && wy <= pk.y + pk.h) {
      world.parks.splice(i, 1);
      world.mapRevision = (world.mapRevision || 0) + 1;
      heatmapDirty = true;
      return true;
    }
  }
  const rd = hitTestRoad(wx, wy);
  if (rd) {
    world.roads = world.roads.filter((r) => r.id !== rd.id);
    rebuildCityInfrastructure();
    return true;
  }
  return false;
}

function setToolMode(mode) {
  uiState.toolMode = uiState.toolMode === mode ? null : mode;
  uiState.draftBuilding = null;
  uiState.draftRoad = null;
  uiState.hoveredRoadId = null;

  if (btnAddRoad) btnAddRoad.classList.toggle('active-tool', uiState.toolMode === 'addRoad');
  btnAddBuilding.classList.toggle('active-tool', uiState.toolMode === 'addBuilding');
  if (btnEraseMap) btnEraseMap.classList.toggle('active-tool', uiState.toolMode === 'erase');
  document.querySelectorAll('[data-add="tree"]').forEach((b) => b.classList.toggle('active-tool', uiState.toolMode === 'addTree'));
  document.querySelectorAll('.builder-tool-btn').forEach((b) => b.classList.toggle('active', b.dataset.tool === uiState.toolMode));

  if (builderRoadOpts) builderRoadOpts.style.display = uiState.toolMode === 'addRoad' ? 'flex' : 'none';
  if (builderBldgOpts) builderBldgOpts.style.display = uiState.toolMode === 'addBuilding' ? 'flex' : 'none';
  if (builderTreeOpts) builderTreeOpts.style.display = uiState.toolMode === 'addTree' ? 'flex' : 'none';

  if (builderModeBadge) {
    const labels = {
      addRoad: 'DRAW ROAD',
      addBuilding: 'DRAW BLDG',
      addTree: 'PLANT TREE',
      erase: 'ERASE ITEM',
      setWaypoint: 'SET TARGET'
    };
    builderModeBadge.textContent = labels[uiState.toolMode] || (world.isBlankMap ? 'CUSTOM MAP' : 'READY');
  }
  if (mapBuilderCard) {
    mapBuilderCard.classList.toggle('active-builder', Boolean(uiState.toolMode || world.isBlankMap));
  }

  // If entering a map-builder tool while in first-person cockpit POV, pull back to an overview camera so the map is easy to edit!
  if (uiState.toolMode && uiState.viewMode === '3d' && (renderer3D.camera.mode === 'drone_pov' || renderer3D.camera.mode === 'car_pov')) {
    renderer3D.setCameraPreset('iso', world);
    camToolbar3D.querySelectorAll('[data-preset]').forEach((b) => b.classList.toggle('active', b.dataset.preset === 'iso'));
  }

  const isBuildDrag = uiState.toolMode === 'addBuilding' || uiState.toolMode === 'addRoad';
  simCanvas.classList.toggle('adding-building', isBuildDrag);
  simCanvas3D.classList.toggle('adding-building', isBuildDrag);

  const placing = uiState.toolMode === 'addTree' || uiState.toolMode === 'setWaypoint';
  simCanvas.classList.toggle('placing-item', placing);
  simCanvas3D.classList.toggle('placing-item', placing);

  const erasing = uiState.toolMode === 'erase';
  simCanvas.classList.toggle('erasing-item', erasing);
  simCanvas3D.classList.toggle('erasing-item', erasing);

  updateHintAndBanner();
}

function updateHintAndBanner() {
  if (uiState.toolMode === 'addRoad') {
    interactionHint.textContent = 'Drag on 3D or 2D map to lay a road • Crossing roads auto-installs 🚦 Traffic Lights & Crosswalks!';
  } else if (uiState.toolMode === 'addBuilding') {
    interactionHint.textContent = 'Drag on 3D or 2D map to construct a building • Right-drag/Shift-drag in 3D to orbit camera';
  } else if (uiState.toolMode === 'addTree') {
    interactionHint.textContent = 'Click anywhere on the 3D or 2D map to plant trees • Click "🌳 Tree" again to exit';
  } else if (uiState.toolMode === 'erase') {
    interactionHint.textContent = 'Click any Road, Building, or Tree on the 3D or 2D map to delete it';
  } else if (uiState.toolMode === 'setWaypoint') {
    interactionHint.textContent = 'Click any street, park, or location to send the selected entity there';
  } else if (uiState.viewMode === '3d') {
    if (renderer3D.camera.mode === 'drone_pov' || renderer3D.camera.mode === 'car_pov') {
      interactionHint.textContent = 'Drag to look around • Scroll to zoom lens • WASD / Arrows to pilot or drive • Click Hero/Street to exit POV';
    } else {
      interactionHint.textContent = 'Orbit: Left-drag • Pan: Shift/Right-drag • Drag nodes in 3D • Use Custom Map Builder to add roads/buildings';
    }
  } else {
    interactionHint.textContent = 'Drag any node or building • Use Map Builder for Roads/Buildings/Trees • Right-click to delete';
  }

  const sel = getSelectedEntity();
  if (!sel) {
    controlBanner.style.display = 'none';
    return;
  }
  controlBanner.style.display = 'block';
  if (sel.kind === 'rx') {
    if (sel.rxType === 'car' && uiState.viewMode === '3d' && renderer3D.camera.mode === 'car_pov') {
      controlBanner.innerHTML = `🚗 <strong>${sel.label} Driver POV</strong> • Drag to look around • <kbd>W</kbd>/<kbd>S</kbd> drive/reverse • <kbd>A</kbd>/<kbd>D</kbd> steer • Scroll to zoom`;
    } else if (sel.rxType === 'person') {
      controlBanner.innerHTML = `🚶 <strong>${sel.label}</strong> (Sidewalk &amp; Crosswalk Only) • <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> / Arrows to walk • <kbd>Alt</kbd>+Click map to route via crosswalk`;
    } else {
      controlBanner.innerHTML = `🚗 <strong>${sel.label}</strong> • <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> / Arrows to drive • <kbd>Alt</kbd>+Click map for destination`;
    }
  } else if (sel.kind === 'uav') {
    if (sel.halted) {
      controlBanner.innerHTML = `🛑 <strong>${sel.label} HALTED</strong> (Hit ${sel.haltedObstacle || 'Obstacle'}) • Steer away with <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> or press <kbd>E</kbd> to climb clear`;
    } else if (renderer3D.camera.mode === 'drone_pov') {
      controlBanner.innerHTML = `✈ <strong>${sel.label} FPV</strong> • Drag to look around • <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> fly • <kbd>Q</kbd>/<kbd>E</kbd> altitude • Scroll to zoom lens`;
    } else {
      controlBanner.innerHTML = `✈ <strong>${sel.label}</strong> (${sel.role === 'bs' ? 'Aerial BS' : 'Aerial RIS'}) • <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> to fly • <kbd>Q</kbd>/<kbd>E</kbd> altitude`;
    }
  } else if (sel.kind === 'ris') {
    controlBanner.innerHTML = `📡 <strong>${sel.label}</strong> • Drag on map to move • Use Orientation slider to steer panel`;
  } else {
    controlBanner.innerHTML = `🗼 <strong>${sel.label}</strong> • Drag on map to reposition Base Station`;
  }
}

// --- Entity Chips & Dynamic Inspector UI ---
function rebuildEntityChipsAndInspector() {
  const sel = getSelectedEntity();
  if (sel) uiState.selectedId = sel.id;

  // Rebuild chips
  entityChipsEl.innerHTML = '';
  const items = [
    ...world.receivers.map((e) => ({ e, icon: e.rxType === 'car' ? '🚗' : '🚶', col: e.color })),
    ...world.uavs.map((e) => ({ e, icon: '✈', col: e.role === 'bs' ? '#fb923c' : '#a78bfa' })),
    ...world.rises.map((e) => ({ e, icon: '📡', col: '#38bdf8' })),
    ...world.transmitters.map((e) => ({ e, icon: '🗼', col: '#f59e0b' }))
  ];

  for (const it of items) {
    const btn = document.createElement('button');
    btn.className = 'entity-chip' + (it.e.id === uiState.selectedId ? ' selected' : '');
    btn.innerHTML = `<span style="color:${it.col}">${it.icon}</span> ${it.e.label}`;
    btn.addEventListener('click', () => {
      uiState.selectedId = it.e.id;
      if (renderer3D.camera.mode === 'car_pov' && it.e.kind === 'rx' && it.e.rxType === 'car') {
        renderer3D.setCameraPreset('car', world, it.e.id);
      } else if (renderer3D.camera.mode === 'drone_pov' && it.e.kind === 'uav') {
        renderer3D.setCameraPreset('drone', world, it.e.id);
      }
      rebuildEntityChipsAndInspector();
      rebuildRxCards();
      heatmapDirty = true;
    });
    entityChipsEl.appendChild(btn);
  }

  // Rebuild Inspector body for selected entity
  entityInspectorEl.innerHTML = '';
  if (!sel) return;

  if (sel.kind === 'rx') {
    selectedBadgeEl.textContent = sel.rxType === 'car' ? 'VEHICLE' : 'PEDESTRIAN';
    entityInspectorEl.innerHTML = `
      <div class="dpad-wrap">
        <div class="dpad">
          <button class="dpad-btn dpad-up" data-dir="up">▲</button>
          <button class="dpad-btn dpad-left" data-dir="left">◀</button>
          <button class="dpad-btn dpad-down" data-dir="down">▼</button>
          <button class="dpad-btn dpad-right" data-dir="right">▶</button>
        </div>
        <div class="dpad-info">
          <label class="checkbox-row compact">
            <input type="checkbox" id="inspAutoMove" ${sel.autoMove ? 'checked' : ''} />
            <span>Auto-${sel.rxType === 'car' ? 'Drive' : 'Walk'} Route</span>
          </label>
          <div style="display:flex;gap:4px;">
            <button class="btn" id="inspWaypoint" style="padding:3px 7px;font-size:10px;">📍 Set Target</button>
            ${world.receivers.length > 1 ? '<button class="btn-danger-sm" id="inspDelete">Delete</button>' : ''}
          </div>
        </div>
      </div>
      <div class="slider-group">
        <div class="slider-label">
          <span>Speed (Doppler rate)</span>
          <span class="mono" id="inspSpeedVal">${sel.speed.toFixed(1)} m/s</span>
        </div>
        <input type="range" id="inspSpeed" min="0" max="${sel.rxType === 'car' ? 22 : 6}" step="0.5" value="${sel.speed}" />
      </div>
      ${sel.rxType === 'car' ? `
        <button class="btn btn-accent" id="inspCarPov" style="justify-content:center;">
          🚗 View from ${sel.label} POV (Driver Cam)
        </button>
      ` : ''}
    `;

    // Wire D-pad hold buttons
    entityInspectorEl.querySelectorAll('.dpad-btn').forEach((b) => {
      const dir = b.dataset.dir;
      const start = (ev) => { ev.preventDefault(); dpadHeld[dir] = true; sel.autoMove = false; sel.waypoint = null; };
      const stop = () => { dpadHeld[dir] = false; };
      b.addEventListener('pointerdown', start);
      b.addEventListener('pointerup', stop);
      b.addEventListener('pointerleave', stop);
    });

    document.getElementById('inspAutoMove').addEventListener('change', (e) => {
      sel.autoMove = e.target.checked;
      if (sel.autoMove) {
        sel.waypoint = null;
        if (sel.rxType === 'car') assignCarToLane(sel, world.trafficNet);
        else if (sel.rxType === 'person') assignPersonToSidewalk(sel, world);
      }
    });
    document.getElementById('inspWaypoint').addEventListener('click', () => {
      setToolMode('setWaypoint');
    });
    document.getElementById('inspSpeed').addEventListener('input', (e) => {
      sel.speed = Number(e.target.value);
      document.getElementById('inspSpeedVal').textContent = `${sel.speed.toFixed(1)} m/s`;
    });
    const carPovBtn = document.getElementById('inspCarPov');
    if (carPovBtn) {
      carPovBtn.addEventListener('click', () => enterCarPov(sel.id));
    }
    const delBtn = document.getElementById('inspDelete');
    if (delBtn) {
      delBtn.addEventListener('click', () => deleteEntity(sel));
    }
  } else if (sel.kind === 'uav') {
    selectedBadgeEl.textContent = sel.role === 'bs' ? 'BS-UAV' : 'RIS-UAV';
    entityInspectorEl.innerHTML = `
      <div class="inspector-row">
        <select id="inspUavRole" class="full-select" style="flex:1;">
          <option value="ris" ${sel.role === 'ris' ? 'selected' : ''}>Aerial RIS-UAV (Relay Surface)</option>
          <option value="bs" ${sel.role === 'bs' ? 'selected' : ''}>Aerial BS-UAV (Flying gNB Tx)</option>
        </select>
        <button class="btn-danger-sm" id="inspDelete">Delete</button>
      </div>
      <div class="halt-alert-row" id="inspHaltBox" style="display:${sel.halted ? 'flex' : 'none'};">
        <span id="inspHaltText">🛑 Halted: Hit ${sel.haltedObstacle || 'Obstacle'}</span>
        <button class="btn" id="inspClearHalt" style="padding:2px 7px;font-size:10px;">▲ Climb Clear</button>
      </div>
      <div class="slider-group">
        <div class="slider-label">
          <span>Flight Altitude (Z)</span>
          <span class="mono" id="inspAltVal">${sel.z.toFixed(0)} m</span>
        </div>
        <input type="range" id="inspAlt" min="2" max="46" step="1" value="${sel.z}" />
      </div>
      <div class="slider-group">
        <div class="slider-label">
          <span>Flight Mode</span>
          <span class="mono small">${sel.flightMode}</span>
        </div>
        <select id="inspFlightMode" class="full-select">
          <option value="hover" ${sel.flightMode === 'hover' ? 'selected' : ''}>Hover Stationary</option>
          <option value="orbit" ${sel.flightMode === 'orbit' ? 'selected' : ''}>Orbit Patrol</option>
          <option value="follow" ${sel.flightMode === 'follow' ? 'selected' : ''}>Auto-Follow Rx1</option>
          <option value="manual" ${sel.flightMode === 'manual' ? 'selected' : ''}>Manual (WASD / Q-E)</option>
        </select>
      </div>
      <button class="btn btn-accent" id="inspDronePov" style="justify-content:center;">
        ✈ View from ${sel.label} POV (FPV Camera)
      </button>
    `;
    document.getElementById('inspUavRole').addEventListener('change', (e) => {
      sel.role = e.target.value;
      rebuildEntityChipsAndInspector();
      heatmapDirty = true;
    });
    document.getElementById('inspClearHalt').addEventListener('click', () => {
      // Lift UAV safely above blocking tree canopy or building roof
      let safeZ = Math.min(46, Math.max(sel.z + 4, 14));
      while (safeZ < 46 && checkUavCollision(sel.x, sel.y, safeZ, world)) {
        safeZ = Math.min(46, safeZ + 2);
      }
      sel.z = safeZ;
      sel.targetZ = safeZ;
      sel.vx = 0; sel.vy = 0; sel.vz = 0;
      if (!checkUavCollision(sel.x, sel.y, sel.z, world)) {
        sel.halted = false;
        sel.haltedObstacle = null;
      }
      const altSl = document.getElementById('inspAlt');
      const altLb = document.getElementById('inspAltVal');
      if (altSl) altSl.value = Math.round(sel.z);
      if (altLb) altLb.textContent = `${sel.z.toFixed(0)} m`;
      syncUavHaltBox(sel);
      updateHintAndBanner();
      heatmapDirty = true;
    });
    document.getElementById('inspAlt').addEventListener('input', (e) => {
      const prevZ = sel.z;
      const desiredZ = Number(e.target.value);
      const swept = sweepUavMove(sel.x, sel.y, prevZ, sel.x, sel.y, desiredZ, world);
      sel.z = swept.z;
      sel.targetZ = sel.z;
      sel._altSliderDirty = true;
      if (swept.hit) {
        sel.vx = 0; sel.vy = 0; sel.vz = 0;
        sel.halted = true;
        sel.haltedObstacle = swept.hit.label;
        if (sel.flightMode === 'orbit' || sel.flightMode === 'follow') sel.flightMode = 'hover';
        e.target.value = Math.round(sel.z);
      } else if (sel.halted && !checkUavCollision(sel.x, sel.y, sel.z, world)) {
        sel.halted = false;
        sel.haltedObstacle = null;
      }
      document.getElementById('inspAltVal').textContent = `${sel.z.toFixed(0)} m`;
      syncUavHaltBox(sel);
      updateHintAndBanner();
      heatmapDirty = true;
    });
    document.getElementById('inspFlightMode').addEventListener('change', (e) => {
      sel.flightMode = e.target.value;
      if (sel.flightMode === 'orbit') sel.orbitCenter = { x: sel.x, y: sel.y };
      if (sel.halted && !checkUavCollision(sel.x, sel.y, sel.z, world)) {
        sel.halted = false;
        sel.haltedObstacle = null;
      }
      rebuildEntityChipsAndInspector();
    });
    document.getElementById('inspDronePov').addEventListener('click', () => {
      enterDronePov(sel.id);
    });
    document.getElementById('inspDelete').addEventListener('click', () => deleteEntity(sel));
  } else if (sel.kind === 'ris') {
    selectedBadgeEl.textContent = 'RIS PANEL';
    let deg = Math.round(((sel.angle * 180) / Math.PI) % 360);
    if (deg < 0) deg += 360;
    entityInspectorEl.innerHTML = `
      <div class="slider-group">
        <div class="slider-label">
          <span>Orientation Angle</span>
          <span class="mono" id="inspRisDeg">${deg}°</span>
        </div>
        <input type="range" id="inspRisAngle" min="0" max="360" step="1" value="${deg}" />
      </div>
      <div class="slider-group">
        <div class="slider-label">
          <span>Mount Height (Z)</span>
          <span class="mono" id="inspRisZVal">${sel.z.toFixed(0)} m</span>
        </div>
        <input type="range" id="inspRisZ" min="5" max="30" step="1" value="${sel.z}" />
      </div>
      <div class="inspector-row">
        <label class="checkbox-row compact">
          <input type="checkbox" id="inspActive" ${sel.active ? 'checked' : ''} />
          <span>Panel Enabled</span>
        </label>
        <button class="btn-danger-sm" id="inspDelete">Delete RIS</button>
      </div>
    `;
    document.getElementById('inspRisAngle').addEventListener('input', (e) => {
      const d = Number(e.target.value);
      sel.angle = (d * Math.PI) / 180;
      document.getElementById('inspRisDeg').textContent = `${d}°`;
      heatmapDirty = true;
    });
    document.getElementById('inspRisZ').addEventListener('input', (e) => {
      sel.z = Number(e.target.value);
      document.getElementById('inspRisZVal').textContent = `${sel.z.toFixed(0)} m`;
      heatmapDirty = true;
    });
    document.getElementById('inspActive').addEventListener('change', (e) => {
      sel.active = e.target.checked;
      heatmapDirty = true;
    });
    document.getElementById('inspDelete').addEventListener('click', () => deleteEntity(sel));
  } else if (sel.kind === 'tx') {
    selectedBadgeEl.textContent = 'BASE STATION';
    let txDeg = Math.round((((sel.angle != null ? sel.angle : 0.73) * 180) / Math.PI) % 360);
    if (txDeg < 0) txDeg += 360;
    entityInspectorEl.innerHTML = `
      <div class="slider-group">
        <div class="slider-label">
          <span>Tower Height (Z)</span>
          <span class="mono" id="inspTxZVal">${sel.z.toFixed(0)} m</span>
        </div>
        <input type="range" id="inspTxZ" min="8" max="38" step="1" value="${sel.z}" />
      </div>
      <div class="slider-group">
        <div class="slider-label">
          <span>Sector Azimuth</span>
          <span class="mono" id="inspTxAngVal">${txDeg}°</span>
        </div>
        <input type="range" id="inspTxAng" min="0" max="360" step="2" value="${txDeg}" />
      </div>
      <div class="slider-group">
        <div class="slider-label">
          <span>Power Offset</span>
          <span class="mono" id="inspTxOffVal">${sel.powerOffsetDb >= 0 ? '+' : ''}${sel.powerOffsetDb} dB</span>
        </div>
        <input type="range" id="inspTxOff" min="-10" max="6" step="1" value="${sel.powerOffsetDb || 0}" />
      </div>
      <div class="inspector-row">
        <label class="checkbox-row compact">
          <input type="checkbox" id="inspActive" ${sel.active ? 'checked' : ''} />
          <span>Transmitter On</span>
        </label>
        ${world.transmitters.length > 1 ? '<button class="btn-danger-sm" id="inspDelete">Delete Tx</button>' : ''}
      </div>
    `;
    document.getElementById('inspTxZ').addEventListener('input', (e) => {
      sel.z = Number(e.target.value);
      document.getElementById('inspTxZVal').textContent = `${sel.z.toFixed(0)} m`;
      heatmapDirty = true;
    });
    document.getElementById('inspTxAng').addEventListener('input', (e) => {
      const d = Number(e.target.value);
      sel.angle = (d * Math.PI) / 180;
      document.getElementById('inspTxAngVal').textContent = `${d}°`;
      if (txSectorSlider) { txSectorSlider.value = d; txSectorVal.textContent = `${d}°`; }
      heatmapDirty = true;
    });
    document.getElementById('inspTxOff').addEventListener('input', (e) => {
      sel.powerOffsetDb = Number(e.target.value);
      document.getElementById('inspTxOffVal').textContent = `${sel.powerOffsetDb >= 0 ? '+' : ''}${sel.powerOffsetDb} dB`;
      heatmapDirty = true;
    });
    document.getElementById('inspActive').addEventListener('change', (e) => {
      sel.active = e.target.checked;
      heatmapDirty = true;
    });
    const delBtn = document.getElementById('inspDelete');
    if (delBtn) delBtn.addEventListener('click', () => deleteEntity(sel));
  }

  updateHintAndBanner();
}

function deleteEntity(ent) {
  if (ent.kind === 'rx' && world.receivers.length > 1) {
    world.receivers = world.receivers.filter((r) => r.id !== ent.id);
  } else if (ent.kind === 'uav') {
    world.uavs = world.uavs.filter((u) => u.id !== ent.id);
  } else if (ent.kind === 'ris') {
    world.rises = world.rises.filter((r) => r.id !== ent.id);
  } else if (ent.kind === 'tx' && world.transmitters.length > 1) {
    world.transmitters = world.transmitters.filter((t) => t.id !== ent.id);
  }
  uiState.selectedId = world.receivers[0] ? world.receivers[0].id : null;
  updateCountsUI();
  rebuildEntityChipsAndInspector();
  rebuildRxCards();
  heatmapDirty = true;
}

// --- Dynamic Receiver Cards (Right Panel) ---
const rxCardRefs = new Map();

function rebuildRxCards() {
  rxCardsContainer.innerHTML = '';
  rxCardRefs.clear();

  for (const rx of world.receivers) {
    const card = document.createElement('section');
    card.className = 'card rx-card' + (rx.id === uiState.selectedId ? ' selected-rx' : '');
    card.style.borderLeft = `3px solid ${rx.color}`;
    const icon = rx.rxType === 'car' ? '🚗' : '🚶';
    card.innerHTML = `
      <div class="card-header">
        <h2><span class="dot" style="background:${rx.color};box-shadow:0 0 6px ${rx.color}"></span> ${icon} ${rx.label}</h2>
        <span class="status-pill" data-field="status">RIS-ASSISTED</span>
      </div>
      <div class="metrics-grid">
        <div class="metric"><span class="metric-label">Rx Power</span><span class="metric-val mono" data-field="power">--</span></div>
        <div class="metric"><span class="metric-label">SNR</span><span class="metric-val mono" data-field="snr">--</span></div>
        <div class="metric"><span class="metric-label">Data Rate</span><span class="metric-val mono" data-field="rate">--</span></div>
        <div class="metric"><span class="metric-label">RIS Gain</span><span class="metric-val mono" data-field="gain">--</span></div>
      </div>
      <div class="channel-breakdown">
        <span>Direct: <strong class="mono" data-field="direct">--</strong></span>
        <span>RIS: <strong class="mono" data-field="ris">--</strong></span>
        <span>Paths: <strong class="mono" data-field="paths">--</strong></span>
      </div>
    `;
    card.addEventListener('click', () => {
      uiState.selectedId = rx.id;
      if (renderer3D.camera.mode === 'car_pov' && rx.rxType === 'car') {
        renderer3D.setCameraPreset('car', world, rx.id);
      }
      rebuildEntityChipsAndInspector();
      rebuildRxCards();
      heatmapDirty = true;
    });
    rxCardsContainer.appendChild(card);

    rxCardRefs.set(rx.id, {
      status: card.querySelector('[data-field="status"]'),
      power: card.querySelector('[data-field="power"]'),
      snr: card.querySelector('[data-field="snr"]'),
      rate: card.querySelector('[data-field="rate"]'),
      gain: card.querySelector('[data-field="gain"]'),
      direct: card.querySelector('[data-field="direct"]'),
      ris: card.querySelector('[data-field="ris"]'),
      paths: card.querySelector('[data-field="paths"]')
    });
  }
}

// --- Deploy New Entities ---
function deployNewEntity(type) {
  if (type === 'tree') {
    setToolMode('addTree');
    return;
  }
  const jitter = () => (Math.random() - 0.5) * 14;
  let newEnt = null;

  if (type === 'tx') {
    const idx = world.transmitters.length + 1;
    newEnt = makeTx(Math.max(10, Math.min(WORLD_W - 10, 118 + jitter())), Math.max(10, Math.min(WORLD_H - 10, 74 + jitter())), `Tx ${idx}`, 19);
    world.transmitters.push(newEnt);
  } else if (type === 'ris') {
    const idx = world.rises.length + 1;
    newEnt = makeRis(Math.max(10, Math.min(WORLD_W - 10, 24 + jitter())), Math.max(10, Math.min(WORLD_H - 10, 68 + jitter())), 320, `RIS ${idx}`, 14);
    world.rises.push(newEnt);
  } else if (type === 'uav') {
    const idx = world.uavs.length + 1;
    newEnt = makeUav(Math.max(15, Math.min(WORLD_W - 15, 72 + jitter())), Math.max(15, Math.min(WORLD_H - 15, 48 + jitter())), 31, 'ris', `UAV ${idx}`, 'orbit');
    const hit = checkUavCollision(newEnt.x, newEnt.y, newEnt.z, world);
    if (hit) {
      newEnt.z = Math.min(46, Math.ceil(hit.topZ + 3));
      newEnt.targetZ = newEnt.z;
    }
    world.uavs.push(newEnt);
  } else if (type === 'car') {
    const count = world.receivers.filter((r) => r.rxType === 'car').length + 1;
    newEnt = makeReceiver('car', 60, 72.6, `Car ${count}`, world.receivers.length, null, 0);
    newEnt._justSpawned = true;
    assignCarToLane(newEnt, world.trafficNet, count - 1);
    world.receivers.push(newEnt);
  } else if (type === 'person') {
    const count = world.receivers.filter((r) => r.rxType === 'person').length + 1;
    if (world.pedNet && world.pedNet.edges && world.pedNet.edges.length > 0) {
      newEnt = makeReceiver('person', 60, 63.05, `Person ${count}`, world.receivers.length, null, 0);
      newEnt._justSpawned = true;
      assignPersonToSidewalk(newEnt, world, count - 1);
    } else {
      const pk = { x: 60, y: 42, w: 20, h: 12 };
      newEnt = makeReceiver('person', 70, 48, `Person ${count}`, world.receivers.length, [
        { x: pk.x, y: pk.y }, { x: pk.x + pk.w, y: pk.y }, { x: pk.x + pk.w, y: pk.y + pk.h }, { x: pk.x, y: pk.y + pk.h }
      ], 0);
    }
    world.receivers.push(newEnt);
  }

  if (newEnt) {
    uiState.selectedId = newEnt.id;
    updateCountsUI();
    rebuildEntityChipsAndInspector();
    rebuildRxCards();
    heatmapDirty = true;
  }
}

// --- Load Scenario ---
function loadWorld(newWorld) {
  world = newWorld;
  world.mapRevision = (world.mapRevision || 0) + 1;
  buildTrafficNetwork(world);
  uiState.selectedId = world.receivers[0] ? world.receivers[0].id : null;
  fadingHistory.length = 0;

  if (world.isBlankMap) {
    if (uiState.toolMode !== 'addRoad') setToolMode('addRoad');
    if (uiState.viewMode === '3d') {
      renderer3D.setCameraPreset('iso', world);
      camToolbar3D.querySelectorAll('[data-preset]').forEach((b) => b.classList.toggle('active', b.dataset.preset === 'iso'));
    }
  } else if (uiState.toolMode) {
    setToolMode(null);
  }
  if (mapBuilderCard) {
    mapBuilderCard.classList.toggle('active-builder', Boolean(uiState.toolMode || world.isBlankMap));
  }
  if (builderModeBadge && !uiState.toolMode) {
    builderModeBadge.textContent = world.isBlankMap ? 'CUSTOM MAP' : 'READY';
  }

  updateCountsUI();
  rebuildEntityChipsAndInspector();
  rebuildRxCards();
  heatmapDirty = true;
}

// --- View & Mode Controls ---
function setViewMode(mode) {
  uiState.viewMode = mode;
  const is3D = mode === '3d';
  btnView3D.classList.toggle('active', is3D);
  btnView2D.classList.toggle('active', !is3D);

  simCanvas.style.display = is3D ? 'none' : 'block';
  simCanvas3D.style.display = is3D ? 'block' : 'none';
  hudCanvas3D.style.display = is3D ? 'block' : 'none';
  camToolbar3D.style.display = is3D ? 'flex' : 'none';

  if (is3D) renderer3D.resize();
  else renderer2D.resize();
  updateHintAndBanner();
}

function updateSplitControlVisibility() {
  const showSplit = params.risMode === 'dual' || params.risMode === 'subarray';
  splitControlGroup.style.display = showSplit ? 'flex' : 'none';
  chkMaxMinFair.parentElement.style.display = params.risMode === 'dual' ? 'flex' : 'none';
  splitSlider.disabled = params.risMode === 'dual' && params.autoMaxMinFair;
  splitSlider.style.opacity = splitSlider.disabled ? '0.45' : '1';
}

function setTxMode(mode) {
  params.txMode = mode;
  if (txModeGrid) {
    txModeGrid.querySelectorAll('.tx-mode-btn').forEach((b) => b.classList.toggle('active', b.dataset.txmode === mode));
  }
  if (txStatusBadge) {
    const badgeLabels = {
      omni: 'OMNI 360°',
      sector: 'SECTOR 120°',
      beam_ris: 'BEAM → RIS',
      beam_rx: 'MRT → RX',
      dual_beam: 'DUAL BEAM',
      tx_off: 'OFF'
    };
    txStatusBadge.textContent = badgeLabels[mode] || 'ACTIVE';
    txStatusBadge.classList.toggle('off', mode === 'tx_off');
  }
  if (txSectorControlGroup) {
    txSectorControlGroup.style.display = mode === 'sector' ? 'flex' : 'none';
  }
  heatmapDirty = true;
}

function setRisMode(mode) {
  params.risMode = mode;
  risModeGrid.querySelectorAll('.mode-btn').forEach((b) => b.classList.toggle('active', b.dataset.mode === mode));
  risStatusBadge.textContent = mode === 'off' ? 'OFF' : 'ACTIVE';
  risStatusBadge.classList.toggle('off', mode === 'off');
  updateSplitControlVisibility();
  heatmapDirty = true;
}

// --- Event Listeners ---
btnView2D.addEventListener('click', () => setViewMode('2d'));
btnView3D.addEventListener('click', () => setViewMode('3d'));

scenarioSelect.addEventListener('change', (e) => loadWorld(getScenario(e.target.value)));

function activateBlankMap() {
  scenarioSelect.value = 'blank';
  loadWorld(getScenario('blank'));
}

if (btnBlankMap) btnBlankMap.addEventListener('click', activateBlankMap);
if (btnStartBlankInside) btnStartBlankInside.addEventListener('click', activateBlankMap);

if (btnClearMapAll) {
  btnClearMapAll.addEventListener('click', () => {
    world.roads = [];
    world.buildings = [];
    world.trees = [];
    world.parks = [];
    world.isBlankMap = true;
    scenarioSelect.value = 'blank';
    rebuildCityInfrastructure();
    if (!uiState.toolMode) setToolMode('addRoad');
  });
}

btnRandomCity.addEventListener('click', () => {
  loadWorld(generateRandomCity());
});
if (btnAddRoad) btnAddRoad.addEventListener('click', () => setToolMode('addRoad'));
btnAddBuilding.addEventListener('click', () => setToolMode('addBuilding'));
if (btnEraseMap) btnEraseMap.addEventListener('click', () => setToolMode('erase'));

if (mapBuilderCard) {
  mapBuilderCard.querySelectorAll('.builder-tool-btn').forEach((btn) => {
    btn.addEventListener('click', () => setToolMode(btn.dataset.tool));
  });
}
if (roadWidthSelect) {
  roadWidthSelect.addEventListener('change', (e) => {
    uiState.roadWidth = Number(e.target.value);
  });
}
if (chkRoadFullSpan) {
  chkRoadFullSpan.addEventListener('change', (e) => {
    uiState.roadFullSpan = e.target.checked;
  });
}
if (bldgMatSelect) {
  bldgMatSelect.addEventListener('change', (e) => {
    uiState.buildMat = e.target.value;
  });
}
if (bldgHeightSlider) {
  bldgHeightSlider.addEventListener('input', (e) => {
    uiState.buildHeight = Number(e.target.value);
    if (bldgHeightVal) bldgHeightVal.textContent = `${uiState.buildHeight} m`;
  });
}
if (treeKindSelect) {
  treeKindSelect.addEventListener('change', (e) => {
    uiState.treeKind = e.target.value;
  });
}

document.querySelectorAll('[data-add]').forEach((btn) => {
  btn.addEventListener('click', () => deployNewEntity(btn.dataset.add));
});

btnCycleLights.addEventListener('click', () => {
  cycleTrafficLightsNow(world);
});

btnTraffic.addEventListener('click', () => {
  params.trafficEnabled = !params.trafficEnabled;
  btnTraffic.classList.toggle('running', params.trafficEnabled);
  trafficIcon.textContent = params.trafficEnabled ? '⏸' : '▶';
});

function enterDronePov(uavId = null) {
  if (uiState.viewMode !== '3d') setViewMode('3d');
  if (world.uavs.length === 0) {
    deployNewEntity('uav');
  }
  const targetId = uavId || (getSelectedEntity() && getSelectedEntity().kind === 'uav' ? uiState.selectedId : world.uavs[0].id);
  renderer3D.camera.droneId = targetId;
  const uav = renderer3D.setCameraPreset('drone', world, targetId);
  if (uav) {
    uiState.selectedId = uav.id;
    rebuildEntityChipsAndInspector();
    rebuildRxCards();
  }
  btnAutoOrbit.classList.remove('active');
  camToolbar3D.querySelectorAll('[data-preset]').forEach((b) => {
    b.classList.toggle('active', b.dataset.preset === 'drone');
  });
  updateHintAndBanner();
}

function enterCarPov(carId = null) {
  if (uiState.viewMode !== '3d') setViewMode('3d');
  let cars = world.receivers.filter((r) => r.rxType === 'car');
  if (cars.length === 0) {
    deployNewEntity('car');
    cars = world.receivers.filter((r) => r.rxType === 'car');
  }
  const sel = getSelectedEntity();
  const targetId = carId || (sel && sel.kind === 'rx' && sel.rxType === 'car' ? sel.id : cars[0].id);
  renderer3D.camera.carId = targetId;
  const car = renderer3D.setCameraPreset('car', world, targetId);
  if (car) {
    uiState.selectedId = car.id;
    rebuildEntityChipsAndInspector();
    rebuildRxCards();
  }
  btnAutoOrbit.classList.remove('active');
  camToolbar3D.querySelectorAll('[data-preset]').forEach((b) => {
    b.classList.toggle('active', b.dataset.preset === 'car');
  });
  updateHintAndBanner();
}

function compassLabel(deg) {
  const dirs = ['E', 'SE', 'S', 'SW', 'W', 'NW', 'N', 'NE'];
  return dirs[Math.round((((deg % 360) + 360) % 360) / 45) % 8];
}

function syncWeatherUI() {
  const w = params.weather;
  const wp = WEATHER_PRESETS[w.preset] || WEATHER_PRESETS.clear;
  weatherBadge.textContent = `${wp.icon} ${wp.label.toUpperCase()}`;
  windSpeedSlider.value = w.windSpeed;
  windSpeedVal.textContent = `${w.windSpeed.toFixed(1)} m/s`;
  windDirSlider.value = w.windAngleDeg;
  windDirVal.textContent = `${Math.round(w.windAngleDeg)}° (${compassLabel(w.windAngleDeg)})`;
  precipSlider.value = Math.round(w.precip * 100);
  precipVal.textContent = `${Math.round(w.precip * 100)}%`;
  weatherGrid.querySelectorAll('.weather-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.weather === w.preset);
  });
}

weatherGrid.addEventListener('click', (e) => {
  const btn = e.target.closest('.weather-btn');
  if (!btn) return;
  applyWeatherPreset(params.weather, btn.dataset.weather);
  syncWeatherUI();
  heatmapDirty = true;
});

windSpeedSlider.addEventListener('input', (e) => {
  params.weather.windSpeed = Number(e.target.value);
  if (params.weather.preset === 'clear' && params.weather.windSpeed >= 8) {
    params.weather.type = 'windy';
  }
  windSpeedVal.textContent = `${params.weather.windSpeed.toFixed(1)} m/s`;
  heatmapDirty = true;
});

windDirSlider.addEventListener('input', (e) => {
  params.weather.windAngleDeg = Number(e.target.value);
  windDirVal.textContent = `${Math.round(params.weather.windAngleDeg)}° (${compassLabel(params.weather.windAngleDeg)})`;
});

precipSlider.addEventListener('input', (e) => {
  const pct = Number(e.target.value);
  params.weather.precip = pct / 100;
  if (pct > 0 && (params.weather.type === 'clear' || params.weather.type === 'windy')) {
    params.weather.type = 'rain';
  }
  precipVal.textContent = `${pct}%`;
  heatmapDirty = true;
});

camToolbar3D.addEventListener('click', (e) => {
  const btn = e.target.closest('.cam-btn');
  if (!btn) return;
  if (btn.id === 'btnAutoOrbit') {
    renderer3D.camera.mode = 'orbit';
    renderer3D.camera.autoOrbit = !renderer3D.camera.autoOrbit;
    btnAutoOrbit.classList.toggle('active', renderer3D.camera.autoOrbit);
    updateHintAndBanner();
    return;
  }
  const preset = btn.dataset.preset;
  if (preset === 'drone') {
    enterDronePov();
    return;
  }
  if (preset === 'car') {
    enterCarPov();
    return;
  }
  if (preset) {
    renderer3D.setCameraPreset(preset, world);
    btnAutoOrbit.classList.remove('active');
    camToolbar3D.querySelectorAll('[data-preset]').forEach((b) => b.classList.toggle('active', b === btn));
    updateHintAndBanner();
  }
});

if (txModeGrid) {
  txModeGrid.addEventListener('click', (e) => {
    const btn = e.target.closest('.tx-mode-btn');
    if (btn) setTxMode(btn.dataset.txmode);
  });
}

if (txSectorSlider) {
  txSectorSlider.addEventListener('input', (e) => {
    const deg = Number(e.target.value);
    const rad = (deg * Math.PI) / 180;
    txSectorVal.textContent = `${deg}°`;
    const sel = getSelectedEntity();
    if (sel && sel.kind === 'tx') {
      sel.angle = rad;
      const sl = document.getElementById('inspTxAng');
      const lb = document.getElementById('inspTxAngVal');
      if (sl) { sl.value = deg; lb.textContent = `${deg}°`; }
    } else {
      for (const tx of world.transmitters) tx.angle = rad;
    }
    heatmapDirty = true;
  });
}

risModeGrid.addEventListener('click', (e) => {
  const btn = e.target.closest('.mode-btn');
  if (btn) setRisMode(btn.dataset.mode);
});

splitSlider.addEventListener('input', (e) => {
  const pct = Number(e.target.value);
  params.splitRatio = pct / 100;
  splitVal.textContent = `${pct}% / ${100 - pct}%`;
  heatmapDirty = true;
});

chkMaxMinFair.addEventListener('change', (e) => {
  params.autoMaxMinFair = e.target.checked;
  updateSplitControlVisibility();
  heatmapDirty = true;
});

elementsSlider.addEventListener('input', (e) => {
  params.elementPresetIdx = Number(e.target.value);
  elementsVal.textContent = ELEMENT_PRESETS[params.elementPresetIdx].label;
  heatmapDirty = true;
});

quantSelect.addEventListener('change', (e) => {
  params.quantBits = Number(e.target.value);
  quantVal.textContent = params.quantBits === 0 ? 'Continuous' : `${params.quantBits}-bit`;
  heatmapDirty = true;
});

freqSelect.addEventListener('change', (e) => {
  params.freqGhz = Number(e.target.value);
  const labels = { '2.4': '2.4 GHz (Sub-6)', '3.5': '3.5 GHz (5G)', '28': '28 GHz (mmWave)' };
  freqVal.textContent = labels[e.target.value] || `${params.freqGhz} GHz`;
  heatmapDirty = true;
});

txPowerSlider.addEventListener('input', (e) => {
  params.txPowerDbm = Number(e.target.value);
  txPowerVal.textContent = `${params.txPowerDbm} dBm`;
  heatmapDirty = true;
});

fadingSlider.addEventListener('input', (e) => {
  const val = Number(e.target.value);
  params.fadingIntensity = val / 100;
  fadingVal.textContent = val === 0 ? 'None' : val < 35 ? 'Low' : val < 75 ? 'Medium' : 'Severe';
  heatmapDirty = true;
});

chkDynamicFading.addEventListener('change', (e) => { params.dynamicFading = e.target.checked; });
chkFoliage.addEventListener('change', (e) => { params.foliageLoss = e.target.checked; heatmapDirty = true; });
chkHeatmap.addEventListener('change', (e) => {
  params.showHeatmap = e.target.checked;
  colorbarOverlay.style.display = params.showHeatmap ? 'flex' : 'none';
  if (params.showHeatmap) heatmapDirty = true;
});
chkRays.addEventListener('change', (e) => { params.showRays = e.target.checked; });
chkBeamPattern.addEventListener('change', (e) => { params.showBeamPattern = e.target.checked; });

// --- Keyboard Movement Controls (WASD / Arrows / Q-E altitude) ---
window.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
  if (e.key === 'Escape' && uiState.toolMode) {
    setToolMode(null);
    return;
  }
  const k = e.key.toLowerCase();
  if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'q', 'e'].includes(k)) {
    e.preventDefault();
    keysHeld.add(k);
    const sel = getSelectedEntity();
    if (sel && sel.kind === 'rx') {
      sel.autoMove = false;
      sel.waypoint = null;
      const chk = document.getElementById('inspAutoMove');
      if (chk) chk.checked = false;
    } else if (sel && sel.kind === 'uav' && sel.flightMode !== 'manual') {
      sel.flightMode = 'manual';
      const fm = document.getElementById('inspFlightMode');
      if (fm) fm.value = 'manual';
    }
  }
});

window.addEventListener('keyup', (e) => {
  keysHeld.delete(e.key.toLowerCase());
});

// --- 2D Canvas Interactions ---
function get2DPtr(e) {
  const rect = simCanvas.getBoundingClientRect();
  return renderer2D.screenToWorld(e.clientX - rect.left, e.clientY - rect.top);
}

function hitTest2D(wx, wy) {
  // Check RIS rotation handles first
  for (const ris of world.rises) {
    const knob = renderer2D.getRisHandleWorldPos(ris);
    if (Math.hypot(wx - knob.x, wy - knob.y) <= 2.8) return { type: 'risRotate', entity: ris };
  }
  for (const rx of world.receivers) {
    if (Math.hypot(wx - rx.x, wy - rx.y) <= 3.6) return { type: 'entity', entity: rx };
  }
  for (const uav of world.uavs) {
    if (Math.hypot(wx - uav.x, wy - uav.y) <= 4.0) return { type: 'entity', entity: uav };
  }
  for (const ris of world.rises) {
    if (Math.hypot(wx - ris.x, wy - ris.y) <= 4.2) return { type: 'entity', entity: ris };
  }
  for (const tx of world.transmitters) {
    if (Math.hypot(wx - tx.x, wy - tx.y) <= 3.6) return { type: 'entity', entity: tx };
  }
  for (let i = world.buildings.length - 1; i >= 0; i--) {
    const b = world.buildings[i];
    if (wx >= b.x && wx <= b.x + b.w && wy >= b.y && wy <= b.y + b.h) {
      return { type: 'building', building: b, offX: wx - b.x, offY: wy - b.y };
    }
  }
  return null;
}

function handleMapClickPlacement(wx, wy) {
  const cx = Math.max(3, Math.min(WORLD_W - 3, wx));
  const cy = Math.max(3, Math.min(WORLD_H - 3, wy));

  if (uiState.toolMode === 'erase') {
    deleteMapFeatureAt(wx, wy);
    return true;
  }
  if (uiState.toolMode === 'addTree') {
    const kindArg = uiState.treeKind === 'auto' ? null : uiState.treeKind;
    world.trees.push(makeTree(cx, cy, kindArg));
    updateCountsUI();
    heatmapDirty = true;
    return true;
  }
  if (uiState.toolMode === 'setWaypoint') {
    const sel = getSelectedEntity();
    if (sel && sel.kind === 'rx') {
      if (sel.rxType === 'person') {
        planPersonWaypoint(sel, cx, cy, world);
      } else {
        sel.waypoint = { x: cx, y: cy };
      }
      sel.autoMove = false;
      const chk = document.getElementById('inspAutoMove');
      if (chk) chk.checked = false;
    } else if (sel && sel.kind === 'uav') {
      const swept = sweepUavMove(sel.x, sel.y, sel.z, cx, cy, sel.z, world);
      sel.x = swept.x;
      sel.y = swept.y;
      sel.orbitCenter = { x: sel.x, y: sel.y };
      if (swept.hit) {
        sel.vx = 0; sel.vy = 0; sel.vz = 0;
        sel.halted = true;
        sel.haltedObstacle = swept.hit.label;
        sel.flightMode = 'hover';
      } else if (sel.halted && !checkUavCollision(sel.x, sel.y, sel.z, world)) {
        sel.halted = false;
        sel.haltedObstacle = null;
      }
      syncUavHaltBox(sel);
      updateHintAndBanner();
      heatmapDirty = true;
    }
    setToolMode(null);
    return true;
  }
  return false;
}

simCanvas.addEventListener('pointerdown', (e) => {
  if (e.button === 2) return;
  const pt = get2DPtr(e);

  if (e.altKey) {
    const sel = getSelectedEntity();
    if (sel && sel.kind === 'rx') {
      const tx = Math.max(3, Math.min(WORLD_W - 3, pt.x));
      const ty = Math.max(3, Math.min(WORLD_H - 3, pt.y));
      if (sel.rxType === 'person') {
        planPersonWaypoint(sel, tx, ty, world);
      } else {
        sel.waypoint = { x: tx, y: ty };
      }
      sel.autoMove = false;
      const chk = document.getElementById('inspAutoMove');
      if (chk) chk.checked = false;
      return;
    }
  }

  if (handleMapClickPlacement(pt.x, pt.y)) return;

  if (uiState.toolMode === 'addRoad') {
    const x = Math.max(1, Math.min(WORLD_W - 1, pt.x));
    const y = Math.max(1, Math.min(WORLD_H - 1, pt.y));
    uiState.dragTarget = { type: 'newRoad', startX: x, startY: y };
    uiState.draftRoad = computeDraftRoad(x, y, x, y);
    simCanvas.setPointerCapture(e.pointerId);
    return;
  }

  if (uiState.toolMode === 'addBuilding') {
    const x = Math.max(1, Math.min(WORLD_W - 1, pt.x));
    const y = Math.max(1, Math.min(WORLD_H - 1, pt.y));
    uiState.dragTarget = { type: 'newBuilding', startX: x, startY: y };
    uiState.draftBuilding = { x, y, w: 1, h: 1 };
    simCanvas.setPointerCapture(e.pointerId);
    return;
  }

  const hit = hitTest2D(pt.x, pt.y);
  if (hit) {
    if (hit.entity) {
      uiState.selectedId = hit.entity.id;
      rebuildEntityChipsAndInspector();
      rebuildRxCards();
    }
    uiState.dragTarget = hit;
    simCanvas.classList.add('dragging');
    simCanvas.setPointerCapture(e.pointerId);
  }
});

simCanvas.addEventListener('pointermove', (e) => {
  const pt = get2DPtr(e);
  uiState.hoverWorld = pt.x >= 0 && pt.x <= WORLD_W && pt.y >= 0 && pt.y <= WORLD_H ? pt : null;

  if (uiState.dragTarget) {
    const cx = Math.max(2, Math.min(WORLD_W - 2, pt.x));
    const cy = Math.max(2, Math.min(WORLD_H - 2, pt.y));
    const t = uiState.dragTarget;

    if (t.type === 'entity') {
      if (t.entity.kind === 'uav') {
        const swept = sweepUavMove(t.entity.x, t.entity.y, t.entity.z, cx, cy, t.entity.z, world);
        t.entity.x = swept.x;
        t.entity.y = swept.y;
        t.entity.orbitCenter = { x: swept.x, y: swept.y };
        if (swept.hit) {
          t.entity.vx = 0; t.entity.vy = 0; t.entity.vz = 0;
          t.entity.halted = true;
          t.entity.haltedObstacle = swept.hit.label;
          if (t.entity.flightMode === 'orbit' || t.entity.flightMode === 'follow') t.entity.flightMode = 'hover';
        } else if (t.entity.halted && !checkUavCollision(t.entity.x, t.entity.y, t.entity.z, world)) {
          t.entity.halted = false;
          t.entity.haltedObstacle = null;
        }
        syncUavHaltBox(t.entity);
        updateHintAndBanner();
      } else if (t.entity.kind === 'rx' && t.entity.rxType === 'person') {
        t.entity.x = cx;
        t.entity.y = cy;
        t.entity.waypoint = null;
        if (world.pedNet && world.pedNet.edges && world.pedNet.edges.length > 0) {
          assignPersonToSidewalk(t.entity, world);
        }
      } else {
        t.entity.x = cx;
        t.entity.y = cy;
      }
    } else if (t.type === 'risRotate') {
      t.entity.angle = Math.atan2(pt.y - t.entity.y, pt.x - t.entity.x);
      let deg = Math.round(((t.entity.angle * 180) / Math.PI) % 360);
      if (deg < 0) deg += 360;
      const sl = document.getElementById('inspRisAngle');
      const lbl = document.getElementById('inspRisDeg');
      if (sl && uiState.selectedId === t.entity.id) { sl.value = deg; lbl.textContent = `${deg}°`; }
    } else if (t.type === 'building') {
      t.building.x = Math.max(1, Math.min(WORLD_W - t.building.w - 1, pt.x - t.offX));
      t.building.y = Math.max(1, Math.min(WORLD_H - t.building.h - 1, pt.y - t.offY));
    } else if (t.type === 'newBuilding') {
      const x1 = Math.max(1, Math.min(WORLD_W - 1, pt.x));
      const y1 = Math.max(1, Math.min(WORLD_H - 1, pt.y));
      uiState.draftBuilding = { x: Math.min(t.startX, x1), y: Math.min(t.startY, y1), w: Math.abs(x1 - t.startX), h: Math.abs(y1 - t.startY) };
    } else if (t.type === 'newRoad') {
      uiState.draftRoad = computeDraftRoad(t.startX, t.startY, pt.x, pt.y);
    }
    heatmapDirty = true;
    return;
  }

  if (uiState.toolMode === 'erase') {
    const hit = hitTest2D(pt.x, pt.y);
    uiState.hoveredBuildingId = hit && hit.type === 'building' ? hit.building.id : null;
    const rd = !uiState.hoveredBuildingId ? hitTestRoad(pt.x, pt.y) : null;
    uiState.hoveredRoadId = rd ? rd.id : null;
  } else if (!uiState.toolMode) {
    const hit = hitTest2D(pt.x, pt.y);
    uiState.hoveredBuildingId = hit && hit.type === 'building' ? hit.building.id : null;
    uiState.hoveredRoadId = null;
    simCanvas.style.cursor = hit ? 'grab' : 'default';
  }
});

simCanvas.addEventListener('pointerup', (e) => {
  if (uiState.dragTarget && uiState.dragTarget.type === 'newBuilding' && uiState.draftBuilding) {
    commitDraftBuilding(uiState.draftBuilding);
    uiState.draftBuilding = null;
  }
  if (uiState.dragTarget && uiState.dragTarget.type === 'newRoad' && uiState.draftRoad) {
    commitDraftRoad(uiState.draftRoad);
    uiState.draftRoad = null;
  }
  if (uiState.dragTarget) {
    const draggedEnt = uiState.dragTarget.type === 'entity' ? uiState.dragTarget.entity : null;
    if (draggedEnt && draggedEnt.kind === 'rx' && draggedEnt.rxType === 'car') {
      draggedEnt.traffic = null;
      if (draggedEnt.autoMove) assignCarToLane(draggedEnt, world.trafficNet);
    } else if (draggedEnt && draggedEnt.kind === 'rx' && draggedEnt.rxType === 'person') {
      assignPersonToSidewalk(draggedEnt, world);
    }
    uiState.dragTarget = null;
    simCanvas.classList.remove('dragging');
    heatmapDirty = true;
  }
  if (simCanvas.hasPointerCapture(e.pointerId)) simCanvas.releasePointerCapture(e.pointerId);
});

simCanvas.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  const pt = get2DPtr(e);
  deleteMapFeatureAt(pt.x, pt.y);
});

// --- 3D Canvas Interactions (Orbit / Pan / Zoom / 3D Map Builder / Direct 3D Drag) ---
simCanvas3D.addEventListener('contextmenu', (e) => e.preventDefault());

simCanvas3D.addEventListener('pointerdown', (e) => {
  const rect = simCanvas3D.getBoundingClientRect();
  const sx = e.clientX - rect.left;
  const sy = e.clientY - rect.top;

  if (e.button === 0 && !e.shiftKey && uiState.toolMode === 'erase' && !e.altKey) {
    deleteMapFeature3D(sx, sy);
    return;
  }

  if (e.button === 0 && !e.shiftKey && (uiState.toolMode === 'addTree' || uiState.toolMode === 'setWaypoint' || e.altKey)) {
    const gp = renderer3D.screenToPlaneWorld(sx, sy, 0);
    if (gp && gp.x >= -2 && gp.x <= WORLD_W + 2 && gp.y >= -2 && gp.y <= WORLD_H + 2) {
      if (e.altKey) {
        const sel = getSelectedEntity();
        if (sel && sel.kind === 'rx') {
          const tx = Math.max(2, Math.min(WORLD_W - 2, gp.x));
          const ty = Math.max(2, Math.min(WORLD_H - 2, gp.y));
          if (sel.rxType === 'person') {
            planPersonWaypoint(sel, tx, ty, world);
          } else {
            sel.waypoint = { x: tx, y: ty };
          }
          sel.autoMove = false;
          const chk = document.getElementById('inspAutoMove');
          if (chk) chk.checked = false;
          return;
        }
      }
      if (handleMapClickPlacement(gp.x, gp.y)) return;
    }
  }

  if (e.button === 0 && !e.shiftKey && (uiState.toolMode === 'addRoad' || uiState.toolMode === 'addBuilding')) {
    const gp = renderer3D.screenToPlaneWorld(sx, sy, 0);
    if (gp && gp.x >= -4 && gp.x <= WORLD_W + 4 && gp.y >= -4 && gp.y <= WORLD_H + 4) {
      const x = Math.max(1, Math.min(WORLD_W - 1, gp.x));
      const y = Math.max(1, Math.min(WORLD_H - 1, gp.y));
      if (uiState.toolMode === 'addRoad') {
        uiState.drag3D = { mode: 'newRoad', startX: x, startY: y };
        uiState.draftRoad = computeDraftRoad(x, y, x, y);
      } else {
        uiState.drag3D = { mode: 'newBuilding', startX: x, startY: y };
        uiState.draftBuilding = { x, y, w: 1, h: 1 };
      }
      simCanvas3D.setPointerCapture(e.pointerId);
      return;
    }
  }

  const isPovMode = renderer3D.camera.mode === 'drone_pov' || renderer3D.camera.mode === 'car_pov';
  if (e.button === 0 && !e.shiftKey && !isPovMode) {
    const hit = renderer3D.hitTestEntity3D(sx, sy, world);
    if (hit) {
      uiState.selectedId = hit.entity.id;
      rebuildEntityChipsAndInspector();
      rebuildRxCards();
      uiState.drag3D = { mode: 'entity', entity: hit.entity, planeY: hit.z };
      simCanvas3D.classList.add('dragging');
      simCanvas3D.setPointerCapture(e.pointerId);
      return;
    }
  }

  const isPan = e.button === 2 || e.button === 1 || e.shiftKey;
  uiState.drag3D = { mode: isPan ? 'pan' : 'orbit', lastX: e.clientX, lastY: e.clientY };
  btnAutoOrbit.classList.remove('active');
  if (!isPovMode) {
    camToolbar3D.querySelectorAll('[data-preset]').forEach((b) => b.classList.remove('active'));
  }
  simCanvas3D.classList.add('dragging');
  simCanvas3D.setPointerCapture(e.pointerId);
});

simCanvas3D.addEventListener('pointermove', (e) => {
  const rect = simCanvas3D.getBoundingClientRect();
  const sx = e.clientX - rect.left;
  const sy = e.clientY - rect.top;

  if (uiState.drag3D) {
    const d = uiState.drag3D;
    if (d.mode === 'orbit') {
      renderer3D.orbitBy(-(e.clientX - d.lastX) * 0.0075, (e.clientY - d.lastY) * 0.0065);
      d.lastX = e.clientX; d.lastY = e.clientY;
    } else if (d.mode === 'pan') {
      renderer3D.panBy(e.clientX - d.lastX, e.clientY - d.lastY);
      d.lastX = e.clientX; d.lastY = e.clientY;
    } else if (d.mode === 'entity') {
      const wp = renderer3D.screenToPlaneWorld(sx, sy, d.planeY);
      if (wp) {
        const cx = Math.max(2, Math.min(WORLD_W - 2, wp.x));
        const cy = Math.max(2, Math.min(WORLD_H - 2, wp.y));
        if (d.entity.kind === 'uav') {
          const swept = sweepUavMove(d.entity.x, d.entity.y, d.entity.z, cx, cy, d.entity.z, world);
          d.entity.x = swept.x;
          d.entity.y = swept.y;
          d.entity.orbitCenter = { x: swept.x, y: swept.y };
          if (swept.hit) {
            d.entity.vx = 0; d.entity.vy = 0; d.entity.vz = 0;
            d.entity.halted = true;
            d.entity.haltedObstacle = swept.hit.label;
            if (d.entity.flightMode === 'orbit' || d.entity.flightMode === 'follow') d.entity.flightMode = 'hover';
          } else if (d.entity.halted && !checkUavCollision(d.entity.x, d.entity.y, d.entity.z, world)) {
            d.entity.halted = false;
            d.entity.haltedObstacle = null;
          }
          syncUavHaltBox(d.entity);
          updateHintAndBanner();
        } else if (d.entity.kind === 'rx' && d.entity.rxType === 'person') {
          d.entity.x = cx;
          d.entity.y = cy;
          d.entity.waypoint = null;
          if (world.pedNet && world.pedNet.edges && world.pedNet.edges.length > 0) {
            assignPersonToSidewalk(d.entity, world);
          }
        } else {
          d.entity.x = cx;
          d.entity.y = cy;
        }
        heatmapDirty = true;
      }
    } else if (d.mode === 'newRoad') {
      const gp = renderer3D.screenToPlaneWorld(sx, sy, 0);
      if (gp) uiState.draftRoad = computeDraftRoad(d.startX, d.startY, gp.x, gp.y);
    } else if (d.mode === 'newBuilding') {
      const gp = renderer3D.screenToPlaneWorld(sx, sy, 0);
      if (gp) {
        const x1 = Math.max(1, Math.min(WORLD_W - 1, gp.x));
        const y1 = Math.max(1, Math.min(WORLD_H - 1, gp.y));
        uiState.draftBuilding = { x: Math.min(d.startX, x1), y: Math.min(d.startY, y1), w: Math.abs(x1 - d.startX), h: Math.abs(y1 - d.startY) };
      }
    }
    return;
  }

  if (!uiState.toolMode) {
    const isPov = renderer3D.camera.mode === 'drone_pov' || renderer3D.camera.mode === 'car_pov';
    const hit = isPov ? null : renderer3D.hitTestEntity3D(sx, sy, world);
    simCanvas3D.style.cursor = hit ? 'pointer' : 'grab';
  }
  const gp = renderer3D.screenToPlaneWorld(sx, sy, 0);
  uiState.hoverWorld = gp && gp.x >= 0 && gp.x <= WORLD_W && gp.y >= 0 && gp.y <= WORLD_H ? gp : null;
});

simCanvas3D.addEventListener('pointerup', (e) => {
  if (uiState.drag3D) {
    if (uiState.drag3D.mode === 'newRoad' && uiState.draftRoad) {
      commitDraftRoad(uiState.draftRoad);
      uiState.draftRoad = null;
    } else if (uiState.drag3D.mode === 'newBuilding' && uiState.draftBuilding) {
      commitDraftBuilding(uiState.draftBuilding);
      uiState.draftBuilding = null;
    }
    const wasEnt = uiState.drag3D.mode === 'entity';
    const draggedEnt = wasEnt ? uiState.drag3D.entity : null;
    if (draggedEnt && draggedEnt.kind === 'rx' && draggedEnt.rxType === 'car') {
      draggedEnt.traffic = null;
      if (draggedEnt.autoMove) assignCarToLane(draggedEnt, world.trafficNet);
    } else if (draggedEnt && draggedEnt.kind === 'rx' && draggedEnt.rxType === 'person') {
      assignPersonToSidewalk(draggedEnt, world);
    }
    uiState.drag3D = null;
    simCanvas3D.classList.remove('dragging');
    if (wasEnt) heatmapDirty = true;
  }
  if (simCanvas3D.hasPointerCapture(e.pointerId)) simCanvas3D.releasePointerCapture(e.pointerId);
});

simCanvas3D.addEventListener('wheel', (e) => {
  e.preventDefault();
  renderer3D.zoomBy(e.deltaY > 0 ? 1.09 : 0.91);
}, { passive: false });

// --- Movement, Traffic Rules & Flight Engine ---
function stepMovement(dt) {
  let movedAny = false;
  const sel = getSelectedEntity();

  // 0. Advance 4-way intersection traffic lights
  updateTrafficLights(world, params.trafficEnabled ? dt : 0);

  // 1. Manual WASD / Arrows / D-Pad control for selected Receiver (Car/Person) or UAV
  let fwd = (keysHeld.has('w') || keysHeld.has('arrowup') || dpadHeld.up ? 1 : 0) -
            (keysHeld.has('s') || keysHeld.has('arrowdown') || dpadHeld.down ? 1 : 0);
  let right = (keysHeld.has('d') || keysHeld.has('arrowright') || dpadHeld.right ? 1 : 0) -
              (keysHeld.has('a') || keysHeld.has('arrowleft') || dpadHeld.left ? 1 : 0);
  const uavDz = (keysHeld.has('e') ? 1 : 0) - (keysHeld.has('q') ? 1 : 0);

  let manualUavCmd = null;

  if (sel && (sel.kind === 'rx' || sel.kind === 'uav')) {
    let wxDir = 0, wyDir = 0;
    if (fwd !== 0 || right !== 0) {
      if (uiState.viewMode === '3d') {
        if (renderer3D.camera.mode === 'drone_pov') {
          // First-Person Drone Camera aligned flight!
          const yaw = renderer3D.camera.gimbalYaw;
          const fX = Math.cos(yaw), fY = Math.sin(yaw);
          const rX = -Math.sin(yaw), rY = Math.cos(yaw);
          wxDir = fX * fwd + rX * right;
          wyDir = fY * fwd + rY * right;
        } else {
          const az = renderer3D.camera.azimuth;
          const fX = -Math.sin(az), fY = -Math.cos(az);
          const rX = Math.cos(az),  rY = -Math.sin(az);
          wxDir = fX * fwd + rX * right;
          wyDir = fY * fwd + rY * right;
        }
      } else {
        wxDir = right;
        wyDir = -fwd;
      }
      const len = Math.hypot(wxDir, wyDir) || 1;
      wxDir /= len; wyDir /= len;
    }

    if (sel.kind === 'rx') {
      if (fwd !== 0 || right !== 0) {
        const spd = Math.max(4.5, sel.speed || 8);
        if (sel.rxType === 'car' && uiState.viewMode === '3d' && renderer3D.camera.mode === 'car_pov') {
          // First-Person Driver Steering (W/S drive & reverse, A/D steer wheel left/right)
          const reverseSign = fwd < 0 ? -1 : 1;
          sel.heading = (sel.heading || 0) + right * reverseSign * 1.85 * dt;
          const driveVel = fwd > 0 ? spd : fwd < 0 ? -spd * 0.65 : spd * 0.45;
          const nx = Math.max(2, Math.min(WORLD_W - 2, sel.x + Math.cos(sel.heading) * driveVel * dt));
          const ny = Math.max(2, Math.min(WORLD_H - 2, sel.y + Math.sin(sel.heading) * driveVel * dt));
          if (!pointHitsGroundObstacle(nx, ny, 1.0)) {
            sel.x = nx;
            sel.y = ny;
            sel.currentSpeed = Math.abs(driveVel);
            sel.braking = false;
            sel.traffic = null;
            movedAny = true;
          } else {
            sel.currentSpeed = 0;
            sel.braking = true;
          }
        } else if (sel.rxType === 'person') {
          const walkSpd = Math.max(2.2, sel.speed || 2.5);
          const step = walkSpd * dt;
          const nx = sel.x + wxDir * step;
          const ny = sel.y + wyDir * step;
          const pHit = checkPersonCollision(nx, ny, world);
          if (pHit) {
            // Person hit a Tree, Lamppost, or Building -> stop and change direction along sidewalk!
            sel.currentSpeed = 0;
            sel.pauseTimer = 0.45;
            sel.lastObstacleHit = pHit.kind;
            sel.turnNoticeTimer = 1.6;
            sel.heading = chooseClearPersonHeading(sel, pHit, world);
            if (world.pedNet && world.pedNet.edges && world.pedNet.edges.length > 0) {
              assignPersonToSidewalk(sel, world);
            }
          } else {
            // Sidewalk-only & zebra-crosswalk-only walking (with axis sliding along curbs)
            let nextPt = null;
            if (isPointWalkableForPerson(nx, ny, world)) {
              nextPt = { x: nx, y: ny, hdg: Math.atan2(wyDir, wxDir) };
            } else if (Math.abs(wxDir) > 0.15 && isPointWalkableForPerson(sel.x + Math.sign(wxDir) * step, sel.y, world)) {
              nextPt = { x: sel.x + Math.sign(wxDir) * step, y: sel.y, hdg: wxDir > 0 ? 0 : Math.PI };
            } else if (Math.abs(wyDir) > 0.15 && isPointWalkableForPerson(sel.x, sel.y + Math.sign(wyDir) * step, world)) {
              nextPt = { x: sel.x, y: sel.y + Math.sign(wyDir) * step, hdg: wyDir > 0 ? Math.PI / 2 : -Math.PI / 2 };
            }
            if (nextPt) {
              sel.x = nextPt.x;
              sel.y = nextPt.y;
              sel.heading = nextPt.hdg;
              sel.currentSpeed = walkSpd;
              sel.pauseTimer = 0;
              sel.waitingCrosswalk = false;
              sel.onCrosswalk = Boolean(isPointInCrosswalk(sel.x, sel.y, world));
              sel.ped = null;
              movedAny = true;
            } else {
              sel.currentSpeed = 0;
            }
          }
        } else {
          const nx = Math.max(2, Math.min(WORLD_W - 2, sel.x + wxDir * spd * dt));
          const ny = Math.max(2, Math.min(WORLD_H - 2, sel.y + wyDir * spd * dt));
          if (!pointHitsGroundObstacle(nx, ny, 1.0)) {
            sel.x = nx;
            sel.y = ny;
            sel.heading = Math.atan2(wyDir, wxDir);
            sel.currentSpeed = spd;
            sel.braking = false;
            if (sel.rxType === 'car') sel.traffic = null;
            movedAny = true;
          } else {
            sel.currentSpeed = 0;
            sel.braking = true;
          }
        }
      } else if (!sel.autoMove && !sel.waypoint) {
        sel.currentSpeed = 0;
        sel.braking = false;
      }
    } else if (sel.kind === 'uav') {
      manualUavCmd = { id: sel.id, fx: wxDir, fy: wyDir, dz: uavDz };
    }
  }

  // 2. Waypoints, Right-Hand Car Traffic Rules & Pedestrian Sidewalk Walking
  for (const rx of world.receivers) {
    const isDragged =
      (uiState.dragTarget && uiState.dragTarget.entity === rx) ||
      (uiState.drag3D && uiState.drag3D.entity === rx);
    if (isDragged) continue;

    if (rx.rxType === 'person') {
      const isManualWalking = Boolean(sel && rx.id === sel.id && (fwd !== 0 || right !== 0));
      if (!isManualWalking && (rx.waypoint || (params.trafficEnabled && rx.autoMove))) {
        if (stepPersonWalking(rx, world, dt)) movedAny = true;
      } else if (!params.trafficEnabled && !isManualWalking) {
        rx.currentSpeed = 0;
      }
      continue;
    }

    if (rx.waypoint) {
      const dx = rx.waypoint.x - rx.x;
      const dy = rx.waypoint.y - rx.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 1.0) {
        rx.waypoint = null;
        rx.currentSpeed = 0;
        rx.braking = false;
      } else {
        const spd = Math.max(3, rx.speed);
        const step = Math.min(dist, spd * dt);
        const nx = rx.x + (dx / dist) * step;
        const ny = rx.y + (dy / dist) * step;
        if (!pointHitsGroundObstacle(nx, ny, 0.9)) {
          rx.x = nx;
          rx.y = ny;
          rx.heading = Math.atan2(dy, dx);
          rx.currentSpeed = spd;
          rx.braking = false;
          if (rx.rxType === 'car') rx.traffic = null;
          movedAny = true;
        } else {
          rx.waypoint = null;
          rx.currentSpeed = 0;
        }
      }
    } else if (rx.rxType === 'car' && params.trafficEnabled && rx.autoMove) {
      // Full Right-Hand Traffic Rules, Traffic Light Stops, Smooth Turns & Safe Following!
      if (stepCarTraffic(rx, world, dt)) movedAny = true;
    } else if (!params.trafficEnabled) {
      rx.currentSpeed = 0;
      rx.braking = false;
    }
  }

  // 3. Full 3D Aerodynamic UAV Flight Physics (Wind Gusts, Rain/Snow Drag, Turbulence & Obstacle Collision Halt)
  for (const uav of world.uavs) {
    const isDragged =
      (uiState.dragTarget && uiState.dragTarget.entity === uav) ||
      (uiState.drag3D && uiState.drag3D.entity === uav);
    if (isDragged) {
      uav.vx = 0; uav.vy = 0; uav.vz = 0;
      uav.targetZ = uav.z;
      continue;
    }

    const cmd = manualUavCmd && manualUavCmd.id === uav.id ? manualUavCmd : null;
    if (stepUavAerodynamics(uav, dt, world, params, params.weather, cmd)) {
      movedAny = true;
    }
    if (uav._justChangedHalt) {
      uav._justChangedHalt = false;
      if (uiState.selectedId === uav.id) {
        syncUavHaltBox(uav);
        const fm = document.getElementById('inspFlightMode');
        if (fm) fm.value = uav.flightMode;
      }
      updateHintAndBanner();
    }
    if (cmd && cmd.dz !== 0) {
      const altSl = document.getElementById('inspAlt');
      const altLb = document.getElementById('inspAltVal');
      if (altSl) { altSl.value = Math.round(uav.z); altLb.textContent = `${uav.z.toFixed(0)} m`; }
    }
  }

  // 4. Advance 3D Rain / Snow / Wind Particles
  weatherParticles.step(dt, params.weather, params.animTime);

  if (movedAny) heatmapDirty = true;
}

// --- Update Telemetry DOM ---
function updateTelemetryUI(tel) {
  if (params.risMode === 'dual' && params.autoMaxMinFair && world.receivers.length === 2) {
    const pct = Math.round(tel.effectiveSplit * 100);
    splitSlider.value = pct;
    splitVal.textContent = `${pct}% / ${100 - pct}%`;
  }

  if (tel.weatherInfo) {
    weatherAtmVal.textContent = `${tel.weatherInfo.attenPer100mDb.toFixed(1)} dB/100m`;
    weatherJitterVal.textContent = `-${tel.weatherInfo.maxUavJitterDb.toFixed(1)} dB`;
  }

  sumRateVal.innerHTML = `${tel.sumRateMbps.toFixed(1)} <small>Mbps</small>`;
  sumRateBase.textContent = `No-RIS Baseline: ${tel.baseSumRateMbps.toFixed(1)} Mbps`;
  const ratio = tel.baseSumRateMbps > 0.5 ? tel.sumRateMbps / tel.baseSumRateMbps : tel.sumRateMbps > 1 ? 10 : 1;
  sumGainBadge.textContent = `${ratio.toFixed(1)}× Rate`;

  const avgGain = tel.rxResults.length > 0
    ? tel.rxResults.reduce((s, r) => s + r.gainDb, 0) / tel.rxResults.length
    : 0;
  avgGainVal.innerHTML = `${avgGain >= 0 ? '+' : ''}${avgGain.toFixed(1)} <small>dB</small>`;

  for (const res of tel.rxResults) {
    const ref = rxCardRefs.get(res.rx.id);
    if (!ref) continue;
    ref.power.textContent = `${res.totalDbm.toFixed(1)} dBm`;
    ref.snr.textContent = `${res.snrDb.toFixed(1)} dB`;
    ref.rate.textContent = `${res.rateMbps.toFixed(1)} Mbps`;
    const gSign = res.gainDb >= 0 ? '+' : '';
    ref.gain.textContent = `${gSign}${res.gainDb.toFixed(1)} dB`;
    ref.gain.className = 'metric-val mono ' + (res.gainDb > 0.5 ? 'gain-pos' : res.gainDb < -0.5 ? 'gain-neg' : 'gain-zero');
    ref.direct.textContent = `${res.directDbm.toFixed(0)} dBm`;
    ref.ris.textContent = res.risOnlyDbm > -140 ? `${res.risOnlyDbm.toFixed(0)} dBm` : '—';
    ref.paths.textContent = `${res.numPaths}`;

    ref.status.textContent = res.status;
    ref.status.className = 'status-pill';
    if (res.status === 'OUTAGE') ref.status.classList.add('outage');
    else if (res.status === 'NLOS FADING') ref.status.classList.add('nlos');
    else if (res.status === 'NULLED') ref.status.classList.add('nulled');
    else if (res.status === 'UAV-RIS LINK') ref.status.classList.add('uav');
  }

  if (uiState.hoverWorld) {
    const pr = evaluatePointDbm(uiState.hoverWorld.x, uiState.hoverWorld.y, world, params, tel);
    const gSign = pr.gainDb >= 0 ? '+' : '';
    probeReadout.textContent =
      `(${uiState.hoverWorld.x.toFixed(0)}m, ${uiState.hoverWorld.y.toFixed(0)}m)  ` +
      `Total: ${pr.totalDbm.toFixed(1)} dBm  |  Direct: ${pr.directDbm.toFixed(1)} dBm  |  RIS Δ: ${gSign}${pr.gainDb.toFixed(1)} dB  [${pr.blocked ? 'NLOS' : 'LOS'}]`;
  }
}

// --- Main Loop ---
let lastFrameTs = performance.now();

function tick(now) {
  const dt = Math.min(0.05, (now - lastFrameTs) / 1000);
  lastFrameTs = now;

  params.animTime += dt;
  if (params.dynamicFading) params.timeSec += dt * 1.15;

  stepMovement(dt);

  lastTelemetry = evaluateSystem(world, params, uiState.selectedId);

  // Compute polar radiation patterns for all active TX towers & RIS panels
  lastPolarPatterns = [];
  if (params.showBeamPattern) {
    if (params.txMode && params.txMode !== 'tx_off' && params.txMode !== 'omni' && lastTelemetry.txConfigs) {
      for (const tx of lastTelemetry.transmitters) {
        const tCfg = lastTelemetry.txConfigs.get(tx.id);
        const txSamples = computeTxPolarPattern(tx, tCfg, 120);
        if (txSamples) lastPolarPatterns.push({ ris: tx, samples: txSamples, isTx: true });
      }
    }
    if (params.risMode !== 'off' && params.txMode !== 'tx_off') {
      for (const ris of lastTelemetry.rises) {
        const cfg = lastTelemetry.risConfigs.get(ris.id);
        if (!cfg) continue;
        const samples = computeRisPolarPattern(ris, cfg.primaryTx, params, cfg.theta, 120);
        if (samples) lastPolarPatterns.push({ ris, samples, isTx: false });
      }
    }
  }

  // Smart throttled RF heatmap updates (keeps 60fps even with multi-Tx & multi-RIS!)
  const isDragging = Boolean(uiState.dragTarget || (uiState.drag3D && uiState.drag3D.mode === 'entity'));
  const intervalMs = isDragging ? 60 : params.trafficEnabled ? 110 : 200;
  if (params.showHeatmap && (heatmapDirty || (params.dynamicFading && now - lastHeatmapTime > intervalMs))) {
    const cols = isDragging ? 64 : 96;
    const rows = isDragging ? 42 : 64;
    lastHeatmap = computeHeatmapGrid(world, params, lastTelemetry, cols, rows);
    heatmapDirty = false;
    lastHeatmapTime = now;
  }

  // Record fading history (~16 Hz)
  if (now - lastHistoryPush >= 60) {
    const snap = {};
    for (const res of lastTelemetry.rxResults) {
      snap[res.rx.id] = { tot: res.totalDbm, base: res.directDbm };
    }
    fadingHistory.push(snap);
    if (fadingHistory.length > HISTORY_LEN) fadingHistory.shift();
    lastHistoryPush = now;
  }

  // Render active viewport
  if (uiState.viewMode === '3d') {
    renderer3D.render(world, params, lastTelemetry, lastHeatmap, lastPolarPatterns, uiState, weatherParticles, dt);
  } else {
    renderer2D.render(world, params, lastTelemetry, lastHeatmap, lastPolarPatterns, uiState, weatherParticles);
  }

  // Pick RIS theta to display on phase profile strip (prefer selected RIS/RIS-UAV, else first RIS)
  const sel = getSelectedEntity();
  let phaseRis = (sel && (sel.kind === 'ris' || (sel.kind === 'uav' && sel.role === 'ris')))
    ? sel
    : lastTelemetry.rises[0] || null;
  const phaseCfg = phaseRis ? lastTelemetry.risConfigs.get(phaseRis.id) : null;
  phaseStripLabel.textContent = phaseRis ? `${phaseRis.label} Phase Profile θₙ` : 'RIS Phase Profile θₙ';
  drawPhaseStrip(phaseCanvas, phaseCfg ? phaseCfg.theta : null, params.risMode === 'off' || !phaseCfg);

  drawFadingChart(fadingChartCanvas, fadingHistory, world.receivers);
  drawThroughputBars(barChartCanvas, lastTelemetry);
  updateTelemetryUI(lastTelemetry);

  requestAnimationFrame(tick);
}

// --- Boot ---
window.addEventListener('resize', () => {
  renderer2D.resize();
  renderer3D.resize();
});

renderer2D.resize();
renderer3D.resize();
loadWorld(world);
syncWeatherUI();
updateSplitControlVisibility();
setViewMode('3d');
requestAnimationFrame(tick);
