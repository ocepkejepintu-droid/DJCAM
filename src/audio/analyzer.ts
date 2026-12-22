/**
 * Listens to a mono signal and works out what the music is doing.
 *
 * Pure DSP with no browser APIs, so the audio thread and the tests run exactly
 * the same code. Breakbeat has no steady kick to lock on to, so nothing here
 * assumes a tempo: every hit is detected on its own.
 */

export type Section = 'silent' | 'groove' | 'breakdown' | 'build' | 'drop'
export type HitKind = 'kick' | 'snare' | 'hat'

export interface Hit {
  kind: HitKind
  /** 0..1, how hard it landed compared with the recent music. */
  strength: number
  /** Seconds since the analyzer started. */
  time: number
}

export interface AudioFrame {
  time: number
  /** Band levels, 0..1, normalised to how loud the music has been lately. */
  bass: number
  mid: number
  high: number
  /** Raw input level in dBFS, for the sound check meter. */
  db: number
  peak: number
  section: Section
  /** 0..1, climbs through a breakdown or build. */
  tension: number
  hits: Hit[]
  /** 0 unless the drop landed in this frame; bigger after a longer breakdown. */
  drop: number
}

const HOP = 256
const SNARE_CONFIRM_HOPS = 2
/** A snare's crack must still have this share of its first burst when confirmed. */
const SNARE_RING = 0.6
/** Kicks land this close to the biggest recent punch; bass notes and snares do not. */
const KICK_VS_BIGGEST = 0.56

class Biquad {
  private x1 = 0; private x2 = 0; private y1 = 0; private y2 = 0
  private b0: number; private b1: number; private b2: number
  private a1: number; private a2: number

  constructor(type: 'low' | 'high', freq: number, rate: number) {
    const w = (2 * Math.PI * Math.min(freq, rate * 0.45)) / rate
    const cos = Math.cos(w)
    const alpha = Math.sin(w) / Math.SQRT2
    const a0 = 1 + alpha
    const k = type === 'low' ? 1 - cos : 1 + cos
    this.b0 = k / 2 / a0
    this.b1 = (type === 'low' ? k : -k) / a0
    this.b2 = k / 2 / a0
    this.a1 = (-2 * cos) / a0
    this.a2 = (1 - alpha) / a0
  }

  run(x: number): number {
    const y = this.b0 * x + this.b1 * this.x1 + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2
    this.x2 = this.x1; this.x1 = x
    this.y2 = this.y1; this.y1 = y
    return y
  }
}

/** One slice of the spectrum, with its own automatic gain. */
class Band {
  private hp: Biquad
  private hp2: Biquad | null
  private lp: Biquad
  private lp2: Biquad | null
  private sum = 0
  private smooth = 0
  /** Loudest recent level in dB: the top of this band's scale. */
  ref: number
  private history: number[] = []
  private dbBefore = -120
  /** Loudness for the eye, on a decibel scale. */
  level = 0
  /** How far the sound jumped above the last few dozen milliseconds. */
  rise = 0
  db = -120
  /** The jump in decibels, which does not depend on the automatic gain. */
  riseDb = 0

  constructor(
    lo: number, hi: number, rate: number,
    private floor: number,
    private smoothing: number,
    /** Below 1 lifts quiet hits; 1 keeps true loudness, so only big hits stand out. */
    private curve: number,
    private release = 1.2,
    steep = false,
  ) {
    this.hp = new Biquad('high', lo, rate)
    this.lp = new Biquad('low', hi, rate)
    this.hp2 = steep ? new Biquad('high', lo, rate) : null
    this.lp2 = steep ? new Biquad('low', hi, rate) : null
    this.ref = floor
  }

  push(x: number) {
    let y = this.lp.run(this.hp.run(x))
    if (this.hp2 && this.lp2) y = this.lp2.run(this.hp2.run(y))
    this.sum += y * y
  }

  endHop(dt: number, floorShift: number, hold = false) {
    const power = this.sum / HOP
    this.sum = 0
    this.smooth += (power - this.smooth) * (1 - Math.exp(-dt / this.smoothing))
    this.db = 10 * Math.log10(this.smooth + 1e-12)
    // Fast up, slow down: follows the mix through a set without pumping.
    if (this.db > this.ref) this.ref += (this.db - this.ref) * 0.25
    else if (!hold) this.ref -= dt * this.release
    this.ref = Math.max(this.ref, this.floor + floorShift)
    this.level = clamp01(1 + (this.db - this.ref) / 26)
    const size = Math.min(1.5, Math.pow(10, (this.db - this.ref) / 20)) ** this.curve

    // Compare with 10-50 ms ago, so a slow swell is not mistaken for a hit.
    this.riseDb = this.db - this.dbBefore
    this.dbBefore += (this.db - this.dbBefore) * (1 - Math.exp(-dt / 0.03))
    const h = this.history
    let mean = 0
    const n = Math.max(0, h.length - 2)
    for (let i = 0; i < n; i++) mean += h[i]
    this.rise = n ? size - mean / n : 0
    h.push(size)
    if (h.length > 10) h.shift()
  }
}

