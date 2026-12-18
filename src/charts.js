import { NOISE_FLOOR_DBM } from './physics.js?v=7';
import { phaseToColor } from './renderer2d.js?v=8';

export function drawPhaseStrip(canvas, theta, isOff) {
  const ctx = canvas.getContext('2d');
  const dpr = window.devicePixelRatio || 1;
  const rect = canvas.getBoundingClientRect();
  const w = Math.max(100, rect.width || 260);
  const h = Math.max(28, rect.height || 34);

  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }

  ctx.save();
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, w, h);

  if (isOff || !theta || theta.length === 0) {
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#8b9db2';
    ctx.font = '600 9.5px "SF Mono", Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('RIS DISABLED / NO ACTIVE RIS', w / 2, h / 2);
    ctx.restore();
    return;
  }

  const n = theta.length;
  const pad = 4;
  const cellW = (w - pad * 2) / n;
  const gap = n > 20 ? 1 : 2;

  for (let i = 0; i < n; i++) {
    let a = theta[i] % (Math.PI * 2);
    if (a < 0) a += Math.PI * 2;
    const norm = a / (Math.PI * 2);
    const x = pad + i * cellW;
    const barH = Math.max(4, norm * (h - 10));

    ctx.fillStyle = 'rgba(30, 41, 59, 0.7)';
    ctx.fillRect(x + gap / 2, 4, Math.max(1.5, cellW - gap), h - 8);
    ctx.fillStyle = phaseToColor(a);
    ctx.fillRect(x + gap / 2, h - 4 - barH, Math.max(1.5, cellW - gap), barH);
  }
  ctx.restore();
}

export function drawFadingChart(canvas, history, receivers) {
  const ctx = canvas.getContext('2d');
  const dpr = window.devicePixelRatio || 1;
  const rect = canvas.getBoundingClientRect();
  const w = Math.max(200, rect.width || 300);
  const h = Math.max(120, rect.height || 145);

  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }

  ctx.save();
  ctx.scale(dpr, dpr);
  ctx.fillStyle = '#0e151e';
  ctx.fillRect(0, 0, w, h);

  const padL = 34, padR = 11, padT = 8, padB = 23;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;
  const tracked = receivers.slice(0, 4);
  // Expand in fixed increments instead of clipping strong LOS or outage samples.
  let minDb = -115, maxDb = -30;
  for (const sample of history) {
    for (const rx of tracked) {
      const row = sample[rx.id];
      if (!row) continue;
      minDb = Math.min(minDb, 10 * Math.floor((Math.min(row.base, row.tot)-2)/10));
      maxDb = Math.max(maxDb, 10 * Math.ceil((Math.max(row.base, row.tot)+2)/10));
    }
  }
  const yFromDb = (db) => padT + ((maxDb - Math.max(minDb, Math.min(maxDb, db))) / (maxDb - minDb)) * plotH;

  ctx.font = '500 10px "SF Mono", Menlo, monospace';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  const step = maxDb - minDb > 120 ? 30 : 20;
  for (let db = step * Math.floor(maxDb/step); db >= minDb; db -= step) {
    const y = yFromDb(db);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.1)';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(w - padR, y); ctx.stroke();
    ctx.fillStyle = '#8b9db2';
    ctx.fillText(`${db}`, padL - 5, y);
  }

  const yNoise = yFromDb(NOISE_FLOOR_DBM);
  ctx.save();
  ctx.strokeStyle = 'rgba(248, 113, 113, 0.48)';
  ctx.setLineDash([3, 3]);
  ctx.beginPath(); ctx.moveTo(padL, yNoise); ctx.lineTo(w - padR, yNoise); ctx.stroke();
  ctx.fillStyle = 'rgba(248, 113, 113, 0.75)';
  ctx.textAlign = 'left';
  ctx.fillText('Noise ' + NOISE_FLOOR_DBM.toFixed(0), padL + 4, yNoise - 6);
  ctx.restore();

  if (history.length < 2) { ctx.restore(); return; }

  const firstTime = history[0].time;
  const duration = Math.max(.01, history[history.length-1].time - firstTime);
  const xFromTime = t => padL + (t - firstTime) / duration * plotW;
  ctx.fillStyle = '#8b9db2';
  for (let i=0; i<=3; i++) {
    const x = padL + plotW * i / 3;
    ctx.strokeStyle = '#91b5cf1c';
    ctx.beginPath(); ctx.moveTo(x, padT); ctx.lineTo(x, padT+plotH); ctx.stroke();
    ctx.textAlign = i===0 ? 'left' : i===3 ? 'right' : 'center';
    ctx.fillText(i===3 ? 'Now' : '-' + (duration * (1-i/3)).toFixed(1)+'s', x, h-10);
  }
  for (const rx of tracked) {
    // Dashed No-RIS baseline
    ctx.save();
    ctx.strokeStyle = rx.color + '66';
    ctx.lineWidth = 1.1;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    let started = false;
    for (let i = 0; i < history.length; i++) {
      const sample = history[i][rx.id];
      if (!sample) continue;
      const x = xFromTime(history[i].time);
      const y = yFromDb(sample.base);
      if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.restore();

    // Solid Active trace
    ctx.save();
    ctx.strokeStyle = rx.color;
    ctx.lineWidth = 1.9;
    ctx.beginPath();
    started = false;
    for (let i = 0; i < history.length; i++) {
      const sample = history[i][rx.id];
      if (!sample) continue;
      const x = xFromTime(history[i].time);
      const y = yFromDb(sample.tot);
      if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y);
    }
    ctx.stroke();
    const latest = history[history.length-1][rx.id];
    if (latest) {
      ctx.fillStyle = rx.color;
      ctx.beginPath(); ctx.arc(w-padR, yFromDb(latest.tot), 2.7, 0, Math.PI*2); ctx.fill();
    }
    ctx.restore();
  }

  ctx.restore();
}

