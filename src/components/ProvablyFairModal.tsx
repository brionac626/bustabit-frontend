import { type FormEvent, type KeyboardEvent, useEffect, useId, useRef, useState } from 'react'
import { getRound } from '../api/client.ts'
import type { FairnessChainInfo, HistoryItem } from '../api/types.ts'
import {
  DEFAULT_HOUSE_EDGE_PCT,
  DEFAULT_MAX_CAP_X100,
  computeCrashPointFromHmacHex,
  formatMultiplier,
} from '../core/math.ts'
import { computeHmacSha256Hex, nextChainHash } from '../core/provablyFair.ts'

export type FairnessTab = 'single' | 'chain'

export interface ProvablyFairModalProps {
  open: boolean
  chainInfo: FairnessChainInfo | null
  initialRound: HistoryItem | null
  onClose: () => void
}

interface SingleVerifyResult {
  hmacHex: string
  prefix52: string
  computedCrashPointX100: number
  previousHash: string
  matchesExpected: boolean | null
}

interface ChainStepRow {
  step: number
  gameHash: string
  previousHash: string
  crashPointX100: number
  hitsTerminating: boolean
}

const DEFAULT_SALT_FALLBACK = '0000000000000000000000000000000000000000000000000000000000000000'
const TAB_ORDER: readonly FairnessTab[] = ['single', 'chain']

