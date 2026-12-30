export const CURRENCY_USD = 'USD'
export const DEFAULT_HOUSE_EDGE_PCT = 1
export const DEFAULT_MAX_CAP_X100 = 10_000_000
export const GROWTH_RATE_PER_MS = 0.00006
export const HASH_BITS = 52

const TWO_POW_52 = 1n << BigInt(HASH_BITS) // 4503599627370496n

/**
 * Converts an HMAC-SHA256 hex digest to a crash multiplier scaled by 100 (e.g. 250 = 2.50x)
 * using exact BigInt integer arithmetic matching bustabit-backend.
 */
export function computeCrashPointFromHmacHex(
  hmacHex: string,
  houseEdgePct: number = DEFAULT_HOUSE_EDGE_PCT,
  maxCapX100: number = DEFAULT_MAX_CAP_X100,
): number {
  if (!Number.isInteger(houseEdgePct) || houseEdgePct < 0 || houseEdgePct >= 100) {
    throw new RangeError('houseEdgePct must be an integer between 0 and 99')
  }
  if (!Number.isInteger(maxCapX100) || maxCapX100 < 100) {
    throw new RangeError('maxCapX100 must be an integer >= 100')
  }

  const clean = hmacHex.trim()
  if (clean.length < 13) {
    throw new Error('hmacHex must contain at least 13 hex characters')
  }
  const prefix = clean.slice(0, 13)
  if (!/^[0-9a-fA-F]{13}$/.test(prefix)) {
    throw new Error('hmacHex prefix must be valid hexadecimal')
  }

  const r = BigInt(`0x${prefix}`)
  const numerator = BigInt(100 - houseEdgePct) * TWO_POW_52
  const denom = TWO_POW_52 - r
  const raw = numerator / denom

  if (raw < 100n) return 100
  const cap = BigInt(maxCapX100)
  if (raw > cap) return maxCapX100
  return Number(raw)
}

/**
 * Returns floor(100 * exp(0.00006 * elapsedMs)), clamped to [100, DEFAULT_MAX_CAP_X100].
 */
export function multiplierAtElapsedMs(elapsedMs: number): number {
  if (elapsedMs <= 0) return 100
  const v = Math.floor(100 * Math.exp(GROWTH_RATE_PER_MS * elapsedMs))
  if (v < 100) return 100
  if (v > DEFAULT_MAX_CAP_X100) return DEFAULT_MAX_CAP_X100
  return v
}

/**
 * Returns ceil(ln(multX100 / 100) / 0.00006), clamped to >= 0.
 */
export function elapsedMsForMultiplier(multX100: number): number {
  if (multX100 <= 100) return 0
  return Math.ceil(Math.log(multX100 / 100) / GROWTH_RATE_PER_MS)
}

/**
 * Computes integer floor payout and profit in minor units (USD cents).
 */
export function calculatePayoutMinor(
  betMinor: number,
  cashoutX100: number,
): { payoutMinor: number; profitMinor: number } {
  if (!Number.isSafeInteger(betMinor) || betMinor <= 0) {
    throw new RangeError('betMinor must be a positive safe integer')
  }
  if (!Number.isSafeInteger(cashoutX100) || cashoutX100 < 100) {
    throw new RangeError('cashoutX100 must be an integer >= 100')
  }
  const payout = (BigInt(betMinor) * BigInt(cashoutX100)) / 100n
  if (payout > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new RangeError('payout exceeds safe integer precision')
  }
  const payoutMinor = Number(payout)
  return { payoutMinor, profitMinor: payoutMinor - betMinor }
}

export function formatMultiplier(multX100: number): string {
  return `${(multX100 / 100).toFixed(2)}x`
}

export function formatUsdMinor(amountMinor: number): string {
  return `$${(amountMinor / 100).toFixed(2)}`
}
