import { WORLD_W, WORLD_H, MATERIALS } from './scenarios.js';

// Shared 256-entry Inferno/Plasma RF power colormap LUT (RGBA)
export const COLORMAP_LUT = (() => {
  const stops = [
    { t: 0.00, r: 9,   g: 13,  b: 28,  a: 155 },
    { t: 0.25, r: 49,  g: 22,  b: 108, a: 170 },
    { t: 0.48, r: 147, g: 32,  b: 118, a: 185 },
    { t: 0.72, r: 228, g: 82,  b: 54,  a: 198 },
    { t: 0.90, r: 251, g: 178, b: 36,  a: 210 },
    { t: 1.00, r: 254, g: 243, b: 158, a: 220 }
  ];
  const lut = new Uint8ClampedArray(256 * 4);
  for (let i = 0; i < 256; i++) {
    const t = i / 255;
    let s0 = stops[0], s1 = stops[stops.length - 1];
    for (let j = 0; j < stops.length - 1; j++) {
      if (t >= stops[j].t && t <= stops[j + 1].t) { s0 = stops[j]; s1 = stops[j + 1]; break; }
    }
    const f = s1.t > s0.t ? (t - s0.t) / (s1.t - s0.t) : 0;
    lut[i * 4 + 0] = Math.round(s0.r + f * (s1.r - s0.r));
    lut[i * 4 + 1] = Math.round(s0.g + f * (s1.g - s0.g));
    lut[i * 4 + 2] = Math.round(s0.b + f * (s1.b - s0.b));
    lut[i * 4 + 3] = Math.round(s0.a + f * (s1.a - s0.a));
  }
  return lut;
})();

export function phaseToColor(angle) {
  let a = angle % (Math.PI * 2);
  if (a < 0) a += Math.PI * 2;
  const hue = (a / (Math.PI * 2)) * 360;
  return `hsl(${hue.toFixed(0)}, 88%, 62%)`;
}

