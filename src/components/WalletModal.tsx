import { type FormEvent, type KeyboardEvent, useCallback, useEffect, useId, useRef, useState } from 'react'
import { createDeposit, createWithdrawal, listLedgerEntries, listWalletTransactions } from '../api/client.ts'
import type {
  DepositSimulateMode,
  FaultAutoOutcome,
  FaultOptions,
  LedgerEntry,
  LedgerEntryKind,
  UserProfile,
  WalletTransaction,
  WalletTxStatus,
} from '../api/types.ts'
import { formatSignedUsdMinor, formatUsdMinor, parseUsdToMinor } from '../core/math.ts'

export type WalletTab = 'deposit' | 'withdraw' | 'transactions' | 'ledger'

export interface WalletModalProps {
  open: boolean
  activeTab: WalletTab
  onTabChange: (tab: WalletTab) => void
  token: string | null
  user: UserProfile | null
  walletEventSeq: number
  onClose: () => void
  onNeedAuth: () => void
  onBalanceChanged: (balanceMinor: number) => void
}

const TAB_ORDER: readonly WalletTab[] = ['deposit', 'withdraw', 'transactions', 'ledger']

const TAB_LABELS: Record<WalletTab, string> = {
  deposit: '入金',
  withdraw: '出金',
  transactions: '交易紀錄',
  ledger: '帳本流水',
}

const STATUS_LABELS: Record<WalletTxStatus, string> = {
  PENDING: '處理待確認',
  PROCESSING: '處理中',
  SUCCEEDED: '已完成',
  FAILED: '已失敗',
  EXPIRED: '已逾時',
}

const LEDGER_LABELS: Record<LedgerEntryKind, string> = {
  DEPOSIT: '入金入帳',
  WITHDRAW_LOCK: '出金凍結',
  WITHDRAW_REFUND: '出金退回',
  BET_WAGER: '下注扣款',
  BET_WIN: '派彩入帳',
  BET_CANCEL_REFUND: '撤單退款',
}

function makeIdempotencyKey(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}

