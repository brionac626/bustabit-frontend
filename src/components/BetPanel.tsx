import { type FormEvent, type RefObject, useId, useState } from 'react'
import type { MyBetPublic, RoundPublic, UserProfile } from '../api/types.ts'
import { formatMultiplier, formatUsdMinor } from '../core/math.ts'

export interface BetPanelProps {
  round: RoundPublic | null
  user: UserProfile | null
  myBet: MyBetPublic | null
  myQueuedBet: MyBetPublic | null
  connected: boolean
  cashoutPayoutRef: RefObject<HTMLSpanElement | null>
  feedback: { kind: 'error' | 'info'; message: string } | null
  authBusy: boolean
  onQuickGuest: () => void
  onOpenAuth: () => void
  onPlaceBet: (amountMinor: number, autoCashoutX100: number | null, queueIfRunning: boolean) => void
  onCancelBet: () => void
  onCashout: () => void
}

export function BetPanel({
  round,
  user,
  myBet,
  myQueuedBet,
  connected,
  cashoutPayoutRef,
  feedback,
  authBusy,
  onQuickGuest,
  onOpenAuth,
  onPlaceBet,
  onCancelBet,
  onCashout,
}: BetPanelProps) {
  const amountId = useId()
  const amountHintId = useId()
  const amountErrId = useId()
  const autoId = useId()
  const autoHintId = useId()
  const autoErrId = useId()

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

  const currentMinor = Number.isFinite(Number(amountInput)) ? Math.round(Number(amountInput) * 100) : 1000
  const inputsLocked = Boolean(user && ((state === 'WAITING' && hasActiveBet) || hasQueuedBet))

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
    <section className="panel" aria-label="下注與跳車控制面板">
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
            <button
              type="button"
              className="quick-btn tabular-nums"
              disabled={inputsLocked}
              onClick={() => adjustAmount(currentMinor / 2)}
            >
              ½
            </button>
            <button
              type="button"
              className="quick-btn tabular-nums"
              disabled={inputsLocked}
              onClick={() => adjustAmount(currentMinor * 2)}
            >
              2×
            </button>
            <button
              type="button"
              className="quick-btn tabular-nums"
              disabled={inputsLocked}
              onClick={() => adjustAmount(1000)}
            >
              $10
            </button>
            <button
              type="button"
              className="quick-btn tabular-nums"
              disabled={inputsLocked}
              onClick={() => adjustAmount(5000)}
            >
              $50
            </button>
            <button
              type="button"
              className="quick-btn tabular-nums"
              disabled={inputsLocked || !user || balanceMinor < 100}
              onClick={() => adjustAmount(balanceMinor)}
            >
              MAX
            </button>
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
