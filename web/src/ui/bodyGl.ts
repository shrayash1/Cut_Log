/** Draws the body as a glowing, see-through figure: bright at the edges, softly lit where it faces you. */
const VS = `attribute vec3 p, n; uniform vec4 turn; uniform vec3 fit; varying vec3 vn; varying float vy;
vec3 spin(vec3 v) { return vec3(v.x * turn.y + v.z * turn.x, v.y, v.z * turn.y - v.x * turn.x); }
void main() { vec3 q = spin(p); vn = spin(n); vy = p.y; gl_Position = vec4(q.x * fit.x, (q.y - fit.z) * fit.y, -q.z * 0.05, 1.0); }`
// Phones round more coarsely than desktops: a length just over 1 made pow() of a negative number, which paints black patches
const FS = `#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform vec3 tint; varying vec3 vn; varying float vy;
void main() { vec3 n = normalize(vn); float facing = min(abs(n.z), 1.0), rim = pow(1.0 - facing, 2.2);
  float key = pow(max(dot(n, normalize(vec3(-0.5, 0.55, 0.65))), 0.0), 3.0), under = pow(max(dot(n, normalize(vec3(0.7, -0.1, 0.5))), 0.0), 6.0);
  vec3 c = tint * (0.05 + 0.1 * facing * facing + 1.15 * rim + 0.55 * key + 0.3 * under) + vec3(0.7, 0.95, 1.0) * (pow(rim, 3.0) * 0.55 + pow(key, 4.0) * 0.18);
  gl_FragColor = vec4(c, 1.0); }`

export function painter(tris: Uint16Array, tint: number[]) {
  const canvas = document.createElement('canvas'), gl = canvas.getContext('webgl'); if (!gl) return null
  const prog = gl.createProgram()!
  for (const [type, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]] as const) { const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(prog, s) }
  gl.linkProgram(prog); gl.useProgram(prog)
  const attr = (name: string) => { const buf = gl.createBuffer(), at = gl.getAttribLocation(prog, name); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, 3, gl.FLOAT, false, 0, 0); return (data: Float32Array) => { gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW) } }
  const position = attr('p'), normal = attr('n')
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, tris, gl.STATIC_DRAW)
  const u = (name: string) => gl.getUniformLocation(prog, name), turn = u('turn'), fit = u('fit')
  gl.uniform3f(u('tint'), tint[0]!, tint[1]!, tint[2]!); gl.enable(gl.DEPTH_TEST)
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
