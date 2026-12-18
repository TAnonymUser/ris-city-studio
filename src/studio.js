// Local SVG paths keep the controls sharp at any device scale.
const paths = {
  antenna: 'M6 4a9 9 0 0 0 0 12M18 4a9 9 0 0 1 0 12M9 7a4 4 0 0 0 0 6M15 7a4 4 0 0 1 0 6M8 21l4-11 4 11M10 17h4',
  radio: 'M4 6h7m4 0h5M4 12h2m4 0h10M4 18h10m4 0h2M11 4v4h4V4zM6 10v4h4v-4zM14 16v4h4v-4z',
  array: 'M3 3h18v18H3zM3 9h18M3 15h18M9 3v18M15 3v18',
  chip: 'M5 5h14v14H5zM9 9h6v6H9zM9 2v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3M19 9h3m-3 6h3',
  pin: 'M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0M15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  shuffle: 'M3 6h3c5 0 7 12 12 12h3m-3-3 3 3-3 3M3 18h3q2 0 4-3M14 9q2-3 4-3h3m-3-3 3 3-3 3',
  pause: 'M7 5h3v14H7zM14 5h3v14h-3z',
  play: 'M7 4l12 8-12 8z',
  help: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 5 2q-2 1-2 3M12 17v.2',
  expand: 'M9 4H4v5M15 4h5v5M4 15v5h5m6 0h5v-5',
  focus: 'M4 10V4h6m4 0h6v6m0 4v6h-6m-4 0H4v-6M4 4l5 5m6 6 5 5',
  collapse: 'M4 9h5V4m6 0v5h5M4 15h5v5m6 0v-5h5',
  cube: 'M12 2 3 7v10l9 5 9-5V7zM3 7l9 5 9-5m-9 5v10',
  build: 'M15 3 3 15l-1 7 7-2L21 8zM12 6l6 6M4 15l5 5',
  building: 'M3 21h18M5 21V5l10-3v19m0-12h5v12M9 8h2m-2 4h2m-2 4h2',
  tree: 'M12 2 5 11h3l-5 7h18l-5-7h3zM12 18v4',
  erase: 'M3 13 14 2l8 8-11 11H9zM8 8l8 8m-5 5h10',
  trash: 'M3 6h18M9 6V3h6v3m3 0-1 15H7L6 6m4 4v7m4-7v7',
  wave: 'M2 12h5l3-9 4 18 3-9h5',
  move: 'M2 12h20M12 2v20M5 9l-3 3 3 3m14-6 3 3-3 3M9 5l3-3 3 3M9 19l3 3 3-3',
  car: 'M3 12l3-7h12l3 7v6H3zM3 11h18M6 14h2m8 0h2M5 18v2m14-2v2',
  person: 'M15 4a2 2 0 1 1-4 0 2 2 0 1 1 4 0M6 13l2-4 5-1-2 7-5 7m5-7 5 2 1 5m-4-14 3 4h3',
  drone:
    'M7 7l10 10M17 7 7 17M11 12a1 1 0 1 1 2 0 1 1 0 1 1-2 0' +
    [3, 15].flatMap((x) => [6, 18].map((y) => 'M' + x + ' ' + y + 'a3 3 0 1 0 6 0 3 3 0 1 0-6 0')).join(''),
  lights: 'M7 2h10v20H7zM12 6v1m0 5v1m0 4v1M3 7l4 4m10 0 4-4M3 13l4 4m10 0 4-4',
  sun: 'M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1',
  wind: 'M3 8h10a3 3 0 1 0-3-3M2 12h17a2 2 0 1 0-2-2M5 16h10a3 3 0 1 1-3 3',
  rain: 'M6 14a4 4 0 1 1 1-8 6 6 0 0 1 11 2 3 3 0 0 1 0 6M9 13l-2 6m6-4-2 6m6-5-1 3',
  snow: 'M12 2v20M3 7l18 10M3 17 21 7M9 4l3 3 3-3M9 20l3-3 3 3M3 11l4-2-1-4m15 8-4 2 1 4',
  storm: 'M6 15a4 4 0 1 1 1-9 6 6 0 0 1 11 2 4 4 0 0 1 0 7M13 11l-4 6h6l-4 5',
  map: 'M3 5l6-2 6 2 6-2v16l-6 2-6-2-6 2zM9 3v16m6-14v16',
  layers: 'M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5',
  down: 'M6 9l6 6 6-6',
  right: 'M9 6l6 6-6 6',
  plus: 'M4 12h16M12 4v16',
  minus: 'M4 12h16',
  reset: 'M4 10a8 8 0 1 1 1 7M4 4v6h6',
  overview: 'M3 7h5l2-3h5l2 3h4v13H3zM16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
  road: 'M4 21 8 3m8 0 4 18M12 4v2m0 4v3m0 4v4',
  top: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  orbit: 'M2 12a10 6 0 0 1 18-3m0-5v5h-5M22 12a10 6 0 0 1-18 3m0 5v-5h5',
  signal: 'M4 20v-3m5 3v-8m6 8V8m5 12V3',
  close: 'M5 5l14 14M5 19 19 5',
  download: 'M4 15v5h16v-5M12 3v12m-5-5 5 5 5-5'
};

