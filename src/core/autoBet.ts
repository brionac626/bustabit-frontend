export type AutoBetAction = 'reset' | 'increase'

export interface AutoBetConfig {
  baseBetMinor: number
  autoCashoutX100: number
  onWinAction: AutoBetAction
  onWinIncreasePct: number
  onLossAction: AutoBetAction
  onLossIncreasePct: number
  maxRounds: number // 0 = unlimited
  stopProfitMinor: number // 0 = disabled
  stopLossMinor: number // 0 = disabled
  maxBetMinor: number
}

export interface AutoBetState {
  running: boolean
  roundsPlayed: number
  wins: number
  losses: number
  netProfitMinor: number
  nextBetMinor: number
  stopReason: string | null
}

export const MIN_BET_MINOR = 100
export const DEFAULT_MAX_BET_MINOR = 50_000 // $500.00 safety cap

export const DEFAULT_AUTO_BET_CONFIG: AutoBetConfig = {
  baseBetMinor: 1000, // $10.00
  autoCashoutX100: 200, // 2.00x
  onWinAction: 'reset',
  onWinIncreasePct: 0,
  onLossAction: 'reset',
  onLossIncreasePct: 100,
  maxRounds: 10,
  stopProfitMinor: 5000, // $50.00
  stopLossMinor: 5000, // $50.00
  maxBetMinor: DEFAULT_MAX_BET_MINOR,
}

export function createInitialAutoBetState(config: AutoBetConfig): AutoBetState {
  const clamped = Math.max(MIN_BET_MINOR, Math.min(config.maxBetMinor, Math.round(config.baseBetMinor)))
  return {
    running: true,
    roundsPlayed: 0,
    wins: 0,
    losses: 0,
    netProfitMinor: 0,
    nextBetMinor: clamped,
    stopReason: null,
  }
}

/**
 * Pure state transition after a round settles for the active auto-bet wager.
 * Evaluates guardrails in strict order: Stop Profit -> Stop Loss -> Max Rounds -> Max Bet / Adjustment -> Balance.
 */
export function computeNextBetAfterOutcome(
  state: AutoBetState,
  config: AutoBetConfig,
  outcome: { won: boolean; wagerMinor: number; profitMinor: number; balanceMinor: number },
): AutoBetState {
  const roundsPlayed = state.roundsPlayed + 1
  const wins = state.wins + (outcome.won ? 1 : 0)
  const losses = state.losses + (outcome.won ? 0 : 1)
  const delta = outcome.won ? outcome.profitMinor : -outcome.wagerMinor
  const netProfitMinor = state.netProfitMinor + delta

  if (config.stopProfitMinor > 0 && netProfitMinor >= config.stopProfitMinor) {
    return {
      running: false,
      roundsPlayed,
      wins,
      losses,
      netProfitMinor,
      nextBetMinor: config.baseBetMinor,
      stopReason: `已達止盈目標（+$${(netProfitMinor / 100).toFixed(2)}）`,
    }
  }

  if (config.stopLossMinor > 0 && -netProfitMinor >= config.stopLossMinor) {
    return {
      running: false,
      roundsPlayed,
      wins,
      losses,
      netProfitMinor,
      nextBetMinor: config.baseBetMinor,
      stopReason: `已達止損上限（-$${(Math.abs(netProfitMinor) / 100).toFixed(2)}）`,
    }
  }

  if (config.maxRounds > 0 && roundsPlayed >= config.maxRounds) {
    return {
      running: false,
      roundsPlayed,
      wins,
      losses,
      netProfitMinor,
      nextBetMinor: config.baseBetMinor,
      stopReason: `已完成設定的 ${config.maxRounds} 局自動下注`,
    }
  }

  let candidate = config.baseBetMinor
  if (outcome.won) {
    if (config.onWinAction === 'increase' && config.onWinIncreasePct > 0) {
      candidate = Math.round(outcome.wagerMinor * (1 + config.onWinIncreasePct / 100))
    }
  } else if (config.onLossAction === 'increase' && config.onLossIncreasePct > 0) {
    candidate = Math.round(outcome.wagerMinor * (1 + config.onLossIncreasePct / 100))
  }

  const maxCap = Math.max(MIN_BET_MINOR, config.maxBetMinor)
  const nextBetMinor = Math.max(MIN_BET_MINOR, Math.min(maxCap, candidate))

  if (outcome.balanceMinor < nextBetMinor) {
    return {
      running: false,
      roundsPlayed,
      wins,
      losses,
      netProfitMinor,
      nextBetMinor,
      stopReason: `餘額不足以支付下一注 $${(nextBetMinor / 100).toFixed(2)}`,
    }
  }

  return {
    running: true,
    roundsPlayed,
    wins,
    losses,
    netProfitMinor,
    nextBetMinor,
    stopReason: null,
  }
}
