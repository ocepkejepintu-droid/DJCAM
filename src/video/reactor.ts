import type { AudioFrame, Section } from '../audio/analyzer'

/** Everything the shaders need to know about the music, for one video frame. */
export interface Reaction {
  /** Jump to 1 on the hit, then fall away. */
  kick: number
  snare: number
  hat: number
  bass: number
  mid: number
  high: number
  tension: number
  /** How broken the picture is overall, 0..1. */
  chaos: number
  /** The drop itself: 1 at impact, gone in about two seconds. */
  blast: number
  flash: number
  /** Changes only on a hit, so a glitch pattern holds until the next one. */
  kickSeed: number
  snareSeed: number
  hatSeed: number
  /** Seconds back in time to show. The video gets chopped like a drum sample. */
  ago: number
}

export interface ReactorOptions {
  intensity: number
  /** Keeps flashes slow enough to be safer for photosensitive people. */
  safe: boolean
}

export interface Cues {
  /** Good moments for the automatic director to change something. */
  kick: boolean
  snare: boolean
  drop: boolean
}

const SAFE_FLASH_GAP = 0.5
const OPEN_FLASH_GAP = 0.09

/** Turns detected hits into movement. No browser APIs, so it can be tested. */
export class Reactor {
  section: Section = 'silent'
  private kick = 0
  private snare = 0
  private hat = 0
  private bass = 0
  private mid = 0
  private high = 0
  private tension = 0
  private chaos = 0
  private blast = 0
  private flash = 0
  private seeds = [1, 2, 3]
  private chop = { ago: 0, speed: 0, left: 0 }
  private sinceFlash = 9
  private cues: Cues = { kick: false, snare: false, drop: false }
  private targets = { bass: 0, mid: 0, high: 0, tension: 0 }

  constructor(private random: () => number = Math.random) {}

  /** Called for every audio frame, so no hit is lost between video frames. */
  hear(f: AudioFrame, o: ReactorOptions) {
    this.section = f.section
    this.targets = { bass: f.bass, mid: f.mid, high: f.high, tension: f.tension }
    for (const h of f.hits) this.hit(h.kind, h.strength, o)
    if (f.drop) this.drop(f.drop, o)
  }

  hit(kind: 'kick' | 'snare' | 'hat', strength: number, o: ReactorOptions) {
    const s = 0.55 + 0.45 * strength
    if (kind === 'kick') {
      this.kick = Math.max(this.kick, s)
      this.seeds[0] = this.seed()
      this.cues.kick = true
      if (this.section === 'drop') this.requestFlash(0.55, o)
      this.maybeChop(0.3)
    } else if (kind === 'snare') {
      this.snare = Math.max(this.snare, s)
      this.seeds[1] = this.seed()
      this.cues.snare = true
      this.maybeChop(0.6)
    } else {
      this.hat = Math.max(this.hat, s)
      this.seeds[2] = this.seed()
    }
  }

  drop(strength: number, o: ReactorOptions) {
    this.blast = Math.max(this.blast, 0.6 + 0.4 * strength)
    this.chaos = Math.min(1, o.intensity * 1.6)
    this.cues.drop = true
    this.hit('kick', 1, o)
    this.hit('snare', 1, o)
    this.chop = { ago: 0, speed: 0, left: 0 }
    this.requestFlash(1, o)
  }

  /** Moves time forward and returns what to draw. */
  tick(dt: number, o: ReactorOptions): { reaction: Reaction; cues: Cues } {
    const fall = (seconds: number) => Math.exp(-dt / seconds)
    const base = { silent: 0, breakdown: 0.12, groove: 0.45, build: 0.3, drop: 1 }[this.section]
    const want = Math.min(1, (base + this.targets.tension * 0.45) * o.intensity * 1.6)
    this.chaos += (want - this.chaos) * (1 - fall(want > this.chaos ? 0.25 : 1.2))

    const follow = (now: number, to: number) => now + (to - now) * (1 - fall(to > now ? 0.02 : 0.12))
    const quiet = this.section === 'silent'
    this.bass = follow(this.bass, quiet ? 0 : this.targets.bass)
    this.mid = follow(this.mid, quiet ? 0 : this.targets.mid)
    this.high = follow(this.high, quiet ? 0 : this.targets.high)
    this.tension = follow(this.tension, this.targets.tension)

    const reaction: Reaction = {
      kick: this.kick, snare: this.snare, hat: this.hat,
      bass: this.bass, mid: this.mid, high: this.high,
      tension: this.tension, chaos: this.chaos, blast: this.blast, flash: this.flash,
      kickSeed: this.seeds[0], snareSeed: this.seeds[1], hatSeed: this.seeds[2],
      ago: this.chop.left > 0 ? Math.min(this.chop.ago, 1.4) : 0,
    }
    const cues = this.cues
    this.cues = { kick: false, snare: false, drop: false }

    // Fall after reading, so the first frame shows a hit at full strength.
    this.kick *= fall(0.13)
    this.snare *= fall(0.16)
    this.hat *= fall(0.05)
    this.blast *= fall(0.8)
    this.flash *= fall(0.05)
    this.chop.left -= dt
    this.chop.ago += dt * this.chop.speed
    this.sinceFlash += dt
    return { reaction, cues }
  }

  /** Retriggers the picture on a hit: jump back, freeze, or run in reverse. */
  private maybeChop(chance: number) {
    if (this.random() > chance * (0.25 + this.chaos)) return
    const kind = this.random()
    if (kind < 0.5) this.chop = { ago: 0.15 + this.random() * 0.8, speed: 0, left: 0.2 + this.random() * 0.25 }
    else if (kind < 0.75) this.chop = { ago: 0.03, speed: 1, left: 0.1 + this.random() * 0.12 }
    else this.chop = { ago: 0.03, speed: 2, left: 0.25 + this.random() * 0.25 }
  }

  private requestFlash(strength: number, o: ReactorOptions) {
    if (this.sinceFlash < (o.safe ? SAFE_FLASH_GAP : OPEN_FLASH_GAP)) return
    this.sinceFlash = 0
    this.flash = Math.max(this.flash, strength * Math.min(1, o.intensity * 1.6))
  }

  private seed() {
    return Math.floor(this.random() * 997) + 1
  }
}
