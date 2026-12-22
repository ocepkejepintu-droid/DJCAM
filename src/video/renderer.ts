import type { Picture } from './clips'
import { LOOP_CODE } from './loops'
import type { Reaction } from './reactor'
import type { Mask } from './person'
import { HISTORY, SCENES } from './scenes'
import * as S from './shaders'

export const LOOKS = [
  { name: 'Digital', variants: ['Broken blocks', 'Pixel sort', 'Low bitrate'] },
  { name: 'Analog', variants: ['VHS', 'CRT'] },
  { name: 'Data', variants: ['Letters', 'Heat', 'Scan lines'] },
  { name: 'Mono', variants: ['Hard contrast', 'Dots', 'Outlines'] },
] as const

/** What stands behind a cut-out: a camera, a video, or a built-in loop. */
export type Backdrop = Picture | { loop: number } | null

export interface View {
  /** The built-in loop that is on air, if one is. */
  loop: number | null
  /** A clip has no face to aim at, so scenes aim at the middle. */
  clip: boolean
  /** Which way the picture breaks on hard hits. */
  wreck: number
  scene: number
  /** Picks one of a scene's arrangements. */
  pick: number
  /** Which way the kick throws the picture. */
  move: number
  /** Kicks since the scene started. */
  beat: number
  look: number
  variant: number
  tunnel: boolean
  safe: boolean
  blackout: boolean
  /** 0..1 */
  intensity: number
  accent: Color
  second: Color
}

export type Color = [number, number, number]

interface Target { tex: WebGLTexture; fbo: WebGLFramebuffer; w: number; h: number }
interface Pair { now: Target; before: Target }
interface Program { program: WebGLProgram; at: Map<string, WebGLUniformLocation | null> }
interface CameraTexture { tex: WebGLTexture; next: WebGLTexture; time: number; held: number; w: number; h: number }

const FULL = { time: 0, held: 0 }
const INTEGERS = new Set(['uLoop'])
const GLYPHS = ' .,:;-+=*!?/%7J3X&8DJ#@'

export class Renderer {
  readonly canvas = document.createElement('canvas')
  private gl: WebGL2RenderingContext
  private programs: Record<string, Program> = {}
  private cameras = new Map<Picture, CameraTexture>()
  private glyphs!: WebGLTexture
  private live!: Target
  private backdrop!: Target
  private sinceLoop = 1
  private history!: { tex: WebGLTexture; fbos: WebGLFramebuffer[]; w: number; h: number }
  private head = 0
  private filled = 0
  private maskTex!: WebGLTexture
  private empty!: WebGLTexture
  private face = { x: 0.5, y: 0.6 }
  private pile!: Pair
  private stamped = 0
  private wipe = true
  private travel = 0
  private source!: Pair
  private small!: Pair
  private flow!: Pair
  private mosh!: Pair
  private look!: Target
  private destroyed!: Pair
  private graded!: Target
  private limit!: Pair
  private shown!: Pair
  private fresh = true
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

  /** Call when the camera or scene changes, to tear from the old picture. */
  startCut(newScene = false) {
    if (this.ready) swap(this.source)
    this.cut = 1
    if (newScene) this.wipe = true
  }

