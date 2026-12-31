import { memo, useEffect, useRef, type RefObject } from 'react'
import type { LiveGameState } from '../api/types.ts'
import type { ClockSync } from '../core/clockSync.ts'
import {
  GROWTH_RATE_PER_MS,
  calculatePayoutMinor,
  elapsedMsForMultiplier,
  formatMultiplier,
  formatUsdMinor,
  multiplierAtElapsedMs,
} from '../core/math.ts'
import { computeChartBounds } from '../core/niceAxis.ts'

export interface CrashCanvasProps {
  liveRef: RefObject<LiveGameState>
  clockSync: ClockSync
  cashoutPayoutRef: RefObject<HTMLSpanElement | null>
}

interface Palette {
  bg: string
  grid: string
  text: string
  muted: string
  accent: string
  amber: string
  danger: string
  surface: string
}

function readPalette(): Palette {
  const meta = document.querySelector('meta[name="color-scheme"]')?.getAttribute('content')?.trim()
  const prefersDark =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches
  const isDark = meta === 'dark' || (meta !== 'light' && prefersDark)

  if (isDark) {
    return {
      bg: '#0e141b',
      grid: 'rgba(230, 237, 243, 0.08)',
      text: '#e6edf3',
      muted: '#8fa1b3',
      accent: '#34d399',
      amber: '#f59e0b',
      danger: '#f43f5e',
      surface: '#131a22',
    }
  }
  return {
    bg: '#f8fafc',
    grid: 'rgba(17, 28, 38, 0.08)',
    text: '#111c26',
    muted: '#526375',
    accent: '#047857',
    amber: '#b45309',
    danger: '#be123c',
    surface: '#ffffff',
  }
}

