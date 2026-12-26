/**
 * The second screen: a clean window that fills the projector, TV or LED wall
 * while the controls stay on the laptop.
 */

export interface OutputSettings {
  kind: 'screen' | 'led'
  /** Size of the LED wall in its own pixels. */
  width: number
  height: number
  /**
   * How the LED processor reads the signal: a piece of it pixel for pixel, or
   * all of it squeezed onto the wall.
   */
  fit: 'exact' | 'stretch'
  /** Where the wall's piece of the signal starts. */
  x: number
  y: number
  /** LED walls are far brighter than projectors. 0..1 */
  brightness: number
  /** The screen used last time. */
  screen: string
}

export const OUTPUT_DEFAULTS: OutputSettings = {
  kind: 'screen', width: 1536, height: 768, fit: 'exact', x: 0, y: 0, brightness: 1, screen: '',
}

export interface Size { w: number; h: number }
export interface Place extends Size { x: number; y: number }

/** The shape the picture must be drawn in, so nothing looks stretched on the wall. */
export function shapeOf(o: OutputSettings, signal: Size | null): Size {
  return o.kind === 'led' ? { w: o.width, h: o.height } : signal ?? { w: 1920, h: 1080 }
}

/** Where the picture goes within the signal. */
export function placeOf(o: OutputSettings, signal: Size): Place {
  if (o.kind === 'led' && o.fit === 'exact') return { x: o.x, y: o.y, w: o.width, h: o.height }
  return { x: 0, y: 0, ...signal }
}

/** How big to draw: the wall's own pixels if the computer can take it. */
export function renderSize(shape: Size, quality: number, shrink: number): Size {
  // Tiny walls are drawn larger and scaled down, which keeps edges smooth.
  const up = Math.max(1, Math.ceil(360 / Math.min(shape.w, shape.h)))
  const room = quality * shrink * Math.sqrt(16 / 9)
  const scale = Math.min(up, room / Math.sqrt(shape.w * shape.h))
  const even = (x: number) => Math.max(2, Math.round((x * scale) / 2) * 2)
  return { w: even(shape.w), h: even(shape.h) }
}

/** Common LED panels. The name on the box is rounded; the pixels are not. */
export const PANELS = [
  { name: 'P1.9', perMetre: 512 }, { name: 'P2.6', perMetre: 384 }, { name: 'P2.9', perMetre: 336 },
  { name: 'P3.9', perMetre: 256 }, { name: 'P4.8', perMetre: 208 }, { name: 'P5', perMetre: 200 },
  { name: 'P6', perMetre: 1000 / 6 }, { name: 'P8', perMetre: 125 }, { name: 'P10', perMetre: 100 },
] as const

export const wallPixels = (metres: number, perMetre: number) => Math.max(16, Math.round(metres * perMetre))

/** Says what is wrong with the setup, or nothing. */
export function problemWith(o: OutputSettings, signal: Size): string {
  const p = placeOf(o, signal)
  if (p.x + p.w <= signal.w && p.y + p.h <= signal.h) return ''
  return `Part of the wall is outside the ${signal.w} × ${signal.h} signal. Raise the resolution of that screen, change the position, or ask if the LED processor scales.`
}

/** A test picture that shows size, edges and whether circles are round. */
export function testPicture({ w, h }: Size): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const g = c.getContext('2d')!
  g.fillStyle = '#101014'
  g.fillRect(0, 0, w, h)
  const cell = 64
  for (let y = 0; y * cell < h; y++) for (let x = 0; x * cell < w; x++) {
    if ((x + y) % 2) { g.fillStyle = '#24242c'; g.fillRect(x * cell, y * cell, cell, cell) }
  }
  const short = Math.min(w, h)
  const line = Math.max(2, Math.round(short / 200))
  g.strokeStyle = '#fff'
  g.lineWidth = line
  g.beginPath()
  g.arc(w / 2, h / 2, short / 2 - line * 2, 0, 7)
  g.moveTo(0, 0); g.lineTo(w, h); g.moveTo(w, 0); g.lineTo(0, h)
  g.stroke()
  // One exact pixel at the edge: if any side is missing, the size or position is off.
  g.fillStyle = '#ff3b30'
  g.fillRect(0, 0, w, 1); g.fillRect(0, h - 1, w, 1); g.fillRect(0, 0, 1, h); g.fillRect(w - 1, 0, 1, h)
  const corner = Math.round(short / 7)
  ;[['#ff3b30', 0, 0], ['#34c759', w - corner, 0], ['#0a84ff', 0, h - corner], ['#ffffff', w - corner, h - corner]]
    .forEach(([color, x, y]) => { g.fillStyle = color as string; g.fillRect((x as number) + 1, (y as number) + 1, corner - 2, corner - 2) })
  const text = `${w} × ${h}`
  const size = Math.min(short / 5, (w * 0.7) / (text.length * 0.6))
  g.font = `600 ${size}px 'Archivo Variable', system-ui, sans-serif`
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  const wide = g.measureText(text).width + size * 0.7
  g.fillStyle = '#101014'
  g.fillRect((w - wide) / 2, h / 2 - size * 0.7, wide, size * 1.4)
  g.fillStyle = '#fff'
  g.fillText(text, w / 2, h / 2)
  return c
}

