import type { ClockPongData, ConnectionState, WsEnvelope } from '../api/types.ts'
import type { ClockSync } from '../core/clockSync.ts'

export interface CrashWsClientOptions {
  clockSync: ClockSync
  onMessage: (envelope: WsEnvelope) => void
  onStateChange: (state: ConnectionState) => void
  onClockUpdated?: (rttMs: number | null, offsetMs: number) => void
}

function buildWsUrl(token: string | null): string {
  const configured = (import.meta.env.VITE_WS_URL as string | undefined)?.trim()
  let base: string
  if (configured) {
    base = configured
  } else {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
    base = `${protocol}//${window.location.host}/ws`
  }
  const url = new URL(base)
  if (token) {
    url.searchParams.set('token', token)
  } else {
    url.searchParams.delete('token')
  }
  return url.toString()
}

export class CrashWsClient {
  private readonly opts: CrashWsClientOptions
  private socket: WebSocket | null = null
  private token: string | null = null
  private closedManually = false
  private reconnectAttempt = 0
  private reqSeq = 0
  private pingSentAt = new Map<string, number>()

  private reconnectTimer: number | null = null
  private pingInterval: number | null = null
  private burstTimers: number[] = []

  constructor(opts: CrashWsClientOptions) {
    this.opts = opts
  }

  start(token: string | null): void {
    this.closedManually = false
    this.token = token
    document.addEventListener('visibilitychange', this.handleVisibility)
    this.connect(false)
  }

  setToken(token: string | null): void {
    if (this.token === token && this.socket && this.socket.readyState === WebSocket.OPEN) {
      return
    }
    this.token = token
    if (this.closedManually) return
    this.clearTimers()
    if (this.socket) {
      const old = this.socket
      this.socket = null
      old.onclose = null
      old.close(1000, 'auth-changed')
    }
    this.reconnectAttempt = 0
    this.connect(true)
  }

  stop(): void {
    this.closedManually = true
    document.removeEventListener('visibilitychange', this.handleVisibility)
    this.clearTimers()
    if (this.socket) {
      this.socket.onclose = null
      this.socket.close(1000, 'unmount')
      this.socket = null
    }
  }

  send(type: string, data?: unknown): string | null {
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) {
      return null
    }
    const reqId = `c_${++this.reqSeq}`
    const frame: WsEnvelope = {
      type,
      reqId,
      ts: Date.now(),
      data,
    }
    this.socket.send(JSON.stringify(frame))
    return reqId
  }

  sendClockPing(): void {
    const sentMs = Date.now()
    const reqId = this.send('clock:ping', { clientSentMs: sentMs })
    if (reqId) {
      this.pingSentAt.set(reqId, sentMs)
      if (this.pingSentAt.size > 32) {
        const firstKey = this.pingSentAt.keys().next().value
        if (firstKey) this.pingSentAt.delete(firstKey)
      }
    }
  }

  private readonly handleVisibility = (): void => {
    if (document.visibilityState === 'visible' && this.socket?.readyState === WebSocket.OPEN) {
      this.sendClockPing()
    }
  }

  private connect(isReconnect: boolean): void {
    this.opts.onStateChange(isReconnect ? 'reconnecting' : 'connecting')
    const ws = new WebSocket(buildWsUrl(this.token))
    this.socket = ws

    ws.onopen = () => {
      if (this.socket !== ws) return
      this.reconnectAttempt = 0
      this.opts.onStateChange('connected')
      this.startClockProbes()
    }

    ws.onmessage = (event) => {
      if (this.socket !== ws || typeof event.data !== 'string') return
      const recvMs = Date.now()
      let env: WsEnvelope
      try {
        env = JSON.parse(event.data) as WsEnvelope
      } catch {
        return
      }
      if (env.type === 'clock:pong' && env.data) {
        const data = env.data as ClockPongData
        const sentMs = (env.reqId && this.pingSentAt.get(env.reqId)) || data.clientSentMs
        if (env.reqId) this.pingSentAt.delete(env.reqId)
        if (typeof sentMs === 'number' && typeof data.serverNowMs === 'number') {
          this.opts.clockSync.recordPong(sentMs, recvMs, data.serverNowMs)
          this.opts.onClockUpdated?.(this.opts.clockSync.getRttMs(), this.opts.clockSync.getOffsetMs())
        }
        return
      }
      this.opts.onMessage(env)
    }

    ws.onerror = () => {
      // onclose handles reconnect transition.
    }

    ws.onclose = () => {
      if (this.socket !== ws) return
      this.socket = null
      this.clearTimers()
      if (this.closedManually) return
      this.scheduleReconnect()
    }
  }

  private startClockProbes(): void {
    this.clearTimers()
    this.sendClockPing()
    this.burstTimers.push(window.setTimeout(() => this.sendClockPing(), 150))
    this.burstTimers.push(window.setTimeout(() => this.sendClockPing(), 350))
    this.pingInterval = window.setInterval(() => this.sendClockPing(), 10_000)
  }

  private scheduleReconnect(): void {
    this.opts.onStateChange('reconnecting')
    const baseDelay = Math.min(5000, 500 * 2 ** this.reconnectAttempt)
    const jitter = Math.floor(Math.random() * 200)
    this.reconnectAttempt = Math.min(this.reconnectAttempt + 1, 6)
    this.reconnectTimer = window.setTimeout(() => this.connect(true), baseDelay + jitter)
  }

  private clearTimers(): void {
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer)
      this.reconnectTimer = null
    }
    if (this.pingInterval !== null) {
      window.clearInterval(this.pingInterval)
      this.pingInterval = null
    }
    for (const id of this.burstTimers) {
      window.clearTimeout(id)
    }
    this.burstTimers = []
  }
}
