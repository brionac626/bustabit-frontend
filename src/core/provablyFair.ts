import {
  DEFAULT_HOUSE_EDGE_PCT,
  DEFAULT_MAX_CAP_X100,
  computeCrashPointFromHmacHex,
} from './math.ts'

const encoder = new TextEncoder()

function getSubtle(): SubtleCrypto {
  const subtle = globalThis.crypto?.subtle
  if (!subtle) {
    throw new Error('Web Crypto API (crypto.subtle) is unavailable in this environment')
  }
  return subtle
}

function bytesToHex(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer)
  let out = ''
  for (let i = 0; i < bytes.length; i += 1) {
    out += bytes[i].toString(16).padStart(2, '0')
  }
  return out
}

/**
 * Returns lowercase hex SHA256(UTF8(seedHex)).
 */
export async function nextChainHash(seedHex: string): Promise<string> {
  const digest = await getSubtle().digest('SHA-256', encoder.encode(seedHex))
  return bytesToHex(digest)
}

/**
 * Verifies whether SHA256(gameHashHex) equals previousHashHex.
 */
export async function verifyChainLink(
  gameHashHex: string,
  previousHashHex: string,
): Promise<boolean> {
  const computed = await nextChainHash(gameHashHex.trim().toLowerCase())
  const expected = previousHashHex.trim().toLowerCase()
  if (computed.length !== expected.length) return false
  let diff = 0
  for (let i = 0; i < computed.length; i += 1) {
    diff |= computed.charCodeAt(i) ^ expected.charCodeAt(i)
  }
  return diff === 0
}

/**
 * Returns lowercase hex HMAC-SHA256(key = UTF8(saltHex), message = UTF8(gameHashHex)).
 */
export async function computeHmacSha256Hex(
  gameHashHex: string,
  saltHex: string,
): Promise<string> {
  const subtle = getSubtle()
  const key = await subtle.importKey(
    'raw',
    encoder.encode(saltHex),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const signature = await subtle.sign('HMAC', key, encoder.encode(gameHashHex))
  return bytesToHex(signature)
}

/**
 * Independently computes the crash multiplier (x100) using Web Crypto API.
 */
export async function computeCrashPointX100(
  gameHashHex: string,
  saltHex: string,
  houseEdgePct: number = DEFAULT_HOUSE_EDGE_PCT,
  maxCapX100: number = DEFAULT_MAX_CAP_X100,
): Promise<number> {
  const hmacHex = await computeHmacSha256Hex(gameHashHex, saltHex)
  return computeCrashPointFromHmacHex(hmacHex, houseEdgePct, maxCapX100)
}
