import { describe, expect, it } from 'vitest'
import { computeChartBounds, computeNiceTicks } from '../src/core/niceAxis.ts'

describe('niceAxis', () => {
  it('computes crisp baseline ticks at default 0-10s and 1.0x-2.0x bounds', () => {
    const b = computeChartBounds(2.5, 1.25)
    expect(b.maxTimeSec).toBe(10)
    expect(b.maxMult).toBe(2)
    expect(b.timeTicks).toEqual([0, 2, 4, 6, 8, 10])
    expect(b.multTicks).toEqual([1, 1.2, 1.4, 1.6, 1.8, 2])
  })

  it('expands smoothly for mid and extreme multipliers without NaNs', () => {
    const mid = computeChartBounds(42, 12.5)
    expect(mid.maxTimeSec).toBeGreaterThan(42)
    expect(mid.maxMult).toBeGreaterThan(12.5)
    expect(mid.timeTicks.length).toBeGreaterThanOrEqual(2)
    expect(mid.multTicks.length).toBeGreaterThanOrEqual(2)
    expect(mid.multTicks.every((n) => Number.isFinite(n) && n >= 1)).toBe(true)

    const high = computeChartBounds(83.5, 150)
    expect(high.maxMult).toBeGreaterThan(150)
    expect(high.multTicks.every((n) => Number.isFinite(n) && n >= 1)).toBe(true)
    expect(high.timeTicks.every((n) => Number.isFinite(n) && n >= 0)).toBe(true)
  })

  it('handles degenerate equal bounds gracefully', () => {
    expect(computeNiceTicks(1, 1, 5)).toEqual([1])
  })
})