export function ProvablyFairModal({ open, chainInfo, initialRound, onClose }: ProvablyFairModalProps) {
  const idPrefix = useId()
  const titleId = `${idPrefix}-title`
  const dialogRef = useRef<HTMLDialogElement | null>(null)
  const tabRefs = useRef<Record<FairnessTab, HTMLButtonElement | null>>({
    single: null,
    chain: null,
  })

  const [tab, setTab] = useState<FairnessTab>('single')
  const [gameHash, setGameHash] = useState(initialRound?.gameHash ?? '')
  const [saltHex, setSaltHex] = useState(chainInfo?.saltHex ?? DEFAULT_SALT_FALLBACK)
  const [expectedX100, setExpectedX100] = useState<string>(
    initialRound ? String(initialRound.crashPointX100) : '',
  )
  const [singleResult, setSingleResult] = useState<SingleVerifyResult | null>(null)
  const [singleError, setSingleError] = useState<string | null>(null)
  const [singleBusy, setSingleBusy] = useState(false)

  const [chainStartHash, setChainStartHash] = useState(initialRound?.gameHash ?? '')
  const [chainCount, setChainCount] = useState(10)
  const [chainRows, setChainRows] = useState<ChainStepRow[]>([])
  const [chainError, setChainError] = useState<string | null>(null)
  const [chainBusy, setChainBusy] = useState(false)

  const houseEdgePct = chainInfo?.houseEdgePct ?? DEFAULT_HOUSE_EDGE_PCT
  const maxCapX100 = chainInfo?.maxCapX100 ?? DEFAULT_MAX_CAP_X100
  const terminatingHash = (chainInfo?.terminatingHash ?? '').trim().toLowerCase()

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
      if (pressedOutside && isOutside(e)) dialog.close()
      pressedOutside = false
    }
    dialog.addEventListener('pointerdown', onDown)
    dialog.addEventListener('pointerup', onUp)
    return () => {
      dialog.removeEventListener('pointerdown', onDown)
      dialog.removeEventListener('pointerup', onUp)
    }
  }, [])

  // Auto-verify initial round asynchronously when modal opens with a history pill.
  useEffect(() => {
    if (!open || !initialRound?.gameHash) return
    let cancelled = false
    const hash = initialRound.gameHash.trim().toLowerCase()
    const salt = (chainInfo?.saltHex ?? DEFAULT_SALT_FALLBACK).trim()
    Promise.all([
      computeHmacSha256Hex(hash, salt),
      nextChainHash(hash),
      getRound(initialRound.roundId).catch(() => null),
    ])
      .then(([hmacHex, previousHash, roundDetail]) => {
        if (cancelled) return
        const resolvedHash = roundDetail?.gameHash ?? hash
        const computedCrashPointX100 = computeCrashPointFromHmacHex(hmacHex, houseEdgePct, maxCapX100)
        setGameHash(resolvedHash)
        setChainStartHash(resolvedHash)
        setSaltHex(salt)
        setExpectedX100(String(initialRound.crashPointX100))
        setSingleResult({
          hmacHex,
          prefix52: hmacHex.slice(0, 13),
          computedCrashPointX100,
          previousHash,
          matchesExpected: computedCrashPointX100 === initialRound.crashPointX100,
        })
        setSingleError(null)
      })
      .catch((err) => {
        if (!cancelled) {
          setSingleError(err instanceof Error ? err.message : '驗證計算失敗')
        }
      })
    return () => {
      cancelled = true
    }
  }, [open, initialRound, chainInfo?.saltHex, houseEdgePct, maxCapX100])

  const handleCloseEvent = () => {
    const dialog = dialogRef.current
    if (dialog) dialog.returnValue = ''
    onClose()
  }

  const handleTabKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const idx = TAB_ORDER.indexOf(tab)
    let nextIdx = -1
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % TAB_ORDER.length
    else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + TAB_ORDER.length) % TAB_ORDER.length
    else if (e.key === 'Home') nextIdx = 0
    else if (e.key === 'End') nextIdx = TAB_ORDER.length - 1
    if (nextIdx === -1) return
    e.preventDefault()
    const nextTab = TAB_ORDER[nextIdx]
    setTab(nextTab)
    tabRefs.current[nextTab]?.focus()
  }

  const handleVerifySingle = async (e: FormEvent) => {
    e.preventDefault()
    const cleanHash = gameHash.trim().toLowerCase()
    const cleanSalt = saltHex.trim()
    if (!/^[0-9a-f]{64}$/.test(cleanHash)) {
      setSingleError('Game Hash 必須為 64 位小寫十六進位字元。')
      setSingleResult(null)
      return
    }
    if (!cleanSalt) {
      setSingleError('請輸入 Salt Hex。')
      setSingleResult(null)
      return
    }
    setSingleBusy(true)
    setSingleError(null)
    try {
      const [hmacHex, previousHash] = await Promise.all([
        computeHmacSha256Hex(cleanHash, cleanSalt),
        nextChainHash(cleanHash),
      ])
      const computedCrashPointX100 = computeCrashPointFromHmacHex(hmacHex, houseEdgePct, maxCapX100)
      const trimmedExp = expectedX100.trim()
      let matchesExpected: boolean | null = null
      if (trimmedExp !== '') {
        const expNum = Number(trimmedExp)
        matchesExpected = Number.isInteger(expNum) && expNum === computedCrashPointX100
      }
      setSingleResult({
        hmacHex,
        prefix52: hmacHex.slice(0, 13),
        computedCrashPointX100,
        previousHash,
        matchesExpected,
      })
    } catch (err) {
      setSingleError(err instanceof Error ? err.message : 'Web Crypto 計算失敗')
    } finally {
      setSingleBusy(false)
    }
  }

  const handleVerifyChain = async (e: FormEvent) => {
    e.preventDefault()
    const cleanStart = chainStartHash.trim().toLowerCase()
    const cleanSalt = saltHex.trim()
    if (!/^[0-9a-f]{64}$/.test(cleanStart)) {
      setChainError('起始 Game Hash 必須為 64 位十六進位字元。')
      setChainRows([])
      return
    }
    const steps = Math.max(1, Math.min(50, Math.round(chainCount) || 10))
    setChainBusy(true)
    setChainError(null)
    try {
      const rows: ChainStepRow[] = []
      let cur = cleanStart
      for (let i = 0; i < steps; i += 1) {
        const [hmacHex, prev] = await Promise.all([
          computeHmacSha256Hex(cur, cleanSalt),
          nextChainHash(cur),
        ])
        rows.push({
          step: i,
          gameHash: cur,
          previousHash: prev,
          crashPointX100: computeCrashPointFromHmacHex(hmacHex, houseEdgePct, maxCapX100),
          hitsTerminating: terminatingHash !== '' && prev === terminatingHash,
        })
        cur = prev
      }
      setChainRows(rows)
    } catch (err) {
      setChainError(err instanceof Error ? err.message : '雜湊鏈計算失敗')
    } finally {
      setChainBusy(false)
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="wallet-dialog fairness-dialog"
      aria-labelledby={titleId}
      onClose={handleCloseEvent}
      data-testid="fairness-dialog"
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div className="dialog-inner wallet-inner">
        <div className="dialog-head">
          <div>
            <h2 id={titleId} className="dialog-title">
              Provably Fair 獨立驗證器
            </h2>
            <p className="wallet-balance-sub">
              完全於瀏覽器透過 Web Crypto API（HMAC-SHA256 / SHA-256 + BigInt）離線重算
            </p>
          </div>
          <button
            type="button"
            className="dialog-close"
            onClick={() => dialogRef.current?.close()}
            aria-label="關閉驗證視窗"
          >
            關閉
          </button>
        </div>

        {terminatingHash && (
          <div className="fairness-meta">
            <span>
              <strong>Terminating Hash：</strong>
              <code className="muted-mono">{terminatingHash}</code>
            </span>
            <span className="tabular-nums">
              House Edge：{houseEdgePct}% · 鏈長：{chainInfo?.chainLength ?? '—'}
            </span>
          </div>
        )}

        <div
          className="wallet-tablist"
          role="tablist"
          aria-label="驗證模式"
          onKeyDown={handleTabKeyDown}
          {...({ focusgroup: 'tablist nomemory' } as Record<string, string>)}
        >
          <button
            ref={(el) => {
              tabRefs.current.single = el
            }}
            id={`${idPrefix}-tab-single`}
            type="button"
            role="tab"
            className="wallet-tab"
            aria-selected={tab === 'single'}
            aria-controls={`${idPrefix}-panel-single`}
            tabIndex={tab === 'single' ? 0 : -1}
            data-testid="fairness-tab-single"
            onClick={() => setTab('single')}
          >
            單局爆點驗證
          </button>
          <button
            ref={(el) => {
              tabRefs.current.chain = el
            }}
            id={`${idPrefix}-tab-chain`}
            type="button"
            role="tab"
            className="wallet-tab"
            aria-selected={tab === 'chain'}
            aria-controls={`${idPrefix}-panel-chain`}
            tabIndex={tab === 'chain' ? 0 : -1}
            data-testid="fairness-tab-chain"
            onClick={() => setTab('chain')}
          >
            雜湊鏈回溯
          </button>
        </div>

        {/* Single round tab */}
        <section
          id={`${idPrefix}-panel-single`}
          role="tabpanel"
          aria-labelledby={`${idPrefix}-tab-single`}
          hidden={tab !== 'single'}
        >
          <form className="dialog-form" onSubmit={(e) => void handleVerifySingle(e)} noValidate>
            <div className="field">
              <label htmlFor={`${idPrefix}-gh`} className="field-label">
                Game Hash（64 位十六進位）
              </label>
              <input
                id={`${idPrefix}-gh`}
                data-testid="fairness-hash-input"
                type="text"
                className="text-input mono-input"
                value={gameHash}
                placeholder="貼上已揭露的局後 gameHash…"
                onChange={(e) => setGameHash(e.target.value)}
              />
            </div>

            <div className="fault-grid">
              <div className="field">
                <label htmlFor={`${idPrefix}-salt`} className="field-label">
                  Public Salt Hex
                </label>
                <input
                  id={`${idPrefix}-salt`}
                  type="text"
                  className="text-input mono-input"
                  value={saltHex}
                  onChange={(e) => setSaltHex(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor={`${idPrefix}-exp`} className="field-label">
                  預期倍率 (×100，可選)
                </label>
                <input
                  id={`${idPrefix}-exp`}
                  type="number"
                  min={100}
                  className="num-input tabular-nums"
                  value={expectedX100}
                  placeholder="例如：250"
                  onChange={(e) => setExpectedX100(e.target.value)}
                />
              </div>
            </div>

            {singleError && (
              <div className="feedback-line error" role="alert">
                {singleError}
              </div>
            )}

            <button type="submit" className="cta-btn cta-primary" disabled={singleBusy} data-testid="fairness-verify-btn">
              {singleBusy ? '計算中…' : '立即獨立驗證'}
            </button>

            {singleResult && (
              <div className="verify-result-box" data-testid="fairness-single-result">
                <div className="verify-result-head">
                  <span className="verify-mult tabular-nums">
                    {formatMultiplier(singleResult.computedCrashPointX100)}
                    <small>（{singleResult.computedCrashPointX100}）</small>
                  </span>
                  {singleResult.matchesExpected === true && (
                    <span className="tx-badge status-succeeded" data-testid="fairness-match-badge">
                      ✅ 100% 吻合
                    </span>
                  )}
                  {singleResult.matchesExpected === false && (
                    <span className="tx-badge status-failed" data-testid="fairness-match-badge">
                      ❌ 不吻合
                    </span>
                  )}
                </div>
                <dl className="verify-kv">
                  <dt>HMAC-SHA256</dt>
                  <dd className="muted-mono">{singleResult.hmacHex}</dd>
                  <dt>52-bit 前綴 (13 hex)</dt>
                  <dd className="muted-mono">0x{singleResult.prefix52}</dd>
                  <dt>上一局雜湊 SHA256(H)</dt>
                  <dd className="muted-mono">{singleResult.previousHash}</dd>
                </dl>
              </div>
            )}
          </form>
        </section>

        {/* Chain walk tab */}
        <section
          id={`${idPrefix}-panel-chain`}
          role="tabpanel"
          aria-labelledby={`${idPrefix}-tab-chain`}
          hidden={tab !== 'chain'}
        >
          <form className="dialog-form" onSubmit={(e) => void handleVerifyChain(e)} noValidate>
            <div className="fault-grid">
              <div className="field">
                <label htmlFor={`${idPrefix}-start`} className="field-label">
                  起始 Game Hash
                </label>
                <input
                  id={`${idPrefix}-start`}
                  type="text"
                  className="text-input mono-input"
                  value={chainStartHash}
                  onChange={(e) => setChainStartHash(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor={`${idPrefix}-steps`} className="field-label">
                  回溯局數 (1–50)
                </label>
                <input
                  id={`${idPrefix}-steps`}
                  data-testid="fairness-chain-count"
                  type="number"
                  min={1}
                  max={50}
                  className="num-input tabular-nums"
                  value={chainCount}
                  onChange={(e) => setChainCount(Math.min(50, Math.max(1, Number(e.target.value) || 10)))}
                />
              </div>
            </div>

            {chainError && (
              <div className="feedback-line error" role="alert">
                {chainError}
              </div>
            )}

            <button type="submit" className="cta-btn cta-primary" disabled={chainBusy} data-testid="fairness-chain-btn">
              {chainBusy ? '回溯計算中…' : '執行雜湊鏈回溯'}
            </button>

            {chainRows.length > 0 && (
              <div className="wallet-table-wrap">
                <table className="players-table wallet-table" data-testid="fairness-chain-table">
                  <thead>
                    <tr>
                      <th>#</th>
                      <th className="num-col">爆點</th>
                      <th>當局 Hash</th>
                      <th>SHA256 → 前一局</th>
                      <th>鏈接</th>
                    </tr>
                  </thead>
                  <tbody>
                    {chainRows.map((row) => (
                      <tr key={row.step}>
                        <td className="tabular-nums">-{row.step}</td>
                        <td className="num-col tabular-nums">{formatMultiplier(row.crashPointX100)}</td>
                        <td className="muted-mono">{row.gameHash.slice(0, 14)}…</td>
                        <td className="muted-mono">{row.previousHash.slice(0, 14)}…</td>
                        <td>
                          {row.hitsTerminating ? (
                            <span className="tx-badge status-succeeded">🎯 命中終點</span>
                          ) : (
                            <span className="tx-badge status-succeeded">✓ 有效</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </form>
        </section>
      </div>
    </dialog>
  )
}
