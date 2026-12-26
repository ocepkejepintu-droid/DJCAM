import { describe, expect, it } from 'vitest'
import { OUTPUT_DEFAULTS, PANELS, placeOf, problemWith, renderSize, shapeOf, wallPixels, type OutputSettings } from '../src/output'

const hd = { w: 1920, h: 1080 }
const led = (o: Partial<OutputSettings>): OutputSettings => ({ ...OUTPUT_DEFAULTS, kind: 'led', ...o })

describe('second screen', () => {
  it('fills a projector, in the projector\'s own shape', () => {
    const o = { ...OUTPUT_DEFAULTS }
    expect(placeOf(o, { w: 1280, h: 800 })).toEqual({ x: 0, y: 0, w: 1280, h: 800 })
    expect(shapeOf(o, { w: 1280, h: 800 })).toEqual({ w: 1280, h: 800 })
  })

  it('puts an LED wall pixel for pixel where its processor reads it', () => {
    expect(placeOf(led({ width: 1536, height: 384, x: 64, y: 32 }), hd)).toEqual({ x: 64, y: 32, w: 1536, h: 384 })
  })

  it('fills the signal for a processor that scales, but draws in the shape of the wall', () => {
    const o = led({ width: 1536, height: 384, fit: 'stretch' })
    expect(placeOf(o, hd)).toEqual({ x: 0, y: 0, ...hd })
    expect(shapeOf(o, hd)).toEqual({ w: 1536, h: 384 })
  })

  it('warns when part of the wall falls outside the signal', () => {
    expect(problemWith(led({ width: 1920, height: 1080 }), hd)).toBe('')
    expect(problemWith(led({ width: 1900, height: 400, x: 40 }), hd)).toContain('1920 × 1080')
    expect(problemWith(led({ width: 3840, height: 400, fit: 'stretch' }), hd)).toBe('')
  })

  it('draws at the wall\'s own pixels when it can, larger for tiny walls, smaller for huge ones', () => {
    expect(renderSize({ w: 1536, h: 384 }, 720, 1)).toEqual({ w: 1536, h: 384 })
    expect(renderSize(hd, 720, 1)).toEqual({ w: 1280, h: 720 })
    expect(renderSize({ w: 384, h: 192 }, 720, 1)).toEqual({ w: 768, h: 384 })
    const huge = renderSize({ w: 7680, h: 1080 }, 720, 1)
    expect(huge.w * huge.h).toBeLessThan(1280 * 720 * 1.01)
    expect(huge.w / huge.h).toBeCloseTo(7680 / 1080, 1)
  })

  it('works out wall pixels from metres and panel type', () => {
    const p39 = PANELS.find((p) => p.name === 'P3.9')!.perMetre
    expect([wallPixels(6, p39), wallPixels(3, p39)]).toEqual([1536, 768])
    expect(wallPixels(0.5, PANELS.find((p) => p.name === 'P2.9')!.perMetre)).toBe(168)
  })
})
