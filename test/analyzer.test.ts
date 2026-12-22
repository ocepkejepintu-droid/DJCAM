import { describe, expect, it } from 'vitest'
import { makeBeat } from '../src/audio/testBeat'
import { listen, score, throughLaptopMic } from './score'

const RATE = 48000
const TRACKS = [
  { name: 'breakbeat, offbeat bass', bpm: 138, bass: 'offbeat' },
  { name: 'breakbeat, rolling bass', bpm: 138, bass: 'rolling' },
  { name: 'drum and bass, rolling bass', bpm: 174, bass: 'rolling' },
  { name: 'drum and bass, drums only', bpm: 174, bass: 'none' },
] as const

for (const t of TRACKS) {
  describe(t.name, () => {
    const beat = makeBeat({ bpm: t.bpm, rate: RATE, bass: t.bass })
    const inputs = [
      { via: 'mixer cable', x: beat.samples, recall: 0.97, snare: 0.97, precision: 0.95 },
      { via: 'laptop mic', x: throughLaptopMic(beat.samples, RATE), recall: 0.97, snare: 0.8, precision: 0.9 },
    ]
    for (const { via, x, recall, snare, precision } of inputs) {
      it(`hears every hit, on time, through a ${via}`, () => {
        const frames = listen(x, RATE)
        for (const kind of ['kick', 'snare', 'hat'] as const) {
          const s = score(beat, frames, kind)
          expect(s.recall, `${kind} found`).toBeGreaterThanOrEqual(kind === 'snare' ? snare : recall)
          expect(s.precision, `${kind} correct`).toBeGreaterThanOrEqual(precision)
          expect(s.worstMs, `${kind} delay`).toBeLessThan(34)
        }
      })

      it(`calls the drop once, on the beat, through a ${via}`, () => {
        const frames = listen(x, RATE)
        const drops = frames.filter((f) => f.drop > 0)
        expect(drops).toHaveLength(1)
        expect(Math.abs(drops[0].time - beat.dropTime)).toBeLessThan(0.25)
        const before = frames.filter((f) => f.time > beat.dropTime - 1 && f.time < beat.dropTime - 0.2)
        expect(before.every((f) => f.section === 'build')).toBe(true)
      })
    }
  })
}

it('stays still when there is no music, only room noise', () => {
  let s = 99
  const noise = new Float32Array(RATE * 20).map(() => (((s = (s * 16807) % 2147483647) / 2147483647) * 2 - 1) * 0.002)
  const frames = listen(noise, RATE)
  expect(frames.flatMap((f) => f.hits)).toHaveLength(0)
  expect(frames.at(-1)!.section).toBe('silent')
})

it('recovers when the DJ turns the volume down a lot', () => {
  const beat = makeBeat({ bpm: 138, rate: RATE, bars: [32, 0, 0] })
  const half = beat.samples.length / 2
  const x = beat.samples.map((v, i) => (i < half ? v : v * 0.25))
  const s = score(beat, listen(x, RATE), 'kick', half / RATE + 12)
  expect(s.recall).toBeGreaterThan(0.95)
})

it('works at 44.1 kHz too', () => {
  const beat = makeBeat({ bpm: 138, rate: 44100 })
  const s = score(beat, listen(beat.samples, 44100), 'kick')
  expect(s.recall).toBeGreaterThan(0.97)
  expect(s.precision).toBeGreaterThan(0.95)
})