export const CrashCanvas = memo(function CrashCanvas({
  liveRef,
  clockSync,
  cashoutPayoutRef,
}: CrashCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)

  useEffect(() => {
    const container = containerRef.current
    const canvas = canvasRef.current
    if (!container || !canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    let width = 640
    let height = 360
    let dpr = Math.min(window.devicePixelRatio || 1, 3)

    const resize = () => {
      const rect = container.getBoundingClientRect()
      width = Math.max(240, Math.floor(rect.width))
      height = Math.max(200, Math.floor(rect.height))
      dpr = Math.min(window.devicePixelRatio || 1, 3)
      canvas.width = Math.floor(width * dpr)
      canvas.height = Math.floor(height * dpr)
      canvas.style.width = `${width}px`
      canvas.style.height = `${height}px`
    }
    resize()

    const ro = new ResizeObserver(resize)
    ro.observe(container)

    let rafId = 0
    let lastCashoutText = ''

    const padLeft = 58
    const padRight = 24
    const padTop = 26
    const padBottom = 36

    const drawFrame = () => {
      const live = liveRef.current
      const pal = readPalette()

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.fillStyle = pal.bg
      ctx.fillRect(0, 0, width, height)

      const plotW = Math.max(80, width - padLeft - padRight)
      const plotH = Math.max(80, height - padTop - padBottom)
      const originX = padLeft
      const originY = padTop + plotH

      const nowMs = clockSync.serverNowMs()
      let elapsedMs = 0
      let displayMult = 1.0

      if (live.state === 'RUNNING') {
        elapsedMs = live.startedAtMs > 0 ? Math.max(0, nowMs - live.startedAtMs) : 0
        displayMult = Math.exp(GROWTH_RATE_PER_MS * elapsedMs)
      } else if (live.state === 'CRASHED') {
        const crashedX100 = live.crashPointX100 >= 100 ? live.crashPointX100 : 100
        displayMult = crashedX100 / 100
        elapsedMs = elapsedMsForMultiplier(crashedX100)
      }

      const elapsedSec = elapsedMs / 1000
      const bounds = computeChartBounds(elapsedSec, displayMult)

      const toX = (sec: number) => originX + (sec / bounds.maxTimeSec) * plotW
      const toY = (mult: number) => originY - ((mult - 1) / (bounds.maxMult - 1)) * plotH

      // Grid lines & Nice Numbers ticks.
      ctx.lineWidth = 1
      ctx.font = '500 11px ui-monospace, SFMono-Regular, Menlo, monospace'

      ctx.textAlign = 'right'
      ctx.textBaseline = 'middle'
      for (const mTick of bounds.multTicks) {
        const y = Math.round(toY(mTick)) + 0.5
        ctx.strokeStyle = pal.grid
        ctx.beginPath()
        ctx.moveTo(originX, y)
        ctx.lineTo(originX + plotW, y)
        ctx.stroke()

        ctx.fillStyle = pal.muted
        const label = mTick >= 10 ? `${mTick.toFixed(0)}x` : `${mTick.toFixed(1)}x`
        ctx.fillText(label, originX - 8, y)
      }

      ctx.textAlign = 'center'
      ctx.textBaseline = 'top'
      for (const tTick of bounds.timeTicks) {
        const x = Math.round(toX(tTick)) + 0.5
        ctx.strokeStyle = pal.grid
        ctx.beginPath()
        ctx.moveTo(x, padTop)
        ctx.lineTo(x, originY)
        ctx.stroke()

        ctx.fillStyle = pal.muted
        ctx.fillText(`${tTick}s`, x, originY + 8)
      }

      // Optional auto-cashout dashed target line while bet is active.
      if (live.myBetStatus === 'ACTIVE' && live.myAutoCashoutX100 && live.myAutoCashoutX100 >= 101) {
        const targetMult = live.myAutoCashoutX100 / 100
        if (targetMult <= bounds.maxMult) {
          const ty = toY(targetMult)
          ctx.save()
          ctx.strokeStyle = pal.amber
          ctx.setLineDash([5, 5])
          ctx.lineWidth = 1.25
          ctx.beginPath()
          ctx.moveTo(originX, ty)
          ctx.lineTo(originX + plotW, ty)
          ctx.stroke()
          ctx.restore()

          ctx.fillStyle = pal.amber
          ctx.textAlign = 'right'
          ctx.textBaseline = 'bottom'
          ctx.fillText(`自動 ${formatMultiplier(live.myAutoCashoutX100)}`, originX + plotW - 4, ty - 4)
        }
      }

      // Axes frame.
      ctx.strokeStyle = pal.muted
      ctx.globalAlpha = 0.35
      ctx.beginPath()
      ctx.moveTo(originX, padTop)
      ctx.lineTo(originX, originY)
      ctx.lineTo(originX + plotW, originY)
      ctx.stroke()
      ctx.globalAlpha = 1

      // Exponential curve during RUNNING and CRASHED.
      if (live.state === 'RUNNING' || live.state === 'CRASHED') {
        const lineColor = live.state === 'CRASHED' ? pal.danger : pal.accent
        const steps = Math.max(2, Math.min(120, Math.ceil(elapsedSec * 18)))

        ctx.beginPath()
        ctx.moveTo(toX(0), toY(1))
        for (let i = 1; i <= steps; i++) {
          const s = (elapsedSec * i) / steps
          const m = Math.exp(GROWTH_RATE_PER_MS * s * 1000)
          ctx.lineTo(toX(s), toY(m))
        }
        const tipX = toX(elapsedSec)
        const tipY = toY(displayMult)

        ctx.strokeStyle = lineColor
        ctx.lineWidth = 3
        ctx.lineJoin = 'round'
        ctx.lineCap = 'round'
        ctx.stroke()

        // Subtle area fill under curve.
        ctx.lineTo(tipX, originY)
        ctx.lineTo(originX, originY)
        ctx.closePath()
        ctx.globalAlpha = 0.12
        ctx.fillStyle = lineColor
        ctx.fill()
        ctx.globalAlpha = 1

        // Curve tip indicator.
        ctx.beginPath()
        ctx.arc(tipX, tipY, 5, 0, Math.PI * 2)
        ctx.fillStyle = lineColor
        ctx.fill()

        // Player cashout marker dot if cashed out in this round.
        if (live.myBetStatus === 'CASHED_OUT' && live.myCashoutX100 && live.myCashoutX100 >= 100) {
          const coSec = elapsedMsForMultiplier(live.myCashoutX100) / 1000
          const coMult = live.myCashoutX100 / 100
          if (coSec <= bounds.maxTimeSec && coMult <= bounds.maxMult) {
            ctx.beginPath()
            ctx.arc(toX(coSec), toY(coMult), 5.5, 0, Math.PI * 2)
            ctx.fillStyle = pal.accent
            ctx.fill()
            ctx.strokeStyle = pal.bg
            ctx.lineWidth = 2
            ctx.stroke()
          }
        }
      }

      // Centered hero readout.
      const centerX = originX + plotW / 2
      const centerY = padTop + plotH * 0.44
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'

      const heroWaitSize = Math.round(Math.max(32, Math.min(52, width * 0.075)))
      const heroRunSize = Math.round(Math.max(40, Math.min(68, width * 0.095)))
      const heroCrashSize = Math.round(Math.max(30, Math.min(56, width * 0.072)))

      if (live.state === 'WAITING') {
        const totalWait = Math.max(1, live.bettingEndsAtMs - live.bettingStartsAtMs)
        const remainingMs = Math.max(0, live.bettingEndsAtMs - nowMs)
        const progress = Math.max(0, Math.min(1, remainingMs / totalWait))

        ctx.fillStyle = pal.muted
        ctx.font = '600 13px ui-sans-serif, system-ui, sans-serif'
        ctx.fillText(`第 #${live.roundId || '—'} 局準備中`, centerX, centerY - 36)

        ctx.fillStyle = pal.amber
        ctx.font = `700 ${heroWaitSize}px ui-monospace, SFMono-Regular, Menlo, monospace`
        ctx.fillText(`${(remainingMs / 1000).toFixed(1)}s`, centerX, centerY)

        const barW = Math.min(240, plotW * 0.65)
        const barX = centerX - barW / 2
        const barY = centerY + 38
        ctx.fillStyle = pal.grid
        ctx.fillRect(barX, barY, barW, 5)
        ctx.fillStyle = pal.amber
        ctx.fillRect(barX, barY, barW * progress, 5)
      } else if (live.state === 'RUNNING') {
        const multX100 = multiplierAtElapsedMs(Math.floor(elapsedMs))
        ctx.fillStyle = pal.text
        ctx.font = `700 ${heroRunSize}px ui-monospace, SFMono-Regular, Menlo, monospace`
        ctx.fillText(formatMultiplier(multX100), centerX, centerY)

        if (live.myBetStatus === 'ACTIVE' && live.myBetAmountMinor > 0) {
          const { payoutMinor, profitMinor } = calculatePayoutMinor(live.myBetAmountMinor, multX100)
          ctx.fillStyle = pal.accent
          ctx.font = '600 14px ui-monospace, SFMono-Regular, Menlo, monospace'
          ctx.fillText(`浮動淨利 +${formatUsdMinor(profitMinor)}`, centerX, centerY + 46)

          const payoutText = formatUsdMinor(payoutMinor)
          if (cashoutPayoutRef.current && payoutText !== lastCashoutText) {
            cashoutPayoutRef.current.textContent = payoutText
            lastCashoutText = payoutText
          }
        } else if (live.myBetStatus === 'CASHED_OUT' && live.myCashoutX100 && live.myPayoutMinor !== null) {
          ctx.fillStyle = pal.accent
          ctx.font = '600 14px ui-sans-serif, system-ui, sans-serif'
          ctx.fillText(
            `已於 ${formatMultiplier(live.myCashoutX100)} 跳車 · ${formatUsdMinor(live.myPayoutMinor)}`,
            centerX,
            centerY + 46,
          )
        }
      } else {
        const cp = live.crashPointX100 >= 100 ? live.crashPointX100 : 100
        ctx.fillStyle = pal.danger
        ctx.font = '700 13px ui-sans-serif, system-ui, sans-serif'
        ctx.fillText(`第 #${live.roundId} 局已爆點`, centerX, centerY - 38)

        ctx.font = `700 ${heroCrashSize}px ui-monospace, SFMono-Regular, Menlo, monospace`
        ctx.fillText(`CRASHED @ ${formatMultiplier(cp)}`, centerX, centerY)

        if (live.myBetStatus === 'CASHED_OUT' && live.myCashoutX100 && live.myPayoutMinor !== null) {
          ctx.fillStyle = pal.accent
          ctx.font = '600 14px ui-sans-serif, system-ui, sans-serif'
          ctx.fillText(
            `本局成功跳車 ${formatMultiplier(live.myCashoutX100)} · ${formatUsdMinor(live.myPayoutMinor)}`,
            centerX,
            centerY + 42,
          )
        } else if (live.myBetStatus === 'BUSTED') {
          ctx.fillStyle = pal.danger
          ctx.font = '600 14px ui-sans-serif, system-ui, sans-serif'
          ctx.fillText('本局未及跳車', centerX, centerY + 42)
        }
      }

      rafId = window.requestAnimationFrame(drawFrame)
    }

    rafId = window.requestAnimationFrame(drawFrame)

    return () => {
      window.cancelAnimationFrame(rafId)
      ro.disconnect()
    }
  }, [liveRef, clockSync, cashoutPayoutRef])

  return (
    <div ref={containerRef} className="canvas-card" aria-label="即時賠率成長曲線">
      <canvas ref={canvasRef} className="crash-canvas" data-testid="crash-canvas" />
    </div>
  )
})
