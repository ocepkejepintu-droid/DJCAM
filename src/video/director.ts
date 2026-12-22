import type { Cues } from './reactor'
import type { Section } from '../audio/analyzer'
import type { Energy } from './scenes'

export type Kind = 'performer' | 'audience' | 'clip'
/** Something that can go on air. */
export interface Feed { id: number; kind: Kind }
export interface SceneOption { index: number; energy: Energy; person: boolean }

export interface Cut {
  /** Feed to put on air, or null to stay on this one. */
  feed: number | null
  scene: number
  look: boolean
  colors: boolean
}

export interface Desk {
  feeds: Feed[]
  onAir: number | null
  /** False when the operator picks the cameras by hand. */
  mayCut: boolean
  scenes: SceneOption[]
  /** Whether there is a person to cut out on a performer feed. */
  person: boolean
}

const NO_REPEAT = 4

/** Chance of each kind of shot. The DJ is home; everything else is a cutaway. */
const MIX: Record<Exclude<Section, 'silent'>, Record<Kind, number>> = {
  groove: { performer: 0.5, audience: 0.24, clip: 0.26 },
  breakdown: { performer: 0.42, audience: 0.2, clip: 0.38 },
  build: { performer: 0.42, audience: 0.3, clip: 0.28 },
  drop: { performer: 0.46, audience: 0.34, clip: 0.2 },
}

/**
 * Cuts the show like a live TV director. Shots have uneven lengths, sometimes
 * come in a quick burst followed by a long hold, and every cut lands on a hit.
 */
export class Director {
  private since = 0
  private hold = 5
  private burst = 0
  private awayFor = 0
  private scenes: number[] = []
  private lastFeed = new Map<Kind, number>()

  constructor(private random: () => number = Math.random) {}

  /** After a manual change, leave the operator's choice alone for a while. */
  touched(scene?: number) {
    this.since = 0
    this.burst = 0
    this.hold = 8
    if (scene !== undefined) this.remember(scene)
  }

  next(dt: number, cues: Cues, section: Section, tension: number, desk: Desk): Cut | null {
    this.since += dt
    if (section === 'silent') return null
    const hold = section === 'build' ? Math.min(this.hold, 4 - 3.55 * Math.min(1, tension)) : this.hold
    // A breakdown may have no hits to land on, so do not wait for one forever.
    const landed = cues.kick || cues.snare || (section === 'breakdown' && this.since > hold + 2)
    if (!cues.drop && !(landed && this.since >= hold)) return null

    this.since = 0
    this.hold = this.nextHold(section, cues.drop)
    const feed = this.pickFeed(section, cues.drop, desk)
    const kind = desk.feeds.find((f) => f.id === (feed ?? desk.onAir))?.kind
    const scene = this.pickScene(section, cues.drop, desk.scenes.filter((s) => !s.person || (kind === 'performer' && desk.person)))
    this.remember(scene)
    const quick = this.burst > 0
    return {
      feed, scene,
      look: cues.drop || this.random() < (quick ? 0.25 : 0.55),
      colors: cues.drop || this.random() < (quick ? 0.15 : 0.45),
    }
  }

  private nextHold(section: Exclude<Section, 'silent'>, drop: boolean): number {
    const r = this.random()
    if (drop) { this.burst = 0; return 2 + r }
    if (this.burst > 0) {
      this.burst--
      // The last cut of a burst gets room to breathe.
      return this.burst ? 0.3 + 0.35 * r : 5 + 3 * r
    }
    if (section !== 'breakdown' && this.random() < (section === 'drop' ? 0.4 : 0.2)) {
      this.burst = 2 + Math.floor(this.random() * 3)
      return 0.35 + 0.3 * r
    }
    // Squared, so short shots are common and long ones are a surprise.
    const [short, long] = { groove: [2.5, 8], breakdown: [5, 12], build: [3, 5], drop: [1.4, 5] }[section]
    return short + (long - short) * r * r
  }

  private pickFeed(section: Exclude<Section, 'silent'>, drop: boolean, { feeds, onAir, mayCut }: Desk): number | null {
    const now = feeds.find((f) => f.id === onAir)
    if (!mayCut && now) return null
    const kinds = [...new Set(feeds.map((f) => f.kind))]
    if (!kinds.length) return null
    let kind: Kind
    // The drop belongs to the DJ, and nobody stays away from them for long.
    this.awayFor = now?.kind === 'performer' ? 0 : this.awayFor + 1
    if (kinds.includes('performer') && (drop || this.awayFor >= 3)) kind = 'performer'
    else {
      const weights = kinds.map((k) => MIX[section][k] * (k === now?.kind ? 0.45 : 1))
      let r = this.random() * weights.reduce((a, b) => a + b, 0)
      kind = kinds[weights.findIndex((w) => (r -= w) < 0)] ?? kinds[0]
    }
    const pool = feeds.filter((f) => f.kind === kind)
    const fresh = pool.filter((f) => f.id !== onAir && f.id !== this.lastFeed.get(kind))
    const from = fresh.length ? fresh : pool
    const pick = from[Math.min(from.length - 1, Math.floor(this.random() * from.length))]
    this.lastFeed.set(kind, pick.id)
    return pick.id === onAir ? null : pick.id
  }

  private pickScene(section: Section, drop: boolean, options: SceneOption[]): number {
    const calm = section === 'breakdown' && !drop
    const wild = section === 'build' || section === 'drop' || drop
    const fits = options.filter((o) => o.energy === 'any' || (calm ? o.energy === 'slow' : wild ? o.energy === 'fast' : true))
    // Relax the no-repeat rule only as far as needed when there are few scenes.
    for (let n = NO_REPEAT; n >= 0; n--) {
      const recent = n ? this.scenes.slice(-n) : []
      const pool = fits.filter((o) => !recent.includes(o.index))
      if (pool.length) return pool[Math.min(pool.length - 1, Math.floor(this.random() * pool.length))].index
    }
    return 0
  }

  private remember(scene: number) {
    this.scenes.push(scene)
    if (this.scenes.length > NO_REPEAT) this.scenes.shift()
  }
}