// Not in TypeScript's own list yet.
interface OneScreen { label: string; left: number; top: number; width: number; height: number; availLeft: number; availTop: number; availWidth: number; availHeight: number; devicePixelRatio: number }
interface ScreenDetails extends EventTarget { screens: OneScreen[]; currentScreen: OneScreen }
declare global { interface Window { getScreenDetails?: () => Promise<ScreenDetails> } }

export interface ScreenChoice { id: string; name: string; signal: Size }

export type OutputState = 'off' | 'waiting' | 'live' | 'window'

export class Output {
  state: OutputState = 'off'
  win: Window | null = null
  name = ''
  onChange: () => void = () => {}
  onKey: (e: KeyboardEvent) => void = () => {}
  /** Runs just before the window goes away, and just after it arrives. */
  onWindow: (doc: Document | null) => void = () => {}
  say: (text: string) => void = () => {}
  private canvas: HTMLCanvasElement | null = null
  private note: HTMLElement | null = null
  private details: ScreenDetails | null = null
  private on: OneScreen | null = null
  private wasFull = false

  /** Size of the signal in real pixels, once it is known. */
  get signal(): Size | null {
    const w = this.win
    if (!w || w.closed) return null
    // Until it fills the screen, plan for the whole screen and not for the window.
    if (this.state === 'waiting' && this.on) return pixels(this.on)
    return { w: Math.round(w.innerWidth * w.devicePixelRatio), h: Math.round(w.innerHeight * w.devicePixelRatio) }
  }

  get screens(): ScreenChoice[] {
    const d = this.details
    return d ? d.screens.filter((s) => !same(s, d.currentScreen)).map((s, i) => ({ id: idOf(s), name: s.label || `Screen ${i + 2}`, signal: pixels(s) })) : []
  }

  /** Lists the screens. The browser asks for permission the first time. */
  async look(ask: boolean): Promise<void> {
    if (!window.getScreenDetails || this.details) return
    if (!ask) {
      const p = await navigator.permissions.query({ name: 'window-management' as PermissionName }).catch(() => null)
      if (p?.state !== 'granted') return
    }
    this.details = await window.getScreenDetails().catch(() => null)
    this.details?.addEventListener('screenschange', () => {
      // Without this, an unplugged LED drops its fullscreen window onto the laptop.
      if (this.on && !this.details!.screens.some((s) => same(s, this.on!))) {
        this.close()
        this.say('The second screen was unplugged. Plug it back in, then send the picture again.')
      }
      this.onChange()
    })
    this.onChange()
  }

  async open(wanted: string) {
    if ((screen as Screen & { isExtended?: boolean }).isExtended === false) {
      this.say('No second screen found. Plug it in and choose Extend, not Duplicate: Windows key + P on Windows, Displays in System Settings on a Mac.')
      return
    }
    await this.look(true)
    const d = this.details
    const others = d?.screens.filter((s) => !same(s, d.currentScreen)) ?? []
    const to = others.find((s) => idOf(s) === wanted) ?? others[0] ?? null
    if (d && !to) return this.say('No second screen found. Plug it in, then try again.')
    this.on = to
    this.name = to?.label || 'Second screen'
    this.show(to ? `popup,left=${to.availLeft},top=${to.availTop},width=${to.availWidth},height=${to.availHeight}` : 'popup,width=960,height=540', 'waiting')
    if (!to && this.win) this.say('Drag the new window to the second screen, then press Enter in it.')
  }

