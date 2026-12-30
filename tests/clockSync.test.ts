import { describe, expect, it } from 'vitest'
import { ClockSync } from '../src/core/clockSync.ts'

describe('ClockSync', () => {
  it('selects the lowest-RTT sample and ignores noisy high-RTT spikes', () => {
    const sync = new ClockSync(7)
    // True server offset is +500ms; low-RTT sample (10ms) measures +500ms.
    sync.recordPong(1000, 1010, 1505)
    // Noisy high-RTT spike (400ms) yields distorted offset +300ms.
    sync.recordPong(2000, 2400, 2500)
    // Another medium-RTT sample (80ms) yields +520ms.
    sync.recordPong(3000, 3080, 3560)

    expect(sync.getSampleCount()).toBe(3)
    expect(sync.getRttMs()).toBe(10)
    expect(sync.getOffsetMs()).toBe(500)
    expect(sync.elapsedMs(1400, 1000)).toBe(100)
  })

  it('caps rolling window at 7 samples and evicts old lowest-RTT sample', () => {
    const sync = new ClockSync(7)
    sync.recordPong(0, 4, 102) // offset 100, rtt 4 (will be evicted)
    for (let i = 1; i <= 7; i++) {
      sync.recordPong(i * 1000, i * 1000 + 20, i * 1000 + 10 + 250) // offset 250, rtt 20
    }
    expect(sync.getSampleCount()).toBe(7)
    expect(sync.getRttMs()).toBe(20)
    expect(sync.getOffsetMs()).toBe(250)
  })

  it('uses heartbeat to initialize or gently nudge severe drift', () => {
    const sync = new ClockSync(7)
    sync.nudgeFromHeartbeat(5500, 5000)
    expect(sync.getOffsetMs()).toBe(500)

    // First pong overrides fallback cleanly.
    sync.recordPong(1000, 1020, 1010 - 500) // offset -500
    expect(sync.getOffsetMs()).toBe(-500)

    // Small drift (<100ms) ignored.
    sync.nudgeFromHeartbeat(1000 - 450, 1000)
    expect(sync.getOffsetMs()).toBe(-500)

    // Large drift (>100ms) nudged by 25%.
    sync.nudgeFromHeartbeat(1000 - 100, 1000) // diff = +400 -> +100
    expect(sync.getOffsetMs()).toBe(-400)
  })
})
