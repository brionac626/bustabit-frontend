interface ClockSample {
  rttMs: number
  offsetMs: number
}

/**
 * NTP-style rolling clock filter selecting the offset from the lowest-RTT sample
 * across the most recent window (default 7 probes).
 */
export class ClockSync {
  private readonly maxSamples: number
  private samples: ClockSample[] = []
  private bestOffsetMs = 0
  private bestRttMs = Number.POSITIVE_INFINITY
  private hasPongSample = false

  constructor(maxSamples = 7) {
    this.maxSamples = Math.max(1, maxSamples)
  }

  recordPong(clientSentMs: number, clientRecvMs: number, serverNowMs: number): void {
    const rttMs = Math.max(0, clientRecvMs - clientSentMs)
    const midpoint = clientSentMs + rttMs / 2
    const offsetMs = serverNowMs - midpoint

    this.samples.push({ rttMs, offsetMs })
    if (this.samples.length > this.maxSamples) {
      this.samples.shift()
    }
    this.hasPongSample = true

    let best = this.samples[0]
    for (let i = 1; i < this.samples.length; i++) {
      if (this.samples[i].rttMs < best.rttMs) {
        best = this.samples[i]
      }
    }
    this.bestOffsetMs = best.offsetMs
    this.bestRttMs = best.rttMs
  }

  /**
   * Gently nudges clock offset from low-frequency server heartbeats if drift exceeds 100ms,
   * or seeds initial offset before the first clock:pong arrives.
   */
  nudgeFromHeartbeat(serverNowMs: number, clientRecvMs: number = Date.now()): void {
    const directOffset = serverNowMs - clientRecvMs
    if (!this.hasPongSample) {
      this.bestOffsetMs = directOffset
      return
    }
    const diff = directOffset - this.bestOffsetMs
    if (Math.abs(diff) > 100) {
      this.bestOffsetMs += diff * 0.25
    }
  }

  getOffsetMs(): number {
    return this.bestOffsetMs
  }

  getRttMs(): number | null {
    return this.hasPongSample ? this.bestRttMs : null
  }

  getSampleCount(): number {
    return this.samples.length
  }

  serverNowMs(clientNowMs: number = Date.now()): number {
    return clientNowMs + this.bestOffsetMs
  }

  elapsedMs(startedAtMs: number, clientNowMs: number = Date.now()): number {
    if (startedAtMs <= 0) return 0
    return Math.max(0, this.serverNowMs(clientNowMs) - startedAtMs)
  }

  reset(): void {
    this.samples = []
    this.bestOffsetMs = 0
    this.bestRttMs = Number.POSITIVE_INFINITY
    this.hasPongSample = false
  }
}
