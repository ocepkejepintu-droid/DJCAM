import type { AudioFrame } from './audio/analyzer'

const SECONDS = 6
const LANES = [
  { kind: 'kick', label: 'Kick', color: '' },
  { kind: 'snare', label: 'Snare', color: '#ffffff' },
  { kind: 'hat', label: 'Hi-hat', color: '#ffffff99' },
] as const

/** Scrolling picture of what the software hears, for the sound check. */
export class Hearing {
  /** Follows the colours of the show. */
  accent = '#ff6a2b'
  private hits: { lane: number; at: number; strength: number }[] = []
  private bass: { at: number; level: number }[] = []
  private drops: number[] = []

  constructor(private canvas: HTMLCanvasElement) {}

  hear(f: AudioFrame, now: number) {
    for (const h of f.hits) this.hits.push({ lane: LANES.findIndex((l) => l.kind === h.kind), at: now, strength: h.strength })
    if (f.drop) this.drops.push(now)
    const last = this.bass.at(-1)
    if (!last || now - last.at > 0.03) this.bass.push({ at: now, level: f.section === 'silent' ? 0 : f.bass })
    else last.level = Math.max(last.level, f.section === 'silent' ? 0 : f.bass)
  }

  draw(now: number) {
    const { canvas } = this
    const scale = devicePixelRatio || 1
    const w = canvas.clientWidth
    const h = canvas.clientHeight
    if (canvas.width !== Math.round(w * scale) || canvas.height !== Math.round(h * scale)) {
      canvas.width = Math.round(w * scale)
      canvas.height = Math.round(h * scale)
    }
    const old = now - SECONDS
    this.hits = this.hits.filter((x) => x.at > old)
    this.bass = this.bass.filter((x) => x.at > old)
    this.drops = this.drops.filter((x) => x > old)

    const g = canvas.getContext('2d')!
    g.setTransform(scale, 0, 0, scale, 0, 0)
    g.clearRect(0, 0, w, h)
    const left = 54
    const right = w - 14
    const x = (t: number) => left + ((t - old) / SECONDS) * (right - left)
    const lane = 30
    g.font = "13px 'Archivo Variable', system-ui, sans-serif"
    g.textBaseline = 'middle'

    for (const t of this.drops) {
      g.fillStyle = this.accent
      g.fillRect(x(t) - 1.5, 0, 3, h)
      g.textAlign = x(t) > w - 60 ? 'right' : 'left'
      g.fillText('Drop', x(t) + (x(t) > w - 60 ? -6 : 6), h - 10)
    }
    g.textAlign = 'left'
    LANES.forEach((l, i) => {
      const y = 8 + lane * i + lane / 2
      const recent = this.hits.findLast((q) => q.lane === i)
      const glow = recent ? Math.max(0, 1 - (now - recent.at) / 0.18) : 0
      g.fillStyle = '#ffffff14'
      g.fillRect(left, y - 0.5, right - left, 1)
      g.fillStyle = glow > 0 ? l.color || this.accent : '#ffffff99'
      g.fillText(l.label, 8, y + 1)
      g.fillStyle = l.color || this.accent
      for (const q of this.hits) {
        if (q.lane !== i) continue
        const tall = 6 + 16 * q.strength
        g.globalAlpha = 0.35 + 0.65 * Math.max(0, 1 - (now - q.at) / SECONDS)
        g.beginPath()
        g.roundRect(x(q.at) - 1.5, y - tall / 2, 3, tall, 1.5)
        g.fill()
      }
      g.globalAlpha = 1
      if (glow > 0) {
        g.globalAlpha = glow
        g.beginPath()
        g.arc(right, y, 7, 0, 7)
        g.fill()
        g.globalAlpha = 1
      }
    })

    const floor = h - 8
    const top = 8 + lane * 3 + 6
    g.fillStyle = '#ffffff99'
    g.fillText('Bass', 8, (floor + top) / 2)
    g.beginPath()
    g.moveTo(left, floor)
    for (const b of this.bass) g.lineTo(x(b.at), floor - b.level * (floor - top))
    g.lineTo(this.bass.length ? x(this.bass.at(-1)!.at) : left, floor)
    g.fillStyle = this.accent + '55'
    g.fill()
  }
}