function formatTime(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleTimeString('zh-TW', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' })
}

export function WalletModal({
  open,
  activeTab,
  onTabChange,
  token,
  user,
  walletEventSeq,
  onClose,
  onNeedAuth,
  onBalanceChanged,
}: WalletModalProps) {
  const idPrefix = useId()
  const titleId = `${idPrefix}-title`
  const dialogRef = useRef<HTMLDialogElement | null>(null)
  const tabRefs = useRef<Record<WalletTab, HTMLButtonElement | null>>({
    deposit: null,
    withdraw: null,
    transactions: null,
    ledger: null,
  })

  const [depAmount, setDepAmount] = useState('100')
  const [depMode, setDepMode] = useState<DepositSimulateMode>('instant_success')
  const [depDupCount, setDepDupCount] = useState(1)
  const [depDelayMs, setDepDelayMs] = useState(0)
  const [depCorruptSig, setDepCorruptSig] = useState(false)
  const [depInvalid, setDepInvalid] = useState(false)
  const [depBusy, setDepBusy] = useState(false)
  const [depNotice, setDepNotice] = useState<{ kind: 'info' | 'error'; text: string; checkoutUrl?: string } | null>(null)

  const [wdAmount, setWdAmount] = useState('50')
  const [wdDest, setWdDest] = useState('Demo Bank ****1234')
  const [wdOutcome, setWdOutcome] = useState<FaultAutoOutcome>('succeeded')
  const [wdDupCount, setWdDupCount] = useState(1)
  const [wdDelayMs, setWdDelayMs] = useState(0)
  const [wdCorruptSig, setWdCorruptSig] = useState(false)
  const [wdAmountInvalid, setWdAmountInvalid] = useState(false)
  const [wdDestInvalid, setWdDestInvalid] = useState(false)
  const [wdBusy, setWdBusy] = useState(false)
  const [wdNotice, setWdNotice] = useState<{ kind: 'info' | 'error'; text: string } | null>(null)

  const [txs, setTxs] = useState<WalletTransaction[]>([])
  const [ledger, setLedger] = useState<LedgerEntry[]>([])
  const [historyLoading, setHistoryLoading] = useState(false)
  const [historyError, setHistoryError] = useState<string | null>(null)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (open && !dialog.open) {
      dialog.showModal()
    } else if (!open && dialog.open) {
      dialog.close()
    }
  }, [open])

  // Safari fallback for declarative light dismiss (closedby="any").
  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog || 'closedBy' in HTMLDialogElement.prototype) return

    let pressedOutside = false
    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect()
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom
    }
    const onDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e)
    }
    const onUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e)) {
        dialog.close()
      }
      pressedOutside = false
    }
    dialog.addEventListener('pointerdown', onDown)
    dialog.addEventListener('pointerup', onUp)
    return () => {
      dialog.removeEventListener('pointerdown', onDown)
      dialog.removeEventListener('pointerup', onUp)
    }
  }, [])

  const loadHistory = useCallback(async () => {
    if (!token) return
    setHistoryLoading(true)
    setHistoryError(null)
    try {
      const [nextTxs, nextLedger] = await Promise.all([
        listWalletTransactions(token, 50),
        listLedgerEntries(token, 50),
      ])
      setTxs(nextTxs)
      setLedger(nextLedger)
    } catch (err) {
      setHistoryError(err instanceof Error ? err.message : '無法讀取錢包紀錄')
    } finally {
      setHistoryLoading(false)
    }
  }, [token])

  useEffect(() => {
    if (!open || !token) return
    if (activeTab !== 'transactions' && activeTab !== 'ledger' && walletEventSeq === 0) return
    let cancelled = false
    Promise.all([listWalletTransactions(token, 50), listLedgerEntries(token, 50)])
      .then(([nextTxs, nextLedger]) => {
        if (!cancelled) {
          setTxs(nextTxs)
          setLedger(nextLedger)
          setHistoryError(null)
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setHistoryError(err instanceof Error ? err.message : '無法讀取錢包紀錄')
        }
      })
    return () => {
      cancelled = true
    }
  }, [open, token, activeTab, walletEventSeq])

  const handleCloseEvent = () => {
    const dialog = dialogRef.current
    if (dialog) dialog.returnValue = ''
    setDepInvalid(false)
    setWdAmountInvalid(false)
    setWdDestInvalid(false)
    onClose()
  }

  const handleTabKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const currentIndex = TAB_ORDER.indexOf(activeTab)
    let nextIndex = -1
    if (e.key === 'ArrowRight') nextIndex = (currentIndex + 1) % TAB_ORDER.length
    else if (e.key === 'ArrowLeft') nextIndex = (currentIndex - 1 + TAB_ORDER.length) % TAB_ORDER.length
    else if (e.key === 'Home') nextIndex = 0
    else if (e.key === 'End') nextIndex = TAB_ORDER.length - 1
    if (nextIndex === -1) return
    e.preventDefault()
    const nextTab = TAB_ORDER[nextIndex]
    onTabChange(nextTab)
    tabRefs.current[nextTab]?.focus()
  }

  const buildFault = (dupCount: number, delayMs: number, corruptSig: boolean, autoOutcome?: FaultAutoOutcome): FaultOptions | undefined => {
    const fc: FaultOptions = {}
    if (autoOutcome) fc.autoOutcome = autoOutcome
    if (delayMs > 0) fc.webhookDelayMs = delayMs
    if (dupCount > 1) fc.duplicateDeliveryCount = dupCount
    if (corruptSig) fc.corruptSignature = true
    return Object.keys(fc).length > 0 ? fc : undefined
  }

  const handleDepositSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!token) {
      onNeedAuth()
      return
    }
    const minor = parseUsdToMinor(depAmount)
    if (minor === null || minor < 100) {
      setDepInvalid(true)
      return
    }
    setDepInvalid(false)
    setDepBusy(true)
    setDepNotice(null)
    try {
      const tx = await createDeposit(
        token,
        {
          amountMinor: minor,
          currency: 'USD',
          simulateMode: depMode,
          faultConfig: buildFault(depDupCount, depDelayMs, depCorruptSig),
        },
        makeIdempotencyKey('dep'),
      )
      const hint =
        depCorruptSig
          ? '已送出損毀簽章測試，預期 Webhook 將回傳 401 且餘額不會變動。'
          : depMode === 'checkout'
            ? '入金單已建立，請開啟 Mock Checkout 頁面完成付款。'
            : depMode === 'delayed_success'
              ? '已排程延遲入金 Webhook，請觀察頂部餘額即時更新。'
              : depMode === 'instant_fail'
                ? '已觸發入金失敗模擬，餘額不會入帳。'
                : depDupCount > 1
                  ? `已送出入金模擬（重複派送 ×${depDupCount}），系統將透過冪等去重僅入帳一次。`
                  : '已觸發即時入金模擬，等待 Webhook 驗章入帳。'
      setDepNotice({
        kind: 'info',
        text: `${hint}（交易編號 ${tx.txId.slice(0, 12)}…）`,
        checkoutUrl: depMode === 'checkout' ? tx.checkoutUrl : undefined,
      })
      void loadHistory()
    } catch (err) {
      setDepNotice({ kind: 'error', text: err instanceof Error ? err.message : '入金建立失敗' })
    } finally {
      setDepBusy(false)
    }
  }

  const handleWithdrawSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!token || !user) {
      onNeedAuth()
      return
    }
    const minor = parseUsdToMinor(wdAmount)
    const destClean = wdDest.trim()
    const badAmount = minor === null || minor < 100
    const badDest = destClean.length < 3 || destClean.length > 120
    setWdAmountInvalid(badAmount)
    setWdDestInvalid(badDest)
    if (badAmount || badDest) return

    setWdBusy(true)
    setWdNotice(null)
    try {
      const tx = await createWithdrawal(
        token,
        {
          amountMinor: minor,
          currency: 'USD',
          destination: destClean,
          faultConfig: buildFault(wdDupCount, wdDelayMs, wdCorruptSig, wdOutcome),
        },
        makeIdempotencyKey('wd'),
      )
      // Optimistically reflect frozen amount; authoritative balance arrives via WS wallet:balance_updated.
      if (user.balance.amountMinor >= minor) {
        onBalanceChanged(user.balance.amountMinor - minor)
      }
      const outcomeHint =
        wdCorruptSig
          ? '已送出損毀簽章測試，Webhook 應被 401 拒絕，款項維持凍結等待人工處理。'
          : wdOutcome === 'failed'
            ? wdDupCount > 1
              ? `已凍結款項，模擬出金失敗（重複派送 ×${wdDupCount}），將自動觸發一次 WITHDRAW_REFUND 退款。`
              : '已凍結款項，模擬出金失敗後將自動觸發 WITHDRAW_REFUND 補償退款。'
            : wdOutcome === 'succeeded'
              ? '已凍結款項，出金完成後維持扣款並標記為 SUCCEEDED。'
              : wdOutcome === 'processing'
                ? '已凍結款項，將推進至 PROCESSING 狀態。'
                : '已凍結款項，請至 payment-mock-service 控制台手動推進結果。'
      setWdNotice({ kind: 'info', text: `${outcomeHint}（交易編號 ${tx.txId.slice(0, 12)}…）` })
      void loadHistory()
    } catch (err) {
      setWdNotice({ kind: 'error', text: err instanceof Error ? err.message : '出金申請失敗' })
    } finally {
      setWdBusy(false)
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="wallet-dialog"
      aria-labelledby={titleId}
      onClose={handleCloseEvent}
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div className="dialog-inner wallet-inner">
        <div className="dialog-head">
          <div>
            <h2 id={titleId} className="dialog-title">
              錢包與出入金中心
            </h2>
            {user && (
              <p className="wallet-balance-sub tabular-nums" data-testid="wallet-modal-balance">
                目前可用餘額：<strong>{formatUsdMinor(user.balance.amountMinor)}</strong> {user.balance.currency}
              </p>
            )}
          </div>
          <button
            type="button"
            className="dialog-close"
            onClick={() => dialogRef.current?.close()}
            aria-label="關閉錢包視窗"
          >
            關閉
          </button>
        </div>

        <div
          className="wallet-tablist"
          role="tablist"
          aria-label="錢包功能分頁"
          onKeyDown={handleTabKeyDown}
          {...({ focusgroup: 'tablist nomemory' } as Record<string, string>)}
        >
          {TAB_ORDER.map((tab) => {
            const selected = activeTab === tab
            return (
              <button
                key={tab}
                ref={(el) => {
                  tabRefs.current[tab] = el
                }}
                id={`${idPrefix}-tab-${tab}`}
                type="button"
                role="tab"
                className="wallet-tab"
                aria-selected={selected}
                aria-controls={`${idPrefix}-panel-${tab}`}
                tabIndex={selected ? 0 : -1}
                data-testid={`wallet-tab-${tab}`}
                onClick={() => onTabChange(tab)}
              >
                {TAB_LABELS[tab]}
              </button>
            )
          })}
        </div>

        {/* Deposit Panel */}
        <section
          id={`${idPrefix}-panel-deposit`}
          role="tabpanel"
          aria-labelledby={`${idPrefix}-tab-deposit`}
          hidden={activeTab !== 'deposit'}
          className="wallet-tabpanel"
        >
          <form className="dialog-form" onSubmit={handleDepositSubmit} noValidate>
            <div className="field">
              <label htmlFor={`${idPrefix}-dep-amount`} className="field-label">
                入金金額 (USD)
              </label>
              <span className="field-hint">最低 $1.00，支援最多兩位小數</span>
              <input
                id={`${idPrefix}-dep-amount`}
                data-testid="dep-amount-input"
                type="text"
                inputMode="decimal"
                className={`text-input tabular-nums ${depInvalid ? 'user-invalid-fallback' : ''}`}
                value={depAmount}
                aria-invalid={depInvalid}
                onChange={(e) => {
                  setDepAmount(e.target.value)
                  if (depInvalid) setDepInvalid(false)
                }}
              />
              <div className="field-error">請輸入大於或等於 $1.00 的有效金額。</div>
              <div className="quick-row">
                {['10', '50', '100', '500'].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    className="quick-btn tabular-nums"
                    onClick={() => {
                      setDepAmount(preset)
                      setDepInvalid(false)
                    }}
                  >
                    +${preset}
                  </button>
                ))}
              </div>
            </div>

            <div className="field">
              <label htmlFor={`${idPrefix}-dep-mode`} className="field-label">
                模擬付款模式
              </label>
              <select
                id={`${idPrefix}-dep-mode`}
                data-testid="dep-mode-select"
                className="select-input"
                value={depMode}
                onChange={(e) => setDepMode(e.target.value as DepositSimulateMode)}
              >
                <option value="instant_success">即時成功（Webhook 自動入帳）</option>
                <option value="delayed_success">延遲成功（約 2.5 秒後入帳）</option>
                <option value="checkout">開啟 Mock Checkout 收銀台頁面</option>
                <option value="instant_fail">即時失敗（不入帳）</option>
              </select>
            </div>

            <details className="fault-details" data-testid="dep-fault-details">
              <summary className="fault-summary">測試故障注入（冪等去重 / 延遲 / 假簽章）</summary>
              <div className="fault-grid">
                <div className="field">
                  <label htmlFor={`${idPrefix}-dep-dup`} className="field-label">
                    重複派送次數 (1–5)
                  </label>
                  <input
                    id={`${idPrefix}-dep-dup`}
                    data-testid="dep-dup-input"
                    type="number"
                    min={1}
                    max={5}
                    className="num-input tabular-nums"
                    value={depDupCount}
                    onChange={(e) => setDepDupCount(Math.min(5, Math.max(1, Number(e.target.value) || 1)))}
                  />
                </div>
                <div className="field">
                  <label htmlFor={`${idPrefix}-dep-delay`} className="field-label">
                    Webhook 延遲 (ms)
                  </label>
                  <input
                    id={`${idPrefix}-dep-delay`}
                    type="number"
                    min={0}
                    max={15000}
                    step={250}
                    className="num-input tabular-nums"
                    value={depDelayMs}
                    onChange={(e) => setDepDelayMs(Math.max(0, Number(e.target.value) || 0))}
                  />
                </div>
                <label className="switch-row">
                  <input
                    type="checkbox"
                    data-testid="dep-corrupt-sig"
                    checked={depCorruptSig}
                    onChange={(e) => setDepCorruptSig(e.target.checked)}
                    {...({ switch: '' } as Record<string, string>)}
                  />
                  <span>毀損 HMAC 簽章（預期後端回傳 401 拒絕入帳）</span>
                </label>
              </div>
            </details>

            {depNotice && (
              <div className={`feedback-line ${depNotice.kind}`} role={depNotice.kind === 'error' ? 'alert' : 'status'} data-testid="dep-notice">
                <div>{depNotice.text}</div>
                {depNotice.checkoutUrl && (
                  <a
                    href={depNotice.checkoutUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="checkout-link"
                  >
                    前往 Mock Checkout 付款頁 ↗
                  </a>
                )}
              </div>
            )}

            <button type="submit" className="cta-btn cta-primary" disabled={depBusy} data-testid="dep-submit-btn">
              {depBusy ? '建立入金單中…' : '送出入金請求'}
            </button>
          </form>
        </section>

        {/* Withdraw Panel */}
        <section
          id={`${idPrefix}-panel-withdraw`}
          role="tabpanel"
          aria-labelledby={`${idPrefix}-tab-withdraw`}
          hidden={activeTab !== 'withdraw'}
          className="wallet-tabpanel"
        >
          <form className="dialog-form" onSubmit={handleWithdrawSubmit} noValidate>
            <p className="wallet-note">
              出金送出時將立即於帳本寫入 <code>WITHDRAW_LOCK</code> 凍結餘額；若收到 <code>payout.failed</code> 或上游異常，系統將自動寫入 <code>WITHDRAW_REFUND</code> 補償退款。
            </p>

            <div className="field">
              <label htmlFor={`${idPrefix}-wd-amount`} className="field-label">
                出金金額 (USD)
              </label>
              <input
                id={`${idPrefix}-wd-amount`}
                data-testid="wd-amount-input"
                type="text"
                inputMode="decimal"
                className={`text-input tabular-nums ${wdAmountInvalid ? 'user-invalid-fallback' : ''}`}
                value={wdAmount}
                aria-invalid={wdAmountInvalid}
                onChange={(e) => {
                  setWdAmount(e.target.value)
                  if (wdAmountInvalid) setWdAmountInvalid(false)
                }}
              />
              <div className="field-error">請輸入大於或等於 $1.00 的有效金額。</div>
              <div className="quick-row">
                {['10', '50', '200'].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    className="quick-btn tabular-nums"
                    onClick={() => {
                      setWdAmount(preset)
                      setWdAmountInvalid(false)
                    }}
                  >
                    ${preset}
                  </button>
                ))}
                <button
                  type="button"
                  className="quick-btn"
                  disabled={!user || user.balance.amountMinor < 100}
                  onClick={() => {
                    if (user) {
                      setWdAmount((Math.floor(user.balance.amountMinor / 2) / 100).toFixed(2))
                      setWdAmountInvalid(false)
                    }
                  }}
                >
                  50%
                </button>
                <button
                  type="button"
                  className="quick-btn"
                  disabled={!user || user.balance.amountMinor < 100}
                  onClick={() => {
                    if (user) {
                      setWdAmount((user.balance.amountMinor / 100).toFixed(2))
                      setWdAmountInvalid(false)
                    }
                  }}
                >
                  全部
                </button>
              </div>
            </div>

            <div className="field">
              <label htmlFor={`${idPrefix}-wd-dest`} className="field-label">
                收款帳戶
              </label>
              <input
                id={`${idPrefix}-wd-dest`}
                data-testid="wd-dest-input"
                type="text"
                minLength={3}
                maxLength={120}
                className={`text-input ${wdDestInvalid ? 'user-invalid-fallback' : ''}`}
                value={wdDest}
                aria-invalid={wdDestInvalid}
                onChange={(e) => {
                  setWdDest(e.target.value)
                  if (wdDestInvalid) setWdDestInvalid(false)
                }}
              />
              <div className="field-error">收款帳戶長度需為 3 至 120 個字元。</div>
            </div>

            <div className="field">
              <label htmlFor={`${idPrefix}-wd-outcome`} className="field-label">
                Mock Payout 自動結果
              </label>
              <select
                id={`${idPrefix}-wd-outcome`}
                data-testid="wd-outcome-select"
                className="select-input"
                value={wdOutcome}
                onChange={(e) => setWdOutcome(e.target.value as FaultAutoOutcome)}
              >
                <option value="succeeded">成功撥款（payout.succeeded）</option>
                <option value="failed">撥款失敗並自動補償退款（payout.failed）</option>
                <option value="processing">先進入處理中（payout.processing）</option>
                <option value="">手動控制（停留於 PENDING）</option>
              </select>
            </div>

            <details className="fault-details" data-testid="wd-fault-details">
              <summary className="fault-summary">測試故障注入（冪等去重 / 延遲 / 假簽章）</summary>
              <div className="fault-grid">
                <div className="field">
                  <label htmlFor={`${idPrefix}-wd-dup`} className="field-label">
                    重複派送次數 (1–5)
                  </label>
                  <input
                    id={`${idPrefix}-wd-dup`}
                    data-testid="wd-dup-input"
                    type="number"
                    min={1}
                    max={5}
                    className="num-input tabular-nums"
                    value={wdDupCount}
                    onChange={(e) => setWdDupCount(Math.min(5, Math.max(1, Number(e.target.value) || 1)))}
                  />
                </div>
                <div className="field">
                  <label htmlFor={`${idPrefix}-wd-delay`} className="field-label">
                    Webhook 延遲 (ms)
                  </label>
                  <input
                    id={`${idPrefix}-wd-delay`}
                    type="number"
                    min={0}
                    max={15000}
                    step={250}
                    className="num-input tabular-nums"
                    value={wdDelayMs}
                    onChange={(e) => setWdDelayMs(Math.max(0, Number(e.target.value) || 0))}
                  />
                </div>
                <label className="switch-row">
                  <input
                    type="checkbox"
                    data-testid="wd-corrupt-sig"
                    checked={wdCorruptSig}
                    onChange={(e) => setWdCorruptSig(e.target.checked)}
                    {...({ switch: '' } as Record<string, string>)}
                  />
                  <span>毀損 HMAC 簽章（預期後端回傳 401）</span>
                </label>
              </div>
            </details>

            {wdNotice && (
              <div className={`feedback-line ${wdNotice.kind}`} role={wdNotice.kind === 'error' ? 'alert' : 'status'} data-testid="wd-notice">
                {wdNotice.text}
              </div>
            )}

            <button type="submit" className="cta-btn cta-primary" disabled={wdBusy} data-testid="wd-submit-btn">
              {wdBusy ? '凍結並送出中…' : '申請出金'}
            </button>
          </form>
        </section>

        {/* Transactions Panel */}
        <section
          id={`${idPrefix}-panel-transactions`}
          role="tabpanel"
          aria-labelledby={`${idPrefix}-tab-transactions`}
          hidden={activeTab !== 'transactions'}
          className="wallet-tabpanel"
        >
          <div className="wallet-list-head">
            <span className="field-hint">共 {txs.length} 筆交易（即時同步）</span>
            <button type="button" className="quick-btn" onClick={() => void loadHistory()} disabled={historyLoading}>
              {historyLoading ? '更新中…' : '重新整理'}
            </button>
          </div>
          {historyError && (
            <div className="feedback-line error" role="alert">
              {historyError}
            </div>
          )}
          <div className="wallet-table-wrap">
            <table className="players-table wallet-table" data-testid="wallet-tx-table">
              <thead>
                <tr>
                  <th>類型</th>
                  <th>狀態</th>
                  <th className="num-col">金額</th>
                  <th>詳情</th>
                  <th className="num-col">時間</th>
                </tr>
              </thead>
              <tbody>
                {txs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="empty-cell">
                      尚無出入金紀錄
                    </td>
                  </tr>
                ) : (
                  txs.map((tx) => (
                    <tr key={tx.txId}>
                      <td>{tx.direction === 'DEPOSIT' ? '入金' : '出金'}</td>
                      <td>
                        <span className={`tx-badge status-${tx.status.toLowerCase()}`}>
                          {STATUS_LABELS[tx.status]} ({tx.status})
                        </span>
                      </td>
                      <td className="num-col tabular-nums">{formatUsdMinor(tx.amount.amountMinor)}</td>
                      <td className="wallet-detail-cell">
                        {tx.failureReason ? (
                          <span className="detail-err">{tx.failureReason}</span>
                        ) : tx.status === 'PENDING' && tx.checkoutUrl ? (
                          <a href={tx.checkoutUrl} target="_blank" rel="noreferrer" className="checkout-link inline">
                            前往付款 ↗
                          </a>
                        ) : tx.destination ? (
                          <span>{tx.destination}</span>
                        ) : (
                          <span className="muted-mono">{tx.txId.slice(0, 12)}</span>
                        )}
                      </td>
                      <td className="num-col tabular-nums">{formatTime(tx.createdAt)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Ledger Panel */}
        <section
          id={`${idPrefix}-panel-ledger`}
          role="tabpanel"
          aria-labelledby={`${idPrefix}-tab-ledger`}
          hidden={activeTab !== 'ledger'}
          className="wallet-tabpanel"
        >
          <div className="wallet-list-head">
            <span className="field-hint">不可變帳本流水（共 {ledger.length} 筆）</span>
            <button type="button" className="quick-btn" onClick={() => void loadHistory()} disabled={historyLoading}>
              {historyLoading ? '更新中…' : '重新整理'}
            </button>
          </div>
          {historyError && (
            <div className="feedback-line error" role="alert">
              {historyError}
            </div>
          )}
          <div className="wallet-table-wrap">
            <table className="players-table wallet-table" data-testid="wallet-ledger-table">
              <thead>
                <tr>
                  <th>帳目</th>
                  <th className="num-col">異動</th>
                  <th className="num-col">結餘</th>
                  <th>參照 ID</th>
                  <th className="num-col">時間</th>
                </tr>
              </thead>
              <tbody>
                {ledger.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="empty-cell">
                      尚無帳本流水
                    </td>
                  </tr>
                ) : (
                  ledger.map((entry) => (
                    <tr key={entry.id}>
                      <td>
                        <span className={`tx-badge kind-${entry.kind.toLowerCase()}`}>
                          {LEDGER_LABELS[entry.kind]}
                        </span>
                      </td>
                      <td className={`num-col tabular-nums ${entry.deltaMinor >= 0 ? 'ledger-pos' : 'ledger-neg'}`}>
                        {formatSignedUsdMinor(entry.deltaMinor)}
                      </td>
                      <td className="num-col tabular-nums">{formatUsdMinor(entry.balanceAfterMinor)}</td>
                      <td className="muted-mono">{entry.refId ? entry.refId.slice(0, 14) : '—'}</td>
                      <td className="num-col tabular-nums">{formatTime(entry.createdAt)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </dialog>
  )
}
