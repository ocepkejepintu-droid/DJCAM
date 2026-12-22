import { describe, expect, it } from 'vitest'
import type { AudioFrame } from '../src/audio/analyzer'
import { makeBeat } from '../src/audio/testBeat'
import { Director } from '../src/video/director'
import { Reactor } from '../src/video/reactor'
import { listen } from './score'

const options = { intensity: 0.65, safe: true }
const quiet: AudioFrame = {
  time: 0, bass: 0, mid: 0, high: 0, db: -40, peak: 0.1, section: 'groove', tension: 0, hits: [], drop: 0,
}
const kick: AudioFrame = { ...quiet, hits: [{ kind: 'kick', strength: 1, time: 0 }] }

describe('reactor', () => {
  it('shows a hit at full strength on the very next video frame, then lets go', () => {
    const r = new Reactor(() => 0.5)
    r.hear(kick, options)
    for (let i = 0; i < 4; i++) r.hear(quiet, options)
    expect(r.tick(1 / 60, options).reaction.kick).toBe(1)
    for (let i = 0; i < 40; i++) r.tick(1 / 60, options)
    expect(r.tick(1 / 60, options).reaction.kick).toBeLessThan(0.02)
  })

  it('goes from calm in the breakdown to chaos on the drop', () => {
    const beat = makeBeat({ bpm: 138, rate: 48000 })
    const r = new Reactor(() => 0.5)
    const chaos: [number, number][] = []
    for (const f of listen(beat.samples, 48000)) {
      r.hear(f, options)
      chaos.push([f.time, r.tick(256 / 48000, options).reaction.chaos])
    }
    const at = (t: number) => chaos.find(([x]) => x >= t)![1]
    expect(at(beat.breakdownTime + 4)).toBeLessThan(at(beat.breakdownTime - 1))
    expect(at(beat.dropTime + 0.3)).toBeGreaterThan(0.9)
  })

  it('never flashes more than twice a second with the limit on', () => {
    const r = new Reactor(() => 0.5)
    let flashes = 0
    let before = 0
    for (let i = 0; i < 600; i++) {
      r.drop(1, options)
      const { flash } = r.tick(1 / 60, options).reaction
      if (flash > before) flashes++
      before = flash
    }
    expect(flashes).toBeLessThanOrEqual(20)
  })
})

describe('director', () => {
  const shots = [{ role: 'performer', live: true }, { role: 'audience', live: true }, { role: 'audience', live: false }] as const
  const onKick = { kick: true, snare: false, drop: false }

  it('cuts only on a kick, and never to a camera that is unplugged', () => {
    const d = new Director(() => 0.99)
    expect(d.camera(60, { ...onKick, kick: false }, 'groove', [...shots], 0)).toBeNull()
    expect(d.camera(0, onKick, 'groove', [...shots], 0)).toBe(1)
  })

  it('stays put with a single camera or when the music stops', () => {
    const d = new Director()
    expect(d.camera(60, onKick, 'groove', [shots[0]], 0)).toBeNull()
    expect(d.camera(60, onKick, 'silent', [...shots], 0)).toBeNull()
  })
})
