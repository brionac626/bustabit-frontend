import { type FormEvent, type KeyboardEvent, type RefObject, useId, useState } from 'react'
import type { MyBetPublic, RoundPublic, UserProfile } from '../api/types.ts'
import type { AutoBetAction, AutoBetConfig, AutoBetState } from '../core/autoBet.ts'
import { formatMultiplier, formatSignedUsdMinor, formatUsdMinor } from '../core/math.ts'

export type BetMode = 'manual' | 'auto'

export interface BetPanelProps {
  round: RoundPublic | null
  user: UserProfile | null
  myBet: MyBetPublic | null
  myQueuedBet: MyBetPublic | null
  connected: boolean
  cashoutPayoutRef: RefObject<HTMLSpanElement | null>
  feedback: { kind: 'error' | 'info'; message: string } | null
  authBusy: boolean
  autoBetState: AutoBetState
  autoBetConfig: AutoBetConfig
  onAutoBetConfigChange: (next: AutoBetConfig) => void
  onStartAutoBet: () => void
  onStopAutoBet: () => void
  onQuickGuest: () => void
  onOpenAuth: () => void
  onPlaceBet: (amountMinor: number, autoCashoutX100: number | null, queueIfRunning: boolean) => void
  onCancelBet: () => void
  onCashout: () => void
}

const MODE_ORDER: readonly BetMode[] = ['manual', 'auto']