/** Fires once per hit, as soon as the level jumps, then waits to re-arm. */
class Trigger {
  private average = 0
  private armed = true
  private last = -1

  constructor(private base: number, private adapt: number, private gap: number) {}

  update(novelty: number, time: number, dt: number): boolean {
    const n = Math.max(0, novelty)
    const threshold = this.base + this.adapt * this.average
    this.average += (n - this.average) * (1 - Math.exp(-dt / 1.2))
    if (!this.armed && n < threshold * 0.5) this.armed = true
    if (this.armed && n > threshold && time - this.last > this.gap) {
      this.armed = false
      this.last = time
      return true
    }
    return false
  }
}

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x)

export class Analyzer {
  /** 0..1. Higher reacts to quieter music, and to more background noise. */
  sensitivity = 0.5

  private low: Band
  private punch: Band
  private body: Band
  private mids: Band
  private crack: Band
  private air: Band
  private kick = new Trigger(0.17, 0.3, 0.085)
  private snare = new Trigger(0.2, 1.1, 0.085)
  private hat = new Trigger(0.16, 1.0, 0.05)
  private count = 0
  private hops = 0
  private dt: number
  private total = 0
  private peak = 0
  private peakHold = 0
  private db = -120
  private lastSnare = -1
  private lastKick = -1
  private bigPunch = 0
  /** What this track's kick sounds like: each band in dB, relative to the punch. */
  private kickShape: number[] | null = null
  private rising = false
  private quietKicks = 0
  private lastQuietKick = 0
  private lastHit = -99
  private pending = 0
  private pendingRise = 0

  // Song structure, tracked from how much low end there is.
  private lowNow = 0
  private lowUsual = 0
  private musicTime = 0
  private quietFor = 0
  private gone = 0
  private lowGoneFor = 0
  private lowBackFor = 0
  private dropUntil = -1
  private hitRate = 0

  constructor(rate: number) {
    this.dt = HOP / rate
    this.low = new Band(38, 110, rate, -60, 0.006, 1, 0.3)
    this.punch = new Band(110, 190, rate, -62, 0.004, 1, 0.3, true)
    this.body = new Band(170, 420, rate, -62, 0.005, 0.7)
    this.mids = new Band(400, 2500, rate, -62, 0.02, 0.7)
    this.crack = new Band(2200, 6500, rate, -66, 0.003, 0.6)
    this.air = new Band(8000, 15000, rate, -74, 0.003, 0.5)
  }

  /** Feed samples in any block size; `onFrame` runs about 190 times a second. */
  process(input: Float32Array, onFrame: (f: AudioFrame) => void) {
    for (let i = 0; i < input.length; i++) {
      const x = input[i]
      this.low.push(x)
      this.punch.push(x)
      this.body.push(x)
      this.mids.push(x)
      this.crack.push(x)
      this.air.push(x)
      this.total += x * x
      const a = Math.abs(x)
      if (a > this.peak) this.peak = a
      if (++this.count === HOP) {
        this.count = 0
        onFrame(this.endHop())
      }
    }
  }

  private endHop(): AudioFrame {
    const dt = this.dt
    const time = ++this.hops * dt
    const shift = (0.5 - this.sensitivity) * 40

    // Keep the low-end gain still in a breakdown, or it would turn up the rumble.
    this.low.endHop(dt, shift, this.lowGoneFor > 0.2)
    this.punch.endHop(dt, shift, this.lowGoneFor > 0.2)
    for (const b of [this.body, this.mids, this.crack, this.air]) b.endHop(dt, shift)
    const { low, punch, body, crack, air } = this
    this.checkForVolumeCut(time)

    const db = 10 * Math.log10(this.total / HOP + 1e-12)
    this.total = 0
    this.db += (db - this.db) * (db > this.db ? 0.3 : 0.04)
    this.peakHold = Math.max(this.peak, this.peakHold * 0.985)
    this.peak = 0

    const hits: Hit[] = []
    const settled = time > 0.15
    // A snare needs body and crack together; that keeps vocals and hats out.
    const snareRise = Math.min(body.rise * 1.25, crack.rise)
    if (this.snare.update(snareRise, time, dt)) {
      this.pending = SNARE_CONFIRM_HOPS
      this.pendingRise = crack.rise
    } else if (this.pending > 0 && --this.pending === 0 && crack.rise > this.pendingRise * SNARE_RING && settled) {
      // The click of a kick is gone by now; a snare is still ringing.
      hits.push({ kind: 'snare', strength: clamp01((body.level + crack.level) / 2), time })
      this.lastSnare = time
    }
    // A kick sweeps down through 110-190 Hz. Bass notes barely touch that range and
    // a snare reaches about half as far, so the biggest punches are the kicks.
    // Remember them through a breakdown, or a snare roll would start passing for kicks.
    const memory = this.lowGoneFor > 0.2 ? 60 : 5
    this.bigPunch = Math.max(punch.rise, this.bigPunch * Math.exp(-dt / memory))
    const isKick = punch.rise > this.bigPunch * KICK_VS_BIGGEST && low.rise > 0.02
    if (this.kick.update(isKick ? punch.rise : Math.min(punch.rise, 0.08), time, dt) && settled) {
      const shape = this.shape()
      this.kickShape = this.kickShape?.map((v, i) => v + (shape[i] - v) * 0.15) ?? shape
      hits.push({ kind: 'kick', strength: clamp01(low.level), time })
      this.lastKick = time
    }
    const nearSnare = time - this.lastSnare < 0.05
    if (this.hat.update(air.rise, time, dt) && settled && !nearSnare) {
      hits.push({ kind: 'hat', strength: clamp01(air.level), time })
    }

    const { section, tension, drop } = this.trackSection(time, dt, hits)
    return {
      time, bass: low.level, mid: this.mids.level, high: air.level,
      db: this.db, peak: this.peakHold, section, tension, hits, drop,
    }
  }

