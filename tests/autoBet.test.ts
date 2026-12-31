import { describe, expect, it } from 'vitest'
import {
  type AutoBetConfig,
  computeNextBetAfterOutcome,
  createInitialAutoBetState,
} from '../src/core/autoBet.ts'

const baseCfg: AutoBetConfig = {
  baseBetMinor: 1000,
  autoCashoutX100: 200,
  onWinAction: 'reset',
  onWinIncreasePct: 0,
  onLossAction: 'increase',
  onLossIncreasePct: 100,
  maxRounds: 5,
  stopProfitMinor: 3000,
  stopLossMinor: 4000,
  maxBetMinor: 3500,
}

describe('Auto-Bet strategy machine', () => {
  it('doubles on loss (Martingale), caps at maxBetMinor, and resets on win', () => {
    let st = createInitialAutoBetState(baseCfg)
    st = computeNextBetAfterOutcome(st, baseCfg, { won: false, wagerMinor: 1000, profitMinor: 0, balanceMinor: 20000 })
    expect(st.running).toBe(true)
    expect(st.nextBetMinor).toBe(2000)
    expect(st.losses).toBe(1)

    // Next loss would double to 4000, capped to 3500.
    st = computeNextBetAfterOutcome(st, baseCfg, { won: false, wagerMinor: 2000, profitMinor: 0, balanceMinor: 18000 })
    expect(st.running).toBe(true)
    expect(st.nextBetMinor).toBe(3500)
    expect(st.netProfitMinor).toBe(-3000)

    // Win resets back to baseBetMinor.
    st = computeNextBetAfterOutcome(st, baseCfg, { won: true, wagerMinor: 3500, profitMinor: 3500, balanceMinor: 21500 })
    expect(st.running).toBe(true)
    expect(st.nextBetMinor).toBe(1000)
    expect(st.netProfitMinor).toBe(500)
    expect(st.wins).toBe(1)
  })

  it('stops accurately on stop profit guardrail', () => {
    const st = createInitialAutoBetState(baseCfg)
    const next = computeNextBetAfterOutcome(st, baseCfg, {
      won: true,
      wagerMinor: 1000,
      profitMinor: 3000,
      balanceMinor: 15000,
    })
    expect(next.running).toBe(false)
    expect(next.stopReason).toContain('止盈')
  })

  it('stops accurately on stop loss guardrail', () => {
    const st = createInitialAutoBetState(baseCfg)
    const next = computeNextBetAfterOutcome(st, baseCfg, {
      won: false,
      wagerMinor: 4000,
      profitMinor: 0,
      balanceMinor: 10000,
    })
    expect(next.running).toBe(false)
    expect(next.stopReason).toContain('止損')
  })

  it('stops accurately on max rounds guardrail', () => {
    const cfg: AutoBetConfig = { ...baseCfg, maxRounds: 1, stopProfitMinor: 0, stopLossMinor: 0 }
    const st = createInitialAutoBetState(cfg)
    const next = computeNextBetAfterOutcome(st, cfg, {
      won: true,
      wagerMinor: 1000,
      profitMinor: 10,
      balanceMinor: 10010,
    })
    expect(next.running).toBe(false)
    expect(next.roundsPlayed).toBe(1)
    expect(next.stopReason).toContain('1 局')
  })

  it('stops when balance is insufficient for next adjusted bet', () => {
    const cfg: AutoBetConfig = { ...baseCfg, stopProfitMinor: 0, stopLossMinor: 0 }
    const st = createInitialAutoBetState(cfg)
    const next = computeNextBetAfterOutcome(st, cfg, {
      won: false,
      wagerMinor: 1000,
      profitMinor: 0,
      balanceMinor: 1500, // less than doubled 2000
    })
    expect(next.running).toBe(false)
    expect(next.stopReason).toContain('餘額不足')
  })

  it('supports increasing bet on win', () => {
    const cfg: AutoBetConfig = { ...baseCfg, onWinAction: 'increase', onWinIncreasePct: 50, stopProfitMinor: 0 }
    const st = createInitialAutoBetState(cfg)
    const next = computeNextBetAfterOutcome(st, cfg, {
      won: true,
      wagerMinor: 1000,
      profitMinor: 1000,
      balanceMinor: 11000,
    })
    expect(next.running).toBe(true)
    expect(next.nextBetMinor).toBe(1500)
  })
})
