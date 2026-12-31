import { muscleMap, SPAN } from './muscles'
/** Draws the body as faceless dark blue glass: lit edges, and the muscle groups glowing from inside. */
const VS = `attribute vec3 p, n, r; uniform vec4 turn; uniform vec3 fit; varying vec3 vn, vr; varying float vz;
vec3 spin(vec3 v) { return vec3(v.x * turn.y + v.z * turn.x, v.y, v.z * turn.y - v.x * turn.x); }
// no face: the head is lit as one plain egg, so eyes, nose and mouth leave no shading
void main() { vec3 egg = (r - vec3(0.0, 8.0, 0.55)) / vec3(0.74, 1.0, 1.1);
  vec3 q = spin(p); vn = spin(normalize(mix(normalize(n), normalize(egg), smoothstep(7.0, 7.45, r.y)))); vr = r; vz = normalize(n).z; gl_Position = vec4(q.x * fit.x, (q.y - fit.z) * fit.y, -q.z * 0.05, 1.0); }`
// Phones round more coarsely than desktops, hence high precision and nothing negative going into pow().
const FS = `#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform float tone; uniform sampler2D map; varying vec3 vn, vr; varying float vz;
void main() { vec3 n = normalize(vn); float facing = min(abs(n.z), 1.0), rim = pow(1.0 - facing, 2.0);
  float key = max(dot(n, normalize(vec3(-0.45, 0.6, 0.65))), 0.0);
  // the front picture where the surface faces forwards on the body, the back one where it faces away
  vec2 uv = vec2(abs(vr.x) / ${SPAN.x.toFixed(1)} * 0.5, (vr.y - ${SPAN.low.toFixed(1)}) / ${(SPAN.high - SPAN.low).toFixed(1)});
  vec2 m = mix(texture2D(map, uv + vec2(0.5, 0.0)).rg, texture2D(map, uv).rg, smoothstep(-0.2, 0.2, vz)) * tone;
  vec3 c = vec3(0.012, 0.055, 0.095) + vec3(0.03, 0.15, 0.22) * key * key
    + vec3(0.04, 0.36, 0.44) * m.x * (0.45 + 0.55 * key) + vec3(0.12, 0.42, 0.5) * m.y * 0.35
    + vec3(0.16, 0.62, 0.78) * rim + vec3(0.6, 0.95, 1.0) * pow(rim, 4.0) * 0.5;
  gl_FragColor = vec4(c, 1.0); }`

/** `rest` is where each vertex sits on the unmorphed male body; `tone` is how strongly the muscles show. */
export function painter(tris: Uint16Array, rest: Float32Array, tone: number) {
  const canvas = document.createElement('canvas'), gl = canvas.getContext('webgl'); if (!gl) return null
  const prog = gl.createProgram()!
  for (const [type, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]] as const) { const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(prog, s) }
  gl.linkProgram(prog); gl.useProgram(prog)
  const attr = (name: string) => { const buf = gl.createBuffer(), at = gl.getAttribLocation(prog, name); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, 3, gl.FLOAT, false, 0, 0); return (data: Float32Array) => { gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW) } }
  const position = attr('p'), normal = attr('n'); attr('r')(rest)
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, tris, gl.STATIC_DRAW)
  const u = (name: string) => gl.getUniformLocation(prog, name), turn = u('turn'), fit = u('fit')
  gl.uniform1f(u('tone'), tone)
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, muscleMap()); gl.generateMipmap(gl.TEXTURE_2D); gl.enable(gl.DEPTH_TEST)
  return {
    canvas,
    set(pos: Float32Array, nor: Float32Array) { position(pos); normal(nor) },
    /** `k` is screen pixels per model unit, `mid` the model height that sits in the middle. */
    draw(w: number, h: number, angle: number, k: number, mid: number) {
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h }
      gl.viewport(0, 0, w, h); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
      gl.uniform4f(turn, Math.sin(angle), Math.cos(angle), 0, 0); gl.uniform3f(fit, (2 * k) / w, (2 * k) / h, mid)
      gl.drawElements(gl.TRIANGLES, tris.length, gl.UNSIGNED_SHORT, 0)
    },
    close() { gl.getExtension('WEBGL_lose_context')?.loseContext() },
  }
}