export class SimRenderer2D {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.offCanvas = document.createElement('canvas');
    this.offCtx = this.offCanvas.getContext('2d');
    this.view = { x: 0, y: 0, w: 1, h: 1, scale: 1, cssW: 1, cssH: 1 };
    this.dpr = window.devicePixelRatio || 1;
  }

  resize() {
    const rect = this.canvas.parentElement.getBoundingClientRect();
    this.dpr = window.devicePixelRatio || 1;
    this.canvas.width = Math.max(1, Math.floor(rect.width * this.dpr));
    this.canvas.height = Math.max(1, Math.floor(rect.height * this.dpr));

    const pad = 16;
    const availW = Math.max(100, rect.width - pad * 2);
    const availH = Math.max(100, rect.height - pad * 2);
    const scale = Math.min(availW / WORLD_W, availH / WORLD_H);
    const drawW = WORLD_W * scale;
    const drawH = WORLD_H * scale;
    const offsetX = (rect.width - drawW) / 2;
    const offsetY = (rect.height - drawH) / 2;

    this.view = { x: offsetX, y: offsetY, w: drawW, h: drawH, scale, cssW: rect.width, cssH: rect.height };
  }

  worldToScreen(wx, wy) {
    return { x: this.view.x + wx * this.view.scale, y: this.view.y + wy * this.view.scale };
  }

  screenToWorld(sx, sy) {
    return { x: (sx - this.view.x) / this.view.scale, y: (sy - this.view.y) / this.view.scale };
  }

  getRisHandleWorldPos(ris) {
    return { x: ris.x + Math.cos(ris.angle) * 6.5, y: ris.y + Math.sin(ris.angle) * 6.5 };
  }

  render(world, params, telemetry, heatmap, polarPatterns, uiState, weatherParticles = null) {
    const ctx = this.ctx;
    const { cssW, cssH, x: vx, y: vy, w: vw, h: vh, scale } = this.view;

    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    ctx.fillStyle = '#050912';
    ctx.fillRect(0, 0, cssW, cssH);

    // Urban ground base
    ctx.fillStyle = '#111827';
    ctx.fillRect(vx, vy, vw, vh);

    ctx.save();
    ctx.beginPath();
    ctx.rect(vx, vy, vw, vh);
    ctx.clip();

    // 1. Parks & Green Plazas
    this._drawParks(ctx, world.parks, scale);

    // 2. Realistic Road Network (sidewalks, asphalt, lane dashes, crosswalks)
    this._drawRoads(ctx, world.roads, scale);

    // 3. RF Coverage Heatmap (translucent so roads & parks shine through!)
    if (params.showHeatmap && heatmap) {
      this._drawHeatmap(ctx, heatmap, vx, vy, vw, vh);
    }

    // 4. RIS Polar Radiation Lobes
    if (params.showBeamPattern && polarPatterns && params.risMode !== 'off') {
      for (const item of polarPatterns) {
        this._drawPolarPattern(ctx, item.ris, item.samples, scale);
      }
    }

    // 5. Rays (Direct, Multipath, RIS/UAV beams)
    if (params.showRays && telemetry) {
      this._drawRays(ctx, world, params, telemetry);
    }

    // 6. Buildings
    this._drawBuildings(ctx, world.buildings, uiState, scale);

    // 7. Trees, Streetlights & Traffic Lights
    this._drawTrees(ctx, world.trees, scale);
    this._drawLamps(ctx, world.lamps, scale);
    this._drawTrafficLights(ctx, world.trafficNet, scale);

    // 8. Draft building preview
    if (uiState.draftBuilding) {
      const b = uiState.draftBuilding;
      const p = this.worldToScreen(b.x, b.y);
      ctx.save();
      ctx.fillStyle = 'rgba(56, 189, 248, 0.22)';
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([5, 4]);
      ctx.fillRect(p.x, p.y, b.w * scale, b.h * scale);
      ctx.strokeRect(p.x, p.y, b.w * scale, b.h * scale);
      ctx.restore();
    }

    // 8b. 2D Weather particles (rain, snow, wind streamlines)
    if (weatherParticles && params.weather) {
      this._drawWeather2D(ctx, weatherParticles, params.weather, scale);
    }

    ctx.restore();

    // Border & scale bar
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
    ctx.lineWidth = 1;
    ctx.strokeRect(vx, vy, vw, vh);
    this._drawScaleBar(ctx, vx, vy, scale);

    // 9. Entities (Receivers, Base Stations, RIS panels, Flying Drones/UAVs)
    const rxMap = new Map((telemetry ? telemetry.rxResults : []).map((r) => [r.rx.id, r]));
    for (const rx of world.receivers) {
      this._drawReceiver(ctx, rx, rxMap.get(rx.id), uiState.selectedId === rx.id, scale);
    }
    for (const tx of world.transmitters) {
      this._drawTx(ctx, tx, params.animTime, uiState.selectedId === tx.id);
    }
    for (const ris of world.rises) {
      const cfg = telemetry && telemetry.risConfigs.get(ris.id);
      this._drawRis(ctx, ris, cfg ? cfg.theta : null, params, uiState.selectedId === ris.id, scale);
    }
    for (const uav of world.uavs) {
      const cfg = telemetry && telemetry.risConfigs.get(uav.id);
      this._drawUav(ctx, uav, cfg ? cfg.theta : null, params, uiState.selectedId === uav.id, scale);
    }

    ctx.restore();
  }

  _drawParks(ctx, parks, scale) {
    if (!parks) return;
    for (const pk of parks) {
      const p = this.worldToScreen(pk.x, pk.y);
      const w = pk.w * scale;
      const h = pk.h * scale;
      ctx.save();
      ctx.fillStyle = '#132a20';
      ctx.strokeStyle = 'rgba(52, 211, 153, 0.3)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(p.x, p.y, w, h, 5);
      ctx.fill();
      ctx.stroke();

      // Subtle pedestrian footpath cross inside park
      ctx.strokeStyle = 'rgba(203, 213, 225, 0.16)';
      ctx.lineWidth = Math.max(2, 1.2 * scale);
      ctx.beginPath();
      ctx.moveTo(p.x + w * 0.5, p.y + 3);
      ctx.lineTo(p.x + w * 0.5, p.y + h - 3);
      ctx.moveTo(p.x + 3, p.y + h * 0.5);
      ctx.lineTo(p.x + w - 3, p.y + h * 0.5);
      ctx.stroke();
      ctx.restore();
    }
  }

  _drawRoads(ctx, roads, scale) {
    if (!roads) return;
    const { x: vx, y: vy, w: vw, h: vh } = this.view;

    // 1. Concrete Sidewalk Borders
    ctx.fillStyle = '#253042';
    for (const r of roads) {
      const sw = (r.width + 3.6) * scale;
      if (r.orient === 'h') {
        const cy = vy + r.pos * scale;
        ctx.fillRect(vx, cy - sw * 0.5, vw, sw);
      } else {
        const cx = vx + r.pos * scale;
        ctx.fillRect(cx - sw * 0.5, vy, sw, vh);
      }
    }

    // 2. Dark Asphalt Roadbeds
    ctx.fillStyle = '#141b29';
    for (const r of roads) {
      const rw = r.width * scale;
      if (r.orient === 'h') {
        const cy = vy + r.pos * scale;
        ctx.fillRect(vx, cy - rw * 0.5, vw, rw);
      } else {
        const cx = vx + r.pos * scale;
        ctx.fillRect(cx - rw * 0.5, vy, rw, vh);
      }
    }

    // 3. Dashed Yellow Centerlines
    ctx.save();
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.42)';
    ctx.lineWidth = Math.max(1, 0.25 * scale);
    ctx.setLineDash([4 * scale, 3 * scale]);
    for (const r of roads) {
      ctx.beginPath();
      if (r.orient === 'h') {
        const cy = vy + r.pos * scale;
        ctx.moveTo(vx, cy);
        ctx.lineTo(vx + vw, cy);
      } else {
        const cx = vx + r.pos * scale;
        ctx.moveTo(cx, vy);
        ctx.lineTo(cx, vy + vh);
      }
      ctx.stroke();
    }
    ctx.restore();

    // 4. Intersection Boxes & Zebra Crosswalks
    const hRoads = roads.filter((r) => r.orient === 'h');
    const vRoads = roads.filter((r) => r.orient === 'v');
    for (const hr of hRoads) {
      for (const vr of vRoads) {
        const ix = vx + vr.pos * scale;
        const iy = vy + hr.pos * scale;
        const rwH = hr.width * scale;
        const rwV = vr.width * scale;
        ctx.fillStyle = '#182131';
        ctx.fillRect(ix - rwV * 0.5, iy - rwH * 0.5, rwV, rwH);

        // Zebra crosswalk stripes on 4 approaches
        ctx.fillStyle = 'rgba(226, 232, 240, 0.34)';
        const stripes = 5;
        for (let s = 0; s < stripes; s++) {
          const f = (s + 0.5) / stripes - 0.5;
          // Left & Right crosswalks
          ctx.fillRect(ix - rwV * 0.5 - 2.6 * scale, iy + f * rwH * 0.82 - 0.5 * scale, 2.0 * scale, 0.85 * scale);
          ctx.fillRect(ix + rwV * 0.5 + 0.6 * scale, iy + f * rwH * 0.82 - 0.5 * scale, 2.0 * scale, 0.85 * scale);
          // Top & Bottom crosswalks
          ctx.fillRect(ix + f * rwV * 0.82 - 0.5 * scale, iy - rwH * 0.5 - 2.6 * scale, 0.85 * scale, 2.0 * scale);
          ctx.fillRect(ix + f * rwV * 0.82 - 0.5 * scale, iy + rwH * 0.5 + 0.6 * scale, 0.85 * scale, 2.0 * scale);
        }

        // White stop bars on right-hand approaches
        ctx.fillStyle = 'rgba(248, 250, 252, 0.72)';
        ctx.fillRect(ix - rwV * 0.5 - 3.9 * scale, iy + 0.3 * scale, 0.65 * scale, rwH * 0.46);
        ctx.fillRect(ix + rwV * 0.5 + 3.25 * scale, iy - rwH * 0.49, 0.65 * scale, rwH * 0.46);
        ctx.fillRect(ix - rwV * 0.49, iy - rwH * 0.5 - 3.9 * scale, rwV * 0.46, 0.65 * scale);
        ctx.fillRect(ix + 0.3 * scale, iy + rwH * 0.5 + 3.25 * scale, rwV * 0.46, 0.65 * scale);
      }
    }
  }

  _drawHeatmap(ctx, heatmap, vx, vy, vw, vh) {
    const { grid, cols, rows } = heatmap;
    if (this.offCanvas.width !== cols || this.offCanvas.height !== rows) {
      this.offCanvas.width = cols;
      this.offCanvas.height = rows;
    }
    const imgData = this.offCtx.createImageData(cols, rows);
    const data = imgData.data;
    const minDbm = -115;
    const maxDbm = -40;
    const invSpan = 255 / (maxDbm - minDbm);

    for (let i = 0; i < grid.length; i++) {
      const val = grid[i];
      const off = i * 4;
      if (Number.isNaN(val)) { data[off + 3] = 0; continue; }
      const idx = Math.max(0, Math.min(255, Math.round((val - minDbm) * invSpan))) * 4;
      data[off]     = COLORMAP_LUT[idx];
      data[off + 1] = COLORMAP_LUT[idx + 1];
      data[off + 2] = COLORMAP_LUT[idx + 2];
      data[off + 3] = COLORMAP_LUT[idx + 3];
    }
    this.offCtx.putImageData(imgData, 0, 0);
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.offCanvas, vx, vy, vw, vh);
    ctx.restore();
  }

  _drawPolarPattern(ctx, ris, samples, scale) {
    const origin = this.worldToScreen(ris.x, ris.y);
    const maxRadiusPx = (ris.isAerial ? 18 : 22) * scale;

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(origin.x, origin.y);
    for (let i = 0; i < samples.length; i++) {
      const s = samples[i];
      const r = s.norm * maxRadiusPx;
      ctx.lineTo(origin.x + Math.cos(s.worldAngle) * r, origin.y + Math.sin(s.worldAngle) * r);
    }
    ctx.closePath();

    const grad = ctx.createRadialGradient(origin.x, origin.y, 4, origin.x, origin.y, maxRadiusPx);
    grad.addColorStop(0, ris.isAerial ? 'rgba(167, 139, 250, 0.36)' : 'rgba(56, 189, 248, 0.38)');
    grad.addColorStop(1, 'rgba(56, 189, 248, 0.04)');
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.strokeStyle = ris.isAerial ? 'rgba(196, 181, 253, 0.65)' : 'rgba(125, 211, 252, 0.68)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.restore();
  }

  _drawRays(ctx, world, params, telemetry) {
    const drawnIncident = new Set();

    for (const res of telemetry.rxResults) {
      const pRx = this.worldToScreen(res.rx.x, res.rx.y);

      for (const dl of res.directLinks) {
        const pTx = this.worldToScreen(dl.tx.x, dl.tx.y);
        // Specular wall reflections
        for (const ray of dl.direct.reflRays) {
          const pRefl = this.worldToScreen(ray.x, ray.y);
          ctx.save();
          ctx.strokeStyle = 'rgba(251, 191, 36, 0.22)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(pTx.x, pTx.y);
          ctx.lineTo(pRefl.x, pRefl.y);
          ctx.lineTo(pRx.x, pRx.y);
          ctx.stroke();
          ctx.fillStyle = 'rgba(251, 191, 36, 0.65)';
          ctx.beginPath();
          ctx.arc(pRefl.x, pRefl.y, 2, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        // Direct Tx -> Rx ray
        ctx.save();
        if (dl.direct.blocked) {
          ctx.strokeStyle = 'rgba(248, 113, 113, 0.32)';
          ctx.lineWidth = 1.2;
          ctx.setLineDash([5, 5]);
        } else {
          ctx.strokeStyle = res.rx.color + '88';
          ctx.lineWidth = 1.5;
        }
        ctx.beginPath();
        ctx.moveTo(pTx.x, pTx.y);
        ctx.lineTo(pRx.x, pRx.y);
        ctx.stroke();
        ctx.restore();
      }

      // RIS / Aerial RIS-UAV Beams
      for (const rl of res.risLinks) {
        const pTx = this.worldToScreen(rl.tx.x, rl.tx.y);
        const pRis = this.worldToScreen(rl.ris.x, rl.ris.y);
        const incKey = `${rl.tx.id}->${rl.ris.id}`;

        if (!drawnIncident.has(incKey)) {
          drawnIncident.add(incKey);
          this._drawAnimatedBeam(
            ctx,
            pTx,
            pRis,
            rl.vec.txBlocked ? 'rgba(248, 113, 113, 0.42)' : rl.ris.isAerial ? 'rgba(167, 139, 250, 0.8)' : 'rgba(56, 189, 248, 0.8)',
            rl.vec.txBlocked ? 1.4 : 2.4,
            params.animTime,
            rl.vec.txBlocked
          );
        }

        const strength = Math.max(0.18, Math.min(1, (rl.risPathDbm + 105) / 55));
        const isNull = params.risMode === 'null_rx2' && res.rx === world.receivers[1];
        this._drawAnimatedBeam(
          ctx,
          pRis,
          pRx,
          isNull ? 'rgba(167, 139, 250, 0.55)' : res.rx.color,
          isNull ? 1.4 : 1.1 + 2.3 * strength,
          params.animTime + 0.35,
          rl.vec.rxBlocked || isNull,
          0.25 + 0.7 * strength
        );
      }
    }
  }

  _drawAnimatedBeam(ctx, p1, p2, color, width, animTime, dashed = false, alpha = 0.85) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    if (dashed) ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.stroke();

    if (!dashed && width > 1.6) {
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
      for (let i = 0; i < 3; i++) {
        const t = (animTime * 0.55 + i / 3) % 1;
        const px = p1.x + (p2.x - p1.x) * t;
        const py = p1.y + (p2.y - p1.y) * t;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(px, py, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  _drawBuildings(ctx, buildings, uiState, scale) {
    for (const b of buildings) {
      const mat = MATERIALS[b.material] || MATERIALS.concrete;
      const p = this.worldToScreen(b.x, b.y);
      const bw = b.w * scale;
      const bh = b.h * scale;
      const hovered = uiState.hoveredBuildingId === b.id;

      ctx.save();
      ctx.fillStyle = 'rgba(2, 6, 23, 0.65)';
      ctx.fillRect(p.x + 4, p.y + 5, bw, bh);
      ctx.fillStyle = mat.color;
      ctx.fillRect(p.x, p.y, bw, bh);

      const inset = Math.min(3.5, bw * 0.12, bh * 0.12);
      ctx.fillStyle = mat.topColor;
      ctx.fillRect(p.x + inset, p.y + inset, Math.max(1, bw - inset * 2), Math.max(1, bh - inset * 2));

      ctx.strokeStyle = hovered ? '#38bdf8' : mat.stroke;
      ctx.lineWidth = hovered ? 2 : 1.1;
      ctx.strokeRect(p.x, p.y, bw, bh);

      if (bw > 36 && bh > 24) {
        ctx.fillStyle = hovered ? '#e0f2fe' : 'rgba(203, 213, 225, 0.72)';
        ctx.font = '600 9.5px -apple-system, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(b.label || mat.name, p.x + bw / 2, p.y + bh / 2 - 4);
        ctx.fillStyle = 'rgba(148, 163, 184, 0.55)';
        ctx.font = '500 8.5px "SF Mono", Menlo, monospace';
        ctx.fillText(`${b.height}m`, p.x + bw / 2, p.y + bh / 2 + 7);
      }
      ctx.restore();
    }
  }

  _drawTrees(ctx, trees, scale) {
    if (!trees) return;
    for (const tr of trees) {
      const p = this.worldToScreen(tr.x, tr.y);
      const r = Math.max(3.5, tr.radius * scale * 0.92);
      ctx.save();
      ctx.fillStyle = 'rgba(2, 6, 23, 0.45)';
      ctx.beginPath();
      ctx.arc(p.x + 2, p.y + 2.5, r, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = tr.kind === 'pine' ? '#14532d' : '#166534';
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = tr.kind === 'pine' ? '#22c55e88' : '#4ade8077';
      ctx.beginPath();
      ctx.arc(p.x - r * 0.22, p.y - r * 0.22, r * 0.55, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  _drawLamps(ctx, lamps, scale) {
    if (!lamps) return;
    ctx.save();
    for (const l of lamps) {
      const p = this.worldToScreen(l.x, l.y);
      ctx.fillStyle = 'rgba(253, 224, 71, 0.25)';
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(3, 1.4 * scale), 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.arc(p.x, p.y, 1.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  _drawTrafficLights(ctx, trafficNet, scale) {
    if (!trafficNet || !trafficNet.intersections) return;
    const colMap = { red: '#ef4444', yellow: '#facc15', green: '#22c55e' };

    ctx.save();
    for (const inter of trafficNet.intersections) {
      const ox = inter.wV * 0.5 + 1.5;
      const oy = inter.wH * 0.5 + 1.5;
      const heads = [
        { wx: inter.x - ox, wy: inter.y + oy - 2.3, state: inter.ewState },
        { wx: inter.x + ox, wy: inter.y - oy + 2.3, state: inter.ewState },
        { wx: inter.x - ox + 2.3, wy: inter.y - oy, state: inter.nsState },
        { wx: inter.x + ox - 2.3, wy: inter.y + oy, state: inter.nsState }
      ];

      for (const h of heads) {
        const p = this.worldToScreen(h.wx, h.wy);
        const col = colMap[h.state] || '#ef4444';
        ctx.fillStyle = '#0f172a';
        ctx.strokeStyle = '#64748b';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(p.x, p.y, Math.max(3.6, 0.55 * scale), 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = col;
        ctx.shadowColor = col;
        ctx.shadowBlur = 8;
        ctx.beginPath();
        ctx.arc(p.x, p.y, Math.max(2.4, 0.36 * scale), 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowBlur = 0;
      }
    }
    ctx.restore();
  }

  _drawTx(ctx, tx, animTime, selected) {
    const p = this.worldToScreen(tx.x, tx.y);
    ctx.save();
    if (selected) this._drawSelectionRing(ctx, p.x, p.y, 17, '#f59e0b');
    for (let i = 0; i < 2; i++) {
      const ph = (animTime * 0.65 + i * 0.5) % 1;
      ctx.strokeStyle = `rgba(245, 158, 11, ${(1 - ph) * 0.48})`;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 9 + ph * 20, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = '#0f172a';
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.arc(p.x, p.y, 3.6, 0, Math.PI * 2);
    ctx.fill();
    this._drawPillLabel(ctx, p.x, p.y - 19, tx.label, '#f59e0b');
    ctx.restore();
  }

  _drawRis(ctx, ris, theta, params, selected, scale) {
    const p = this.worldToScreen(ris.x, ris.y);
    const panelLen = Math.max(32, 5.4 * scale);
    const panelThick = 9;
    const isOff = params.risMode === 'off';

    ctx.save();
    if (selected) this._drawSelectionRing(ctx, p.x, p.y, 20, '#38bdf8');
    ctx.translate(p.x, p.y);
    ctx.rotate(ris.angle);

    ctx.fillStyle = '#1e293b';
    ctx.fillRect(-panelThick * 0.5, -panelLen / 2, panelThick * 0.5, panelLen);
    const nCells = theta ? Math.min(theta.length, 16) : 8;
    const cellH = panelLen / nCells;
    for (let i = 0; i < nCells; i++) {
      const idx = theta ? Math.floor((i / nCells) * theta.length) : 0;
      ctx.fillStyle = isOff ? '#334155' : phaseToColor(theta ? theta[idx] : 0);
      ctx.fillRect(0, -panelLen / 2 + i * cellH + 0.5, panelThick * 0.55, Math.max(1, cellH - 1));
    }
    ctx.strokeStyle = isOff ? '#64748b' : '#38bdf8';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(-panelThick * 0.5, -panelLen / 2, panelThick * 1.05, panelLen);

    // Rotation knob handle
    const knobDist = 6.5 * scale;
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.7)';
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(panelThick * 0.55, 0);
    ctx.lineTo(knobDist - 5, 0);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#0f172a';
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(knobDist, 0, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.restore();
    this._drawPillLabel(ctx, p.x, p.y - 20, `${ris.label}`, isOff ? '#94a3b8' : '#38bdf8');
  }

  _drawUav(ctx, uav, theta, params, selected, scale) {
    const p = this.worldToScreen(uav.x, uav.y);
    const isBs = uav.role === 'bs';
    const accent = isBs ? '#fb923c' : '#a78bfa';

    ctx.save();
    // Altitude ground shadow offset
    const shOff = Math.min(18, uav.z * 0.35);
    ctx.fillStyle = 'rgba(2, 6, 23, 0.55)';
    ctx.beginPath();
    ctx.ellipse(p.x + shOff * 0.6, p.y + shOff, 10, 6, 0, 0, Math.PI * 2);
    ctx.fill();

    if (selected) this._drawSelectionRing(ctx, p.x, p.y, 19, accent);
    if (uav.halted) {
      ctx.save();
      ctx.strokeStyle = '#f87171';
      ctx.lineWidth = 1.8;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.arc(p.x, p.y, 15.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Quadcopter X-frame arms & spinning rotors
    ctx.translate(p.x, p.y);
    const arm = 10;
    ctx.strokeStyle = uav.halted ? '#fca5a5' : '#cbd5e1';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-arm, -arm); ctx.lineTo(arm, arm);
    ctx.moveTo(arm, -arm);  ctx.lineTo(-arm, arm);
    ctx.stroke();

    const spin = uav.halted ? 0.6 : params.animTime * 18;
    for (const [rx, ry] of [[-arm, -arm], [arm, -arm], [arm, arm], [-arm, arm]]) {
      ctx.strokeStyle = uav.halted ? 'rgba(248, 113, 113, 0.7)' : 'rgba(226, 232, 240, 0.55)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(rx, ry, 4.6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(rx - Math.cos(spin) * 4, ry - Math.sin(spin) * 4);
      ctx.lineTo(rx + Math.cos(spin) * 4, ry + Math.sin(spin) * 4);
      ctx.stroke();
    }

    // Center payload body (RIS phase array or BS transmitter)
    ctx.fillStyle = '#0f172a';
    ctx.strokeStyle = uav.halted ? '#f87171' : accent;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(-6, -6, 12, 12, 3);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = uav.halted ? '#f87171' : accent;
    ctx.beginPath();
    ctx.arc(0, 0, 2.8, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
    this._drawPillLabel(
      ctx,
      p.x,
      p.y - 21,
      uav.halted
        ? `🛑 ${uav.label} • HALTED (${uav.haltedObstacle || 'OBSTACLE'})`
        : `${uav.label} (${isBs ? 'BS' : 'RIS'} • ${uav.z.toFixed(0)}m)`,
      uav.halted ? '#f87171' : accent
    );
  }

  _drawReceiver(ctx, rx, res, selected, scale) {
    const p = this.worldToScreen(rx.x, rx.y);
    ctx.save();

    // Waypoint target indicator if manually commanded
    if (rx.waypoint) {
      const wp = this.worldToScreen(rx.waypoint.x, rx.waypoint.y);
      ctx.strokeStyle = rx.color;
      ctx.lineWidth = 1.2;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(wp.x, wp.y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.arc(wp.x, wp.y, 5, 0, Math.PI * 2);
      ctx.stroke();
    }

    if (selected) this._drawSelectionRing(ctx, p.x, p.y, rx.rxType === 'car' ? 18 : 15, rx.color);

    ctx.translate(p.x, p.y);
    ctx.rotate(rx.heading || 0);

    if (rx.rxType === 'car') {
      // Top-down sleek car graphic
      const len = Math.max(16, 4.4 * scale);
      const wid = Math.max(9, 2.2 * scale);
      ctx.fillStyle = '#0f172a';
      ctx.strokeStyle = rx.color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-len * 0.5, -wid * 0.5, len, wid, 3.5);
      ctx.fill();
      ctx.stroke();

      // Windshield & cabin
      ctx.fillStyle = rx.color;
      ctx.globalAlpha = 0.85;
      ctx.beginPath();
      ctx.roundRect(-len * 0.25, -wid * 0.34, len * 0.45, wid * 0.68, 2);
      ctx.fill();
      ctx.globalAlpha = 1;

      // Headlights (+X front)
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(len * 0.44, -wid * 0.34, 2, 2.4);
      ctx.fillRect(len * 0.44, wid * 0.34 - 2.4, 2, 2.4);

      // Taillights / bright Brake Lights (-X rear)
      if (rx.braking) {
        ctx.fillStyle = '#ff2a2a';
        ctx.shadowColor = '#ef4444';
        ctx.shadowBlur = 9;
        ctx.fillRect(-len * 0.52, -wid * 0.38, 2.8, 3.0);
        ctx.fillRect(-len * 0.52, wid * 0.38 - 3.0, 2.8, 3.0);
        ctx.shadowBlur = 0;
      } else {
        ctx.fillStyle = 'rgba(239, 68, 68, 0.75)';
        ctx.fillRect(-len * 0.48, -wid * 0.34, 1.8, 2.2);
        ctx.fillRect(-len * 0.48, wid * 0.34 - 2.2, 1.8, 2.2);
      }
    } else {
      // Top-down pedestrian graphic (shoulders + head)
      ctx.fillStyle = rx.color;
      ctx.beginPath();
      ctx.ellipse(0, 0, 4.5, 7.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f8fafc';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(1.5, 0, 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    ctx.restore();
    const sub = res ? `${res.totalDbm.toFixed(0)} dBm` : '';
    this._drawPillLabel(ctx, p.x, p.y + 19, `${rx.label} • ${sub}`, rx.color);
  }

  _drawSelectionRing(ctx, cx, cy, r, color) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  _drawScaleBar(ctx, vx, vy, scale) {
    const px = 20 * scale;
    const bx = vx + 14;
    const by = vy + 16;
    ctx.save();
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.65)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(bx, by); ctx.lineTo(bx + px, by);
    ctx.moveTo(bx, by - 4); ctx.lineTo(bx, by + 4);
    ctx.moveTo(bx + px, by - 4); ctx.lineTo(bx + px, by + 4);
    ctx.stroke();
    ctx.fillStyle = 'rgba(226, 232, 240, 0.8)';
    ctx.font = '600 10px "SF Mono", Menlo, monospace';
    ctx.fillText('20 m', bx + px / 2 - 12, by + 13);
    ctx.restore();
  }

  _drawWeather2D(ctx, particles, weather, scale) {
    const isRain = weather.type === 'rain' || weather.type === 'storm';
    const isSnow = weather.type === 'snow';
    const isWindy = weather.type === 'windy' || (weather.windSpeed >= 8 && !isRain && !isSnow);
    if (!isRain && !isSnow && !isWindy) return;

    const rad = ((weather.windAngleDeg || 0) * Math.PI) / 180;
    const wx = Math.cos(rad) * (weather.windSpeed || 0);
    const wy = Math.sin(rad) * (weather.windSpeed || 0);

    ctx.save();
    if (weather.lightningFlash > 0.05) {
      ctx.fillStyle = `rgba(224, 242, 254, ${(weather.lightningFlash * 0.22).toFixed(2)})`;
      ctx.fillRect(this.view.x, this.view.y, this.view.w, this.view.h);
    }

    const count = Math.min(particles.count, isWindy ? 140 : 220);
    for (let i = 0; i < count; i++) {
      const p = particles.items[i];
      const sp = this.worldToScreen(p.x + WORLD_W * 0.5, p.z + WORLD_H * 0.5);
      if (isRain) {
        ctx.strokeStyle = 'rgba(147, 197, 253, 0.42)';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(sp.x, sp.y);
        ctx.lineTo(sp.x + wx * 0.75 + 2, sp.y + wy * 0.75 + 9);
        ctx.stroke();
      } else if (isSnow) {
        ctx.fillStyle = 'rgba(241, 245, 249, 0.75)';
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, 1.8 * p.speedScale, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.strokeStyle = 'rgba(186, 230, 253, 0.28)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(sp.x, sp.y);
        ctx.lineTo(sp.x + wx * 1.4, sp.y + wy * 1.4);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  _drawPillLabel(ctx, cx, cy, text, accent) {
    ctx.save();
    ctx.font = '700 10px "SF Mono", Menlo, monospace';
    const w = ctx.measureText(text).width + 12;
    const h = 17;
    ctx.fillStyle = 'rgba(7, 11, 20, 0.88)';
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(cx - w / 2, cy - h / 2, w, h, 4.5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#f8fafc';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, cx, cy + 0.5);
    ctx.restore();
  }
}
