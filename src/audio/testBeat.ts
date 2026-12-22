/**
 * A small breakbeat synthesizer. It drives the "Test beat" button, and because
 * it knows exactly where every hit is, the tests score the analyzer with it.
 */

export interface Beat {
  samples: Float32Array
  rate: number
  /** `soft` hits are ghost notes: fine to catch, fine to miss. */
  hits: { kind: 'kick' | 'snare' | 'hat'; time: number; soft?: boolean }[]
  /** When the low end comes back after the breakdown. */
  dropTime: number
  breakdownTime: number
}

export interface BeatOptions {
  bpm: number
  rate: number
  /** Bars of groove, then breakdown, then drop. */
  bars?: [number, number, number]
  bass?: 'rolling' | 'offbeat' | 'none'
  seed?: number
}

// Two bars in sixteenths. K kick, S snare, g ghost snare, h hat.
const DRUMS = ['K.h.S.hgh.KhS.h.', 'K.h.S.hghgK.S.hS']

export function makeBeat(o: BeatOptions): Beat {
  const { bpm, rate, bars = [8, 8, 8], bass = 'rolling' } = o
  const step = 60 / bpm / 4
  const total = bars[0] + bars[1] + bars[2]
  const out = new Float32Array(Math.ceil((total * 16 * step + 0.5) * rate))
  const hits: Beat['hits'] = []
  let s = (o.seed ?? 1) * 7919
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647)
  const noise = () => rnd() * 2 - 1

  const add = (t: number, len: number, f: (t: number, i: number) => number) => {
    const at = Math.round(t * rate)
    const n = Math.floor(len * rate)
    for (let i = 0; i < n && at + i < out.length; i++) out[at + i] += f(i / rate, i)
  }
  const kick = (t: number) => {
    let ph = 0
    add(t, 0.22, (x) => {
      ph += (2 * Math.PI * (48 + 130 * Math.exp(-x * 45))) / rate
      return Math.sin(ph) * Math.exp(-x * 13) * 0.8 + noise() * Math.exp(-x * 500) * 0.2
    })
  }
  const snare = (t: number, v: number) => {
    let hp = 0
    add(t, 0.2, (x) => {
      const n = noise()
      hp = 0.6 * hp + 0.4 * n
      return v * (Math.sin(2 * Math.PI * 205 * x) * Math.exp(-x * 26) * 0.5 + (n - hp) * Math.exp(-x * 22) * 0.55)
    })
  }
  const hat = (t: number, v: number) => {
    let last = 0
    add(t, 0.05, (x) => {
      const n = noise()
      const y = n - last
      last = n
      return v * y * Math.exp(-x * 90)
    })
  }

  for (let bar = 0; bar < total; bar++) {
    const inBreak = bar >= bars[0] && bar < bars[0] + bars[1]
    const buildFrom = bars[0] + Math.ceil(bars[1] / 2)
    const t0 = bar * 16 * step
    for (let i = 0; i < 16; i++) {
      const t = t0 + i * step
      if (inBreak) {
        // Snare roll that doubles up towards the drop.
        if (bar >= buildFrom) {
          const every = bar >= bars[0] + bars[1] - 1 ? 1 : 2
          if (i % every === 0) {
            snare(t, 0.45)
            hits.push({ kind: 'snare', time: t }, { kind: 'hat', time: t, soft: true })
          }
        } else if (i % 4 === 2) {
          hat(t, 0.16)
          hits.push({ kind: 'hat', time: t })
        }
        continue
      }
      const c = DRUMS[bar % 2][i]
      if (c === 'K') { kick(t); hits.push({ kind: 'kick', time: t }) }
      if (c === 'S') { snare(t, 0.9); hits.push({ kind: 'snare', time: t }) }
      if (c === 'g') { snare(t, 0.16); hits.push({ kind: 'snare', time: t, soft: true }, { kind: 'hat', time: t, soft: true }) }
      if (c === 'h') { hat(t, 0.2); hits.push({ kind: 'hat', time: t }) }
      if (c === 'K' || c === 'S') { hat(t, 0.08); hits.push({ kind: 'hat', time: t, soft: true }) }
      const plays = bass === 'rolling' ? i % 2 === 1 || i % 8 === 6 : bass === 'offbeat' ? i % 4 === 2 : false
      if (plays) {
        const f = [55, 55, 65.4, 49][bar % 4]
        const len = step * 1.7
        add(t, len, (x) => {
          const e = Math.min(1, x / 0.012) * Math.min(1, (len - x) / 0.02)
          return e * 0.26 * (Math.sin(2 * Math.PI * f * x) + 0.35 * Math.sin(4 * Math.PI * f * x + Math.sin(x * 40)))
        })
      }
    }
    // A chord pad and a vocal-like line, so the drums are never alone.
    add(t0, 16 * step, (x) => {
      const swell = 0.5 + 0.5 * Math.sin((x / (16 * step)) * Math.PI)
      const v = Math.sin(2 * Math.PI * (440 + 9 * Math.sin(x * 34)) * x) * (Math.sin(x * 7) > 0.2 ? 0.05 : 0)
      return swell * 0.035 * (Math.sin(2 * Math.PI * 220 * x) + Math.sin(2 * Math.PI * 261.6 * x) + Math.sin(2 * Math.PI * 329.6 * x)) + v
    })
  }
  for (let i = 0; i < out.length; i++) out[i] = Math.tanh(out[i] * 1.1) * 0.8
  return {
    samples: out, rate, hits,
    breakdownTime: bars[0] * 16 * step,
    dropTime: (bars[0] + bars[1]) * 16 * step,
  }
}
