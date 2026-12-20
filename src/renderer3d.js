import { WORLD_W, WORLD_H, getRoadBounds, roadsCross } from './scenarios.js?v=7';
import { COLORMAP_LUT } from './renderer2d.js?v=8';
import { WEATHER_PRESETS } from './weather.js?v=10';

const MAT_RGB = {
  concrete: { style: 1, side: [.93,.88,.79], top: [.72,.74,.72] },
  steel:    { style: 2, side: [.51,.61,.66], top: [.56,.63,.66] },
  glass:    { style: 3, side: [.7,.81,.85],   top: [.64,.74,.78] },
  brick:    { style: 4, side: [.84,.54,.39], top: [.74,.69,.62] }
};

function hexToRgb01(hex) {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

function hslToRgb(hDeg, s, l) {
  const h = (((hDeg % 360) + 360) % 360) / 360;
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const hue2rgb = (t) => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  return [hue2rgb(h + 1 / 3), hue2rgb(h), hue2rgb(h - 1 / 3)];
}

function phaseToRgb(angle) {
  let a = angle % (Math.PI * 2);
  if (a < 0) a += Math.PI * 2;
  return hslToRgb((a / (Math.PI * 2)) * 360, 0.88, 0.62);
}

// --- Column-Major 4x4 Matrix Math ---
function mat4Perspective(fovyRad, aspect, near, far) {
  const f = 1.0 / Math.tan(fovyRad / 2);
  const nf = 1 / (near - far);
  const out = new Float32Array(16);
  out[0] = f / aspect;
  out[5] = f;
  out[10] = (far + near) * nf;
  out[11] = -1;
  out[14] = 2 * far * near * nf;
  return out;
}

function mat4LookAt(eye, target, up) {
  let zx = eye[0] - target[0], zy = eye[1] - target[1], zz = eye[2] - target[2];
  let len = Math.hypot(zx, zy, zz) || 1;
  zx /= len; zy /= len; zz /= len;

  let xx = up[1] * zz - up[2] * zy;
  let xy = up[2] * zx - up[0] * zz;
  let xz = up[0] * zy - up[1] * zx;
  len = Math.hypot(xx, xy, xz) || 1;
  xx /= len; xy /= len; xz /= len;

  const yx = zy * xz - zz * xy;
  const yy = zz * xx - zx * xz;
  const yz = zx * xy - zy * xx;

  const out = new Float32Array(16);
  out[0] = xx; out[1] = yx; out[2] = zx; out[3] = 0;
  out[4] = xy; out[5] = yy; out[6] = zy; out[7] = 0;
  out[8] = xz; out[9] = yz; out[10] = zz; out[11] = 0;
  out[12] = -(xx * eye[0] + xy * eye[1] + xz * eye[2]);
  out[13] = -(yx * eye[0] + yy * eye[1] + yz * eye[2]);
  out[14] = -(zx * eye[0] + zy * eye[1] + zz * eye[2]);
  out[15] = 1;
  return out;
}

function mat4Mul(a, b) {
  const out = new Float32Array(16);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      out[c * 4 + r] =
        a[0 * 4 + r] * b[c * 4 + 0] +
        a[1 * 4 + r] * b[c * 4 + 1] +
        a[2 * 4 + r] * b[c * 4 + 2] +
        a[3 * 4 + r] * b[c * 4 + 3];
    }
  }
  return out;
}

function mat4Invert(m) {
  const out = new Float32Array(16);
  const a00 = m[0], a01 = m[1], a02 = m[2], a03 = m[3];
  const a10 = m[4], a11 = m[5], a12 = m[6], a13 = m[7];
  const a20 = m[8], a21 = m[9], a22 = m[10], a23 = m[11];
  const a30 = m[12], a31 = m[13], a32 = m[14], a33 = m[15];

  const b00 = a00 * a11 - a01 * a10;
  const b01 = a00 * a12 - a02 * a10;
  const b02 = a00 * a13 - a03 * a10;
  const b03 = a01 * a12 - a02 * a11;
  const b04 = a01 * a13 - a03 * a11;
  const b05 = a02 * a13 - a03 * a12;
  const b06 = a20 * a31 - a21 * a30;
  const b07 = a20 * a32 - a22 * a30;
  const b08 = a20 * a33 - a23 * a30;
  const b09 = a21 * a32 - a22 * a31;
  const b10 = a21 * a33 - a23 * a31;
  const b11 = a22 * a33 - a23 * a32;

  let det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
  if (Math.abs(det) < 1e-12) return null;
  det = 1.0 / det;

  out[0]  = (a11 * b11 - a12 * b10 + a13 * b09) * det;
  out[1]  = (a02 * b10 - a01 * b11 - a03 * b09) * det;
  out[2]  = (a31 * b05 - a32 * b04 + a33 * b03) * det;
  out[3]  = (a22 * b04 - a21 * b05 - a23 * b03) * det;
  out[4]  = (a12 * b08 - a10 * b11 - a13 * b07) * det;
  out[5]  = (a00 * b11 - a02 * b08 + a03 * b07) * det;
  out[6]  = (a32 * b02 - a30 * b05 - a33 * b01) * det;
  out[7]  = (a20 * b05 - a22 * b02 + a23 * b01) * det;
  out[8]  = (a10 * b10 - a11 * b08 + a13 * b06) * det;
  out[9]  = (a01 * b08 - a00 * b10 - a03 * b06) * det;
  out[10] = (a30 * b04 - a31 * b02 + a33 * b00) * det;
  out[11] = (a21 * b02 - a20 * b04 - a23 * b00) * det;
  out[12] = (a11 * b07 - a10 * b09 - a12 * b06) * det;
  out[13] = (a00 * b09 - a01 * b07 + a02 * b06) * det;
  out[14] = (a31 * b01 - a30 * b03 - a32 * b00) * det;
  out[15] = (a20 * b03 - a21 * b01 + a22 * b00) * det;
  return out;
}

function transformVec4(m, x, y, z, w) {
  return [
    m[0] * x + m[4] * y + m[8] * z + m[12] * w,
    m[1] * x + m[5] * y + m[9] * z + m[13] * w,
    m[2] * x + m[6] * y + m[10] * z + m[14] * w,
    m[3] * x + m[7] * y + m[11] * z + m[15] * w
  ];
}

export function to3D(wx, wy, wz = 0) {
  return [wx - WORLD_W * 0.5, wz, wy - WORLD_H * 0.5];
}

export function from3D(x, z) {
  return { x: x + WORLD_W * 0.5, y: z + WORLD_H * 0.5 };
}

// --- Shaders ---
const GROUND_VS = `
  attribute vec3 aPos;
  attribute vec2 aUv;
  uniform mat4 uViewProj;
  varying vec2 vUv;
  void main() {
    vUv = aUv;
    gl_Position = uViewProj * vec4(aPos, 1.0);
  }
`;

// Orthographic sun projection. Store height in RGBA8 to avoid requiring
// depth texture extensions on WebGL 1. Static scenery only needs one pass.
const SUN = `
  const vec2 sunSlope = vec2(-0.65, 0.48);
  vec2 sunUV(vec3 p) {
    return 0.5 + (p.xz - sunSlope * p.y) / vec2(206.0, 150.0);
  }
`;

const SHADOW_VS = `
  attribute vec3 aPos;
  varying float height;
  ${SUN}
  void main() {
    height = aPos.y / 64.0;
    gl_Position = vec4(sunUV(aPos) * 2.0 - 1.0, 1.0 - height * 2.0, 1.0);
  }
`;

const SHADOW_FS = `
  precision highp float;
  varying float height;
  void main() { gl_FragColor = vec4(height, 0., 0., 1.); }
`;

const LIGHTING = `
  ${SUN}
  uniform sampler2D uShadow;
  uniform float uSun;
  uniform vec3 uFogColor;
  uniform vec3 uCamPos;
  uniform float uFogStrength;
  uniform float uAmbientMult;

  float sunLight(vec3 position) {
    vec2 uv = sunUV(position);
    float h = (position.y + 0.48) / 64.0;
    vec2 d = vec2(0.65 / 1536.0);
    float lit = step(texture2D(uShadow, uv + d).r, h)
              + step(texture2D(uShadow, uv - d).r, h)
              + step(texture2D(uShadow, uv + vec2(d.x, -d.y)).r, h)
              + step(texture2D(uShadow, uv + vec2(-d.x, d.y)).r, h);
    return lit * 0.25 * uSun;
  }

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  vec3 air(vec3 color, vec3 point) {
    float depth = length(uCamPos - point) - max(0., length(uCamPos) - 168.);
    float haze = smoothstep(85., 355., depth) * uFogStrength;
    return mix(color, uFogColor, clamp(haze, 0.0, 1.0));
  }
`;

const GROUND_FS = `
  precision highp float;
  uniform sampler2D uCityTex;
  uniform sampler2D uHeatmap;
  uniform float uShowHeatmap;
  uniform vec2 uWorldSize;
  varying vec2 vUv;
  ${LIGHTING}
  void main() {
    vec3 world = vec3((vUv.x - 0.5) * uWorldSize.x, 0., (vUv.y - 0.5) * uWorldSize.y);
    vec3 city = texture2D(uCityTex, vUv).rgb;
    float light = sunLight(world);
    city *= (vec3(.62,.71,.83) + vec3(.46,.35,.21) * light) * uAmbientMult;
    vec4 hm = texture2D(uHeatmap, vUv);
    vec3 col = mix(city, hm.rgb, uShowHeatmap * hm.a);
    float edgeDist = min(70.0 - abs(world.x), 46.0 - abs(world.z));
    col = mix(col, vec3(0.17, 0.75, 0.82), (1.0 - smoothstep(0.0, 0.32, edgeDist)) * 0.72);
    gl_FragColor = vec4(air(col, world), 1.0);
  }
`;

const SKY_VS = `
  attribute vec2 aPos;
  uniform mat4 uInv;
  uniform vec3 uEye;
  varying vec3 vDir;
  void main() {
    vec4 end = uInv * vec4(aPos, 1., 1.);
    vDir = end.xyz - uEye * end.w;
    gl_Position = vec4(aPos, 1., 1.);
  }
`;
const SKY_FS = `
  precision highp float;
  varying vec3 vDir;
  uniform vec3 uSky;
  uniform vec3 uHorizon;
  void main() {
    vec3 d = normalize(vDir);
    vec3 sky = mix(uHorizon, uSky, smoothstep(-.04,.45,d.y));
    gl_FragColor = vec4(sky, 1.);
  }
`;

const LIT_VS = `
  attribute vec3 aPos;
  attribute vec3 aNorm;
  attribute vec3 aColor;
  attribute float aStyle;
  uniform mat4 uViewProj;
  varying vec3 vNorm;
  varying vec3 vColor;
  varying vec3 vWorld;
  varying float vStyle;
  void main() {
    vNorm = aNorm;
    vColor = aColor;
    vWorld = aPos;
    vStyle = aStyle;
    gl_Position = uViewProj * vec4(aPos, 1.0);
  }
`;

const LIT_FS = `
  precision highp float;
  varying vec3 vNorm;
  varying vec3 vColor;
  varying vec3 vWorld;
  varying float vStyle;
  ${LIGHTING}

  // The angle of reflected daylight and individually shaded panes distinguish
  // curtain walls, vertical fins, punched windows and brick storefronts.
  vec3 facade(vec3 base, vec3 N, vec3 V, float sun) {
    bool glass = vStyle > 2.5 && vStyle < 3.5;
    bool steel = vStyle > 1.5 && vStyle < 2.5;
    bool brick = vStyle > 3.5;
    float across = abs(N.x) > .5 ? vWorld.z : vWorld.x;
    // Quantize the wall coordinate before hashing. Even subpixel interpolation
    // noise on a flat facade would otherwise change its window tint per frame.
    float wall = floor((abs(N.x) > .5 ? vWorld.x : vWorld.z) * 4. + .5);
    vec2 tile = vec2(across / (brick ? 2.6 : steel ? 1.6 : 2.1), vWorld.y / 3.15);
    vec2 f = fract(tile);
    vec2 edge = min(f, 1.0 - f);
    float shade = hash21(floor(tile) + wall);
    float floorShade = hash21(vec2(floor(tile.y), wall));
    float sill = brick ? .205 : glass ? .04 : steel ? .09 : .16;
    float jamb = brick ? .19 : glass ? .035 : steel ? .075 : .095;
    if(vWorld.y < 3.15) { sill = .085; jamb = .08; }
    float pane = smoothstep(jamb-.028, jamb+.028, edge.x) * smoothstep(sill-.024, sill+.024, edge.y);
    vec3 R = reflect(-V,N);
    float sky = clamp(.15 + vWorld.y*.021 + R.y*.17 + R.x*.14, .03,.97);
    vec3 window = mix(vec3(.08,.15,.22), vec3(.47,.67,.77), sky);
    if(steel) window *= vec3(.72,.83,.94);
    if(glass) window *= vec3(.94,1.12,1.18);
    window *= (.76+.24*shade+.16*floorShade);
    window += step(.83,shade)*step(.45,f.y) * vec3(.18,.16,.13);
    window += pow(1.0-clamp(dot(N,V),0.,1.),3.)*.25;
    window *= vec3(.7,.82,.95) + .22 * sun;
    window *= 1.0-.28*step(.88-sill*.6, f.y);
    if(glass || steel) {
      base *= (.67 + .33*step(.035, edge.y));
      if(edge.x < jamb) base *= .75 + .5*step(.5,f.x);
    } else {
      base *= .92 + .08*floorShade;
      if(f.y < .045) base *= .68;
    }
    return mix(base, window, pane) * (.8+.2*smoothstep(0.,6.,vWorld.y));
  }

  void main() {
    vec3 N = normalize(vNorm);
    vec3 V = normalize(uCamPos - vWorld);
    vec3 L = normalize(vec3(sunSlope.x, 1., sunSlope.y));
    float diffuse = max(dot(N, L), 0.);
    if (vStyle < -0.5) {
      // Distant city context, outside the editable, RF-modelled plot.
      vec3 back = vColor * (.76 + diffuse*.37);
      if(vStyle > -1.5) {
        vec2 q = abs(fract(vWorld.xz / 32.)-.5);
        float lane = max(q.x,q.y);
        back *= .95 - .32 * smoothstep(.36,.38,lane);
        if(lane > .48 && min(q.x,q.y) < .33 && fract((vWorld.x+vWorld.z)*.2) > .53) back += .13;

      } else if (N.y < .5) {
        vec2 pane = fract(vec2((vWorld.x+vWorld.z)*.39,vWorld.y*.31));
        back *= .97-.27*step(.15,pane.x)*step(.32,pane.y);
      }
      gl_FragColor = vec4(air(mix(back * uAmbientMult, uFogColor,.35), vWorld),1.);
      return;
    }
    float sunlight = sunLight(vWorld);
    vec3 ambient = vec3(.57,.65,.76) + max(N.y,0.) * .12;
    vec3 col = vColor * (ambient + diffuse * sunlight * vec3(.61,.5,.34));
    if (vStyle > 0.5 && abs(N.y) < 0.25) col = facade(col, N, V, sunlight);
    gl_FragColor = vec4(air(col * uAmbientMult, vWorld), 1.);
  }
`;

