import { NOISE_FLOOR_DBM } from './physics.js?v=4';
import { phaseToColor } from './renderer2d.js?v=4';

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
    ctx.fillStyle = '#64748b';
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
  ctx.fillStyle = '#080d19';
  ctx.fillRect(0, 0, w, h);

  const padL = 34, padR = 8, padT = 10, padB = 14;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;
  const minDb = -115, maxDb = -35;
  const yFromDb = (db) => padT + ((maxDb - Math.max(minDb, Math.min(maxDb, db))) / (maxDb - minDb)) * plotH;

  ctx.font = '500 9px "SF Mono", Menlo, monospace';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  for (const db of [-40, -60, -80, -100]) {
    const y = yFromDb(db);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.1)';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(w - padR, y); ctx.stroke();
    ctx.fillStyle = '#64748b';
    ctx.fillText(`${db}`, padL - 5, y);
  }

  const yNoise = yFromDb(NOISE_FLOOR_DBM);
  ctx.save();
  ctx.strokeStyle = 'rgba(248, 113, 113, 0.48)';
  ctx.setLineDash([3, 3]);
  ctx.beginPath(); ctx.moveTo(padL, yNoise); ctx.lineTo(w - padR, yNoise); ctx.stroke();
  ctx.fillStyle = 'rgba(248, 113, 113, 0.75)';
  ctx.textAlign = 'left';
  ctx.fillText('Noise (-94 dBm)', padL + 4, yNoise - 6);
  ctx.restore();

  if (history.length < 2) { ctx.restore(); return; }

  const maxPts = 120;
  const tracked = receivers.slice(0, 4);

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
      const x = padL + (i / (maxPts - 1)) * plotW;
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
      const x = padL + (i / (maxPts - 1)) * plotW;
      const y = yFromDb(sample.tot);
      if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y);
    }
    ctx.stroke();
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
  ctx.fillStyle = '#080d19';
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
    ctx.fillStyle = '#64748b';
    ctx.fillText(`${row.base.toFixed(0)}`, w - 7, y0 + 5.5);
    ctx.fillStyle = row.color;
    ctx.fillText(`${row.active.toFixed(0)}`, w - 7, y0 + barH + 8.5);
  });

  ctx.restore();
}
