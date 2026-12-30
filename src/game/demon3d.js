// 3D-голова демона в стиле PS1 для скримеров: мало полигонов, дрожащие вершины, крупные пиксели
const VS = `#version 300 es
in vec3 aPos; in vec3 aCol; in vec2 aFlag; // x: часть челюсти, y: светится
uniform vec3 uRot; uniform float uDist, uJaw, uAspect; uniform vec2 uShift;
out vec3 vView, vCol, vObj; out float vGlow;
mat2 rot(float a) { return mat2(cos(a), sin(a), -sin(a), cos(a)); }
void main() {
  vec3 p = aPos;
  if (aFlag.x > 0.5) { vec2 pivot = vec2(-0.15, -0.2); p.yz = rot(uJaw) * (p.yz - pivot) + pivot; }
  vObj = aPos;
  p.xz = rot(uRot.x) * p.xz; p.yz = rot(uRot.y) * p.yz; p.xy = rot(uRot.z) * p.xy;
  p.xy += uShift; p.z -= uDist;
  vView = p; vCol = aCol; vGlow = aFlag.y;
  gl_Position = vec4(p.x * 2.0 / uAspect, p.y * 2.0, -p.z * 1.01 - 0.2, -p.z);
  vec2 grid = vec2(90.0 * uAspect, 90.0);
  gl_Position.xy = floor(gl_Position.xy / gl_Position.w * grid + 0.5) / grid * gl_Position.w;
}`;
const FS = `#version 300 es
precision highp float;
in vec3 vView, vCol, vObj; in float vGlow; out vec4 color;
void main() {
  vec3 n = normalize(cross(dFdx(vView), dFdy(vView)));
  float light = 0.12 + max(dot(n, normalize(vec3(0.1, -0.65, 0.75))), 0.0) * 1.15; // свет снизу
  float texel = fract(sin(dot(floor(vObj * 16.0), vec3(12.9, 78.2, 37.7))) * 43758.5);
  vec3 c = vGlow > 0.5 ? vCol : vCol * light * (0.6 + 0.65 * texel);
  float d = mod(gl_FragCoord.x + gl_FragCoord.y * 2.0, 4.0) / 4.0;
  color = vec4(floor(c * 20.0 + d) / 20.0, 1.0);
}`;

