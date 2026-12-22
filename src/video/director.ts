import type { Cues } from './reactor'
import type { Section } from '../audio/analyzer'

export interface Shot {
  role: 'performer' | 'audience'
  live: boolean
}

/** Decides when to change things by itself, always on a hit, never between. */
export class Director {
  private sinceLook = 0
  private sinceVariant = 0
  private sinceCut = 0
  private nextCut = 8

  constructor(private random: () => number = Math.random) {}

  /** Tell it about manual changes, so it does not undo them straight away. */
  touchedLook() { this.sinceLook = this.sinceVariant = 0 }
  touchedCamera() { this.sinceCut = 0 }

  look(dt: number, cues: Cues, section: Section): 'look' | 'variant' | null {
    this.sinceLook += dt
    this.sinceVariant += dt
    if (section === 'silent') return null
    if ((cues.drop && this.sinceLook > 8) || (cues.kick && this.sinceLook > 50)) {
      this.touchedLook()
      return 'look'
    }
    if (cues.snare && this.sinceVariant > (section === 'drop' ? 7 : 14)) {
      this.sinceVariant = 0
      return 'variant'
    }
    return null
  }

  /** Index of the camera to cut to, or null to stay. */
  camera(dt: number, cues: Cues, section: Section, shots: Shot[], active: number): number | null {
    this.sinceCut += dt
    if (!cues.kick || section === 'silent' || this.sinceCut < this.nextCut) return null
    const others = shots.map((s, i) => ({ ...s, i })).filter((s) => s.live && s.i !== active)
    if (!others.length) return null
    // The DJ is home; the crowd is a quick look away.
    const wanted = shots[active]?.role === 'audience' ? 'performer' : 'audience'
    const pool = others.filter((s) => s.role === wanted)
    const from = pool.length ? pool : others
    const pick = from[Math.min(from.length - 1, Math.floor(this.random() * from.length))]
    this.sinceCut = 0
    const crowd = pick.role === 'audience'
    const hold = section === 'drop' ? (crowd ? 1.6 : 3) : crowd ? 4 : 10
    this.nextCut = hold * (0.8 + this.random() * 0.6)
    return pick.i
  }
}
