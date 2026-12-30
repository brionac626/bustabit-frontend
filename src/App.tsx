import { useMemo, useState } from 'react'
import {
  CURRENCY_USD,
  DEFAULT_HOUSE_EDGE_PCT,
  DEFAULT_MAX_CAP_X100,
  GROWTH_RATE_PER_MS,
  calculatePayoutMinor,
  elapsedMsForMultiplier,
  formatMultiplier,
  formatUsdMinor,
  multiplierAtElapsedMs,
} from './core/math.ts'

export function App() {
  const [elapsedMs, setElapsedMs] = useState(11553)
  const [betDollars, setBetDollars] = useState(10)

  const preview = useMemo(() => {
    const safeElapsed = Number.isFinite(elapsedMs) && elapsedMs >= 0 ? Math.floor(elapsedMs) : 0
    const multX100 = multiplierAtElapsedMs(safeElapsed)
    const betMinor = Math.max(100, Math.round((Number.isFinite(betDollars) ? betDollars : 1) * 100))
    const payout = calculatePayoutMinor(betMinor, multX100)
    const timeTo2x = elapsedMsForMultiplier(200)
    return { safeElapsed, multX100, betMinor, payout, timeTo2x }
  }, [elapsedMs, betDollars])

  return (
    <main className="shell">
      <header className="header">
        <p className="eyebrow">bustabit-frontend / Milestone M0</p>
        <h1>Bustabit Demo 前端骨架</h1>
        <p className="lead">
          React + Vite + TypeScript 契約驗證殼層。60fps Canvas 曲線、WebSocket 即時同步與下注介面將於 M2 實作。
        </p>
      </header>

      <section className="grid" aria-label="共享數學契約常數">
        <article className="card">
          <span className="card-label">幣別與單位</span>
          <strong className="card-value">{CURRENCY_USD} cents</strong>
        </article>
        <article className="card">
          <span className="card-label">莊家優勢（RTP 99%）</span>
          <strong className="card-value tabular-nums">{DEFAULT_HOUSE_EDGE_PCT}%</strong>
        </article>
        <article className="card">
          <span className="card-label">成長係數 k</span>
          <strong className="card-value tabular-nums">{GROWTH_RATE_PER_MS} / ms</strong>
        </article>
        <article className="card">
          <span className="card-label">最大倍率上限</span>
          <strong className="card-value tabular-nums">{formatMultiplier(DEFAULT_MAX_CAP_X100)}</strong>
        </article>
      </section>

      <section className="sandbox" aria-labelledby="math-check-heading">
        <h2 id="math-check-heading">M0 數學核心即時試算</h2>
        <p>
          使用與 <code>bustabit-backend</code>（Go 1.27.5）完全一致的確定性公式與整數 Floor 賠付規則（到達 2.00x 需{' '}
          <span className="tabular-nums">{preview.timeTo2x}</span> ms）。
        </p>

        <div className="controls">
          <label className="field" htmlFor="elapsed-input">
            開局經過時間（ms）
            <input
              id="elapsed-input"
              type="number"
              min={0}
              max={150000}
              step={100}
              value={elapsedMs}
              onChange={(e) => setElapsedMs(Number(e.target.value))}
            />
          </label>
          <label className="field" htmlFor="bet-input">
            下注金額（USD）
            <input
              id="bet-input"
              type="number"
              min={1}
              max={100000}
              step={1}
              value={betDollars}
              onChange={(e) => setBetDollars(Number(e.target.value))}
            />
          </label>
        </div>

        <div className="readout" aria-live="polite">
          <div className="readout-item">
            <span>當下倍率</span>
            <strong className="tabular-nums">{formatMultiplier(preview.multX100)}</strong>
          </div>
          <div className="readout-item">
            <span>預估派彩（向下取整）</span>
            <strong className="tabular-nums">{formatUsdMinor(preview.payout.payoutMinor)}</strong>
          </div>
          <div className="readout-item">
            <span>預估淨利</span>
            <strong className="tabular-nums">{formatUsdMinor(preview.payout.profitMinor)}</strong>
          </div>
        </div>

        <span className="status-line">契約狀態：M0 黃金向量已對齊，等待 M2 串接 WS 與 Canvas</span>
      </section>
    </main>
  )
}

export default App