function buildHead() {
  const data = [];
  let jaw = 0;
  const tri = (a, b, c, col, glow = 0) => { for (const v of [a, b, c]) data.push(...v, ...col, jaw, glow); };
  const skin = [0.62, 0.07, 0.04], dark = [0.07, 0, 0], bone = [0.36, 0.28, 0.22], ivory = [1, 0.92, 0.68];

  const ring = ([y, rx, rz], i) => { const t = i / 10 * Math.PI * 2; return [Math.cos(t) * rx, y, Math.sin(t) * rz]; };
  const loft = (rings, col) => {
    for (let k = 0; k < rings.length - 1; k++) for (let i = 0; i < 10; i++) {
      const a = ring(rings[k], i), b = ring(rings[k], i + 1), c = ring(rings[k + 1], i + 1), d = ring(rings[k + 1], i);
      tri(a, b, c, col); tri(a, c, d, col);
    }
  };
  const cone = (a, b, r0, r1, col, sides = 5) => {
    const n = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], len = Math.hypot(...n) || 1;
    const z = n.map((v) => v / len), up = Math.abs(z[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    const cross = (p, q) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
    let u = cross(z, up); const l = Math.hypot(...u); u = u.map((v) => v / l);
    const v = cross(z, u);
    const at = (p, r, i) => p.map((c, k) => c + (u[k] * Math.cos(i / sides * 6.283) + v[k] * Math.sin(i / sides * 6.283)) * r);
    for (let i = 0; i < sides; i++) { tri(at(a, r0, i), at(a, r0, i + 1), at(b, r1, i + 1), col); tri(at(a, r0, i), at(b, r1, i + 1), at(b, r1, i), col); }
  };
  const disc = (x, y, z, rx, ry, tilt, col, glow) => {
    const at = (i) => { const t = i / 8 * 6.283, px = Math.cos(t) * rx, py = Math.sin(t) * ry; return [x + px * Math.cos(tilt) - py * Math.sin(tilt), y + px * Math.sin(tilt) + py * Math.cos(tilt), z]; };
    for (let i = 0; i < 8; i++) tri([x, y, z], at(i), at(i + 1), col, glow);
  };

  loft([[1.08, 0.05, 0.05], [0.85, 0.66, 0.6], [0.42, 0.95, 0.8], [0.02, 0.9, 0.78], [-0.24, 0.72, 0.74]], skin);
  for (let i = 0; i < 10; i++) tri([0, -0.2, 0], ring([-0.24, 0.72, 0.74], i), ring([-0.24, 0.72, 0.74], i + 1), dark); // нёбо
  disc(0, -0.55, -0.1, 0.68, 0.5, 0, [0.03, 0, 0], 1); // глотка
  for (const s of [-1, 1]) {
    disc(s * 0.4, 0.2, 0.84, 0.3, 0.2, s * 0.4, [0, 0, 0], 1);
    disc(s * 0.38, 0.19, 0.87, 0.15, 0.11, s * 0.4, [1, 0.35, 0], 1);
    disc(s * 0.38, 0.19, 0.88, 0.08, 0.075, 0, [1, 0.9, 0.3], 1);
    disc(s * 0.38, 0.19, 0.89, 0.018, 0.1, 0, [0, 0, 0], 1);
    cone([s * 0.06, 0.27, 0.93], [s * 0.82, 0.58, 0.66], 0.11, 0.05, [0.2, 0.01, 0]); // бровь
    disc(s * 0.08, -0.04, 0.8, 0.025, 0.09, s * 0.5, [0, 0, 0], 1);
    const horn = [[0.55, 0.7, 0.2], [1.2, 0.95, 0.05], [1.5, 1.45, 0.15], [1.35, 1.9, 0.5], [0.95, 2.1, 0.85]].map(([x, y, z]) => [s * x, y, z]);
    for (let i = 0; i < 4; i++) cone(horn[i], horn[i + 1], 0.27 - i * 0.065, 0.27 - (i + 1) * 0.065, i % 2 ? [0.18, 0.13, 0.1] : bone);
  }
  const arc = (x) => 0.74 * Math.sqrt(1 - (x / 0.8) ** 2);
  for (let i = -5; i <= 5; i++) cone([i * 0.115, -0.23, arc(i * 0.115)], [i * 0.11, -0.4 - (i % 2 ? 0.08 : 0.24), arc(i * 0.115) + 0.04], 0.055, 0, ivory, 4);
  jaw = 1;
  loft([[-0.56, 0.74, 0.7], [-0.86, 0.6, 0.66], [-1.16, 0.12, 0.6]], skin);
  for (let i = -5; i <= 5; i++) { const x = i * 0.105; cone([x, -0.57, arc(x) * 0.94], [x, -0.33 - (i % 2 ? 0.02 : 0.12), arc(x) * 0.94], 0.05, 0, ivory, 4); }
  return new Float32Array(data);
}

let head;
export function getDemonHead() {
  if (head !== undefined) return head;
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2', { antialias: false, preserveDrawingBuffer: true });
  if (!gl) return (head = null);
  const prog = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]]) {
    const sh = gl.createShader(type); gl.shaderSource(sh, src); gl.compileShader(sh); gl.attachShader(prog, sh);
  }
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { console.warn(gl.getProgramInfoLog(prog)); return (head = null); }
  const data = buildHead();
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  let offset = 0;
  for (const [name, n] of [['aPos', 3], ['aCol', 3], ['aFlag', 2]]) {
    const loc = gl.getAttribLocation(prog, name);
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, n, gl.FLOAT, false, 32, offset);
    offset += n * 4;
  }
  gl.useProgram(prog);
  gl.enable(gl.DEPTH_TEST);
  const u = (name) => gl.getUniformLocation(prog, name);
  return (head = {
    // dist: расстояние до камеры, jaw: раскрытие пасти; возвращает canvas с кадром
    render(aspect, { dist = 3, jaw = 0.5, yaw = 0, pitch = 0, roll = 0, x = 0, y = 0 }) {
      canvas.height = 180;
      canvas.width = Math.round(180 * aspect);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.uniform1f(u('uAspect'), aspect);
      gl.uniform1f(u('uDist'), dist * Math.max(1, 0.95 / aspect)); // на узком экране чуть дальше
      gl.uniform1f(u('uJaw'), jaw);
      gl.uniform3f(u('uRot'), yaw, pitch, roll);
      gl.uniform2f(u('uShift'), x, y);
      gl.drawArrays(gl.TRIANGLES, 0, data.length / 8);
      return canvas;
    },
  });
}
