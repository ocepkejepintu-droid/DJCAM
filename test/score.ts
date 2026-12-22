import { Analyzer, type AudioFrame, type HitKind } from '../src/audio/analyzer'
import type { Beat } from '../src/audio/testBeat'

export function listen(samples: Float32Array, rate: number, sensitivity = 0.5): AudioFrame[] {
  const a = new Analyzer(rate)
  a.sensitivity = sensitivity
  const frames: AudioFrame[] = []
  for (let i = 0; i < samples.length; i += 128) a.process(samples.subarray(i, i + 128), (f) => frames.push(f))
  return frames
}

/** Share of real hits found, share of detections that were real, and delay. */
export function score(beat: Beat, frames: AudioFrame[], kind: HitKind, from = 1) {
  const truth = beat.hits.filter((h) => h.kind === kind && !h.soft && h.time > from).map((h) => h.time)
  const soft = beat.hits.filter((h) => h.kind === kind && h.soft).map((h) => h.time)
  const found = frames.flatMap((f) => f.hits).filter((h) => h.kind === kind && h.time > from).map((h) => h.time)
  const used = new Set<number>()
  const delays: number[] = []
  for (const t of truth) {
    const i = found.findIndex((f, j) => !used.has(j) && f > t - 0.01 && f < t + 0.06)
    if (i >= 0) { used.add(i); delays.push(found[i] - t) }
  }
  const wrong = found.filter((f, j) => !used.has(j) && !soft.some((t) => f > t - 0.01 && f < t + 0.06))
  delays.sort((a, b) => a - b)
  return {
    recall: delays.length / truth.length,
    precision: delays.length / Math.max(1, delays.length + wrong.length),
    delayMs: Math.round((delays[delays.length >> 1] ?? 0) * 1000),
    wrong,
    missed: truth.filter((t) => !found.some((f) => f > t - 0.01 && f < t + 0.06)),
    worstMs: Math.round((delays[delays.length - 1] ?? 0) * 1000),
  }
}

/** What a laptop mic does to club sound: thin bass, echo, crowd noise, quiet. */
export function throughLaptopMic(x: Float32Array, rate: number, gain = 0.06, noise = 0.004): Float32Array {
  const out = new Float32Array(x.length)
  const taps = [[0.013, 0.5], [0.029, 0.38], [0.047, 0.3], [0.071, 0.22], [0.113, 0.15]].map(([t, g]) => [Math.round(t * rate), g])
  let lp = 0
  const k = 1 - Math.exp((-2 * Math.PI * 90) / rate)
  let s = 12345
  for (let i = 0; i < x.length; i++) {
    let y = x[i]
    for (const [d, g] of taps) if (i >= d) y += x[i - d] * g
    lp += (y - lp) * k
    s = (s * 16807) % 2147483647
    out[i] = (y - lp * 0.7) * gain + ((s / 2147483647) * 2 - 1) * noise
  }
  return out
}