const UNLIT_VS = `
  attribute vec3 aPos;
  attribute vec4 aColor;
  uniform mat4 uViewProj;
  varying vec4 vColor;
  void main() {
    vColor = aColor;
    gl_Position = uViewProj * vec4(aPos, 1.0);
  }
`;

const UNLIT_FS = `
  precision mediump float;
  varying vec4 vColor;
  void main() {
    gl_FragColor = vColor;
  }
`;

function compileShader(gl, type, src) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    console.error('Shader error:', gl.getShaderInfoLog(sh));
  }
  return sh;
}

function createProgram(gl, vsSrc, fsSrc) {
  const prog = gl.createProgram();
  gl.attachShader(prog, compileShader(gl, gl.VERTEX_SHADER, vsSrc));
  gl.attachShader(prog, compileShader(gl, gl.FRAGMENT_SHADER, fsSrc));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    console.error('Link error:', gl.getProgramInfoLog(prog));
  }
  return prog;
}

export class SimRenderer3D {
  constructor(glCanvas, hudCanvas) {
    this.canvas = glCanvas;
    this.hudCanvas = hudCanvas;
    this.hudCtx = hudCanvas.getContext('2d');
    this.gl = glCanvas.getContext('webgl', { antialias: true, alpha: false, preserveDrawingBuffer: true });

    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.cssW = 1;
    this.cssH = 1;

    this.camera = {
      mode: 'orbit', // 'orbit' | 'drone_pov' | 'car_pov'
      droneId: null,
      gimbalYaw: 2.35,
      gimbalPitch: -0.52,
      goalGimbalYaw: 2.35,
      goalGimbalPitch: -0.52,
      droneFov: 60,
      carId: null,
      carYawOffset: 0.0,
      carPitch: 0.05,
      goalCarYawOffset: 0.0,
      goalCarPitch: 0.05,
      carFov: 64,
      smoothedCarHeading: 0.0,
      azimuth: 0.39,
      elevation: 0.67,
      distance: 154,
      target: [3, 10, 0],
      goalAzimuth: 0.39,
      goalElevation: 0.67,
      goalDistance: 154,
      goalTarget: [3, 10, 0],
      autoOrbit: false
    };

    this.viewProj = new Float32Array(16);
    this.invViewProj = new Float32Array(16);
    this.eyePos = [0, 70, 120];

    this.cityTex = null;
    this.cityMapCanvas = document.createElement('canvas');
    this.cityMapCanvas.width = 2048;
    this.cityMapCanvas.height = 2048;
    this.lastCityWorldRef = null;

    this.heatmapTex = null;
    this.hmCols = 0;
    this.hmRows = 0;
    this.hmBytes = null;
    this.lastHeatmapRef = null;

    if (this.gl) {
      try {
        this._initGL();
      } catch (error) {
        console.warn('3D rendering unavailable. Switching to the 2D map.', error);
        this.gl = null;
      }
    }
  }