export function BetPanel({
  round,
  user,
  myBet,
  myQueuedBet,
  connected,
  cashoutPayoutRef,
  feedback,
  authBusy,
  autoBetState,
  autoBetConfig,
  onAutoBetConfigChange,
  onStartAutoBet,
  onStopAutoBet,
  onQuickGuest,
  onOpenAuth,
  onPlaceBet,
  onCancelBet,
  onCashout,
}: BetPanelProps) {
  const idPrefix = useId()
  const amountId = `${idPrefix}-amount`
  const amountHintId = `${idPrefix}-amount-hint`
  const amountErrId = `${idPrefix}-amount-err`
  const autoId = `${idPrefix}-auto`
  const autoHintId = `${idPrefix}-auto-hint`
  const autoErrId = `${idPrefix}-auto-err`

  const [mode, setMode] = useState<BetMode>('manual')
  const [amountInput, setAmountInput] = useState('10.00')
  const [autoInput, setAutoInput] = useState('2.00')
  const [amountInvalid, setAmountInvalid] = useState(false)
  const [autoInvalid, setAutoInvalid] = useState(false)

  const state = round?.state ?? 'WAITING'
  const hasActiveBet = myBet !== null && myBet.status === 'ACTIVE'
  const hasQueuedBet = myQueuedBet !== null && myQueuedBet.status === 'QUEUED'
  const balanceMinor = user?.balance.amountMinor ?? 0

  const adjustAmount = (nextMinor: number) => {
    const clamped = Math.max(100, Math.min(100_000_00, Math.round(nextMinor)))
    setAmountInput((clamped / 100).toFixed(2))
    setAmountInvalid(false)
  }

  const parseInputs = (): { amountMinor: number; autoCashoutX100: number | null } | null => {
    const parsedAmt = Number(amountInput)
    if (!Number.isFinite(parsedAmt) || parsedAmt < 1 || parsedAmt > 100_000) {
      setAmountInvalid(true)
      return null
    }
    const amountMinor = Math.round(parsedAmt * 100)
    setAmountInvalid(false)

    const trimmedAuto = autoInput.trim()
    if (trimmedAuto === '') {
      setAutoInvalid(false)
      return { amountMinor, autoCashoutX100: null }
    }
    const parsedAuto = Number(trimmedAuto)
    if (!Number.isFinite(parsedAuto) || parsedAuto < 1.01 || parsedAuto > 100_000) {
      setAutoInvalid(true)
      return null
    }
    setAutoInvalid(false)
    return { amountMinor, autoCashoutX100: Math.round(parsedAuto * 100) }
  }

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    if (!user) {
      onQuickGuest()
      return
    }
    if (!connected) return

    if (state === 'RUNNING' && hasActiveBet) {
      onCashout()
      return
    }
    if (state === 'WAITING' && hasActiveBet) {
      onCancelBet()
      return
    }
    if (hasQueuedBet) {
      onCancelBet()
      return
    }

    const parsed = parseInputs()
    if (!parsed) return
    const queueIfRunning = state !== 'WAITING'
    onPlaceBet(parsed.amountMinor, parsed.autoCashoutX100, queueIfRunning)
  }

  const handleAutoSubmit = (e: FormEvent) => {
    e.preventDefault()
    if (!user) {
      onQuickGuest()
      return
    }
    if (autoBetState.running) {
      onStopAutoBet()
    } else {
      onStartAutoBet()
    }
  }

  const handleModeKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const idx = MODE_ORDER.indexOf(mode)
    let nextIdx = -1
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % MODE_ORDER.length
    else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + MODE_ORDER.length) % MODE_ORDER.length
    if (nextIdx === -1) return
    e.preventDefault()
    setMode(MODE_ORDER[nextIdx])
  }

  const currentMinor = Number.isFinite(Number(amountInput)) ? Math.round(Number(amountInput) * 100) : 1000
  const inputsLocked = Boolean(user && ((state === 'WAITING' && hasActiveBet) || hasQueuedBet))
  const autoLocked = autoBetState.running

  let primaryLabel = '立即下注'
  let buttonClass = 'cta-btn cta-primary'
  let isDisabled = !connected

  if (!user) {
    primaryLabel = authBusy ? '建立遊客帳號中…' : '遊客快速開始 ($1,000)'
    isDisabled = authBusy
  } else if (state === 'RUNNING' && hasActiveBet) {
    primaryLabel = '立即跳車'
    buttonClass = 'cta-btn cta-cashout'
  } else if (state === 'WAITING' && hasActiveBet) {
    primaryLabel = `取消下注（退還 ${formatUsdMinor(myBet.amountMinor)}）`
    buttonClass = 'cta-btn cta-danger'
  } else if (hasQueuedBet) {
    primaryLabel = `取消預約（退還 ${formatUsdMinor(myQueuedBet.amountMinor)}）`
    buttonClass = 'cta-btn cta-danger'
  } else if (state !== 'WAITING') {
    primaryLabel = '預約下一局'
    buttonClass = 'cta-btn cta-secondary'
  }

  const termPreview = round?.terminatingHash ? `${round.terminatingHash.slice(0, 14)}…` : '—'

  return (
    <section className="panel" aria-label="下注與自動策略控制面板">
      <div
        className="wallet-tablist bet-mode-tablist"
        role="tablist"
        aria-label="下注模式"
        onKeyDown={handleModeKeyDown}
        {...({ focusgroup: 'tablist nomemory' } as Record<string, string>)}
      >
        <button
          id={`${idPrefix}-tab-manual`}
          type="button"
          role="tab"
          className="wallet-tab"
          aria-selected={mode === 'manual'}
          aria-controls={`${idPrefix}-panel-manual`}
          tabIndex={mode === 'manual' ? 0 : -1}
          data-testid="bet-tab-manual"
          onClick={() => setMode('manual')}
        >
          手動下注
        </button>
        <button
          id={`${idPrefix}-tab-auto`}
          type="button"
          role="tab"
          className="wallet-tab"
          aria-selected={mode === 'auto'}
          aria-controls={`${idPrefix}-panel-auto`}
          tabIndex={mode === 'auto' ? 0 : -1}
          data-testid="bet-tab-auto"
          onClick={() => setMode('auto')}
        >
          自動策略 {autoBetState.running && <span className="role-badge me">執行中</span>}
        </button>
      </div>

      {/* Manual Mode */}
      <div
        id={`${idPrefix}-panel-manual`}
        role="tabpanel"
        aria-labelledby={`${idPrefix}-tab-manual`}
        hidden={mode !== 'manual'}
      >
        <form className="bet-grid" onSubmit={handleSubmit} noValidate>
          <div className="field">
            <label htmlFor={amountId} className="field-label">
              下注金額（USD）
            </label>
            <span id={amountHintId} className="field-hint">
              單注範圍 $1.00 – $100,000.00
            </span>
            <input
              id={amountId}
              data-testid="bet-amount-input"
              className="num-input tabular-nums"
              type="number"
              min={1}
              max={100000}
              step={0.01}
              required
              disabled={inputsLocked}
              value={amountInput}
              aria-invalid={amountInvalid}
              aria-describedby={amountInvalid ? `${amountHintId} ${amountErrId}` : amountHintId}
              onChange={(e) => {
                setAmountInput(e.target.value)
                if (amountInvalid) setAmountInvalid(false)
              }}
            />
            <div id={amountErrId} className="field-error">
              請輸入 $1.00 至 $100,000.00 之間的金額。
            </div>
            <div className="quick-row">
              <button type="button" className="quick-btn tabular-nums" disabled={inputsLocked} onClick={() => adjustAmount(currentMinor / 2)}>½</button>
              <button type="button" className="quick-btn tabular-nums" disabled={inputsLocked} onClick={() => adjustAmount(currentMinor * 2)}>2×</button>
              <button type="button" className="quick-btn tabular-nums" disabled={inputsLocked} onClick={() => adjustAmount(1000)}>$10</button>
              <button type="button" className="quick-btn tabular-nums" disabled={inputsLocked} onClick={() => adjustAmount(5000)}>$50</button>
              <button type="button" className="quick-btn tabular-nums" disabled={inputsLocked || !user || balanceMinor < 100} onClick={() => adjustAmount(balanceMinor)}>MAX</button>
            </div>
          </div>

          <div className="field">
            <label htmlFor={autoId} className="field-label">
              自動跳車倍率（可選）
            </label>
            <span id={autoHintId} className="field-hint">
              最低 1.01x；留空則僅限手動跳車
            </span>
            <input
              id={autoId}
              data-testid="auto-cashout-input"
              className="num-input tabular-nums"
              type="number"
              min={1.01}
              max={100000}
              step={0.01}
              placeholder="手動"
              disabled={inputsLocked}
              value={autoInput}
              aria-invalid={autoInvalid}
              aria-describedby={autoInvalid ? `${autoHintId} ${autoErrId}` : autoHintId}
              onChange={(e) => {
                setAutoInput(e.target.value)
                if (autoInvalid) setAutoInvalid(false)
              }}
            />
            <div id={autoErrId} className="field-error">
              自動跳車倍率須為 1.01 以上或留空。
            </div>
            <div className="quick-row">
              {['1.50', '2.00', '3.00', '10.00'].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  className="quick-btn tabular-nums"
                  disabled={inputsLocked}
                  onClick={() => {
                    setAutoInput(preset)
                    setAutoInvalid(false)
                  }}
                >
                  {preset}x
                </button>
              ))}
              <button
                type="button"
                className="quick-btn"
                disabled={inputsLocked}
                onClick={() => {
                  setAutoInput('')
                  setAutoInvalid(false)
                }}
              >
                清除
              </button>
            </div>
          </div>

          <div className="cta-stack">
            <button
              id="primary-bet-btn"
              data-testid="primary-bet-btn"
              type="submit"
              className={buttonClass}
              disabled={isDisabled}
            >
              {state === 'RUNNING' && hasActiveBet ? (
                <>
                  <span>{primaryLabel}</span>
                  <span ref={cashoutPayoutRef} className="cta-sub tabular-nums">
                    {formatUsdMinor(myBet.amountMinor)}
                  </span>
                </>
              ) : (
                primaryLabel
              )}
            </button>

            {!user && (
              <button type="button" className="cta-link-btn" onClick={onOpenAuth}>
                使用自訂帳號登入
              </button>
            )}
          </div>
        </form>
      </div>

      {/* Auto-Bet Strategy Mode */}
      <div
        id={`${idPrefix}-panel-auto`}
        role="tabpanel"
        aria-labelledby={`${idPrefix}-tab-auto`}
        hidden={mode !== 'auto'}
      >
        <form className="auto-form" onSubmit={handleAutoSubmit} noValidate>
          <div className="auto-grid">
            <div className="field">
              <label htmlFor={`${idPrefix}-ab-base`} className="field-label">基礎下注 (USD)</label>
              <input
                id={`${idPrefix}-ab-base`}
                data-testid="autobet-base-input"
                type="number"
                min={1}
                step={0.5}
                className="num-input tabular-nums"
                disabled={autoLocked}
                value={(autoBetConfig.baseBetMinor / 100).toFixed(2)}
                onChange={(e) => {
                  const v = Math.max(100, Math.round((Number(e.target.value) || 1) * 100))
                  onAutoBetConfigChange({ ...autoBetConfig, baseBetMinor: v })
                }}
              />
            </div>

            <div className="field">
              <label htmlFor={`${idPrefix}-ab-cash`} className="field-label">目標倍率 (x)</label>
              <input
                id={`${idPrefix}-ab-cash`}
                data-testid="autobet-cashout-input"
                type="number"
                min={1.01}
                step={0.01}
                className="num-input tabular-nums"
                disabled={autoLocked}
                value={(autoBetConfig.autoCashoutX100 / 100).toFixed(2)}
                onChange={(e) => {
                  const v = Math.max(101, Math.round((Number(e.target.value) || 1.01) * 100))
                  onAutoBetConfigChange({ ...autoBetConfig, autoCashoutX100: v })
                }}
              />
            </div>

            <div className="field">
              <label htmlFor={`${idPrefix}-ab-rounds`} className="field-label">最大局數 (0=無限)</label>
              <input
                id={`${idPrefix}-ab-rounds`}
                data-testid="autobet-maxrounds-input"
                type="number"
                min={0}
                max={1000}
                className="num-input tabular-nums"
                disabled={autoLocked}
                value={autoBetConfig.maxRounds}
                onChange={(e) =>
                  onAutoBetConfigChange({
                    ...autoBetConfig,
                    maxRounds: Math.max(0, Math.round(Number(e.target.value) || 0)),
                  })
                }
              />
            </div>

            <div className="field">
              <label htmlFor={`${idPrefix}-ab-maxbet`} className="field-label">單注上限 (USD)</label>
              <input
                id={`${idPrefix}-ab-maxbet`}
                type="number"
                min={1}
                className="num-input tabular-nums"
                disabled={autoLocked}
                value={(autoBetConfig.maxBetMinor / 100).toFixed(2)}
                onChange={(e) =>
                  onAutoBetConfigChange({
                    ...autoBetConfig,
                    maxBetMinor: Math.max(100, Math.round((Number(e.target.value) || 1) * 100)),
                  })
                }
              />
            </div>

            <div className="field">
              <label htmlFor={`${idPrefix}-ab-win-act`} className="field-label">贏後調整</label>
              <div className="input-row">
                <select
                  id={`${idPrefix}-ab-win-act`}
                  className="select-input"
                  disabled={autoLocked}
                  value={autoBetConfig.onWinAction}
                  onChange={(e) =>
                    onAutoBetConfigChange({ ...autoBetConfig, onWinAction: e.target.value as AutoBetAction })
                  }
                >
                  <option value="reset">重設基礎</option>
                  <option value="increase">增加 %</option>
                </select>
                {autoBetConfig.onWinAction === 'increase' && (
                  <input
                    type="number"
                    min={1}
                    max={500}
                    aria-label="贏後增加百分比"
                    className="num-input tabular-nums pct-input"
                    disabled={autoLocked}
                    value={autoBetConfig.onWinIncreasePct}
                    onChange={(e) =>
                      onAutoBetConfigChange({
                        ...autoBetConfig,
                        onWinIncreasePct: Math.max(0, Number(e.target.value) || 0),
                      })
                    }
                  />
                )}
              </div>
            </div>

            <div className="field">
              <label htmlFor={`${idPrefix}-ab-loss-act`} className="field-label">輸後調整</label>
              <div className="input-row">
                <select
                  id={`${idPrefix}-ab-loss-act`}
                  className="select-input"
                  disabled={autoLocked}
                  value={autoBetConfig.onLossAction}
                  onChange={(e) =>
                    onAutoBetConfigChange({ ...autoBetConfig, onLossAction: e.target.value as AutoBetAction })
                  }
                >
                  <option value="reset">重設基礎</option>
                  <option value="increase">增加 %</option>
                </select>
                {autoBetConfig.onLossAction === 'increase' && (
                  <input
                    type="number"
                    min={1}
                    max={500}
                    aria-label="輸後增加百分比"
                    className="num-input tabular-nums pct-input"
                    disabled={autoLocked}
                    value={autoBetConfig.onLossIncreasePct}
                    onChange={(e) =>
                      onAutoBetConfigChange({
                        ...autoBetConfig,
                        onLossIncreasePct: Math.max(0, Number(e.target.value) || 0),
                      })
                    }
                  />
                )}
              </div>
            </div>

            <div className="field">
              <label htmlFor={`${idPrefix}-ab-tp`} className="field-label">止盈 (USD, 0=關)</label>
              <input
                id={`${idPrefix}-ab-tp`}
                data-testid="autobet-stopprofit-input"
                type="number"
                min={0}
                step={0.5}
                className="num-input tabular-nums"
                disabled={autoLocked}
                value={(autoBetConfig.stopProfitMinor / 100).toFixed(2)}
                onChange={(e) =>
                  onAutoBetConfigChange({
                    ...autoBetConfig,
                    stopProfitMinor: Math.max(0, Math.round((Number(e.target.value) || 0) * 100)),
                  })
                }
              />
            </div>

            <div className="field">
              <label htmlFor={`${idPrefix}-ab-sl`} className="field-label">止損 (USD, 0=關)</label>
              <input
                id={`${idPrefix}-ab-sl`}
                data-testid="autobet-stoploss-input"
                type="number"
                min={0}
                step={0.5}
                className="num-input tabular-nums"
                disabled={autoLocked}
                value={(autoBetConfig.stopLossMinor / 100).toFixed(2)}
                onChange={(e) =>
                  onAutoBetConfigChange({
                    ...autoBetConfig,
                    stopLossMinor: Math.max(0, Math.round((Number(e.target.value) || 0) * 100)),
                  })
                }
              />
            </div>
          </div>

          <div className="auto-footer">
            <div className="auto-stats tabular-nums" data-testid="autobet-stats">
              <span>已跑 {autoBetState.roundsPlayed} 局</span>
              <span>勝 {autoBetState.wins} / 負 {autoBetState.losses}</span>
              <span className={autoBetState.netProfitMinor >= 0 ? 'ledger-pos' : 'ledger-neg'}>
                淨利 {formatSignedUsdMinor(autoBetState.netProfitMinor)}
              </span>
              <span>下一注 {formatUsdMinor(autoBetState.nextBetMinor)}</span>
            </div>
            <button
              type="submit"
              data-testid="autobet-toggle-btn"
              className={`cta-btn auto-cta ${autoBetState.running ? 'cta-danger' : 'cta-primary'}`}
              disabled={!user ? authBusy : !connected}
            >
              {!user ? '登入並啟動' : autoBetState.running ? '停止自動策略' : '啟動自動策略'}
            </button>
          </div>

          {autoBetState.stopReason && (
            <div className="feedback-line info" role="status" data-testid="autobet-stop-reason">
              {autoBetState.stopReason}
            </div>
          )}
        </form>
      </div>

      {feedback && (
        <div
          className={`feedback-line ${feedback.kind}`}
          role="status"
          aria-live="polite"
          data-testid="bet-feedback"
        >
          {feedback.message}
        </div>
      )}

      <div className="round-foot">
        <span className="tabular-nums" data-testid="round-meta">
          回合 #{round?.roundId ?? '—'} · 狀態：{state}
        </span>
        {myBet?.status === 'ACTIVE' && myBet.autoCashoutX100 && (
          <span className="tabular-nums">自動跳車：{formatMultiplier(myBet.autoCashoutX100)}</span>
        )}
        <span className="tabular-nums" title={round?.terminatingHash ?? ''}>
          Chain Commit：{termPreview}
        </span>
      </div>
    </section>
  )
}