export function drawThroughputBars(canvas, telemetry) {
  const ctx = canvas.getContext('2d');
  const dpr = window.devicePixelRatio || 1;
  const rect = canvas.getBoundingClientRect();
  const w = Math.max(200, rect.width || 300);
  const rowsData = (telemetry ? telemetry.rxResults : []).slice(0, 4).map((r) => ({
    label: r.rx.label.replace('Person ', 'P').replace('Car ', 'C'),
    base: r.baseRateMbps,
    active: r.rateMbps,
    color: r.rx.color
  }));
  if (telemetry) {
    rowsData.push({ label: 'Sum', base: telemetry.baseSumRateMbps, active: telemetry.sumRateMbps, color: '#38bdf8' });
  }

  const h = Math.max(92, rowsData.length * 29 + 14);
  canvas.style.height = `${h}px`;

  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }

  ctx.save();
  ctx.scale(dpr, dpr);
  ctx.fillStyle = '#0e151e';
  ctx.fillRect(0, 0, w, h);

  if (rowsData.length === 0) { ctx.restore(); return; }

  const maxVal = Math.max(100, ...rowsData.map((r) => Math.max(r.base, r.active) * 1.15));
  const padL = 40, padR = 48;
  const barAreaW = w - padL - padR;
  const rowH = (h - 10) / rowsData.length;

  rowsData.forEach((row, idx) => {
    const y0 = 6 + idx * rowH;
    const barH = 7;

    ctx.fillStyle = '#cbd5e1';
    ctx.font = '700 10px "SF Mono", Menlo, monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(row.label, 7, y0 + rowH * 0.42);

    const wBase = Math.max(2, (row.base / maxVal) * barAreaW);
    ctx.fillStyle = 'rgba(148, 163, 184, 0.32)';
    ctx.beginPath(); ctx.roundRect(padL, y0 + 2, wBase, barH, 3); ctx.fill();

    const wAct = Math.max(2, (row.active / maxVal) * barAreaW);
    ctx.fillStyle = row.color;
    ctx.beginPath(); ctx.roundRect(padL, y0 + barH + 5, wAct, barH, 3); ctx.fill();

    ctx.font = '600 9px "SF Mono", Menlo, monospace';
    ctx.textAlign = 'right';
    ctx.fillStyle = '#8b9db2';
    ctx.fillText(`${row.base.toFixed(0)}`, w - 7, y0 + 5.5);
    ctx.fillStyle = row.color;
    ctx.fillText(`${row.active.toFixed(0)}`, w - 7, y0 + barH + 8.5);
  });

  ctx.restore();
}

/**
 * Render an interactive high-DPI live time-series chart for any clicked UI metric value.
 * points: Array<{ t: number, val: number, base?: number | null }>
 */
