import { describe, expect, it } from 'vitest'
import type { AudioFrame, Section } from '../src/audio/analyzer'
import { makeBeat } from '../src/audio/testBeat'
import { Director, type Feed } from '../src/video/director'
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
  const scenes = Array.from({ length: 10 }, (_, index) => ({
    index, person: index % 3 === 1, energy: (['any', 'slow', 'fast'] as const)[index % 3],
  }))
  const feeds: Feed[] = [
    { id: 0, kind: 'performer' }, { id: 1, kind: 'audience' }, { id: 100, kind: 'clip' }, { id: 101, kind: 'clip' }, { id: 102, kind: 'clip' },
  ]
  const none = { kick: false, snare: false, drop: false }

  /** Runs a show: a hit every 0.43 s, video at 60 frames a second. */
  function show(section: Section, seconds: number, d: Director, tension = 0, mayCut = true, start = 0) {
    let onAir = start
    let since = 0
    let hitIn = 0
    const shots: { kind: string; scene: number; length: number }[] = []
    for (let t = 0; t < seconds; t += 1 / 60) {
      since += 1 / 60
      hitIn -= 1 / 60
      const kick = hitIn <= 0
      if (kick) hitIn = 0.43
      const cut = d.next(1 / 60, { ...none, kick }, section, tension, { feeds, onAir, mayCut, scenes, person: true })
      if (!cut) continue
      expect(kick || section === 'breakdown').toBe(true)
      shots.push({ kind: feeds.find((f) => f.id === onAir)!.kind, scene: cut.scene, length: since })
      since = 0
      onAir = cut.feed ?? onAir
      const on = feeds.find((f) => f.id === onAir)!
      if (scenes[cut.scene].person) expect(on.kind).toBe('performer')
    }
    return shots
  }

  it('keeps the DJ as home base and still uses the crowd and the clips', () => {
    const shots = show('groove', 1200, new Director())
    const time = (k: string) => shots.filter((s) => s.kind === k).reduce((a, s) => a + s.length, 0) / 1200
    expect(time('performer')).toBeGreaterThan(0.33)
    expect(time('performer')).toBeLessThan(0.7)
    expect(time('audience')).toBeGreaterThan(0.1)
    expect(time('clip')).toBeGreaterThan(0.1)
  })

  it('mixes quick bursts with long holds instead of ticking like a clock', () => {
    const lengths = show('groove', 600, new Director()).map((s) => s.length)
    expect(Math.min(...lengths)).toBeLessThan(1)
    expect(Math.max(...lengths)).toBeGreaterThan(6)
  })

  it('does not bring a scene back within the next few cuts', () => {
    const list = show('groove', 600, new Director()).map((s) => s.scene)
    // Clips and crowd shots cannot use cut-out scenes, so leave room for a small pool.
    list.forEach((s, i) => expect(list.slice(Math.max(0, i - 3), i)).not.toContain(s))
  })

  it('cuts faster as a build rises, and slows down in a breakdown', () => {
    const average = (x: { length: number }[]) => x.reduce((a, s) => a + s.length, 0) / x.length
    expect(average(show('build', 60, new Director(), 1))).toBeLessThan(1)
    expect(average(show('breakdown', 300, new Director()))).toBeGreaterThan(5)
  })

  it('puts the DJ on screen for the drop, whatever was showing', () => {
    const d = new Director()
    const cut = d.next(0.1, { ...none, drop: true }, 'drop', 1, { feeds, onAir: 101, mayCut: true, scenes, person: true })
    expect(cut?.feed).toBe(0)
  })

  it('leaves the operator alone: after a manual change, and with cutting turned off', () => {
    const d = new Director()
    d.touched()
    expect(show('groove', 7.9, d)).toHaveLength(0)
    const cuts = show('groove', 120, new Director(), 0, false, 1)
    expect(new Set(cuts.map((s) => s.kind))).toEqual(new Set(['audience']))
  })

  it('stops cutting when the music stops', () => {
    expect(show('silent', 60, new Director())).toHaveLength(0)
  })
})