  /**
   * When the kicks stop, it is either a breakdown or somebody turned it down.
   * If the same kick keeps landing, only quieter, it was the volume: catch up.
   */
  private checkForVolumeCut(time: number) {
    const { low, punch } = this
    // Judge each hit once, at its onset, so a decaying snare gets no second chance.
    const started = punch.riseDb > 9 && !this.rising
    if (started) this.rising = true
    else if (punch.riseDb < 3) this.rising = false
    if (!started || !this.kickShape || low.db < low.ref - 26) return
    const learned = this.kickShape
    if (!this.shape().every((v, i) => Math.abs(v - learned[i]) < 5)) return
    // Kicks are still getting through, or this one is an old memory: start over.
    if (this.lastKick > this.lastQuietKick || time - this.lastQuietKick > 2.5) this.quietKicks = 0
    this.lastQuietKick = time
    if (++this.quietKicks < 5) return
    low.ref = Math.min(low.ref, low.db + 3)
    punch.ref = Math.min(punch.ref, punch.db + 3)
    this.quietKicks = 0
    this.bigPunch = 0
    this.lowUsual = 0
    this.lowGoneFor = 0
    this.gone = 0
  }

  private shape() {
    return [this.low, this.body, this.crack].map((b) => b.db - this.punch.db)
  }

  private trackSection(time: number, dt: number, hits: Hit[]) {
    // Steady noise is not music: it has to be loud enough, or have hits in it.
    if (hits.length) this.lastHit = time
    const loud = this.db > -50 + (0.5 - this.sensitivity) * 40
    const music = (loud || time - this.lastHit < 6) && Math.max(this.low.level, this.mids.level, this.crack.level) > 0.25
    this.quietFor = music ? 0 : this.quietFor + dt
    if (this.quietFor > 2) {
      this.musicTime = 0
      this.lowUsual = 0
      this.lowGoneFor = 0
      this.gone = 0
      return { section: 'silent' as Section, tension: 0, drop: 0 }
    }
    this.musicTime += dt

    this.lowNow += (this.low.level - this.lowNow) * (1 - Math.exp(-dt / 0.35))
    // "Usual" low end freezes during a breakdown so the drop is still a contrast.
    const low = this.lowNow < this.lowUsual * 0.5
    const kicked = time - this.lastKick < 0.25
    // Rumble alone does not end a breakdown: wait for a kick, or for bass that stays.
    this.lowBackFor = low ? 0 : this.lowBackFor + dt
    const missing = low || (this.lowGoneFor > 1.2 && !kicked && this.lowBackFor < 1.5)
    if (!missing) {
      const speed = this.musicTime < 4 ? 1 : 6
      this.lowUsual += (this.lowNow - this.lowUsual) * (1 - Math.exp(-dt / speed))
    }

    this.hitRate *= Math.exp(-dt / 1.5)
    for (const h of hits) if (h.kind !== 'kick') this.hitRate += 1

    let drop = 0
    if (missing) {
      this.lowGoneFor += dt
      this.gone = this.lowGoneFor
    } else {
      // The low end is back with a kick: that is the drop.
      if (this.gone > 1.2 && kicked) {
        drop = clamp01(0.45 + this.gone / 14)
        this.dropUntil = time + 6 + drop * 8
      }
      this.gone = 0
      this.lowGoneFor = 0
    }

    const rush = clamp01((this.hitRate - 5) / 10)
    const tension = clamp01(this.lowGoneFor / 14 + (this.lowGoneFor > 1 ? rush * 0.5 : 0))
    let section: Section = 'groove'
    if (time < this.dropUntil && !(this.lowGoneFor > 1.2)) section = 'drop'
    else if (this.lowGoneFor > 1.2) section = tension > 0.5 ? 'build' : 'breakdown'
    return { section, tension, drop }
  }
}