export function drawValueMetricChart(canvas, points, spec, opts = {}) {
  if (!canvas) return null;
  const ctx = canvas.getContext('2d');
  const dpr = window.devicePixelRatio || 1;
  const rect = canvas.getBoundingClientRect();
  const w = Math.max(300, rect.width || 440);
  const h = Math.max(155, rect.height || 195);

  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }

  ctx.save();
  ctx.scale(dpr, dpr);
  ctx.fillStyle = '#070c18';
  ctx.fillRect(0, 0, w, h);

  const padL = 48, padR = 14, padT = 14, padB = 24;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;
  const color = (spec && spec.color) || '#38bdf8';
  const unit = (spec && spec.unit) || '';
  const decimals = spec && spec.decimals != null ? spec.decimals : 1;
  const windowSec = opts.windowSec || 20;

  if (!points || points.length === 0) {
    ctx.fillStyle = '#8b9db2';
    ctx.font = '600 11px "SF Mono", Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('Collecting live telemetry samples...', w * 0.5, h * 0.5);
    ctx.restore();
    return null;
  }

  const latestT = points[points.length - 1].t;
  const minT = latestT - windowSec;
  const visible = points.filter((p) => p.t >= minT - 0.05 && Number.isFinite(p.val));
  const series = visible.length > 0 ? visible : points.slice(-2);

  // Compute Y-axis bounds with smart padding & minimum span
  let rawMin = Infinity;
  let rawMax = -Infinity;
  let sum = 0;
  for (const p of series) {
    if (p.val < rawMin) rawMin = p.val;
    if (p.val > rawMax) rawMax = p.val;
    if (p.base != null && Number.isFinite(p.base)) {
      if (p.base < rawMin) rawMin = p.base;
      if (p.base > rawMax) rawMax = p.base;
    }
    sum += p.val;
  }
  if (!Number.isFinite(rawMin)) { rawMin = 0; rawMax = 1; }

  const minSpan = (spec && spec.minSpan) || 4;
  let yMin = rawMin;
  let yMax = rawMax;
  if (yMax - yMin < minSpan) {
    const mid = 0.5 * (yMax + yMin);
    yMin = mid - minSpan * 0.5;
    yMax = mid + minSpan * 0.5;
  } else {
    const pad = (yMax - yMin) * 0.14;
    yMin -= pad;
    yMax += pad;
  }
  if (spec && spec.clampMin != null) yMin = Math.max(spec.clampMin, yMin);
  if (spec && spec.clampMax != null) yMax = Math.min(spec.clampMax, yMax);
  if (yMax - yMin < 1e-3) yMax = yMin + 1;

  const xFromT = (t) => padL + Math.max(0, Math.min(1, (t - minT) / windowSec)) * plotW;
  const yFromV = (v) => padT + ((yMax - Math.max(yMin, Math.min(yMax, v))) / (yMax - yMin)) * plotH;

  // Horizontal Y-gridlines & labels
  const yTicks = 4;
  ctx.font = '500 9.5px "SF Mono", Menlo, monospace';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  for (let i = 0; i <= yTicks; i++) {
    const frac = i / yTicks;
    const val = yMax - frac * (yMax - yMin);
    const y = padT + frac * plotH;
    ctx.strokeStyle = i === yTicks ? 'rgba(148, 163, 184, 0.22)' : 'rgba(148, 163, 184, 0.09)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padL, y);
    ctx.lineTo(w - padR, y);
    ctx.stroke();
    ctx.fillStyle = '#94a3b8';
    const tickDecimals = (yMax - yMin) < 3 ? Math.max(1, decimals) : (decimals === 0 ? 0 : 1);
    ctx.fillText(val.toFixed(tickDecimals), padL - 6, y);
  }

  // Vertical X-gridlines (time relative to Now)
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  const xTicks = 4;
  for (let i = 0; i <= xTicks; i++) {
    const frac = i / xTicks;
    const x = padL + frac * plotW;
    const relSec = -windowSec * (1 - frac);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.07)';
    ctx.beginPath();
    ctx.moveTo(x, padT);
    ctx.lineTo(x, padT + plotH);
    ctx.stroke();
    ctx.fillStyle = '#8b9db2';
    ctx.fillText(i === xTicks ? 'Now' : `${relSec.toFixed(0)}s`, x, padT + plotH + 6);
  }

  // Optional Noise Floor line when plotting dBm power and -94 dBm is in range
  if (spec && spec.showNoiseFloor && NOISE_FLOOR_DBM >= yMin && NOISE_FLOOR_DBM <= yMax) {
    const yn = yFromV(NOISE_FLOOR_DBM);
    ctx.save();
    ctx.strokeStyle = 'rgba(248, 113, 113, 0.45)';
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(padL, yn);
    ctx.lineTo(w - padR, yn);
    ctx.stroke();
    ctx.fillStyle = 'rgba(248, 113, 113, 0.80)';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'bottom';
    ctx.fillText('Noise (-94 dBm)', padL + 5, yn - 2);
    ctx.restore();
  }

  // Optional dashed Baseline / Reference trace
  const hasBase = series.some((p) => p.base != null && Number.isFinite(p.base));
  if (hasBase) {
    ctx.save();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.62)';
    ctx.lineWidth = 1.35;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    let started = false;
    for (const p of series) {
      if (p.base == null || !Number.isFinite(p.base)) continue;
      const x = xFromT(p.t);
      const y = yFromV(p.base);
      if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.restore();
  }

  // Translucent area gradient under primary trace
  if (series.length >= 2) {
    const grad = ctx.createLinearGradient(0, padT, 0, padT + plotH);
    grad.addColorStop(0, color + '44');
    grad.addColorStop(1, color + '04');
    ctx.fillStyle = grad;
    ctx.beginPath();
    const x0 = xFromT(series[0].t);
    ctx.moveTo(x0, padT + plotH);
    for (const p of series) {
      ctx.lineTo(xFromT(p.t), yFromV(p.val));
    }
    ctx.lineTo(xFromT(series[series.length - 1].t), padT + plotH);
    ctx.closePath();
    ctx.fill();
  }

  // Primary glowing line trace
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.2;
  ctx.shadowColor = color;
  ctx.shadowBlur = 7;
  ctx.beginPath();
  series.forEach((p, idx) => {
    const x = xFromT(p.t);
    const y = yFromV(p.val);
    if (idx === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.stroke();
  ctx.restore();

  // Live endpoint pulse dot
  const lastPt = series[series.length - 1];
  const lx = xFromT(lastPt.t);
  const ly = yFromV(lastPt.val);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(lx, ly, 3.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#070c18';
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // Interactive hover crosshair & tooltip
  if (opts.hoverNormX != null && opts.hoverNormX >= 0 && opts.hoverNormX <= 1) {
    const targetT = minT + opts.hoverNormX * windowSec;
    let nearest = series[0];
    let bestDt = Math.abs(series[0].t - targetT);
    for (const p of series) {
      const d = Math.abs(p.t - targetT);
      if (d < bestDt) { bestDt = d; nearest = p; }
    }
    const hx = xFromT(nearest.t);
    const hy = yFromV(nearest.val);

    ctx.save();
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.38)';
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(hx, padT);
    ctx.lineTo(hx, padT + plotH);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(hx, hy, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    const rel = nearest.t - latestT;
    const baseTxt = (nearest.base != null && Number.isFinite(nearest.base))
      ? ` (Ref: ${nearest.base.toFixed(decimals)})`
      : '';
    const tip = `${rel.toFixed(1)}s  •  ${nearest.val.toFixed(decimals)}${unit ? ' ' + unit : ''}${baseTxt}`;
    ctx.font = '600 10px "SF Mono", Menlo, monospace';
    const tw = ctx.measureText(tip).width + 14;
    const tx = Math.max(padL + 2, Math.min(w - padR - tw - 2, hx - tw * 0.5));
    const ty = hy > padT + 34 ? hy - 28 : hy + 10;

    ctx.fillStyle = 'rgba(11, 18, 34, 0.94)';
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.roundRect(tx, ty, tw, 20, 5);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#f8fafc';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(tip, tx + 7, ty + 10.5);
    ctx.restore();
  }

  ctx.restore();

  // Return computed summary statistics for the header stats bar
  let minV = Infinity, maxV = -Infinity;
  for (const p of series) {
    if (p.val < minV) minV = p.val;
    if (p.val > maxV) maxV = p.val;
  }
  return {
    current: lastPt.val,
    baseCurrent: lastPt.base,
    min: minV,
    max: maxV,
    avg: sum / series.length,
    count: series.length
  };
}
