import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  CURRENCY_USD,
  DEFAULT_HOUSE_EDGE_PCT,
  DEFAULT_MAX_CAP_X100,
  GROWTH_RATE_PER_MS,
  HASH_BITS,
  calculatePayoutMinor,
  computeCrashPointFromHmacHex,
  elapsedMsForMultiplier,
  formatSignedUsdMinor,
  multiplierAtElapsedMs,
  parseUsdToMinor,
} from '../src/core/math.ts'
import {
  computeCrashPointX100,
  computeHmacSha256Hex,
  nextChainHash,
  verifyChainLink,
} from '../src/core/provablyFair.ts'

interface GoldenVectors {
  specVersion: string
  constants: {
    currency: string
    houseEdgePct: number
    maxCapX100: number
    growthRatePerMs: number
    hashBits: number
  }
  hashChain: {
    terminalSeed: string
    saltHex: string
    terminatingHash: string
    hashes: Array<{ index: number; hash: string }>
  }
  crashPoints: Array<{
    label: string
    gameHashHex: string
    saltHex: string
    hmacHex: string
    expectedCrashPointX100: number
  }>
  rawHmacVectors: Array<{
    label: string
    hmacHex: string
    expectedCrashPointX100: number
  }>
  growthCurve: Array<{
    elapsedMs: number
    expectedMultiplierX100: number
  }>
  inverseGrowth: Array<{
    multiplierX100: number
    expectedElapsedMs: number
  }>
  payouts: Array<{
    label: string
    betMinor: number
    cashoutX100: number
    expectedPayoutMinor: number
    expectedProfitMinor: number
  }>
}

const raw = readFileSync(
  resolve(process.cwd(), 'tests/fixtures/game-math-and-vectors.json'),
  'utf-8',
)
const vectors: GoldenVectors = JSON.parse(raw)

describe('Golden test vectors parity (bustabit-hub v1.0.0)', () => {
  it('matches canonical constants', () => {
    expect(vectors.constants.currency).toBe(CURRENCY_USD)
    expect(vectors.constants.houseEdgePct).toBe(DEFAULT_HOUSE_EDGE_PCT)
    expect(vectors.constants.maxCapX100).toBe(DEFAULT_MAX_CAP_X100)
    expect(vectors.constants.growthRatePerMs).toBe(GROWTH_RATE_PER_MS)
    expect(vectors.constants.hashBits).toBe(HASH_BITS)
  })

  it('verifies reverse SHA-256 hash chain links', async () => {
    const byIndex = new Map(vectors.hashChain.hashes.map((h) => [h.index, h.hash]))
    expect(byIndex.get(0)).toBe(vectors.hashChain.terminatingHash)

    for (let i = 1; i < vectors.hashChain.hashes.length; i += 1) {
      const child = byIndex.get(i)!
      const parent = byIndex.get(i - 1)!
      expect(await nextChainHash(child)).toBe(parent)
      expect(await verifyChainLink(child, parent)).toBe(true)
    }
    expect(await verifyChainLink(byIndex.get(1)!, byIndex.get(2)!)).toBe(false)
  })

  it('computes exact HMAC-SHA256 digests and crash points', async () => {
    for (const tc of vectors.crashPoints) {
      expect(await computeHmacSha256Hex(tc.gameHashHex, tc.saltHex)).toBe(tc.hmacHex)
      const cp = await computeCrashPointX100(
        tc.gameHashHex,
        tc.saltHex,
        vectors.constants.houseEdgePct,
        vectors.constants.maxCapX100,
      )
      expect(cp, tc.label).toBe(tc.expectedCrashPointX100)
    }
  })

  it('handles exact raw HMAC boundary vectors', () => {
    for (const tc of vectors.rawHmacVectors) {
      const cp = computeCrashPointFromHmacHex(
        tc.hmacHex,
        vectors.constants.houseEdgePct,
        vectors.constants.maxCapX100,
      )
      expect(cp, tc.label).toBe(tc.expectedCrashPointX100)
    }
  })

  it('matches exponential growth curve vectors', () => {
    for (const tc of vectors.growthCurve) {
      expect(multiplierAtElapsedMs(tc.elapsedMs), `${tc.elapsedMs}ms`).toBe(
        tc.expectedMultiplierX100,
      )
    }
  })

  it('matches inverse growth curve vectors', () => {
    for (const tc of vectors.inverseGrowth) {
      expect(elapsedMsForMultiplier(tc.multiplierX100), `${tc.multiplierX100}x100`).toBe(
        tc.expectedElapsedMs,
      )
    }
  })

  it('matches integer floor payout vectors', () => {
    for (const tc of vectors.payouts) {
      const result = calculatePayoutMinor(tc.betMinor, tc.cashoutX100)
      expect(result.payoutMinor, `${tc.label}:payout`).toBe(tc.expectedPayoutMinor)
      expect(result.profitMinor, `${tc.label}:profit`).toBe(tc.expectedProfitMinor)
    }
  })

  it('parses USD decimal strings strictly into integer cents', () => {
    expect(parseUsdToMinor('100')).toBe(10000)
    expect(parseUsdToMinor(' 25.5 ')).toBe(2550)
    expect(parseUsdToMinor('1.05')).toBe(105)
    expect(parseUsdToMinor('0')).toBeNull()
    expect(parseUsdToMinor('-5')).toBeNull()
    expect(parseUsdToMinor('1.234')).toBeNull()
    expect(parseUsdToMinor('abc')).toBeNull()
  })

  it('formats signed USD minor deltas', () => {
    expect(formatSignedUsdMinor(5000)).toBe('+$50.00')
    expect(formatSignedUsdMinor(-2550)).toBe('-$25.50')
    expect(formatSignedUsdMinor(0)).toBe('$0.00')
  })
})