  /** A plain window, for OBS or for browsers that cannot find the screen. */
  openWindow() {
    this.on = null
    this.name = 'Window'
    this.show('popup,width=960,height=540', 'window')
  }

  /** Browsers only fill a screen on a click or key, so this must follow one. */
  fill() {
    const w = this.win
    if (!w || w.closed || w.document.fullscreenElement) return
    try {
      w.postMessage('fill', { targetOrigin: location.origin, delegate: 'fullscreen' } as WindowPostMessageOptions)
    } catch { /* the click was already used up; the next one will do it */ }
  }

  close() {
    const w = this.win
    if (!w) return
    this.onWindow(null)
    this.win = this.canvas = this.note = this.on = null
    this.state = 'off'
    if (!w.closed) w.close()
    this.onChange()
  }

  draw(picture: HTMLCanvasElement, o: OutputSettings) {
    const w = this.win
    if (!w || !this.canvas) return
    if (w.closed) return this.close()
    const c = this.canvas
    const width = Math.round(w.innerWidth * w.devicePixelRatio)
    const height = Math.round(w.innerHeight * w.devicePixelRatio)
    if (!width || !height) return
    if (c.width !== width || c.height !== height) { c.width = width; c.height = height }
    const g = c.getContext('2d', { alpha: false })!
    const signal = { w: width, h: height }
    const p = this.state === 'window' ? inside(shapeOf(o, signal), signal) : placeOf(o, signal)
    g.globalAlpha = 1
    g.fillStyle = '#000'
    g.fillRect(0, 0, width, height)
    g.globalAlpha = o.brightness
    g.imageSmoothingQuality = 'high'
    g.drawImage(picture, p.x, p.y, p.w, p.h)
  }

  private show(features: string, state: OutputState) {
    if (this.win) this.close()
    const w = window.open('', 'djcam-output', features)
    if (!w) return this.say('The browser blocked the new window. Press the button once more, or allow pop-ups for this page.')
    this.win = w
    this.state = state
    this.wasFull = false
    const { document: doc } = w
    doc.title = 'DJCAM output'
    doc.body.replaceChildren()
    doc.body.style.cssText = 'margin:0;background:#000;overflow:hidden;cursor:none'
    this.canvas = doc.createElement('canvas')
    this.canvas.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;display:block'
    this.note = doc.createElement('p')
    this.note.textContent = 'Press Enter to fill this screen'
    this.note.style.cssText = 'position:fixed;inset:auto 0 12vh;margin:0;text-align:center;color:#fff;font:600 clamp(18px,3vw,44px) system-ui,sans-serif;text-shadow:0 2px 20px #000'
    this.note.hidden = state !== 'waiting'
    doc.body.append(this.canvas, this.note)

    const fill = () => { if (!doc.fullscreenElement) void doc.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => {}) }
    w.addEventListener('message', (e) => { if (e.data === 'fill' && e.origin === location.origin) fill() })
    w.addEventListener('dblclick', fill)
    w.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key.toUpperCase() === 'F') fill()
      else this.onKey(e)
    })
    doc.addEventListener('fullscreenchange', () => {
      if (this.win !== w) return
      const full = !!doc.fullscreenElement
      this.wasFull ||= full
      this.state = full ? 'live' : 'waiting'
      // The audience never gets to read instructions in the middle of a show.
      this.note!.hidden = this.wasFull
      this.onChange()
    })
    w.addEventListener('pagehide', () => { if (this.win === w) this.close() })
    this.onWindow(doc)
    this.onChange()
  }
}

const same = (a: OneScreen, b: OneScreen) => a.left === b.left && a.top === b.top && a.label === b.label
const idOf = (s: OneScreen) => `${s.label}|${s.width}x${s.height}|${s.left},${s.top}`
const pixels = (s: OneScreen): Size => ({ w: Math.round(s.width * s.devicePixelRatio), h: Math.round(s.height * s.devicePixelRatio) })
function inside(shape: Size, room: Size): Place {
  const k = Math.min(room.w / shape.w, room.h / shape.h)
  return { x: (room.w - shape.w * k) / 2, y: (room.h - shape.h * k) / 2, w: shape.w * k, h: shape.h * k }
}
