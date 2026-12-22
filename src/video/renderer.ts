import type { Camera } from './cameras'
import type { Reaction } from './reactor'
import * as S from './shaders'

export const LOOKS = [
  { name: 'Digital', variants: ['Broken blocks', 'Pixel sort', 'Low bitrate'] },
  { name: 'Analog', variants: ['VHS', 'CRT'] },
  { name: 'Data', variants: ['Letters', 'Heat', 'Scan lines'] },
  { name: 'Mono', variants: ['Hard contrast', 'Dots', 'Outlines'] },
] as const

export interface View {
  look: number
  variant: number
  tunnel: boolean
  safe: boolean
  blackout: boolean
  /** 0..1 */
  intensity: number
  accent: [number, number, number]
}

interface Target { tex: WebGLTexture; fbo: WebGLFramebuffer; w: number; h: number }
interface Pair { now: Target; before: Target }
interface Program { program: WebGLProgram; at: Map<string, WebGLUniformLocation | null> }
interface CameraTexture { tex: WebGLTexture; time: number; w: number; h: number }

const GLYPHS = ' .,:;-+=*!?/%7J3X&8DJ#@'

export class Renderer {
  readonly canvas = document.createElement('canvas')
  private gl: WebGL2RenderingContext
  private programs: Record<string, Program> = {}
  private cameras = new Map<Camera, CameraTexture>()
  private glyphs!: WebGLTexture
  private source!: Target
  private small!: Pair
  private flow!: Pair
  private mosh!: Pair
  private look!: Target
  private destroyed!: Pair
  private graded!: Target
  private limit!: Pair
  private shown!: Pair
  private fresh = true
  private old: Camera | null = null
  private cut = 0
  private time = 0
  private blackout = 0
  private ready = false