  _initDaylight() {
    const gl = this.gl;
    this.staticBuf = gl.createBuffer();
    this.skyProgram = createProgram(gl, SKY_VS, SKY_FS);
    this.skyBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.skyBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 3,-1, -1,3]), gl.STATIC_DRAW);
    this.sky = { pos: gl.getAttribLocation(this.skyProgram, 'aPos') };
    for (const name of ['uInv','uEye','uSky','uHorizon']) {
      this.sky[name] = gl.getUniformLocation(this.skyProgram, name);
    }
    for (const [prog, locations] of [[this.progLit, this.locLit], [this.progGround, this.locGround]]) {
      for (const name of ['uShadow','uSun','uFogColor','uCamPos','uFogStrength','uAmbientMult']) {
        locations[name] = gl.getUniformLocation(prog, name);
      }
    }
    this.shadowProgram = createProgram(gl, SHADOW_VS, SHADOW_FS);
    this.shadowPos = gl.getAttribLocation(this.shadowProgram, 'aPos');
    this.shadowTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.shadowTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1536, 1536, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.shadowFrame = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFrame);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.shadowTex, 0);
    const depth = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, 1536, 1536);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
      throw new Error('Shadow framebuffer unavailable');
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  _updateScenery(world) {
    // Infrastructure edits and 2D dragging bump the map revision. The builder
    // also inserts/removes individual trees and buildings without rebuilding roads.
    const key = [world.mapRevision, world.buildings.length, world.trees.length].join('/');
    if (this.staticWorld === world && this.sceneryKey === key) return;
    this.staticWorld = world;
    this.sceneryKey = key;
    const gl = this.gl;
    const mesh = [];
    this._buildPlatform(mesh, world);
    this._buildBuildings(mesh, world.buildings);
    this._buildTrees(mesh, world.trees);
    this._buildLamps(mesh, world.lamps);
    const shadowCount = mesh.length / 10;
    this._buildBackdrop(mesh, world);
    this.staticCount = mesh.length / 10;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.staticBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(mesh), gl.STATIC_DRAW);

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFrame);
    gl.viewport(0, 0, 1536, 1536);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.shadowProgram);
    gl.enableVertexAttribArray(this.shadowPos);
    gl.vertexAttribPointer(this.shadowPos, 3, gl.FLOAT, false, 40, 0);
    gl.drawArrays(gl.TRIANGLES, 0, shadowCount);
    gl.disableVertexAttribArray(this.shadowPos);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
  }

  _drawSky(sky, horizon) {
    const gl = this.gl;
    gl.useProgram(this.skyProgram);
    gl.uniformMatrix4fv(this.sky.uInv, false, this.invViewProj);
    gl.uniform3fv(this.sky.uEye, this.eyePos);
    gl.uniform3fv(this.sky.uSky, sky);
    gl.uniform3fv(this.sky.uHorizon, horizon);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.skyBuf);
    gl.enableVertexAttribArray(this.sky.pos);
    gl.vertexAttribPointer(this.sky.pos, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disableVertexAttribArray(this.sky.pos);
  }


  _initGL() {
    const gl = this.gl;
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.clearColor(0.02, 0.035, 0.071, 1.0);

    this.progGround = createProgram(gl, GROUND_VS, GROUND_FS);
    this.locGround = {
      aPos: gl.getAttribLocation(this.progGround, 'aPos'),
      aUv: gl.getAttribLocation(this.progGround, 'aUv'),
      uViewProj: gl.getUniformLocation(this.progGround, 'uViewProj'),
      uCityTex: gl.getUniformLocation(this.progGround, 'uCityTex'),
      uHeatmap: gl.getUniformLocation(this.progGround, 'uHeatmap'),
      uShowHeatmap: gl.getUniformLocation(this.progGround, 'uShowHeatmap'),
      uWorldSize: gl.getUniformLocation(this.progGround, 'uWorldSize')
    };

    const hw = WORLD_W * 0.5, hh = WORLD_H * 0.5;
    this.groundBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.groundBuf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([
        -hw, 0, -hh, 0, 0,
         hw, 0, -hh, 1, 0,
         hw, 0,  hh, 1, 1,
        -hw, 0, -hh, 0, 0,
         hw, 0,  hh, 1, 1,
        -hw, 0,  hh, 0, 1
      ]),
      gl.STATIC_DRAW
    );

    const makeTex = () => {
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([15, 23, 42, 255]));
      return tex;
    };
    this.cityTex = makeTex();
    this.heatmapTex = makeTex();

    this.progLit = createProgram(gl, LIT_VS, LIT_FS);
    this.locLit = {
      aPos: gl.getAttribLocation(this.progLit, 'aPos'),
      aNorm: gl.getAttribLocation(this.progLit, 'aNorm'),
      aColor: gl.getAttribLocation(this.progLit, 'aColor'),
      aStyle: gl.getAttribLocation(this.progLit, 'aStyle'),
      uViewProj: gl.getUniformLocation(this.progLit, 'uViewProj'),
      uCamPos: gl.getUniformLocation(this.progLit, 'uCamPos'),
      uFogColor: gl.getUniformLocation(this.progLit, 'uFogColor'),
      uFogStrength: gl.getUniformLocation(this.progLit, 'uFogStrength'),
      uAmbientMult: gl.getUniformLocation(this.progLit, 'uAmbientMult')
    };
    this.litBuf = gl.createBuffer();

    this.progUnlit = createProgram(gl, UNLIT_VS, UNLIT_FS);
    this.locUnlit = {
      aPos: gl.getAttribLocation(this.progUnlit, 'aPos'),
      aColor: gl.getAttribLocation(this.progUnlit, 'aColor'),
      uViewProj: gl.getUniformLocation(this.progUnlit, 'uViewProj')
    };
    this.unlitBuf = gl.createBuffer();
    this._initDaylight();
  }

  /**
   * Paint the crisp smart-city street, sidewalk, crosswalk, and park ground texture once per scenario.
   */
  _uploadCityGroundTexture(world) {
    const rev = (world.mapRevision || 0) + '/' + world.buildings.length;
    if (this.lastCityWorldRef === world && this.lastCityMapRev === rev) return;
    this.lastCityWorldRef = world;
    this.lastCityMapRev = rev;

    const c = this.cityMapCanvas;
    const ctx = c.getContext('2d');
    const W = c.width, H = c.height;
    const sx = W / WORLD_W;
    const sy = H / WORLD_H;

    // Base urban concrete / architectural plot ground
    ctx.fillStyle = world.isBlankMap ? '#80969d' : '#c5c6b6';
    ctx.fillRect(0, 0, W, H);

    // Subtle 10m urban block grid (clearer on Blank Map so plot coordinates are easy to judge)
    ctx.strokeStyle = world.isBlankMap ? 'rgba(56, 189, 248, 0.16)' : 'rgba(148, 163, 184, 0.08)';
    ctx.lineWidth = world.isBlankMap ? 1.5 : 1;
    for (let x = 0; x <= WORLD_W; x += 10) {
      ctx.beginPath(); ctx.moveTo(x * sx, 0); ctx.lineTo(x * sx, H); ctx.stroke();
    }
    for (let y = 0; y <= WORLD_H; y += 10) {
      ctx.beginPath(); ctx.moveTo(0, y * sy); ctx.lineTo(W, y * sy); ctx.stroke();
    }

    // Parks & green lawns
    for (const pk of world.parks || []) {
      ctx.fillStyle = '#99bd67';
      ctx.fillRect(pk.x * sx, pk.y * sy, pk.w * sx, pk.h * sy);
      ctx.strokeStyle = '#779655';
      ctx.lineWidth = 3;
      ctx.strokeRect(pk.x * sx, pk.y * sy, pk.w * sx, pk.h * sy);

      // Park gravel footpaths
      ctx.fillStyle = 'rgba(148, 163, 184, 0.25)';
      ctx.fillRect((pk.x + pk.w * 0.5 - 0.8) * sx, pk.y * sy, 1.6 * sx, pk.h * sy);
      ctx.fillRect(pk.x * sx, (pk.y + pk.h * 0.5 - 0.8) * sy, pk.w * sx, 1.6 * sy);
    }

    const roads = world.roads || [];
    const hRoads = roads.filter((r) => r.orient === 'h');
    const vRoads = roads.filter((r) => r.orient === 'v');

    for (const tree of world.trees) {
      ctx.fillStyle = '#96ae6a';
      ctx.beginPath();
      ctx.ellipse(tree.x*sx, tree.y*sy, tree.radius*sx*.94, tree.radius*sy*.94, 0, 0, Math.PI*2);
      ctx.fill();
    }
    // Concrete Sidewalk Borders along road segments
    ctx.fillStyle = '#dde0db';
    for (const r of roads) {
      const { start, end } = getRoadBounds(r);
      const sPad = Math.max(0, start - 2.2);
      const ePad = Math.min(r.orient === 'h' ? WORLD_W : WORLD_H, end + 2.2);
      const sw = r.width + 4.4;
      if (r.orient === 'h') ctx.fillRect(sPad * sx, (r.pos - sw * 0.5) * sy, (ePad - sPad) * sx, sw * sy);
      else ctx.fillRect((r.pos - sw * 0.5) * sx, sPad * sy, sw * sx, (ePad - sPad) * sy);
    }

    // Sidewalk aprons around every active intersection
    for (const hr of hRoads) {
      for (const vr of vRoads) {
        if (!roadsCross(hr, vr)) continue;
        const apronV = vr.width + 9.2;
        const apronH = hr.width + 9.2;
        ctx.fillStyle = '#dde0db';
        ctx.fillRect((vr.pos - apronV * 0.5) * sx, (hr.pos - (hr.width + 4.4) * 0.5) * sy, apronV * sx, (hr.width + 4.4) * sy);
        ctx.fillRect((vr.pos - (vr.width + 4.4) * 0.5) * sx, (hr.pos - apronH * 0.5) * sy, (vr.width + 4.4) * sx, apronH * sy);
      }
    }

    // Dark Asphalt Road Segments
    ctx.fillStyle = '#414852';
    for (const r of roads) {
      const { start, end } = getRoadBounds(r);
      if (r.orient === 'h') ctx.fillRect(start * sx, (r.pos - r.width * 0.5) * sy, (end - start) * sx, r.width * sy);
      else ctx.fillRect((r.pos - r.width * 0.5) * sx, start * sy, r.width * sx, (end - start) * sy);
    }

    // Curb edge lines
    ctx.strokeStyle = 'rgba(203, 213, 225, 0.24)';
    ctx.lineWidth = 2;
    for (const r of roads) {
      const { start, end } = getRoadBounds(r);
      if (r.orient === 'h') {
        ctx.beginPath();
        ctx.moveTo(start * sx, (r.pos - r.width * 0.5) * sy); ctx.lineTo(end * sx, (r.pos - r.width * 0.5) * sy);
        ctx.moveTo(start * sx, (r.pos + r.width * 0.5) * sy); ctx.lineTo(end * sx, (r.pos + r.width * 0.5) * sy);
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.moveTo((r.pos - r.width * 0.5) * sx, start * sy); ctx.lineTo((r.pos - r.width * 0.5) * sx, end * sy);
        ctx.moveTo((r.pos + r.width * 0.5) * sx, start * sy); ctx.lineTo((r.pos + r.width * 0.5) * sx, end * sy);
        ctx.stroke();
      }
    }

    // Dashed Yellow Centerlines
    ctx.save();
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.65)';
    ctx.lineWidth = 3;
    ctx.setLineDash([36, 24]);
    for (const r of roads) {
      const { start, end } = getRoadBounds(r);
      ctx.beginPath();
      if (r.orient === 'h') { ctx.moveTo(start * sx, r.pos * sy); ctx.lineTo(end * sx, r.pos * sy); }
      else { ctx.moveTo(r.pos * sx, start * sy); ctx.lineTo(r.pos * sx, end * sy); }
      ctx.stroke();
    }
    ctx.restore();

    // Intersection Asphalt Patches, Zebra Crosswalks & White Stop Bars at EVERY Road Crossing!
    for (const hr of hRoads) {
      for (const vr of vRoads) {
        if (!roadsCross(hr, vr)) continue;

        ctx.fillStyle = '#424850';
        ctx.fillRect((vr.pos - vr.width * 0.5 - 4.2) * sx, (hr.pos - hr.width * 0.5) * sy, (vr.width + 8.4) * sx, hr.width * sy);
        ctx.fillRect((vr.pos - vr.width * 0.5) * sx, (hr.pos - hr.width * 0.5 - 4.2) * sy, vr.width * sx, (hr.width + 8.4) * sy);

        ctx.fillStyle = 'rgba(241, 245, 249, 0.62)';
        for (let s = 0; s < 5; s++) {
          const f = (s + 0.5) / 5 - 0.5;
          // Left & Right zebra stripes
          ctx.fillRect((vr.pos - vr.width * 0.5 - 2.6) * sx, (hr.pos + f * hr.width * 0.8 - 0.45) * sy, 2.0 * sx, 0.9 * sy);
          ctx.fillRect((vr.pos + vr.width * 0.5 + 0.6) * sx, (hr.pos + f * hr.width * 0.8 - 0.45) * sy, 2.0 * sx, 0.9 * sy);
          // Top & Bottom zebra stripes
          ctx.fillRect((vr.pos + f * vr.width * 0.8 - 0.45) * sx, (hr.pos - hr.width * 0.5 - 2.6) * sy, 0.9 * sx, 2.0 * sy);
          ctx.fillRect((vr.pos + f * vr.width * 0.8 - 0.45) * sx, (hr.pos + hr.width * 0.5 + 0.6) * sy, 0.9 * sx, 2.0 * sy);
        }

        // Painted white stop bars on each right-hand approach lane before crosswalk
        ctx.fillStyle = 'rgba(248, 250, 252, 0.80)';
        ctx.fillRect((vr.pos - vr.width * 0.5 - 3.9) * sx, (hr.pos + 0.3) * sy, 0.65 * sx, (hr.width * 0.46) * sy);
        ctx.fillRect((vr.pos + vr.width * 0.5 + 3.25) * sx, (hr.pos - hr.width * 0.49) * sy, 0.65 * sx, (hr.width * 0.46) * sy);
        ctx.fillRect((vr.pos - vr.width * 0.49) * sx, (hr.pos - hr.width * 0.5 - 3.9) * sy, (vr.width * 0.46) * sx, 0.65 * sy);
        ctx.fillRect((vr.pos + 0.3) * sx, (hr.pos + hr.width * 0.5 + 3.25) * sy, (vr.width * 0.46) * sx, 0.65 * sy);
      }
    }

    // Fine-grained pavement and contact darkening, baked once per map edit.
    for (const b of world.buildings) {
      ctx.save();
      ctx.shadowBlur = 18;
      ctx.shadowColor = '#1c273f88';
      ctx.fillStyle = '#727e7c';
      ctx.fillRect(b.x*sx,b.y*sy,b.w*sx,b.h*sy);
      ctx.restore();
    }
    // Crisp outer boundary line painted directly on the map perimeter
    ctx.strokeStyle = world.isBlankMap ? 'rgba(56, 189, 248, 0.85)' : 'rgba(148, 163, 184, 0.35)';
    ctx.lineWidth = world.isBlankMap ? 6 : 3;
    ctx.strokeRect(2, 2, W - 4, H - 4);

    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.cityTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  }

  resize() {
    const rect = this.canvas.parentElement.getBoundingClientRect();
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.cssW = Math.max(1, rect.width);
    this.cssH = Math.max(1, rect.height);
    this.canvas.width = Math.max(1, Math.floor(this.cssW * this.dpr));
    this.canvas.height = Math.max(1, Math.floor(this.cssH * this.dpr));
    this.hudCanvas.width = this.canvas.width;
    this.hudCanvas.height = this.canvas.height;
    if (this.gl) this.gl.viewport(0, 0, this.canvas.width, this.canvas.height);
  }

  getPovDrone(world, selectedId = null) {
    if (!world || !world.uavs || world.uavs.length === 0) return null;
    if (this.camera.droneId) {
      const exact = world.uavs.find((u) => u.id === this.camera.droneId);
      if (exact) return exact;
    }
    if (selectedId) {
      const selUav = world.uavs.find((u) => u.id === selectedId);
      if (selUav) return selUav;
    }
    return world.uavs[0];
  }

  getPovCar(world, selectedId = null) {
    if (!world || !world.receivers) return null;
    const cars = world.receivers.filter((r) => r.rxType === 'car');
    if (cars.length === 0) return null;
    if (this.camera.carId) {
      const exact = cars.find((c) => c.id === this.camera.carId);
      if (exact) return exact;
    }
    if (selectedId) {
      const selCar = cars.find((c) => c.id === selectedId);
      if (selCar) return selCar;
    }
    return cars[0];
  }

  setCameraPreset(preset, world, selectedId = null) {
    this.camera.autoOrbit = false;
    if (preset === 'drone') {
      const uav = this.getPovDrone(world, selectedId);
      if (uav) {
        this.camera.mode = 'drone_pov';
        this.camera.droneId = uav.id;
        // Aim initial gimbal toward city center or Car 1 so the opening view is dramatic!
        const aimPt = world.receivers[0] || { x: WORLD_W * 0.5, y: WORLD_H * 0.5, z: 2 };
        const dx = aimPt.x - uav.x;
        const dy = aimPt.y - uav.y;
        const horiz = Math.max(4, Math.hypot(dx, dy));
        const dz = (aimPt.z || 2) - (uav.z || 28);
        this.camera.goalGimbalYaw = Math.atan2(dy, dx);
        this.camera.goalGimbalPitch = Math.max(-1.25, Math.min(-0.18, Math.atan2(dz, horiz)));
        this.camera.gimbalYaw = this.camera.goalGimbalYaw;
        this.camera.gimbalPitch = this.camera.goalGimbalPitch;
        this.camera.droneFov = 60;
        return uav;
      }
    }

    if (preset === 'car') {
      const car = this.getPovCar(world, selectedId);
      if (car) {
        this.camera.mode = 'car_pov';
        this.camera.carId = car.id;
        this.camera.carYawOffset = 0.0;
        this.camera.goalCarYawOffset = 0.0;
        this.camera.carPitch = 0.05;
        this.camera.goalCarPitch = 0.05;
        this.camera.carFov = 64;
        this.camera.smoothedCarHeading = car.heading || 0;
        return car;
      }
    }

    this.camera.mode = 'orbit';
    if (preset === 'hero') {
      this.camera.goalAzimuth = 0.39;
      this.camera.goalElevation = 0.67;
      this.camera.goalDistance = 154;
      this.camera.goalTarget = [3, 10, 0];
    } else if (preset === 'street') {
      this.camera.goalAzimuth = 0.25;
      this.camera.goalElevation = 0.22;
      this.camera.goalDistance = 76;
      this.camera.goalTarget = [12, 6, 18];
    } else if (preset === 'iso') {
      this.camera.goalAzimuth = 0.785;
      this.camera.goalElevation = 0.76;
      this.camera.goalDistance = 152;
      this.camera.goalTarget = [0, 3, 0];
    } else if (preset === 'top') {
      this.camera.goalAzimuth = 0.0;
      this.camera.goalElevation = 1.46;
      this.camera.goalDistance = 148;
      this.camera.goalTarget = [0, 0, 0];
    }
    return null;
  }

  orbitBy(dAz, dEl) {
    this.camera.autoOrbit = false;
    if (this.camera.mode === 'drone_pov') {
      this.camera.goalGimbalYaw -= dAz * 1.15;
      this.camera.goalGimbalPitch = Math.max(-1.42, Math.min(0.32, this.camera.goalGimbalPitch - dEl * 0.95));
      return;
    }
    if (this.camera.mode === 'car_pov') {
      this.camera.goalCarYawOffset -= dAz * 1.15;
      this.camera.goalCarPitch = Math.max(-0.65, Math.min(0.75, this.camera.goalCarPitch - dEl * 0.9));
      return;
    }
    this.camera.goalAzimuth += dAz;
    this.camera.goalElevation = Math.max(0.12, Math.min(1.50, this.camera.goalElevation + dEl));
  }

  zoomBy(factor) {
    if (this.camera.mode === 'drone_pov') {
      this.camera.droneFov = Math.max(32, Math.min(82, this.camera.droneFov * factor));
      return;
    }
    if (this.camera.mode === 'car_pov') {
      this.camera.carFov = Math.max(34, Math.min(84, this.camera.carFov * factor));
      return;
    }
    this.camera.goalDistance = Math.max(36, Math.min(245, this.camera.goalDistance * factor));
  }

  _aspectScale() {
    const aspect = this.cssW / Math.max(1, this.cssH);
    return Math.max(.88, Math.min(1.7, 1.05 / aspect));
  }

  panBy(dxScreen, dyScreen) {
    if (this.camera.mode === 'drone_pov' || this.camera.mode === 'car_pov') {
      this.orbitBy(-dxScreen * 0.005, dyScreen * 0.005);
      return;
    }
    this.camera.autoOrbit = false;
    const speed = this.camera.distance * 0.0014;
    const cosA = Math.cos(this.camera.azimuth);
    const sinA = Math.sin(this.camera.azimuth);
    this.camera.goalTarget[0] += (-dxScreen * cosA - dyScreen * sinA) * speed;
    this.camera.goalTarget[2] += (dxScreen * sinA - dyScreen * cosA) * speed;
    this.camera.goalTarget[0] = Math.max(-68, Math.min(68, this.camera.goalTarget[0]));
    this.camera.goalTarget[2] = Math.max(-44, Math.min(44, this.camera.goalTarget[2]));
  }

  updateCamera(dt, world, selectedId) {
    const k = 1 - Math.exp(-dt * 12);

    if (this.camera.mode === 'drone_pov') {
      const uav = this.getPovDrone(world, selectedId);
      if (uav) {
        this.camera.droneId = uav.id;
        this.camera.gimbalYaw += (this.camera.goalGimbalYaw - this.camera.gimbalYaw) * k;
        this.camera.gimbalPitch += (this.camera.goalGimbalPitch - this.camera.gimbalPitch) * k;

        const windRoll = (uav.roll || 0) * 0.42;
        const windPitch = (uav.pitch || 0) * 0.25;
        const yaw = this.camera.gimbalYaw;
        const pitch = Math.max(-1.48, Math.min(0.45, this.camera.gimbalPitch + windPitch));

        const p3 = to3D(uav.x, uav.y, Math.max(2.0, (uav.z || 28) - 0.9));
        this.eyePos = p3;

        const lookDir = [
          Math.cos(pitch) * Math.cos(yaw),
          Math.sin(pitch),
          Math.cos(pitch) * Math.sin(yaw)
        ];
        const lookAtPt = [p3[0] + lookDir[0] * 30, p3[1] + lookDir[1] * 30, p3[2] + lookDir[2] * 30];

        const rX = -Math.sin(yaw), rZ = Math.cos(yaw);
        const upVec = [rX * Math.sin(windRoll), Math.cos(windRoll), rZ * Math.sin(windRoll)];

        const proj = mat4Perspective((this.camera.droneFov * Math.PI) / 180, this.cssW / Math.max(1, this.cssH), 0.6, 540.0);
        const view = mat4LookAt(this.eyePos, lookAtPt, upVec);
        this.viewProj = mat4Mul(proj, view);
        this.invViewProj = mat4Invert(this.viewProj) || new Float32Array(16);
        return { povDrone: uav, povCar: null };
      } else {
        this.camera.mode = 'orbit';
      }
    }

    if (this.camera.mode === 'car_pov') {
      const car = this.getPovCar(world, selectedId);
      if (car) {
        this.camera.carId = car.id;
        // Smooth shortest-arc angular tracking of the car's heading around street corners
        let dHdg = (car.heading || 0) - this.camera.smoothedCarHeading;
        dHdg = Math.atan2(Math.sin(dHdg), Math.cos(dHdg));
        this.camera.smoothedCarHeading += dHdg * (1 - Math.exp(-dt * 15));

        this.camera.carYawOffset += (this.camera.goalCarYawOffset - this.camera.carYawOffset) * k;
        this.camera.carPitch += (this.camera.goalCarPitch - this.camera.carPitch) * k;

        const hdg = this.camera.smoothedCarHeading;
        const yaw = hdg + this.camera.carYawOffset;
        const pitch = Math.max(-0.65, Math.min(0.75, this.camera.carPitch));

        // Driver windshield eye position slightly forward of car center at realistic eye height (1.88m)
        const p3 = to3D(car.x + Math.cos(hdg) * 0.35, car.y + Math.sin(hdg) * 0.35, 1.88);
        this.eyePos = p3;

        const lookDir = [
          Math.cos(pitch) * Math.cos(yaw),
          Math.sin(pitch),
          Math.cos(pitch) * Math.sin(yaw)
        ];
        const lookAtPt = [p3[0] + lookDir[0] * 30, p3[1] + lookDir[1] * 30, p3[2] + lookDir[2] * 30];

        const proj = mat4Perspective((this.camera.carFov * Math.PI) / 180, this.cssW / Math.max(1, this.cssH), 0.45, 540.0);
        const view = mat4LookAt(this.eyePos, lookAtPt, [0, 1, 0]);
        this.viewProj = mat4Mul(proj, view);
        this.invViewProj = mat4Invert(this.viewProj) || new Float32Array(16);
        return { povDrone: null, povCar: car };
      } else {
        this.camera.mode = 'orbit';
      }
    }

    if (this.camera.autoOrbit) this.camera.goalAzimuth += dt * 0.22;
    this.camera.azimuth += (this.camera.goalAzimuth - this.camera.azimuth) * k;
    this.camera.elevation += (this.camera.goalElevation - this.camera.elevation) * k;
    this.camera.distance += (this.camera.goalDistance - this.camera.distance) * k;
    for (let i = 0; i < 3; i++) {
      this.camera.target[i] += (this.camera.goalTarget[i] - this.camera.target[i]) * k;
    }

    const r = this.camera.distance * this._aspectScale();
    const cosE = Math.cos(this.camera.elevation);
    const sinE = Math.sin(this.camera.elevation);
    this.eyePos = [
      this.camera.target[0] + r * cosE * Math.sin(this.camera.azimuth),
      this.camera.target[1] + r * sinE,
      this.camera.target[2] + r * cosE * Math.cos(this.camera.azimuth)
    ];

    const proj = mat4Perspective((42 * Math.PI) / 180, this.cssW / Math.max(1, this.cssH), 1.0, 520.0);
    const view = mat4LookAt(this.eyePos, this.camera.target, [0, 1, 0]);
    this.viewProj = mat4Mul(proj, view);
    this.invViewProj = mat4Invert(this.viewProj) || new Float32Array(16);
    return { povDrone: null, povCar: null };
  }

  projectToScreen(pos3D) {
    const v = transformVec4(this.viewProj, pos3D[0], pos3D[1], pos3D[2], 1.0);
    if (v[3] <= 0.1) return null;
    return {
      x: ((v[0] / v[3]) * 0.5 + 0.5) * this.cssW,
      y: (0.5 - (v[1] / v[3]) * 0.5) * this.cssH
    };
  }

  screenToPlaneWorld(sx, sy, planeY = 0) {
    const ndcX = (sx / this.cssW) * 2 - 1;
    const ndcY = 1 - (sy / this.cssH) * 2;
    const pNear = transformVec4(this.invViewProj, ndcX, ndcY, -1, 1);
    const pFar = transformVec4(this.invViewProj, ndcX, ndcY, 1, 1);
    if (Math.abs(pNear[3]) < 1e-6 || Math.abs(pFar[3]) < 1e-6) return null;

    const oX = pNear[0] / pNear[3], oY = pNear[1] / pNear[3], oZ = pNear[2] / pNear[3];
    const fX = pFar[0] / pFar[3], fY = pFar[1] / pFar[3], fZ = pFar[2] / pFar[3];
    const dX = fX - oX, dY = fY - oY, dZ = fZ - oZ;
    if (Math.abs(dY) < 1e-5) return null;
    const t = (planeY - oY) / dY;
    if (t < 0) return null;
    return from3D(oX + dX * t, oZ + dZ * t);
  }

  hitTestEntity3D(sx, sy, world) {
    const tag = this.labelHits?.find(r => sx>=r.x && sx<=r.x+r.w && sy>=r.y && sy<=r.y+r.h);
    if (tag) return { entity: tag.entity, label: true };
    const all = [
      ...world.receivers.map((e) => ({ entity: e, z: e.z || 1.6 })),
      ...world.uavs.map((e) => ({ entity: e, z: e.z || 28 })),
      ...world.rises.map((e) => ({ entity: e, z: e.z || 14 })),
      ...world.transmitters.map((e) => ({ entity: e, z: e.z || 18 }))
    ];
    let best = null;
    let bestDist = 26;
    for (const item of all) {
      const sp = this.projectToScreen(to3D(item.entity.x, item.entity.y, item.z));
      if (!sp) continue;
      const d = Math.hypot(sx - sp.x, sy - sp.y);
      if (d < bestDist) {
        bestDist = d;
        best = item;
      }
    }
    return best;
  }

  _uploadHeatmap(heatmap) {
    if (!heatmap || heatmap === this.lastHeatmapRef) return;
    this.lastHeatmapRef = heatmap;
    const gl = this.gl;
    const { grid, cols, rows } = heatmap;
    if (cols !== this.hmCols || rows !== this.hmRows) {
      this.hmCols = cols;
      this.hmRows = rows;
      this.hmBytes = new Uint8Array(cols * rows * 4);
    }

    const minDbm = -115, maxDbm = -40;
    const invSpan = 255 / (maxDbm - minDbm);
    const out = this.hmBytes;

    for (let i = 0; i < grid.length; i++) {
      const val = grid[i];
      const off = i * 4;
      if (Number.isNaN(val)) { out[off] = 12; out[off + 1] = 18; out[off + 2] = 32; out[off + 3] = 0; continue; }
      const idx = Math.max(0, Math.min(255, Math.round((val - minDbm) * invSpan))) * 4;
      out[off]     = COLORMAP_LUT[idx];
      out[off + 1] = COLORMAP_LUT[idx + 1];
      out[off + 2] = COLORMAP_LUT[idx + 2];
      out[off + 3] = 255;
    }

    gl.bindTexture(gl.TEXTURE_2D, this.heatmapTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, cols, rows, 0, gl.RGBA, gl.UNSIGNED_BYTE, out);
  }

  render(world, params, telemetry, heatmap, polarPatterns, uiState, weatherParticles, dt) {
    if (!this.gl) return;
    const gl = this.gl;

    const { povDrone, povCar } = this.updateCamera(dt, world, uiState.selectedId);
    const povDroneId = povDrone ? povDrone.id : null;
    const povCarId = povCar ? povCar.id : null;
    this._uploadCityGroundTexture(world);
    this._uploadHeatmap(heatmap);

    this._updateScenery(world);
    const weather = params.weather || { preset: 'clear' };
    const wp = WEATHER_PRESETS[weather.preset] || WEATHER_PRESETS.clear;
    const flash = (weather.lightningFlash || 0) * .38;
    const cloud = ({clear:0, windy:.2, rain:.54, snow:.42, storm:.84})[weather.preset] || 0;
    const sky = [.32, .64, .89].map((c,i) => c*(1-cloud) + wp.skyRgb[i]*cloud + flash);
    const fog = [.87, .92, .95].map((c,i) => c*(1-.82*cloud) + wp.fogRgb[i]*cloud + flash);
    const light = (loc) => {
      gl.uniform3fv(loc.uCamPos, this.eyePos);
      gl.uniform3fv(loc.uFogColor, fog);
      gl.uniform1f(loc.uFogStrength, wp.fogStrength + cloud*.6);
      gl.uniform1f(loc.uAmbientMult, wp.ambientMult + flash);
      gl.uniform1f(loc.uSun, 1 - cloud);
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, this.shadowTex);
      gl.uniform1i(loc.uShadow, 2);
    };
    gl.clearColor(...sky, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    this._drawSky(sky, fog);


    // --- 1. Ground Street + RF Heatmap Plane ---
    gl.disable(gl.BLEND);
    gl.depthMask(true);
    gl.useProgram(this.progGround);
    light(this.locGround);
    gl.uniformMatrix4fv(this.locGround.uViewProj, false, this.viewProj);
    gl.uniform1f(this.locGround.uShowHeatmap, params.showHeatmap ? params.heatOpacity : 0.0);
    gl.uniform2f(this.locGround.uWorldSize, WORLD_W, WORLD_H);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.cityTex);
    gl.uniform1i(this.locGround.uCityTex, 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.heatmapTex);
    gl.uniform1i(this.locGround.uHeatmap, 1);

    gl.bindBuffer(gl.ARRAY_BUFFER, this.groundBuf);
    gl.enableVertexAttribArray(this.locGround.aPos);
    gl.vertexAttribPointer(this.locGround.aPos, 3, gl.FLOAT, false, 20, 0);
    gl.enableVertexAttribArray(this.locGround.aUv);
    gl.vertexAttribPointer(this.locGround.aUv, 2, gl.FLOAT, false, 20, 12);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.disableVertexAttribArray(this.locGround.aPos);
    gl.disableVertexAttribArray(this.locGround.aUv);

    // --- 2. Solid Lit 3D Geometry ---
    const litVerts = [];
    this._buildTrafficLightsSolid(litVerts, world.trafficNet);
    this._buildTransmitters(litVerts, world.transmitters);
    this._buildRisesSolid(litVerts, world.rises, params);
    this._buildUavsSolid(litVerts, world.uavs, params, povDroneId);
    this._buildReceiversSolid(litVerts, world.receivers, params, povCarId);

    gl.useProgram(this.progLit);
    gl.uniformMatrix4fv(this.locLit.uViewProj, false, this.viewProj);
    light(this.locLit);
    const drawMesh = (buffer, count) => {
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      const { aPos, aNorm, aColor, aStyle } = this.locLit;
      for (const attr of [aPos, aNorm, aColor, aStyle]) gl.enableVertexAttribArray(attr);
      gl.vertexAttribPointer(aPos, 3, gl.FLOAT, false, 40, 0);
      gl.vertexAttribPointer(aNorm, 3, gl.FLOAT, false, 40, 12);
      gl.vertexAttribPointer(aColor, 3, gl.FLOAT, false, 40, 24);
      gl.vertexAttribPointer(aStyle, 1, gl.FLOAT, false, 40, 36);
      gl.drawArrays(gl.TRIANGLES, 0, count);
      for (const attr of [aPos, aNorm, aColor, aStyle]) gl.disableVertexAttribArray(attr);
    };
    drawMesh(this.staticBuf, this.staticCount);
    if (litVerts.length > 0) {
      gl.bindBuffer(gl.ARRAY_BUFFER, this.litBuf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(litVerts), gl.DYNAMIC_DRAW);
      drawMesh(this.litBuf, litVerts.length / 10);
    }


    // --- 3. Translucent & Glowing 3D RF + Weather Effects ---
    const triVerts = [];
    const lineVerts = [];

    for (const ris of world.rises) {
      const cfg = telemetry && telemetry.risConfigs.get(ris.id);
      this._buildRisMetaAtoms(triVerts, ris, cfg ? cfg.theta : null, params);
    }
    for (const rx of world.receivers) {
      if (rx.id === povCarId) continue;
      const car = rx.rxType === 'car';
      this._pushDisc(triVerts, to3D(rx.x+.35,rx.y-.22,.05), car ? 1.73 : .55, 14, [.04,.08,.14,.27]);
    }
    this._buildTrafficLightGlows(triVerts, world.trafficNet);
    this._buildUavEffects(triVerts, lineVerts, world.uavs, telemetry, params, povDroneId);
    this._buildNodeGlows(triVerts, lineVerts, world, params, uiState, povCarId);

    if (params.showBeamPattern && polarPatterns) {
      for (const item of polarPatterns) {
        if (item.ris.id === povDroneId) continue; // keep FPV drone lens clear
        this._buildPolarDome3D(triVerts, lineVerts, item.ris, item.samples, Boolean(item.isTx));
      }
    }
    if (params.showRays && telemetry) {
      this._buildRays3D(triVerts, lineVerts, world, params, telemetry, povCarId);
    }
    if (weatherParticles) {
      this._buildWeatherParticles3D(triVerts, lineVerts, weatherParticles, weather);
    }
    this._buildDraftPreview3D(triVerts, lineVerts, uiState, world);

    gl.useProgram(this.progUnlit);
    gl.uniformMatrix4fv(this.locUnlit.uViewProj, false, this.viewProj);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);

    const drawUnlit = (arr, mode) => {
      if (arr.length === 0) return;
      const f32 = new Float32Array(arr);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.unlitBuf);
      gl.bufferData(gl.ARRAY_BUFFER, f32, gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(this.locUnlit.aPos);
      gl.vertexAttribPointer(this.locUnlit.aPos, 3, gl.FLOAT, false, 28, 0);
      gl.enableVertexAttribArray(this.locUnlit.aColor);
      gl.vertexAttribPointer(this.locUnlit.aColor, 4, gl.FLOAT, false, 28, 12);
      gl.drawArrays(mode, 0, f32.length / 7);
      gl.disableVertexAttribArray(this.locUnlit.aPos);
      gl.disableVertexAttribArray(this.locUnlit.aColor);
    };

    drawUnlit(triVerts, gl.TRIANGLES);
    drawUnlit(lineVerts, gl.LINES);

    gl.depthMask(true);
    gl.disable(gl.BLEND);

    // --- 4. Crisp 2D Projected HUD Tags + FPV Drone / Driver Car Cockpit HUD ---
    this._drawHudOverlay(world, params, telemetry, uiState, povDrone, povCar);
  }

  _pushBox(out, cx, cy, cz, sx, sy, sz, sideCol, topCol, style = 0) {
    const x0 = cx - sx * 0.5, x1 = cx + sx * 0.5;
    const y0 = cy - sy * 0.5, y1 = cy + sy * 0.5;
    const z0 = cz - sz * 0.5, z1 = cz + sz * 0.5;
    const quad = (p0, p1, p2, p3, n, c, st) => {
      const v = (p) => out.push(p[0], p[1], p[2], n[0], n[1], n[2], c[0], c[1], c[2], st);
      v(p0); v(p1); v(p2);
      v(p0); v(p2); v(p3);
    };
    quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], topCol, style < 0 ? style : 0);
    quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], sideCol, style);
    quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], sideCol, style);
    quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], sideCol, style);
    quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], sideCol, style);
  }

  _pushOrientedBox(out, center, uF, uR, sizeF, sizeR, sizeY, sideCol, topCol) {
    const hF = sizeF * 0.5, hR = sizeR * 0.5, hY = sizeY * 0.5;
    const pt = (sF, sR, sY) => [
      center[0] + uF[0] * sF + uR[0] * sR,
      center[1] + sY,
      center[2] + uF[2] * sF + uR[2] * sR
    ];
    const quad = (p0, p1, p2, p3, norm, c) => {
      const v = (p) => out.push(p[0], p[1], p[2], norm[0], norm[1], norm[2], c[0], c[1], c[2], 0);
      v(p0); v(p1); v(p2);
      v(p0); v(p2); v(p3);
    };
    quad(pt(hF, -hR, -hY), pt(hF, hR, -hY), pt(hF, hR, hY), pt(hF, -hR, hY), uF, sideCol);
    quad(pt(-hF, hR, -hY), pt(-hF, -hR, -hY), pt(-hF, -hR, hY), pt(-hF, hR, hY), [-uF[0], 0, -uF[2]], sideCol);
    quad(pt(-hF, -hR, hY), pt(hF, -hR, hY), pt(hF, hR, hY), pt(-hF, hR, hY), [0, 1, 0], topCol);
    quad(pt(-hF, hR, -hY), pt(hF, hR, -hY), pt(hF, -hR, -hY), pt(-hF, -hR, -hY), [0, -1, 0], sideCol);
    quad(pt(hF, hR, -hY), pt(-hF, hR, -hY), pt(-hF, hR, hY), pt(hF, hR, hY), uR, sideCol);
    quad(pt(-hF, -hR, -hY), pt(hF, -hR, -hY), pt(hF, -hR, hY), pt(-hF, -hR, hY), [-uR[0], 0, -uR[2]], sideCol);
  }

  _pushPyramid(out, cx, yBase, cz, halfW, height, col) {
    const apex = [cx, yBase + height, cz];
    const corners = [
      [cx - halfW, yBase, cz + halfW],
      [cx + halfW, yBase, cz + halfW],
      [cx + halfW, yBase, cz - halfW],
      [cx - halfW, yBase, cz - halfW]
    ];
    const norms = [[0, 0.45, 0.89], [0.89, 0.45, 0], [0, 0.45, -0.89], [-0.89, 0.45, 0]];
    for (let i = 0; i < 4; i++) {
      const p0 = corners[i], p1 = corners[(i + 1) % 4], n = norms[i];
      out.push(...p0, ...n, ...col, 0, ...p1, ...n, ...col, 0, ...apex, ...n, ...col, 0);
    }
  }

  _buildPlatform(out, world = null) {
    this._pushBox(out, 0, -1.35, 0, WORLD_W + 3, 2.5, WORLD_H + 3, [0.06, 0.09, 0.16], [0.08, 0.12, 0.20], 0);
    // Architectural 3D Map Boundary Curbs & Corner Posts (highlights exact 140m x 92m plot limits!)
    const isBlank = Boolean(world && world.isBlankMap);
    const curbSide = isBlank ? [0.16, 0.36, 0.54] : [0.14, 0.20, 0.30];
    const curbTop = isBlank ? [0.24, 0.66, 0.92] : [0.22, 0.30, 0.42];
    const curbH = isBlank ? 0.65 : 0.38;
    const hw = WORLD_W * 0.5 + 0.35;
    const hh = WORLD_H * 0.5 + 0.35;
    // North & South boundary walls
    this._pushBox(out, 0, curbH * 0.5, -hh, WORLD_W + 1.4, curbH, 0.7, curbSide, curbTop, 0);
    this._pushBox(out, 0, curbH * 0.5,  hh, WORLD_W + 1.4, curbH, 0.7, curbSide, curbTop, 0);
    // West & East boundary walls
    this._pushBox(out, -hw, curbH * 0.5, 0, 0.7, curbH, WORLD_H + 1.4, curbSide, curbTop, 0);
    this._pushBox(out,  hw, curbH * 0.5, 0, 0.7, curbH, WORLD_H + 1.4, curbSide, curbTop, 0);
    if (isBlank) {
      for (const [cx, cz] of [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]]) {
        this._pushBox(out, cx, 1.1, cz, 1.3, 2.2, 1.3, [0.20, 0.50, 0.75], [0.35, 0.82, 1.0], 0);
      }
    }
  }

  _buildBackdrop(out, world) {
    const ground = [0.68, 0.74, 0.74];
    this._pushBox(out, 0, -4, 0, 900, 2, 900, ground, ground, -1);
    if (world.isBlankMap) return;
    // Keep nearby context low so no outside towers obscure the editable city.
    // Use a local generator so the render pass never consumes simulation RNG.
    let seed = 113;
    const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    for (let x = -272; x < 280; x += 32) {
      for (let z = -272; z < 280; z += 32) {
        const d = Math.max(Math.abs(x) - 70, Math.abs(z) - 46);
        if (d < 17 || Math.hypot(x, z) > 280 || random() < 0.14) continue;
        const h = Math.min(d * .32, 5 + random() * 36);
        const tone = .45 + random() * .22;
        const side = [tone, tone + .08, tone + .14];
        const roof = [tone + .13, tone + .18, tone + .21];
        this._pushBox(out, x, h/2 - 3, z, 12+random()*11, h, 11+random()*12, side, roof, -2);
        this._pushBox(out, x-2, h-2.2, z+1, 6, 1.6, 5, side, roof, -2);
      }
    }
  }

  _buildBuildings(out, buildings) {
    const frame = [.80,.82,.79], metal = [.48,.54,.56], dark = [.19,.27,.32];
    for (const b of buildings) {
      const mat = MAT_RGB[b.material] || MAT_RGB.concrete;
      const h = b.height || 20;
      const cx = b.x + b.w * .5 - WORLD_W * .5;
      const cz = b.y + b.h * .5 - WORLD_H * .5;
      const box = (x,y,z,w,dy,d,side,top=side) =>
        this._pushBox(out, cx+x, y, cz+z, w,dy,d,side,top);
      this._pushBox(out, cx,h/2,cz,b.w,h,b.h,mat.side,mat.top,mat.style);
      // Slab edge, ground-floor canopy and inset roof parapet.
      const trim = b.material === 'steel' ? metal : frame;
      box(0,h-.23,0,b.w+.16,.34,b.h+.16,trim);
      box(0,3.15,0,b.w+.5,.25,b.h+.5,metal,trim);
      for (const sign of [-1,1]) {
        box(0,h+.25,sign*(b.h/2-.16),b.w,.5,.32,metal,trim);
        box(sign*(b.w/2-.16),h+.25,0,.32,.5,b.h-.64,metal,trim);
        for (const end of [-1,1]) {
          box(sign*(b.w/2-.14),h/2,end*(b.h/2-.14),.32,h,.32,mat.side,trim);
        }
      }
      if (b.w < 7 || b.h < 7) continue;
      const w = Math.min(5,b.w*.34), d = Math.min(4,b.h*.33);
      box(-b.w*.19,h+1,-b.h*.14,w,2,d,metal,frame);
      box(-b.w*.19,h+2.07,-b.h*.14,w+.12,.14,d+.12,trim);
      for (let i=0; i<(b.h>10 ? 3 : 2); i++) {
        const z = i*1.72-b.h*.24;
        box(b.w*.23,h+.46,z,1.8,.92,1.44,metal,frame);
        box(b.w*.23,h+.94,z,1.2,.06,.93,dark);
        for (const offset of [-.3,0,.3]) box(b.w*.23+offset,h+.99,z,.09,.04,.96,metal);
      }
      if (b.material === 'concrete' || b.material === 'brick') {
        // Green-roof planters are decorative, distinct from RF foliage.
        box(-b.w*.15,h+.18,b.h*.26,b.w*.56,.36,1.8,metal,frame);
        box(-b.w*.15,h+.4,b.h*.26,b.w*.54,.28,1.55,[.33,.52,.24],[.51,.68,.26]);
        for(let i=0;i<4;i++) {
          this._crown(out,cx-b.w*.35+i*b.w*.13,h+.62,cz+b.h*.26,.65,.58,.04*i,b.x+i);
        }
      } else if (b.w >= 11) {
        // Small photovoltaic modules separated by aluminum rails.
        for (let i=0; i<4; i++) {
          const x = -b.w*.38 + i*b.w*.125;
          box(x,h+.23,b.h*.28,b.w*.119,.23,b.h*.19,metal,[.13,.29,.43]);
          box(x,h+.36,b.h*.28,b.w*.12,.04,.045,frame);
        }
      }
      if (b.material === 'steel') {
        box(-b.w*.19,h+3.75,-b.h*.14,.16,3.4,.16,frame);
        box(-b.w*.19,h+5.5,-b.h*.14,.32,.38,.32,[1,.32,.23]);
      }
    }
  }

  // Irregular rings of flat-shaded triangles give each crown its own silhouette.
  _crown(out, cx, cy, cz, r, ry, tint, seed) {
    const rings = [];
    for (let j=0; j<=5; j++) {
      const ring = [];
      const a = Math.PI * j / 5;
      for (let i=0; i<8; i++) {
        const t = i*Math.PI/4 + j*.35;
        const rad = r * Math.sin(a) * (1 + .14*Math.sin(seed + i*11+j*21));
        ring.push([cx+rad*Math.sin(t),cy+ry*Math.cos(a),cz+rad*Math.cos(t)]);
      }
      rings.push(ring);
    }
    const tri = (a,b,c) => {
      const x=b[0]-a[0], y=b[1]-a[1], z=b[2]-a[2];
      const u=c[0]-a[0], v=c[1]-a[1], w=c[2]-a[2];
      const norm = [y*w-z*v,z*u-x*w,x*v-y*u];
      const green = [.23+tint,.51+tint,.21+tint*.4];
      for(const p of [a,b,c]) out.push(...p,...norm,...green,0);
    };
    for(let j=0; j<5; j++) {
      for(let i=0; i<8; i++) {
        const n=(i+1)%8, a=rings[j], b=rings[j+1];
        if (j>0) tri(a[i],b[i],a[n]);
        if (j<4) tri(a[n],b[i],b[n]);
      }
    }
  }


  _buildTrees(out, trees) {
    if (!trees) return;
    for (const tr of trees) {
      const p = to3D(tr.x, tr.y, 0);
      const trunkH = tr.height * 0.36;
      // Trunk
      this._pushBox(out, p[0], trunkH * 0.5, p[2], 0.65, trunkH, 0.65, [0.34, 0.22, 0.13], [0.38, 0.25, 0.15], 0);

      if (tr.kind === 'pine') {
        // 3 stacked tapered pine tiers
        this._pushPyramid(out, p[0], trunkH * 0.8, p[2], tr.radius * 0.92, tr.height * 0.42, [0.09, 0.38, 0.21]);
        this._pushPyramid(out, p[0], trunkH * 0.8 + tr.height * 0.22, p[2], tr.radius * 0.72, tr.height * 0.36, [0.12, 0.46, 0.26]);
        this._pushPyramid(out, p[0], trunkH * 0.8 + tr.height * 0.42, p[2], tr.radius * 0.48, tr.height * 0.30, [0.16, 0.55, 0.32]);
      } else {
        const r = tr.radius, h = tr.height;
        const seed = tr.x*7 + tr.y*17;
        const tint = .09*Math.sin(seed);
        this._crown(out,p[0],h*.66,p[2],r*.95,h*.34,tint,seed);
        this._crown(out,p[0]-.48*r,h*.58,p[2]+r*.35,r*.64,h*.24,tint+.035,seed+21);
        this._crown(out,p[0]+.48*r,h*.68,p[2]-r*.25,r*.65,h*.25,tint+.07,seed+11);
      }
    }
  }

  _buildLamps(out, lamps) {
    if (!lamps) return;
    for (const l of lamps) {
      const p = to3D(l.x, l.y, 0);
      const isX = l.axis === 'x';
      const d = l.dir || 1;
      const offX = isX ? d * 0.75 : 0;
      const offZ = isX ? 0 : d * 0.75;
      const tipX = isX ? d * 1.4 : 0;
      const tipZ = isX ? 0 : d * 1.4;
      this._pushBox(out, p[0], 2.9, p[2], 0.25, 5.8, 0.25, [0.32, 0.38, 0.48], [0.4, 0.48, 0.58], 0);
      this._pushBox(out, p[0] + offX, 5.85, p[2] + offZ, isX ? 1.5 : 0.22, 0.22, isX ? 0.22 : 1.5, [0.36, 0.42, 0.52], [0.45, 0.52, 0.62], 0);
      this._pushBox(out, p[0] + tipX, 5.7, p[2] + tipZ, 0.55, 0.35, 0.55, [1.0, 0.90, 0.45], [1.0, 0.96, 0.65], 0);
    }
  }

  _buildTrafficLightsSolid(out, trafficNet) {
    if (!trafficNet || !trafficNet.intersections) return;
    const poleCol = [0.24, 0.30, 0.40];
    const poleTop = [0.38, 0.46, 0.58];
    const boxCol = [0.09, 0.11, 0.16];

    for (const inter of trafficNet.intersections) {
      const ox = inter.wV * 0.5 + 1.4;
      const oz = inter.wH * 0.5 + 1.4;
      // 4 cantilevered corner poles (SE & NW show EW signals; SW & NE show NS signals)
      const poles = [
        { wx: inter.x - ox, wy: inter.y + oz, armX: 0,    armZ: -2.4 }, // SW corner (for Eastbound EW)
        { wx: inter.x + ox, wy: inter.y - oz, armX: 0,    armZ:  2.4 }, // NE corner (for Westbound EW)
        { wx: inter.x - ox, wy: inter.y - oz, armX: 2.4,  armZ:  0   }, // NW corner (for Southbound NS)
        { wx: inter.x + ox, wy: inter.y + oz, armX: -2.4, armZ:  0   }  // SE corner (for Northbound NS)
      ];

      for (const pl of poles) {
        const p = to3D(pl.wx, pl.wy, 0);
        // Vertical pole (6.2m tall)
        this._pushBox(out, p[0], 3.1, p[2], 0.38, 6.2, 0.38, poleCol, poleTop, 0);
        // Cantilever arm reaching over the approach lane
        const midX = p[0] + pl.armX * 0.5;
        const midZ = p[2] + pl.armZ * 0.5;
        this._pushBox(
          out,
          midX, 6.0, midZ,
          Math.abs(pl.armX) > 0.1 ? Math.abs(pl.armX) : 0.32,
          0.30,
          Math.abs(pl.armZ) > 0.1 ? Math.abs(pl.armZ) : 0.32,
          poleCol, poleTop, 0
        );
        // Signal head box hanging from arm end
        const hx = p[0] + pl.armX;
        const hz = p[2] + pl.armZ;
        this._pushBox(out, hx, 5.15, hz, 0.72, 1.9, 0.72, boxCol, [0.16, 0.20, 0.28], 0);
      }
    }
  }

  _buildTrafficLightGlows(triOut, trafficNet) {
    if (!trafficNet || !trafficNet.intersections) return;
    const stateColors = {
      red:    [1.0, 0.20, 0.22],
      yellow: [1.0, 0.82, 0.12],
      green:  [0.16, 0.96, 0.48]
    };

    for (const inter of trafficNet.intersections) {
      const ox = inter.wV * 0.5 + 1.4;
      const oz = inter.wH * 0.5 + 1.4;
      const heads = [
        { wx: inter.x - ox, wy: inter.y + oz, armX: 0,    armZ: -2.4, state: inter.ewState },
        { wx: inter.x + ox, wy: inter.y - oz, armX: 0,    armZ:  2.4, state: inter.ewState },
        { wx: inter.x - ox, wy: inter.y - oz, armX: 2.4,  armZ:  0,   state: inter.nsState },
        { wx: inter.x + ox, wy: inter.y + oz, armX: -2.4, armZ:  0,   state: inter.nsState }
      ];

      for (const hd of heads) {
        const p = to3D(hd.wx, hd.wy, 0);
        const hx = p[0] + hd.armX;
        const hz = p[2] + hd.armZ;
        const col = stateColors[hd.state] || stateColors.red;
        const ly = hd.state === 'red' ? 5.65 : hd.state === 'yellow' ? 5.15 : 4.65;

        // Bright emissive lens core + soft outer glow halo visible from all 3D angles
        this._pushDiamond(triOut, [hx, ly, hz], 0.58, [...col, 0.98]);
        this._pushDiamond(triOut, [hx, ly, hz], 1.15, [...col, 0.34]);
      }
    }
  }

  _buildTransmitters(out, transmitters) {
    for (const tx of transmitters) {
      const p = to3D(tx.x, tx.y, 0);
      const h = tx.z || 18;
      this._pushBox(out, p[0], 0.9, p[2], 3.2, 1.8, 3.2, [0.18, 0.24, 0.34], [0.28, 0.35, 0.46], 0);
      this._pushBox(out, p[0], h * 0.5, p[2], 0.9, h, 0.9, [0.38, 0.45, 0.56], [0.55, 0.62, 0.72], 0);
      this._pushBox(out, p[0], h + 0.8, p[2], 2.2, 2.2, 2.2, [0.96, 0.62, 0.08], [1.0, 0.84, 0.28], 0);
    }
  }

  _buildRisesSolid(out, rises, params) {
    for (const ris of rises) {
      const p = to3D(ris.x, ris.y, 0);
      const h = ris.z || 14;
      this._pushBox(out, p[0], (h - 2.6) * 0.5, p[2], 1.0, Math.max(1, h - 2.6), 1.0, [0.22, 0.30, 0.42], [0.32, 0.42, 0.55], 0);
      this._pushBox(out, p[0], 0.6, p[2], 3.0, 1.2, 3.0, [0.16, 0.23, 0.34], [0.24, 0.33, 0.46], 0);

      const nx = Math.cos(ris.angle), nz = Math.sin(ris.angle);
      const tx = -nz, tz = nx;
      this._pushOrientedBox(
        out,
        [p[0] - nx * 0.42, h, p[2] - nz * 0.42],
        [nx, 0, nz],
        [tx, 0, tz],
        0.9, 7.6, 5.4,
        params.risMode === 'off' ? [0.22, 0.27, 0.35] : [0.15, 0.32, 0.48],
        params.risMode === 'off' ? [0.28, 0.34, 0.42] : [0.22, 0.66, 0.92]
      );
    }
  }

  _buildUavsSolid(out, uavs, params, povDroneId = null) {
    for (const uav of uavs) {
      if (uav.id === povDroneId) continue; // don't render host fuselage right in front of FPV lens
      const p = to3D(uav.x, uav.y, uav.z || 28);
      const isBs = uav.role === 'bs';
      const bodyCol = isBs ? [0.95, 0.52, 0.14] : [0.58, 0.42, 0.96];
      const topCol = isBs ? [1.0, 0.72, 0.35] : [0.76, 0.65, 1.0];
      const tiltX = uav.pitch || 0;
      const tiltZ = uav.roll || 0;

      // Central quadcopter fuselage
      this._pushBox(out, p[0], p[1] + 0.4, p[2], 2.4, 0.9, 2.4, bodyCol, topCol, 0);

      // 4 diagonal X-arms & motor pods tilted visibly by aerodynamic pitch & roll!
      const diag = 2.6;
      const armOffs = [[-diag * 0.72, -diag * 0.72], [diag * 0.72, -diag * 0.72], [diag * 0.72, diag * 0.72], [-diag * 0.72, diag * 0.72]];
      for (const [ox, oz] of armOffs) {
        const dyTilt = -ox * Math.sin(tiltX) - oz * Math.sin(tiltZ);
        // Arm strut midpoint
        this._pushBox(out, p[0] + ox * 0.5, p[1] + 0.5 + dyTilt * 0.5, p[2] + oz * 0.5, Math.abs(ox) * 0.95 + 0.25, 0.24, Math.abs(oz) * 0.95 + 0.25, [0.35, 0.42, 0.52], [0.55, 0.64, 0.76], 0);
        // Motor pod at tip
        this._pushBox(out, p[0] + ox, p[1] + 0.7 + dyTilt, p[2] + oz, 0.55, 0.55, 0.55, [0.22, 0.27, 0.36], [0.45, 0.55, 0.68], 0);
      }

      // Belly payload: horizontal RIS panel underneath OR BS antenna dome
      if (isBs) {
        this._pushBox(out, p[0], p[1] - 0.55, p[2], 1.4, 1.0, 1.4, [0.98, 0.62, 0.12], [1.0, 0.85, 0.30], 0);
      } else {
        this._pushBox(out, p[0], p[1] - 0.45, p[2], 4.2, 0.32, 4.2, [0.16, 0.28, 0.42], [0.22, 0.62, 0.88], 0);
      }
    }
  }

  _buildReceiversSolid(out, receivers, params, povCarId = null) {
    for (const rx of receivers) {
      const p = to3D(rx.x, rx.y, 0);
      const col = hexToRgb01(rx.color);
      const bright = [Math.min(1, col[0] + 0.22), Math.min(1, col[1] + 0.22), Math.min(1, col[2] + 0.22)];
      const hdg = rx.id === povCarId ? this.camera.smoothedCarHeading : (rx.heading || 0);
      const uF = [Math.cos(hdg), 0, Math.sin(hdg)];
      const uR = [-Math.sin(hdg), 0, Math.cos(hdg)];

      if (rx.rxType === 'car') {
        if (rx.id === povCarId) {
          // Driver POV: hide cabin so windshield view is crystal-clear; show sleek front hood when looking forward!
          if (Math.abs(this.camera.carYawOffset) < 1.15) {
            this._pushOrientedBox(
              out,
              [p[0] + uF[0] * 1.48, 0.90, p[2] + uF[2] * 1.48],
              uF, uR, 1.45, 2.05, 0.72, col, bright
            );
            for (const sr of [-0.65, 0.65]) {
              this._pushOrientedBox(
                out,
                [p[0] + uF[0] * 2.22 + uR[0] * sr, 0.95, p[2] + uF[2] * 2.22 + uR[2] * sr],
                uF, uR, 0.15, 0.42, 0.28,
                [1.0, 0.95, 0.55], [1.0, 0.98, 0.75]
              );
            }
          }
          continue;
        }
        // Sleek 3D Car: chassis, cabin, windshield, wheels, headlights, taillights
        // Lower car body
        this._pushOrientedBox(out, [p[0], 0.95, p[2]], uF, uR, 4.4, 2.1, 0.95, col, bright);
        // Upper cabin (slightly shifted rear)
        this._pushOrientedBox(
          out,
          [p[0] - uF[0] * 0.25, 1.72, p[2] - uF[2] * 0.25],
          uF, uR, 2.3, 1.75, 0.72,
          [0.10, 0.16, 0.25], bright
        );
        // 4 dark wheels
        for (const sf of [-1.35, 1.35]) {
          for (const sr of [-0.95, 0.95]) {
            this._pushOrientedBox(
              out,
              [p[0] + uF[0] * sf + uR[0] * sr, 0.45, p[2] + uF[2] * sf + uR[2] * sr],
              uF, uR, 0.85, 0.35, 0.82,
              [0.08, 0.10, 0.14], [0.16, 0.19, 0.24]
            );
          }
        }
        // Headlights (+front)
        for (const sr of [-0.65, 0.65]) {
          this._pushOrientedBox(
            out,
            [p[0] + uF[0] * 2.22 + uR[0] * sr, 0.95, p[2] + uF[2] * 2.22 + uR[2] * sr],
            uF, uR, 0.15, 0.42, 0.28,
            [1.0, 0.95, 0.55], [1.0, 0.98, 0.75]
          );
          // Taillights (-rear)
          this._pushOrientedBox(
            out,
            [p[0] - uF[0] * 2.22 + uR[0] * sr, 0.95, p[2] - uF[2] * 2.22 + uR[2] * sr],
            uF, uR, 0.15, 0.42, 0.28,
            [0.98, 0.22, 0.28], [1.0, 0.35, 0.35]
          );
        }
      } else {
        // Stylized 3D Pedestrian (walking animation stride — pauses cleanly when stopped at an obstacle!)
        const isWalking = (rx.currentSpeed || 0) > 0.15 && !(rx.pauseTimer > 0);
        const stride = isWalking ? Math.sin(params.animTime * 8.5) * 0.35 : 0;
        // Left & right legs
        this._pushOrientedBox(
          out,
          [p[0] + uF[0] * stride - uR[0] * 0.28, 0.65, p[2] + uF[2] * stride - uR[2] * 0.28],
          uF, uR, 0.38, 0.34, 1.25, [0.15, 0.22, 0.36], [0.2, 0.28, 0.42]
        );
        this._pushOrientedBox(
          out,
          [p[0] - uF[0] * stride + uR[0] * 0.28, 0.65, p[2] - uF[2] * stride + uR[2] * 0.28],
          uF, uR, 0.38, 0.34, 1.25, [0.15, 0.22, 0.36], [0.2, 0.28, 0.42]
        );
        // Jacket torso
        this._pushOrientedBox(out, [p[0], 1.78, p[2]], uF, uR, 0.55, 1.05, 1.12, col, bright);
        // Head
        this._pushOrientedBox(out, [p[0], 2.66, p[2]], uF, uR, 0.62, 0.62, 0.62, [0.95, 0.80, 0.68], [0.98, 0.86, 0.74]);
      }
    }
  }

  _buildRisMetaAtoms(triOut, ris, theta, params) {
    const ris3 = to3D(ris.x, ris.y, ris.z || 14);
    const nx = Math.cos(ris.angle), nz = Math.sin(ris.angle);
    const tx = -nz, tz = nx;

    const panelW = 7.0, panelH = 4.8;
    const cols = theta ? Math.min(theta.length, 16) : 8;
    const rows = 6;
    const cellW = panelW / cols, cellH = panelH / rows;
    const isOff = params.risMode === 'off';

    for (let c = 0; c < cols; c++) {
      const idx = theta ? Math.floor((c / cols) * theta.length) : 0;
      const rgb = isOff ? [0.22, 0.28, 0.36] : phaseToRgb(theta ? theta[idx] : 0);
      const t0 = -panelW * 0.5 + c * cellW + cellW * 0.1;
      const t1 = -panelW * 0.5 + (c + 1) * cellW - cellW * 0.1;
      for (let r = 0; r < rows; r++) {
        const y0 = -panelH * 0.5 + r * cellH + cellH * 0.12;
        const y1 = -panelH * 0.5 + (r + 1) * cellH - cellH * 0.12;
        const p = (t, y) => [ris3[0] + nx * 0.12 + tx * t, ris3[1] + y, ris3[2] + nz * 0.12 + tz * t];
        const v = (pt) => triOut.push(pt[0], pt[1], pt[2], rgb[0], rgb[1], rgb[2], isOff ? 0.85 : 0.96);
        const p0 = p(t0, y0), p1 = p(t1, y0), p2 = p(t1, y1), p3 = p(t0, y1);
        v(p0); v(p1); v(p2);
        v(p0); v(p2); v(p3);
      }
    }
  }

  _buildUavEffects(triOut, lineOut, uavs, telemetry, params, povDroneId = null) {
    const diag = 2.6 * 0.72;
    const spin = params.animTime * 22;

    for (const uav of uavs) {
      const p = to3D(uav.x, uav.y, uav.z || 28);
      const isBs = uav.role === 'bs';
      const accent = isBs ? [0.98, 0.58, 0.18] : [0.66, 0.54, 0.98];
      const isHost = uav.id === povDroneId;

      if (!isHost) {
        const tiltX = uav.pitch || 0;
        const tiltZ = uav.roll || 0;
        // 4 spinning rotor discs + blades tilted with wind attitude
        for (const [ox, oz] of [[-diag, -diag], [diag, -diag], [diag, diag], [-diag, diag]]) {
          const dyTilt = -ox * Math.sin(tiltX) - oz * Math.sin(tiltZ);
          const rc = [p[0] + ox, p[1] + 1.02 + dyTilt, p[2] + oz];
          this._pushDisc(triOut, rc, 1.35, 14, [0.78, 0.90, 1.0, 0.26]);
          this._pushRing(lineOut, rc, 1.35, 16, [0.85, 0.94, 1.0, 0.65]);
          const bx = Math.cos(spin) * 1.25, bz = Math.sin(spin) * 1.25;
          lineOut.push(rc[0] - bx, rc[1], rc[2] - bz, 1, 1, 1, 0.9, rc[0] + bx, rc[1], rc[2] + bz, 1, 1, 1, 0.9);
        }

        // Glowing downward-facing belly RIS phase tiles (if Aerial RIS-UAV)
        if (!isBs) {
          const cfg = telemetry && telemetry.risConfigs.get(uav.id);
          const theta = cfg ? cfg.theta : null;
          const isOff = params.risMode === 'off';
          const cols = theta ? Math.min(theta.length, 8) : 6;
          const sz = 3.8 / cols;
          for (let c = 0; c < cols; c++) {
            const idx = theta ? Math.floor((c / cols) * theta.length) : 0;
            const rgb = isOff ? [0.22, 0.28, 0.36] : phaseToRgb(theta ? theta[idx] : 0);
            const x0 = p[0] - 1.9 + c * sz + 0.06;
            const x1 = x0 + sz - 0.12;
            const z0 = p[2] - 1.75, z1 = p[2] + 1.75;
            const y = p[1] - 0.65;
            const col4 = [rgb[0], rgb[1], rgb[2], 0.95];
            triOut.push(x0, y, z0, ...col4, x1, y, z0, ...col4, x1, y, z1, ...col4);
            triOut.push(x0, y, z0, ...col4, x1, y, z1, ...col4, x0, y, z1, ...col4);
          }
        } else {
          // BS-UAV pulsing RF wave rings
          for (let i = 0; i < 2; i++) {
            const ph = (params.animTime * 0.7 + i * 0.5) % 1;
            this._pushRing(lineOut, [p[0], p[1] - 0.4, p[2]], 2.2 + ph * 8.5, 24, [0.98, 0.62, 0.18, (1 - ph) * 0.65]);
          }
        }
      }

      // Vertical altitude drop-line & ground footprint marker (helpful even in Drone POV to see nadir!)
      const ground = [p[0], 0.22, p[2]];
      const markCol = uav.halted ? [1.0, 0.24, 0.24] : accent;
      if (!isHost) {
        this._pushDashedLine(lineOut, ground, [p[0], p[1] - 0.8, p[2]], [...markCol, 0.52], 1.8);
        if (uav.halted) {
          this._pushRing(lineOut, [p[0], p[1] + 0.4, p[2]], 3.6, 24, [1.0, 0.22, 0.22, 0.92]);
        }
      }
      this._pushDisc(triOut, ground, 2.8, 16, [...markCol, 0.24]);
      this._pushRing(lineOut, ground, 2.9, 20, [...markCol, 0.72]);
    }
  }

  _buildWeatherParticles3D(triOut, lineOut, particles, weather) {
    const isRain = weather.type === 'rain' || weather.type === 'storm';
    const isSnow = weather.type === 'snow';
    const isWindy = weather.type === 'windy' || (weather.windSpeed >= 8 && !isRain && !isSnow);
    if (!isRain && !isSnow && !isWindy) return;

    const rad = ((weather.windAngleDeg || 0) * Math.PI) / 180;
    const wx = Math.cos(rad) * (weather.windSpeed || 0);
    const wz = Math.sin(rad) * (weather.windSpeed || 0);

    const activeCount = isWindy
      ? Math.min(particles.count, Math.round(90 + (weather.windSpeed / 22) * 180))
      : Math.min(particles.count, Math.round(120 + (weather.precip || 0.5) * (particles.count - 120)));

    for (let i = 0; i < activeCount; i++) {
      const p = particles.items[i];
      if (isRain) {
        // Slanted rain streak aligned with real 3D wind vector
        const dx = wx * 0.095;
        const dz = wz * 0.095;
        const dy = -2.4 - (weather.precip || 0.5) * 1.4;
        const colTop = [0.68, 0.84, 1.0, 0.14];
        const colBot = [0.76, 0.90, 1.0, weather.type === 'storm' ? 0.62 : 0.48];
        lineOut.push(p.x, p.y, p.z, ...colTop, p.x + dx, p.y + dy, p.z + dz, ...colBot);
      } else if (isSnow) {
        // Swirling luminous 3D snowflakes
        const sz = 0.24 + (p.speedScale - 0.75) * 0.28;
        this._pushDiamond(triOut, [p.x, p.y, p.z], sz, [0.90, 0.96, 1.0, 0.82]);
      } else {
        // Horizontal translucent wind-gust air streamlines
        const len = 0.35 + (weather.windSpeed / 20) * 0.35;
        const colA = [0.62, 0.86, 1.0, 0.04];
        const colB = [0.75, 0.92, 1.0, 0.34];
        lineOut.push(p.x, p.y, p.z, ...colA, p.x + wx * len, p.y, p.z + wz * len, ...colB);
      }
    }
  }

  _buildNodeGlows(triOut, lineOut, world, params, uiState, povCarId = null) {
    // Pulsing RF rings on every Base Station
    for (const tx of world.transmitters) {
      const p = to3D(tx.x, tx.y, (tx.z || 18) + 0.6);
      for (let i = 0; i < 2; i++) {
        const ph = (params.animTime * 0.6 + i * 0.5) % 1;
        this._pushRing(lineOut, p, 2.2 + ph * 9.5, 26, [0.98, 0.68, 0.15, (1 - ph) * 0.62]);
      }
      if (uiState.selectedId === tx.id) {
        this._pushRing(lineOut, [p[0], 0.3, p[2]], 5.5, 28, [0.98, 0.75, 0.18, 0.95]);
      }
    }

    // RIS normal arrows & selection rings
    for (const ris of world.rises) {
      const p = to3D(ris.x, ris.y, ris.z || 14);
      const nx = Math.cos(ris.angle), nz = Math.sin(ris.angle);
      const col = params.risMode === 'off' ? [0.55, 0.65, 0.78, 0.45] : [0.22, 0.78, 0.98, 0.85];
      lineOut.push(p[0], p[1], p[2], ...col, p[0] + nx * 6.5, p[1], p[2] + nz * 6.5, ...col);
      if (uiState.selectedId === ris.id) {
        this._pushRing(lineOut, [p[0], 0.3, p[2]], 5.5, 28, [0.22, 0.78, 0.98, 0.95]);
      }
    }

    // Receiver aura rings, selection rings, and manual waypoints
    for (const rx of world.receivers) {
      const rgb = hexToRgb01(rx.color);
      const g = to3D(rx.x, rx.y, 0.22);
      const isSel = uiState.selectedId === rx.id;
      const rad = rx.rxType === 'car' ? 3.5 : 2.3;
      this._pushDisc(triOut, g, rad, 18, [...rgb, isSel ? 0.45 : 0.25]);
      this._pushRing(lineOut, g, rad + (isSel ? 0.9 : 0.1), 24, [...rgb, isSel ? 1.0 : 0.78]);

      if (rx.rxType === 'car' && rx.braking && rx.id !== povCarId) {
        const hdg = rx.heading || 0;
        const uF = [Math.cos(hdg), 0, Math.sin(hdg)];
        const uR = [-Math.sin(hdg), 0, Math.cos(hdg)];
        for (const sr of [-0.65, 0.65]) {
          const bp = [g[0] - uF[0] * 2.35 + uR[0] * sr, 0.98, g[2] - uF[2] * 2.35 + uR[2] * sr];
          this._pushDiamond(triOut, bp, 0.55, [1.0, 0.14, 0.18, 0.96]);
          this._pushDiamond(triOut, bp, 1.05, [1.0, 0.14, 0.18, 0.36]);
        }
      }

      if (rx.waypoint) {
        const wp = to3D(rx.waypoint.x, rx.waypoint.y, 0.35);
        this._pushDashedLine(lineOut, g, wp, [...rgb, 0.75], 1.6);
        this._pushRing(lineOut, wp, 2.2, 20, [...rgb, 0.92]);
      }
    }
  }

  _buildPolarDome3D(triOut, lineOut, node, samples, isTx = false) {
    const origin = to3D(node.x, node.y, node.z || (isTx ? 18 : 14));
    const maxR = isTx ? 21.0 : node.isAerial ? 18.0 : 23.0;
    const step = 2;
    const colBase = isTx ? [0.98, 0.65, 0.14] : node.isAerial ? [0.65, 0.52, 0.98] : [0.22, 0.75, 0.98];

    for (let i = 0; i < samples.length - step; i += step) {
      const s0 = samples[i];
      const s1 = samples[Math.min(samples.length - 1, i + step)];
      const r0 = s0.norm * maxR;
      const r1 = s1.norm * maxR;
      const drop0 = isTx ? -r0 * 0.28 : node.isAerial ? -r0 * 0.42 : 0;
      const drop1 = isTx ? -r1 * 0.28 : node.isAerial ? -r1 * 0.42 : 0;

      const p0 = [origin[0] + Math.cos(s0.worldAngle) * r0, origin[1] + drop0, origin[2] + Math.sin(s0.worldAngle) * r0];
      const p1 = [origin[0] + Math.cos(s1.worldAngle) * r1, origin[1] + drop1, origin[2] + Math.sin(s1.worldAngle) * r1];

      const cCenter = [...colBase, isTx ? 0.26 : 0.30];
      const cTip = [...colBase, 0.10];
      triOut.push(...origin, ...cCenter, ...p0, ...cTip, ...p1, ...cTip);
      const edgeR = Math.min(1, colBase[0] + 0.18);
      const edgeG = Math.min(1, colBase[1] + 0.15);
      const edgeB = isTx ? 0.42 : 1.0;
      lineOut.push(...p0, edgeR, edgeG, edgeB, 0.68, ...p1, edgeR, edgeG, edgeB, 0.68);
    }
  }

  _buildRays3D(triOut, lineOut, world, params, telemetry, povCarId = null) {
    const drawnIncident = new Set();

    for (let rIdx = 0; rIdx < telemetry.rxResults.length; rIdx++) {
      const res = telemetry.rxResults[rIdx];
      const rgbRx = hexToRgb01(res.rx.color);
      const isPovCar = povCarId && res.rx.id === povCarId;
      const hdg = res.rx.heading || 0;
      const pRx = isPovCar
        ? to3D(res.rx.x - Math.cos(hdg) * 0.9, res.rx.y - Math.sin(hdg) * 0.9, 2.65)
        : to3D(res.rx.x, res.rx.y, (res.rx.z || 1.6) + 0.7);

      for (const dl of res.directLinks) {
        const pTx = to3D(dl.tx.x, dl.tx.y, (dl.tx.z || 18) + 0.4);
        // 3D Specular reflections off building walls
        for (const ray of dl.direct.reflRays) {
          const pRefl = to3D(ray.x, ray.y, ray.z);
          const col = [0.98, 0.75, 0.16, 0.32];
          lineOut.push(...pTx, ...col, ...pRefl, ...col, ...pRefl, ...col, ...pRx, ...col);
          this._pushDiamond(triOut, pRefl, 0.5, [1.0, 0.84, 0.28, 0.85]);
        }

        if (dl.direct.blocked) {
          this._pushDashedLine(lineOut, pTx, pRx, [0.98, 0.42, 0.42, 0.42], 2.5);
        } else {
          lineOut.push(...pTx, ...rgbRx, 0.52, ...pRx, ...rgbRx, 0.52);
        }
      }

      // RIS & Aerial RIS-UAV 3D Volumetric Beams
      for (const rl of res.risLinks) {
        const pTx = to3D(rl.tx.x, rl.tx.y, (rl.tx.z || 18) + 0.4);
        const pRis = to3D(rl.ris.x, rl.ris.y, rl.ris.z || 14);
        const incKey = `${rl.tx.id}->${rl.ris.id}`;

        if (!drawnIncident.has(incKey)) {
          drawnIncident.add(incKey);
          const incRgb = rl.ris.isAerial ? [0.66, 0.54, 0.98] : [0.22, 0.78, 0.98];
          if (rl.vec.txBlocked) {
            this._pushDashedLine(lineOut, pTx, pRis, [0.98, 0.45, 0.45, 0.45], 2.4);
          } else {
            this._pushBeam3D(triOut, lineOut, pTx, pRis, incRgb, 0.45, 0.82, params.animTime);
          }
        }

        const isNull = params.risMode === 'null_rx2' && rIdx === 1;
        const str = Math.max(0.18, Math.min(1, (rl.risPathDbm + 105) / 55));
        if (isNull) {
          this._pushDashedLine(lineOut, pRis, pRx, [0.68, 0.54, 0.98, 0.68], 2.2);
        } else if (rl.vec.rxBlocked) {
          this._pushDashedLine(lineOut, pRis, pRx, [...rgbRx, 0.42], 2.4);
        } else {
          this._pushBeam3D(triOut, lineOut, pRis, pRx, rgbRx, 0.22 + 0.42 * str, 0.28 + 0.65 * str, params.animTime + 0.35 + rIdx * 0.22);
        }
      }
    }
  }

  _pushBeam3D(triOut, lineOut, a, b, rgb, radius, alpha, animTime) {
    lineOut.push(...a, ...rgb, Math.min(1, alpha + 0.2), ...b, ...rgb, Math.min(1, alpha + 0.2));
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
    const len = Math.hypot(dx, dy, dz) || 1;
    const ux = dx / len, uy = dy / len, uz = dz / len;
    let px = -uz, py = 0, pz = ux;
    let plen = Math.hypot(px, py, pz);
    if (plen < 0.01) { px = 1; py = 0; pz = 0; plen = 1; }
    px /= plen; pz /= plen;
    const qx = uy * pz - uz * py, qy = uz * px - ux * pz, qz = ux * py - uy * px;

    const pushRibbon = (rx, ry, rz) => {
      const a0 = [a[0] - rx * radius, a[1] - ry * radius, a[2] - rz * radius];
      const a1 = [a[0] + rx * radius, a[1] + ry * radius, a[2] + rz * radius];
      const b0 = [b[0] - rx * radius, b[1] - ry * radius, b[2] - rz * radius];
      const b1 = [b[0] + rx * radius, b[1] + ry * radius, b[2] + rz * radius];
      const c = [...rgb, alpha * 0.58];
      triOut.push(...a0, ...c, ...b0, ...c, ...b1, ...c, ...a0, ...c, ...b1, ...c, ...a1, ...c);
    };
    pushRibbon(px, py, pz);
    pushRibbon(qx, qy, qz);

    if (alpha > 0.42) {
      for (let i = 0; i < 3; i++) {
        const t = (animTime * 0.55 + i / 3) % 1;
        const pt = [a[0] + dx * t, a[1] + dy * t, a[2] + dz * t];
        if (Math.hypot(pt[0] - this.eyePos[0], pt[1] - this.eyePos[1], pt[2] - this.eyePos[2]) < 3.2) continue;
        this._pushDiamond(triOut, pt, 0.68, [1, 1, 1, 0.95]);
        this._pushDiamond(triOut, pt, 1.18, [...rgb, 0.40]);
      }
    }
  }

  _pushDashedLine(lineOut, a, b, col, dashLen = 2.5) {
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
    const dist = Math.hypot(dx, dy, dz);
    const steps = Math.max(2, Math.floor(dist / (dashLen * 2)));
    for (let i = 0; i < steps; i++) {
      const t0 = i / steps;
      const t1 = Math.min(1, t0 + 0.52 / steps);
      lineOut.push(a[0] + dx * t0, a[1] + dy * t0, a[2] + dz * t0, ...col, a[0] + dx * t1, a[1] + dy * t1, a[2] + dz * t1, ...col);
    }
  }

  _pushDiamond(triOut, c, r, col) {
    const top = [c[0], c[1] + r, c[2]], bot = [c[0], c[1] - r, c[2]];
    const ring = [[c[0] + r, c[1], c[2]], [c[0], c[1], c[2] + r], [c[0] - r, c[1], c[2]], [c[0], c[1], c[2] - r]];
    for (let i = 0; i < 4; i++) {
      const p0 = ring[i], p1 = ring[(i + 1) % 4];
      triOut.push(...top, ...col, ...p0, ...col, ...p1, ...col, ...bot, ...col, ...p1, ...col, ...p0, ...col);
    }
  }

  _pushRing(lineOut, c, radius, segs, col) {
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2, a1 = ((i + 1) / segs) * Math.PI * 2;
      lineOut.push(c[0] + Math.cos(a0) * radius, c[1], c[2] + Math.sin(a0) * radius, ...col, c[0] + Math.cos(a1) * radius, c[1], c[2] + Math.sin(a1) * radius, ...col);
    }
  }

  _pushDisc(triOut, c, radius, segs, col) {
    const outer = [col[0], col[1], col[2], 0.02];
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2, a1 = ((i + 1) / segs) * Math.PI * 2;
      triOut.push(...c, ...col, c[0] + Math.cos(a0) * radius, c[1], c[2] + Math.sin(a0) * radius, ...outer, c[0] + Math.cos(a1) * radius, c[1], c[2] + Math.sin(a1) * radius, ...outer);
    }
  }

  _buildDraftPreview3D(triOut, lineOut, uiState, world) {
    if (!uiState) return;

    // 1. Live 3D Building Placement Ghost Volume + Wireframe
    if (uiState.draftBuilding) {
      const b = uiState.draftBuilding;
      const h = uiState.buildHeight || 22;
      const x0 = b.x - WORLD_W * 0.5;
      const x1 = (b.x + b.w) - WORLD_W * 0.5;
      const z0 = b.y - WORLD_H * 0.5;
      const z1 = (b.y + b.h) - WORLD_H * 0.5;
      const y0 = 0.15;
      const y1 = h;
      const cFill = [0.22, 0.74, 0.98, 0.24];
      const cEdge = [0.45, 0.88, 1.0, 0.95];

      // Translucent roof & walls
      const pushQuad = (p0, p1, p2, p3) => {
        triOut.push(...p0, ...cFill, ...p1, ...cFill, ...p2, ...cFill, ...p0, ...cFill, ...p2, ...cFill, ...p3, ...cFill);
      };
      pushQuad([x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]);
      pushQuad([x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]);
      pushQuad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]);
      pushQuad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]);
      pushQuad([x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0]);

      const edges = [
        [[x0, y0, z0], [x1, y0, z0]], [[x1, y0, z0], [x1, y0, z1]], [[x1, y0, z1], [x0, y0, z1]], [[x0, y0, z1], [x0, y0, z0]],
        [[x0, y1, z0], [x1, y1, z0]], [[x1, y1, z0], [x1, y1, z1]], [[x1, y1, z1], [x0, y1, z1]], [[x0, y1, z1], [x0, y1, z0]],
        [[x0, y0, z0], [x0, y1, z0]], [[x1, y0, z0], [x1, y1, z0]], [[x1, y0, z1], [x1, y1, z1]], [[x0, y0, z1], [x0, y1, z1]]
      ];
      for (const [a, e] of edges) lineOut.push(...a, ...cEdge, ...e, ...cEdge);
    }

    // 2. Live 3D Road Strip Preview + Automatic Intersection Preview Rings!
    if (uiState.draftRoad) {
      const dr = uiState.draftRoad;
      const { start, end } = getRoadBounds(dr);
      const hw = (dr.width || 10) * 0.5;
      const x0 = (dr.orient === 'h' ? start : dr.pos - hw) - WORLD_W * 0.5;
      const x1 = (dr.orient === 'h' ? end : dr.pos + hw) - WORLD_W * 0.5;
      const z0 = (dr.orient === 'h' ? dr.pos - hw : start) - WORLD_H * 0.5;
      const z1 = (dr.orient === 'h' ? dr.pos + hw : end) - WORLD_H * 0.5;
      const y = 0.24;
      const cRoad = [0.20, 0.84, 0.60, 0.30];
      const cLine = [0.20, 0.92, 0.65, 0.95];

      triOut.push(
        x0, y, z0, ...cRoad, x1, y, z0, ...cRoad, x1, y, z1, ...cRoad,
        x0, y, z0, ...cRoad, x1, y, z1, ...cRoad, x0, y, z1, ...cRoad
      );
      lineOut.push(
        x0, y, z0, ...cLine, x1, y, z0, ...cLine,
        x1, y, z0, ...cLine, x1, y, z1, ...cLine,
        x1, y, z1, ...cLine, x0, y, z1, ...cLine,
        x0, y, z1, ...cLine, x0, y, z0, ...cLine
      );
      if (dr.orient === 'h') {
        this._pushDashedLine(lineOut, [x0, y + 0.05, (z0 + z1) * 0.5], [x1, y + 0.05, (z0 + z1) * 0.5], [0.98, 0.82, 0.16, 0.95], 2.2);
      } else {
        this._pushDashedLine(lineOut, [(x0 + x1) * 0.5, y + 0.05, z0], [(x0 + x1) * 0.5, y + 0.05, z1], [0.98, 0.82, 0.16, 0.95], 2.2);
      }

      for (const r of world.roads || []) {
        const crosses = dr.orient === 'h'
          ? (r.orient === 'v' && roadsCross(dr, r))
          : (r.orient === 'h' && roadsCross(r, dr));
        if (!crosses) continue;
        const ix = dr.orient === 'h' ? r.pos : dr.pos;
        const iy = dr.orient === 'h' ? dr.pos : r.pos;
        const ic = to3D(ix, iy, 0.35);
        this._pushRing(lineOut, ic, 6.2, 24, [1.0, 0.78, 0.18, 0.95]);
        this._pushDisc(triOut, ic, 5.8, 20, [1.0, 0.78, 0.18, 0.28]);
      }
    }

    // 3. Cursor placement ring in 3D when planting trees or drawing roads/buildings
    if (uiState.hoverWorld && (uiState.toolMode === 'addTree' || uiState.toolMode === 'addRoad' || uiState.toolMode === 'addBuilding' || uiState.toolMode === 'erase')) {
      const hp = to3D(uiState.hoverWorld.x, uiState.hoverWorld.y, 0.25);
      const col = uiState.toolMode === 'erase'
        ? [0.98, 0.44, 0.44, 0.92]
        : uiState.toolMode === 'addTree'
          ? [0.22, 0.88, 0.45, 0.92]
          : [0.35, 0.82, 1.0, 0.88];
      this._pushRing(lineOut, hp, uiState.toolMode === 'addTree' ? 2.6 : 2.0, 20, col);
    }
  }

  _drawHudOverlay(world, params, telemetry, uiState, povDrone = null, povCar = null) {
    const ctx = this.hudCtx;
    ctx.save();
    ctx.scale(this.dpr, this.dpr);
    ctx.clearRect(0, 0, this.cssW, this.cssH);

    // Labels use projected world anchors. Reserve space for the camera controls,
    // then try nearby slots above and below each anchor before hiding a label.
    this.labelHits = [];
    const small = this.cssW < 540;
    const minY = povDrone || povCar ? 108 : 68;
    const maxY = this.cssH - (small ? 58 : 78);
    const labels = [];
    const add = (entity, value, color, height) => {
      if (!params.showLabels || entity === povDrone || entity === povCar) return;
      const p = this.projectToScreen(to3D(entity.x, entity.y, height));
      if (!p || p.x < 0 || p.x > this.cssW || p.y < 0 || p.y > this.cssH) return;
      labels.push({ entity, p, color, value, selected: entity.id === uiState.selectedId });
    };
    for (const tx of world.transmitters) {
      const off = params.txMode === 'tx_off' || tx.active === false;
      add(tx, off ? 'Off' : tx.z.toFixed(0)+' m', off ? '#94a3b8' : '#ffba42', tx.z + 2.2);
    }
    for (const ris of world.rises) {
      const off = params.risMode === 'off' || !ris.active;
      add(ris, off ? 'Off' : ris.z.toFixed(0)+' m', off ? '#94a3b8' : '#56cfff', ris.z + 3);
    }
    for (const uav of world.uavs) {
      const bs = uav.role === 'bs';
      add(uav, uav.halted ? 'Halted' : (bs ? 'BS  ' : 'RIS  ')+uav.z.toFixed(0)+' m',
        uav.halted ? '#ff8b89' : bs ? '#ffa965' : '#cda3ff', uav.z + 1);
    }
    for (const res of telemetry?.rxResults || []) {
      const rx = res.rx;
      const status = rx.pauseTimer > 0 ? 'Stopped' : rx.waitingCrosswalk ? 'Waiting' :
        rx.onCrosswalk ? 'Crossing' : rx.turnNoticeTimer > 0 ? 'Turned' : '';
      const power = res.totalDbm.toFixed(0)+' dBm';
      add(rx, status ? status+'  '+power : power, rx.color, (rx.z || 1.6)+.5);
    }
    labels.sort((a,b) => Number(b.selected) - Number(a.selected));
    const labelFont = '600 ' + (small ? 10 : 11.5) + 'px Arial, sans-serif';
    const valueFont = (small ? 10 : 11) + 'px Arial, sans-serif';
    const h = small ? 22 : 25;
    for (const { entity, p, color, value, selected } of labels) {
      const name = entity.label.replace(' (gNB)', '');
      ctx.font = labelFont;
      const nameWidth = ctx.measureText(name).width;
      ctx.font = valueFont;
      const w = Math.ceil(35 + nameWidth + ctx.measureText(value).width);
      const x = Math.round(Math.max(6, Math.min(this.cssW-w-6, p.x-w/2)));
      const free = y => y >= minY && y+h <= maxY &&
        !(params.showHeatmap && x < 183 && y+h > this.cssH-163 && !(povDrone || povCar)) &&
        !(x+w > this.cssW-64 && y+h > this.cssH-210 && !(povDrone || povCar)) &&
        !this.labelHits.some(r => x < r.x+r.w+4 && x+w+4 > r.x && y < r.y+h+4 && y+h+4 > r.y);
      let y;
      for (let n=0; n<5; n++) {
        const above = Math.round(p.y-h-14-n*(h+6));
        const below = Math.round(p.y+14+n*(h+6));
        if (free(above)) { y=above; break; }
        if (free(below)) { y=below; break; }
      }
      if (y === undefined) continue;
      this.labelHits.push({x,y,w,h,entity});
      ctx.beginPath();
      ctx.moveTo(p.x,p.y);
      ctx.lineTo(x+w/2,y+h/2);
      ctx.strokeStyle = '#12202ca6';
      ctx.lineWidth = 2.4;
      ctx.stroke();
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(p.x,p.y,3,0,Math.PI*2);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.strokeStyle = '#182431';
      ctx.stroke();
      ctx.beginPath();
      ctx.roundRect(x,y,w,h,6);
      ctx.fillStyle = '#0b1521f2';
      ctx.fill();
      ctx.strokeStyle = selected ? color : '#ffffff66';
      ctx.lineWidth = selected ? 1.8 : 1;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x+10,y+h/2,3.3,0,Math.PI*2);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.textAlign='left';
      ctx.textBaseline='middle';
      ctx.font=labelFont;
      ctx.fillStyle='#ffffff';
      ctx.fillText(name,x+19,y+h/2+.5);
      ctx.font=valueFont;
      ctx.fillStyle='#c9d6e5';
      ctx.fillText(value,x+26+nameWidth,y+h/2+.5);
    }

    // Aerospace FPV Cockpit HUD when riding inside Drone POV!
    if (povDrone) {
      this._drawDroneFpvHud(ctx, povDrone, params, telemetry);
    }
    // Connected-Vehicle AR Windshield HUD when driving in Car POV!
    if (povCar) {
      this._drawCarPovHud(ctx, povCar, params, telemetry);
    }

    ctx.restore();
  }

  _drawDroneFpvHud(ctx, uav, params, telemetry) {
    const W = this.cssW;
    const H = this.cssH;
    const cx = W * 0.5;
    const cy = H * 0.5;
    const weather = params.weather || { preset: 'clear', windSpeed: 0, windAngleDeg: 0 };
    const spd = Math.hypot(uav.vx || 0, uav.vy || 0);
    const tiltDeg = ((uav.tiltRad || 0) * 180) / Math.PI;
    let hdgDeg = Math.round((((this.camera.gimbalYaw * 180) / Math.PI) + 90) % 360);
    if (hdgDeg < 0) hdgDeg += 360;

    ctx.save();
    // Subtle corner FPV viewfinder brackets
    ctx.strokeStyle = uav.halted ? 'rgba(248, 113, 113, 0.72)' : 'rgba(56, 189, 248, 0.42)';
    ctx.lineWidth = 1.6;
    const m = 16, b = 18;
    const corners = [
      [m, m, 1, 1], [W - m, m, -1, 1], [m, H - m, 1, -1], [W - m, H - m, -1, -1]
    ];
    for (const [x, y, sx, sy] of corners) {
      ctx.beginPath();
      ctx.moveTo(x + sx * b, y); ctx.lineTo(x, y); ctx.lineTo(x, y + sy * b);
      ctx.stroke();
    }

    // Center Gimbal Crosshair + Tilting Artificial Horizon Line (tilts with wind!)
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-(uav.roll || 0) * 0.65);
    const pitchOff = (this.camera.gimbalPitch + 0.5) * 42;
    ctx.strokeStyle = uav.halted ? 'rgba(248, 113, 113, 0.65)' : 'rgba(52, 211, 153, 0.58)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-88, pitchOff); ctx.lineTo(-26, pitchOff);
    ctx.moveTo(26, pitchOff);  ctx.lineTo(88, pitchOff);
    // Small horizon tick marks
    ctx.moveTo(-26, pitchOff); ctx.lineTo(-26, pitchOff + 6);
    ctx.moveTo(26, pitchOff);  ctx.lineTo(26, pitchOff + 6);
    ctx.stroke();
    ctx.restore();

    // Fixed Center Gimbal Reticle
    ctx.strokeStyle = uav.halted ? 'rgba(248, 113, 113, 0.85)' : 'rgba(125, 211, 252, 0.78)';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.arc(cx, cy, 10, 0, Math.PI * 2);
    ctx.moveTo(cx - 17, cy); ctx.lineTo(cx - 7, cy);
    ctx.moveTo(cx + 7, cy);  ctx.lineTo(cx + 17, cy);
    ctx.moveTo(cx, cy - 17); ctx.lineTo(cx, cy - 7);
    ctx.moveTo(cx, cy + 7);  ctx.lineTo(cx, cy + 17);
    ctx.stroke();

    // Top Center FPV Telemetry Strip
    const wp = WEATHER_PRESETS[weather.preset] || WEATHER_PRESETS.clear;
    const topText = `✈ ${uav.label.toUpperCase()} FPV  |  HDG ${String(hdgDeg).padStart(3, '0')}°  |  ALT ${uav.z.toFixed(1)}m  |  SPD ${spd.toFixed(1)} m/s  |  ${wp.icon} ${wp.label.toUpperCase()}  WIND ${weather.windSpeed.toFixed(0)} m/s`;
    ctx.font = '700 10.5px "SF Mono", Menlo, monospace';
    const tw = Math.min(W-24,ctx.measureText(topText).width + 20);
    ctx.fillStyle = 'rgba(7, 11, 20, 0.80)';
    ctx.strokeStyle = uav.halted ? 'rgba(248, 113, 113, 0.75)' : 'rgba(167, 139, 250, 0.55)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.roundRect(cx - tw * 0.5, 67, tw, 22, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#e0f2fe';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(topText, cx, 78.5, tw-12);

    let nextBannerY = 95;
    // Obstacle Collision Halt Alert Banner!
    if (uav.halted) {
      const obs = (uav.haltedObstacle || 'OBSTACLE').toUpperCase();
      const haltMsg = `🛑 COLLISION HALT — BLOCKED BY ${obs}  •  STEER AWAY (WASD) OR CLIMB (E) TO CLEAR`;
      const hw = ctx.measureText(haltMsg).width + 22;
      ctx.fillStyle = 'rgba(127, 29, 29, 0.90)';
      ctx.strokeStyle = '#f87171';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(cx - hw * 0.5, nextBannerY, hw, 22, 5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fef2f2';
      ctx.fillText(haltMsg, cx, nextBannerY + 11.5, W-20);
      nextBannerY += 27;
    }

    // Turbulence / Wind Tilt Warning Pill when gusts tilt the drone heavily
    if (tiltDeg > 5.5) {
      const jit = telemetry && telemetry.weatherInfo ? telemetry.weatherInfo.maxUavJitterDb : 0;
      const warn = `⚠ WIND TURBULENCE  TILT ${tiltDeg.toFixed(1)}°  •  BEAM JITTER -${jit.toFixed(1)} dB`;
      const ww = ctx.measureText(warn).width + 18;
      ctx.fillStyle = 'rgba(127, 29, 29, 0.78)';
      ctx.strokeStyle = 'rgba(248, 113, 113, 0.72)';
      ctx.beginPath();
      ctx.roundRect(cx - ww * 0.5, nextBannerY, ww, 20, 5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fecaca';
      ctx.fillText(warn, cx, nextBannerY + 10.5, W-20);
    }

    ctx.restore();
  }

  _drawCarPovHud(ctx, car, params, telemetry) {
    const W = this.cssW;
    const H = this.cssH;
    const cx = W * 0.5;
    const cy = H * 0.5;
    const spdMs = car.currentSpeed || 0;
    const spdKmh = spdMs * 3.6;
    const hdgRad = (this.camera.smoothedCarHeading || car.heading || 0) + (this.camera.carYawOffset || 0);
    let hdgDeg = Math.round((((hdgRad * 180) / Math.PI) + 90) % 360);
    if (hdgDeg < 0) hdgDeg += 360;

    const rxRes = telemetry && telemetry.rxResults
      ? telemetry.rxResults.find((r) => r.rx.id === car.id)
      : null;

    ctx.save();

    // Subtle Connected-Vehicle AR Windshield Brackets
    ctx.strokeStyle = 'rgba(52, 211, 153, 0.42)';
    ctx.lineWidth = 1.6;
    const m = 24, b = 20;
    const corners = [
      [m, m, 1, 1], [W - m, m, -1, 1], [m, H - m, 1, -1], [W - m, H - m, -1, -1]
    ];
    for (const [x, y, sx, sy] of corners) {
      ctx.beginPath();
      ctx.moveTo(x + sx * b, y); ctx.lineTo(x, y); ctx.lineTo(x, y + sy * b);
      ctx.stroke();
    }

    // Subtle AR Lane / Road Horizon Guide Lines in lower windshield when looking forward
    if (Math.abs(this.camera.carYawOffset || 0) < 0.55) {
      const pitchShift = (this.camera.carPitch - 0.05) * 180;
      const baseH = Math.min(H - 55, cy + 135 + pitchShift);
      const topH = cy + 36 + pitchShift;
      ctx.strokeStyle = car.braking ? 'rgba(248, 113, 113, 0.34)' : 'rgba(52, 211, 153, 0.26)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([7, 6]);
      ctx.beginPath();
      ctx.moveTo(cx - 125, baseH); ctx.lineTo(cx - 38, topH);
      ctx.moveTo(cx + 125, baseH); ctx.lineTo(cx + 38, topH);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Top Center V2X Connected-Vehicle Driver Telemetry Bar
    const driveMode = car.braking
      ? '🛑 BRAKING'
      : (car.autoMove && params.trafficEnabled ? 'AUTO-TRAFFIC' : 'MANUAL DRIVE');
    const rfSummary = rxRes
      ? `${rxRes.totalDbm.toFixed(0)} dBm  •  SNR ${rxRes.snrDb.toFixed(1)} dB  •  ${rxRes.rateMbps.toFixed(1)} Mbps (${rxRes.status})`
      : 'LINK SCANNING';
    const topText = `🚗 ${car.label.toUpperCase()} DRIVER POV  |  ${spdKmh.toFixed(0)} km/h (${spdMs.toFixed(1)} m/s)  |  HDG ${String(hdgDeg).padStart(3, '0')}°  |  ${driveMode}  |  ${rfSummary}`;

    ctx.font = '700 10.5px "SF Mono", Menlo, monospace';
    const tw = Math.min(W - 32, ctx.measureText(topText).width + 22);
    ctx.fillStyle = 'rgba(7, 11, 20, 0.84)';
    ctx.strokeStyle = car.braking ? 'rgba(248, 113, 113, 0.72)' : 'rgba(52, 211, 153, 0.60)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(cx - tw * 0.5, 67, tw, 22, 6);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#ecfdf5';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(topText, cx, 78.5, tw - 12);

    ctx.restore();
  }
}