  /** Reads the camera's newest frame into the background. False if there is none. */
  hold(camera: Picture): boolean {
    if (!this.ready) return false
    const { gl } = this
    const { video } = camera
    if (video.readyState < 2 || !video.videoWidth) return false
    let t = this.cameras.get(camera)
    if (!t) {
      t = { tex: this.texture(gl.LINEAR), next: this.texture(gl.LINEAR), time: -1, held: -1, w: 0, h: 0 }
      this.cameras.set(camera, t)
    }
    if (t.held === video.currentTime) return false
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, t.next)
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, video)
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false)
    t.held = video.currentTime
    t.w = video.videoWidth
    t.h = video.videoHeight
    return true
  }

  /** Shows the held frame, with the outline that was found in that same frame. */
  take(camera: Picture, mask: Mask | null, isMain: boolean) {
    const t = this.cameras.get(camera)
    if (!this.ready || !t || t.time === t.held) return
    ;[t.tex, t.next] = [t.next, t.tex]
    t.time = t.held
    if (!isMain) return
    const { gl } = this
    const fit = this.fit(t, camera.flip)
    if (mask) {
      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_2D, this.maskTex)
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, mask.width, mask.height, 0, gl.RED, gl.UNSIGNED_BYTE, mask.data)
      if (mask.person.area > 0.02) {
        const x = (mask.person.faceX - 0.5) / fit[0] + 0.5
        const y = (0.5 - mask.person.faceY) / fit[1] + 0.5
        this.face.x += (x - this.face.x) * 0.25
        this.face.y += (y - this.face.y) * 0.25
      }
    }
    this.nextFrame((to) => this.pass('ingest', to, null, { uCam: t.tex, uMask: this.maskTex },
      { uCamFit: fit, uCamGain: camera.gain, uHasMask: mask ? 1 : 0 }))
  }

  /** Draws the newest frame, then keeps a smaller copy of it for the past. */
  private nextFrame(drawTo: (t: Target) => void) {
    this.head = (this.head + 1) % HISTORY
    this.filled = Math.min(HISTORY, this.filled + 1)
    const { w, h, fbos } = this.history
    drawTo(this.live)
    const { gl } = this
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.live.fbo)
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, fbos[this.head])
    gl.blitFramebuffer(0, 0, this.live.w, this.live.h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.LINEAR)
    this.moved = true
  }

  private moved = false

  forget(camera: Picture) {
    const t = this.cameras.get(camera)
    if (t) { this.gl.deleteTexture(t.tex); this.gl.deleteTexture(t.next) }
    this.cameras.delete(camera)
  }

  draw(behind: Backdrop, r: Reaction, v: View, dt: number) {
    if (!this.ready) return
    const { gl } = this
    this.time += dt
    this.cut = Math.max(0, this.cut - dt / 0.3)
    this.blackout += ((v.blackout ? 1 : 0) - this.blackout) * (1 - Math.exp(-dt / 0.05))
    // The base look always moves a little; intensity decides how far it goes.
    const amount = v.intensity * 1.6
    const common = { r, v, amount }

    this.travel += dt * (0.25 + 1.1 * r.bass + 1.8 * r.kick * amount)
    const loopInfo = { uTravel: this.travel }
    if (v.loop !== null && (this.sinceLoop += dt) >= 1 / 31) {
      this.sinceLoop = 0
      this.nextFrame((to) => this.pass('loop', to, common, {}, { ...loopInfo, uLoop: v.loop! }))
    }
    const crowd = behind && 'video' in behind ? behind : null
    let crowdTex: Omit<CameraTexture, 'next'> | null | undefined = crowd && this.cameras.get(crowd)
    if (behind && 'loop' in behind) {
      this.pass('loop', this.backdrop, common, {}, { ...loopInfo, uLoop: behind.loop })
      crowdTex = { ...FULL, tex: this.backdrop.tex, w: this.width, h: this.height }
    }
    const world = {
      uHead: this.head, uFilled: this.filled, uAgo: r.ago, uPick: v.pick, uTravel: this.travel,
      uHasCrowd: crowdTex && crowdTex.time >= 0 ? 1 : 0, uCrowdGain: crowd?.gain ?? 1,
      uCrowdFit: crowdTex ? this.fit(crowdTex, crowd?.flip ?? false) : [1, 1] as [number, number],
      uFace: (v.clip ? [0.5, 0.5] : [this.face.x, this.face.y]) as [number, number],
    }
    const views = { uLive: this.live.tex, uPast: this.history.tex, uCrowd: crowdTex?.tex ?? this.empty }

    if (SCENES[v.scene].name === 'Stickers') {
      const stamp = r.snareSeed !== this.stamped && r.snare > 0.3 && this.filled > 2
      if (stamp || this.wipe) {
        swap(this.pile)
        this.pass('stickers', this.pile.now, common, { ...views, uPile: this.pile.before.tex },
          { ...world, uStamp: stamp ? r.snareSeed : 0, uWipe: this.wipe ? 1 : 0 })
        this.stamped = r.snareSeed
        this.wipe = false
      }
    }
    this.pass(`scene${v.scene}`, this.source.now, common,
      { ...views, uStickers: this.pile.now.tex, uOld: this.source.before.tex }, { ...world, uCut: this.cut })
    swap(this.small)
    this.pass('shrink', this.small.now, common, { uTex: this.source.now.tex })
    const moved = this.moved
    this.moved = false
    swap(this.flow)
    this.pass('flow', this.flow.now, common,
      { uNow: this.small.now.tex, uBefore: this.small.before.tex, uLast: this.flow.before.tex },
      { uFresh: (moved || r.kick > 0.2) && !this.fresh && this.cut === 0 ? 1 : 0 })

    const moshy = [0.92, 0.35, 0.2, 0.15][v.look]
    swap(this.mosh)
    this.pass('mosh', this.mosh.now, common,
      { uSrc: this.source.now.tex, uPrev: this.mosh.before.tex, uFlow: this.flow.now.tex },
      { uMosh: this.fresh ? 0 : moshy * Math.min(1, r.chaos * 1.15) })

    this.pass(['digital', 'analog', 'data', 'mono'][v.look], this.look, common,
      { uTex: this.mosh.now.tex, uGlyphs: this.glyphs }, { uGlyphCount: GLYPHS.length })

    swap(this.destroyed)
    this.pass('destroy', this.destroyed.now, common,
      { uTex: this.look.tex, uPrev: this.destroyed.before.tex, uScene: this.source.now.tex },
      { uTunnel: v.tunnel && !this.fresh ? (v.scene === 0 ? 0.9 : 0.4) : 0, uMono: v.look === 3 ? 1 : 0, uSharp: this.cut > 0 ? 0 : 1 - 0.55 * r.blast })
    this.pass('grade', this.graded, common, { uTex: this.destroyed.now.tex }, { uDim: this.blackout })

    swap(this.limit)
    this.pass('limit', this.limit.now, common, { uTex: this.graded.tex, uShown: this.shown.now.tex, uState: this.limit.before.tex },
      { uDt: dt, uSafe: v.safe ? 1 : 0, uFresh: this.fresh ? 1 : 0 })
    swap(this.shown)
    this.pass('output', this.shown.now, common,
      { uTex: this.graded.tex, uPrev: this.shown.before.tex, uState: this.limit.now.tex })
    this.pass('copy', null, common, { uTex: this.shown.now.tex })
    this.fresh = false
    gl.flush()
  }

  private fit(t: { w: number; h: number }, flip: boolean): [number, number] {
    const want = this.width / this.height
    const have = t.w / t.h || want
    const x = have > want ? want / have : 1
    return [flip ? -x : x, have > want ? 1 : have / want]
  }

  private pass(
    name: string, to: Target | null, c: { r: Reaction; v: View; amount: number } | null,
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
    gl.uniform2f(at('uRes'), w, h)
    gl.uniform1f(at('uTime'), this.time)
    if (c) this.setMusic(at, c)
    for (const [n, x] of Object.entries(values)) {
      if (INTEGERS.has(n)) gl.uniform1i(at(n), x as number)
      else if (typeof x === 'number') gl.uniform1f(at(n), x)
      else gl.uniform2f(at(n), x[0], x[1])
    }
    Object.entries(textures).forEach(([n, tex], i) => {
      gl.activeTexture(gl.TEXTURE0 + i)
      gl.bindTexture(n === 'uPast' ? gl.TEXTURE_2D_ARRAY : gl.TEXTURE_2D, tex)
      gl.uniform1i(at(n), i)
    })
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }

  private setMusic(at: (n: string) => WebGLUniformLocation, { r, v, amount }: { r: Reaction; v: View; amount: number }) {
    const { gl } = this
    gl.uniform1f(at('uAmount'), amount)
    gl.uniform1i(at('uVariant'), v.variant)
    gl.uniform3fv(at('uAccent'), v.accent)
    gl.uniform3fv(at('uSecond'), v.second)
    gl.uniform1i(at('uMove'), v.move)
    gl.uniform1i(at('uBeat'), v.beat)
    gl.uniform1i(at('uWreck'), v.wreck)
    const music: [string, number][] = [
      ['uKick', r.kick], ['uSnare', r.snare], ['uHat', r.hat], ['uBass', r.bass], ['uMid', r.mid], ['uHigh', r.high],
      ['uTension', r.tension], ['uChaos', r.chaos], ['uBlast', r.blast], ['uFlash', r.flash],
      ['uKickSeed', r.kickSeed], ['uSnareSeed', r.snareSeed], ['uHatSeed', r.hatSeed],
    ]
    for (const [n, x] of music) gl.uniform1f(at(n), x)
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
      ingest: S.INGEST, loop: S.HEAD + LOOP_CODE, stickers: S.STICKERS, shrink: S.SHRINK, flow: S.FLOW, mosh: S.MOSH,
      digital: S.DIGITAL, analog: S.ANALOG, data: S.DATA, mono: S.MONO,
      destroy: S.DESTROY, grade: S.GRADE, limit: S.LIMIT, output: S.OUTPUT, copy: S.COPY,
    }
    for (const [name, frag] of Object.entries(all)) this.programs[name] = this.compile(name, frag)
    SCENES.forEach((s, i) => { this.programs[`scene${i}`] = this.compile(s.name, S.sceneShader(s.code)) })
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
    this.live = full()
    this.backdrop = full()
    this.source = pair(full)
    this.pile = pair(full)
    this.maskTex = this.texture(gl.LINEAR)
    this.empty = this.texture(gl.LINEAR)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]))
    this.history = this.makeHistory(Math.round((Math.min(360, h) * w) / h / 2) * 2, Math.min(360, h))
    this.head = this.filled = 0
    this.wipe = true
    this.small = pair(() => this.target(160, 90, gl.RGBA8, gl.LINEAR))
    this.flow = pair(() => this.target(160, 90, gl.RGBA16F, gl.LINEAR))
    this.mosh = pair(full)
    this.look = full()
    this.destroyed = pair(full)
    this.graded = full()
    this.limit = pair(() => this.target(8, 5, gl.RGBA16F, gl.LINEAR))
    this.shown = pair(() => this.target(w, h, gl.RGBA16F, gl.LINEAR))
    this.fresh = true
  }

  private freeTargets() {
    const both = (p: Pair) => [p.now, p.before]
    for (const t of [this.live, this.backdrop, this.look, this.graded, ...[this.source, this.pile, this.small, this.flow, this.mosh, this.destroyed, this.limit, this.shown].flatMap(both)]) {
      this.gl.deleteTexture(t.tex)
      this.gl.deleteFramebuffer(t.fbo)
    }
    for (const t of [this.maskTex, this.empty, this.history.tex]) this.gl.deleteTexture(t)
    for (const f of this.history.fbos) this.gl.deleteFramebuffer(f)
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

  /** The last second and a half of video, one layer per camera frame. */
  private makeHistory(w: number, h: number) {
    const { gl } = this
    const tex = gl.createTexture()!
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex)
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.RGBA8, w, h, HISTORY)
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, k, v)
    const fbos = Array.from({ length: HISTORY }, (_, i) => {
      const fbo = gl.createFramebuffer()!
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo)
      gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, tex, 0, i)
      return fbo
    })
    return { tex, fbos, w, h }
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