export function icon(name) {
  return `<svg class="icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]}"/></svg>`;
}

const byId = (id) => document.getElementById(id);
export function showPanel(id) {
  for (const button of document.querySelectorAll('[data-panel]')) {
    const active = button.dataset.panel === id;
    button.setAttribute('aria-pressed', active);
    byId(button.dataset.panel).hidden = !active;
  }
  document.querySelector('.panel-left .panel-scroll').scrollTop = 0;
}

export function mobileView(view) {
  document.querySelector('.app-shell').dataset.mobile = view;
  document.querySelectorAll('[data-mobile]').forEach((button) => {
    button.setAttribute('aria-pressed', button.dataset.mobile === view);
  });
}

export function updateFill(slider) {
  const ratio = (slider.valueAsNumber - Number(slider.min)) / (slider.max - slider.min);
  slider.style.setProperty('--fill', ratio * 100 + '%');
}

export function prepareInputs(root) {
  root.querySelectorAll('input[type="range"]').forEach(updateFill);
  root.querySelectorAll('input[type="range"], select').forEach((input) => {
    if (input.labels.length || input.getAttribute('aria-label')) return;
    const label = input.closest('.slider-group')?.querySelector('.slider-label span');
    if (label) input.setAttribute('aria-label', label.textContent);
  });
}

export function initStudio(params, renderer, endTool) {
  document.querySelectorAll('[data-icon]').forEach((el) => {
    el.outerHTML = icon(el.dataset.icon);
  });
  prepareInputs(document);
  document.addEventListener('input', (e) => {
    if (e.target.type === 'range') updateFill(e.target);
  });
  document.querySelectorAll('[data-panel]').forEach((button) => {
    button.onclick = () => {
      if (button.dataset.panel !== 'build') endTool();
      showPanel(button.dataset.panel);
    };
  });
  document.querySelectorAll('[data-mobile]').forEach((button) => {
    button.onclick = () => mobileView(button.dataset.mobile);
  });
  document.querySelectorAll('[data-open-scene]').forEach((button) => {
    button.onclick = () => {
      endTool();
      showPanel('scene');
      mobileView('controls');
    };
  });
  byId('endTool').onclick = endTool;
  byId('btnHelp').onclick = () => byId('guide').showModal();
  byId('zoomIn').onclick = () => renderer.zoomBy(0.85);
  byId('zoomOut').onclick = () => renderer.zoomBy(1 / 0.85);
  byId('resetView').onclick = () => document.querySelector('[data-preset="hero"]').click();
  const layers = byId('layers'),
    toggle = byId('btnLayers');
  const setLayers = (open) => {
    layers.hidden = !open;
    toggle.setAttribute('aria-expanded', open);
  };
  toggle.onclick = () => setLayers(layers.hidden);
  document.addEventListener('pointerdown', (e) => {
    if (!layers.contains(e.target) && !toggle.contains(e.target)) setLayers(false);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !layers.hidden) {
      e.stopPropagation();
      setLayers(false);
      toggle.focus();
    }
  });
  const opacity = byId('heatOpacity');
  opacity.oninput = () => {
    params.heatOpacity = opacity.valueAsNumber / 100;
    byId('heatValue').value = opacity.value + '%';
  };
  opacity.oninput();
  byId('chkHeatmap').addEventListener('change', (e) => {
    opacity.disabled = !e.target.checked;
  });
  byId('chkLabels').onchange = (e) => {
    params.showLabels = e.target.checked;
  };
  mobileView('city');
}