  constructor(private width: number, private height: number) {
    const gl = this.canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance' })
    if (!gl) throw new Error('This browser cannot draw the visuals. Use an up-to-date Chrome or Edge.')
    this.gl = gl
    this.canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.ready = false })
    this.canvas.addEventListener('webglcontextrestored', () => this.setup())
    this.setup()
  }

  resize(width: number, height: number) {
    if (width === this.width && height === this.height) return
    this.width = width
    this.height = height
    if (this.ready) { this.freeTargets(); this.makeTargets() }
  }

  /** Call when the camera changes, to tear from the old picture to the new. */
  switchFrom(old: Camera | undefined) {
    this.old = old ?? null
    this.cut = old ? 1 : 0
  }

  forget(camera: Camera) {
    const t = this.cameras.get(camera)
    if (t) this.gl.deleteTexture(t.tex)
    this.cameras.delete(camera)
    if (this.old === camera) this.old = null
  }

  draw(camera: Camera | undefined, r: Reaction, v: View, dt: number) {
    if (!this.ready) return
    const { gl } = this
    this.time += dt
    this.cut = Math.max(0, this.cut - dt / 0.3)
    this.blackout += ((v.blackout ? 1 : 0) - this.blackout) * (1 - Math.exp(-dt / 0.05))
    // The base look always moves a little; intensity decides how far it goes.
    const amount = v.intensity * 1.6
    const common = { r, v, amount }

    const cam = camera && this.upload(camera)
    let moved = false
    if (cam && camera && !r.frozen) {
      const old = (this.old && this.cut > 0 && this.cameras.get(this.old)) || cam
      this.pass('source', this.source, common, { uCam: cam.tex, uOld: old.tex }, {
        uCamFit: this.fit(cam, camera.flip), uOldFit: this.fit(old, (this.old ?? camera).flip),
        uCamGain: camera.gain, uOldGain: (this.old ?? camera).gain, uCut: this.cut,
      })
      moved = cam.time !== this.lastFlowTime
      this.lastFlowTime = cam.time
    }
    if (moved) {
      swap(this.small)
      this.pass('shrink', this.small.now, common, { uTex: this.source.tex })
    }
    swap(this.flow)
    this.pass('flow', this.flow.now, common,
      { uNow: this.small.now.tex, uBefore: this.small.before.tex, uLast: this.flow.before.tex },
      { uFresh: moved && !this.fresh && this.cut === 0 ? 1 : 0 })

    const moshy = [0.96, 0.55, 0.4, 0.35][v.look]
    swap(this.mosh)
    this.pass('mosh', this.mosh.now, common,
      { uSrc: this.source.tex, uPrev: this.mosh.before.tex, uFlow: this.flow.now.tex },
      { uMosh: this.fresh ? 0 : moshy * Math.min(1, r.chaos * 1.15) })

    this.pass(['digital', 'analog', 'data', 'mono'][v.look], this.look, common,
      { uTex: this.mosh.now.tex, uGlyphs: this.glyphs }, { uGlyphCount: GLYPHS.length })

    swap(this.destroyed)
    this.pass('destroy', this.destroyed.now, common,
      { uTex: this.look.tex, uPrev: this.destroyed.before.tex },
      { uTunnel: v.tunnel && !this.fresh ? 0.55 + 0.4 * r.chaos : 0, uMono: v.look === 3 ? 1 : 0 })
    this.pass('grade', this.graded, common, { uTex: this.destroyed.now.tex }, { uDim: this.blackout })

    swap(this.limit)
    this.pass('limit', this.limit.now, common, { uTex: this.graded.tex, uState: this.limit.before.tex },
      { uDt: dt, uSafe: v.safe ? 1 : 0, uFresh: this.fresh ? 1 : 0 })
    swap(this.shown)
    this.pass('output', this.shown.now, common,
      { uTex: this.graded.tex, uPrev: this.shown.before.tex, uState: this.limit.now.tex })
    this.pass('copy', null, common, { uTex: this.shown.now.tex })
    this.fresh = false
    gl.flush()
  }

  private lastFlowTime = -1

  private fit(t: CameraTexture, flip: boolean): [number, number] {
    const want = this.width / this.height
    const have = t.w / t.h || want
    const x = have > want ? want / have : 1
    return [flip ? -x : x, have > want ? 1 : have / want]
  }

  private upload(camera: Camera): CameraTexture | undefined {
    const { gl } = this
    const { video } = camera
    let t = this.cameras.get(camera)
    if (video.readyState < 2 || !video.videoWidth) return t
    if (!t) {
      t = { tex: this.texture(gl.LINEAR), time: -1, w: 0, h: 0 }
      this.cameras.set(camera, t)
    }
    if (t.time !== video.currentTime) {
      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_2D, t.tex)
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, video)
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false)
      t.time = video.currentTime
      t.w = video.videoWidth
      t.h = video.videoHeight
    }
    return t
  }

  private pass(
    name: string, to: Target | null, c: { r: Reaction; v: View; amount: number },
    textures: Record<string, WebGLTexture>, values: Record<string, number | [number, number]> = {},
  ) {
    const { gl } = this
    const p = this.programs[name]
    const w = to?.w ?? this.width
    const h = to?.h ?? this.height
    gl.bindFramebuffer(gl.FRAMEBUFFER, to?.fbo ?? null)
    gl.viewport(0, 0, w, h)
    gl.useProgram(p.program)
    const at = (n: string) => {
      if (!p.at.has(n)) p.at.set(n, gl.getUniformLocation(p.program, n))
      return p.at.get(n)!
    }
    const { r, v, amount } = c
    gl.uniform2f(at('uRes'), w, h)
    gl.uniform1f(at('uTime'), this.time)
    gl.uniform1f(at('uAmount'), amount)
    gl.uniform1i(at('uVariant'), v.variant)
    gl.uniform3fv(at('uAccent'), v.accent)
    const music: [string, number][] = [
      ['uKick', r.kick], ['uSnare', r.snare], ['uHat', r.hat], ['uBass', r.bass], ['uMid', r.mid], ['uHigh', r.high],
      ['uTension', r.tension], ['uChaos', r.chaos], ['uBlast', r.blast], ['uFlash', r.flash],
      ['uKickSeed', r.kickSeed], ['uSnareSeed', r.snareSeed], ['uHatSeed', r.hatSeed],
    ]
    for (const [n, x] of music) gl.uniform1f(at(n), x)
    for (const [n, x] of Object.entries(values)) {
      if (typeof x === 'number') gl.uniform1f(at(n), x)
      else gl.uniform2f(at(n), x[0], x[1])
    }
    Object.entries(textures).forEach(([n, tex], i) => {
      gl.activeTexture(gl.TEXTURE0 + i)
      gl.bindTexture(gl.TEXTURE_2D, tex)
      gl.uniform1i(at(n), i)
    })
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }

  private setup() {
    const { gl } = this
    if (!gl.getExtension('EXT_color_buffer_float')) {
      throw new Error('The graphics chip in this computer is too old for the visuals.')
    }
    gl.bindVertexArray(gl.createVertexArray())
    this.programs = {}
    this.cameras.clear()
    const all = {
      source: S.SOURCE, shrink: S.SHRINK, flow: S.FLOW, mosh: S.MOSH,
      digital: S.DIGITAL, analog: S.ANALOG, data: S.DATA, mono: S.MONO,
      destroy: S.DESTROY, grade: S.GRADE, limit: S.LIMIT, output: S.OUTPUT, copy: S.COPY,
    }
    for (const [name, frag] of Object.entries(all)) this.programs[name] = this.compile(name, frag)
    this.glyphs = this.drawGlyphs()
    this.makeTargets()
    this.ready = true
  }

  private compile(name: string, frag: string): Program {
    const { gl } = this
    const program = gl.createProgram()!
    for (const [type, code] of [[gl.VERTEX_SHADER, S.VERT], [gl.FRAGMENT_SHADER, frag]] as const) {
      const shader = gl.createShader(type)!
      gl.shaderSource(shader, code)
      gl.compileShader(shader)
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) {
        throw new Error(`Shader "${name}": ${gl.getShaderInfoLog(shader)}`)
      }
      gl.attachShader(program, shader)
      gl.deleteShader(shader)
    }
    gl.linkProgram(program)
    return { program, at: new Map() }
  }

  private makeTargets() {
    const { gl, width: w, height: h } = this
    this.canvas.width = w
    this.canvas.height = h
    const full = () => this.target(w, h, gl.RGBA8, gl.LINEAR)
    const pair = (make: () => Target): Pair => ({ now: make(), before: make() })
    this.source = full()
    this.small = pair(() => this.target(160, 90, gl.RGBA8, gl.LINEAR))
    this.flow = pair(() => this.target(160, 90, gl.RGBA16F, gl.LINEAR))
    this.mosh = pair(full)
    this.look = full()
    this.destroyed = pair(full)
    this.graded = full()
    this.limit = pair(() => this.target(8, 5, gl.RGBA16F, gl.LINEAR))
    this.shown = pair(() => this.target(w, h, gl.RGBA16F, gl.LINEAR))
    this.fresh = true
    this.lastFlowTime = -1
  }

  private freeTargets() {
    const both = (p: Pair) => [p.now, p.before]
    for (const t of [this.source, this.look, this.graded, ...[this.small, this.flow, this.mosh, this.destroyed, this.limit, this.shown].flatMap(both)]) {
      this.gl.deleteTexture(t.tex)
      this.gl.deleteFramebuffer(t.fbo)
    }
  }

  private target(w: number, h: number, format: number, filter: number): Target {
    const { gl } = this
    const tex = this.texture(filter)
    gl.texStorage2D(gl.TEXTURE_2D, 1, format, w, h)
    const fbo = gl.createFramebuffer()!
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0)
    gl.clearColor(0, 0, 0, 1)
    gl.clear(gl.COLOR_BUFFER_BIT)
    return { tex, fbo, w, h }
  }

  private texture(filter: number): WebGLTexture {
    const { gl } = this
    const tex = gl.createTexture()!
    gl.bindTexture(gl.TEXTURE_2D, tex)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    return tex
  }

  private drawGlyphs(): WebGLTexture {
    const { gl } = this
    const c = document.createElement('canvas')
    const [cw, ch] = [36, 60]
    c.width = cw * GLYPHS.length
    c.height = ch
    const g = c.getContext('2d')!
    g.fillStyle = '#000'
    g.fillRect(0, 0, c.width, ch)
    g.fillStyle = '#fff'
    g.font = `bold ${ch * 0.88}px ui-monospace, Menlo, Consolas, monospace`
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    ;[...GLYPHS].forEach((x, i) => g.fillText(x, (i + 0.5) * cw, ch * 0.52, cw * 0.96))
    const tex = this.texture(gl.LINEAR)
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, c)
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false)
    return tex
  }
}

function swap(p: Pair) {
  const t = p.now
  p.now = p.before
  p.before = t
}
