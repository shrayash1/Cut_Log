/** Draws the body as a solid, softly lit mannequin in shorts (and a top), with its muscles picked out. */
const VS = `attribute vec3 p, n; attribute vec2 m; uniform vec4 turn; uniform vec3 fit; varying vec3 vn; varying vec2 vm;
vec3 spin(vec3 v) { return vec3(v.x * turn.y + v.z * turn.x, v.y, v.z * turn.y - v.x * turn.x); }
void main() { vec3 q = spin(p); vn = spin(n); vm = m; gl_Position = vec4(q.x * fit.x, (q.y - fit.z) * fit.y, -q.z * 0.05, 1.0); }`
const FS = `precision mediump float; uniform vec3 tint; varying vec3 vn; varying vec2 vm;
void main() { vec3 n = normalize(vn), l = normalize(vec3(-0.45, 0.5, 0.75));
  float key = max(dot(n, l), 0.0), fill = max(dot(n, normalize(vec3(0.8, 0.1, 0.45))), 0.0), rim = pow(max(1.0 - abs(n.z), 0.0), 3.0);
  float shine = pow(max(dot(n, normalize(l + vec3(0.0, 0.0, 1.0))), 0.0), 28.0);
  vec3 base = mix(tint, vec3(0.2, 0.22, 0.26), step(0.0, vm.y));
  vec3 c = base * (0.2 + 0.55 * key + 0.16 * fill) * vm.x + vec3(0.07) * shine + tint * rim * 0.18;
  gl_FragColor = vec4(c, 1.0); }`

export function painter(tris: Uint16Array, tint: number[]) {
  const canvas = document.createElement('canvas'), gl = canvas.getContext('webgl'); if (!gl) return null
  const prog = gl.createProgram()!
  for (const [type, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]] as const) { const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(prog, s) }
  gl.linkProgram(prog); gl.useProgram(prog)
  const attr = (name: string, size = 3) => { const buf = gl.createBuffer(), at = gl.getAttribLocation(prog, name); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, size, gl.FLOAT, false, 0, 0); return (data: Float32Array) => { gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW) } }
  const position = attr('p'), normal = attr('n'), marks = attr('m', 2)
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, tris, gl.STATIC_DRAW)
  const u = (name: string) => gl.getUniformLocation(prog, name), turn = u('turn'), fit = u('fit')
  gl.uniform3f(u('tint'), tint[0]!, tint[1]!, tint[2]!); gl.enable(gl.DEPTH_TEST)
  return {
    canvas,
    set(pos: Float32Array, nor: Float32Array, mark: Float32Array) { position(pos); normal(nor); marks(mark) },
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
