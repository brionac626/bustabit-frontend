import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ApiError,
  clearStoredToken,
  getMe,
  guestAuth,
  loadStoredToken,
  loginAuth,
  saveStoredToken,
} from './api/client.ts'
import type {
  BetCancelledData,
  BetCashedOutData,
  BetPublic,
  ConnectionState,
  HistoryItem,
  LiveGameState,
  MyBetPublic,
  PresenceCountData,
  RoundCrashedData,
  RoundHeartbeatData,
  RoundPublic,
  RoundStartedData,
  RoundWaitingData,
  SnapshotData,
  UserProfile,
  WalletBalanceUpdatedData,
  WsEnvelope,
  WsErrorData,
} from './api/types.ts'
import { AuthDialog } from './components/AuthDialog.tsx'
import { BetPanel } from './components/BetPanel.tsx'
import { CrashCanvas } from './components/CrashCanvas.tsx'
import { HistoryBar } from './components/HistoryBar.tsx'
import { PlayersTable } from './components/PlayersTable.tsx'
import { TopBar } from './components/TopBar.tsx'
import { WalletModal, type WalletTab } from './components/WalletModal.tsx'
import { ClockSync } from './core/clockSync.ts'
import { formatMultiplier, formatUsdMinor } from './core/math.ts'
import { CrashWsClient } from './realtime/wsClient.ts'

const INITIAL_LIVE: LiveGameState = {
  roundId: 0,
  state: 'WAITING',
  bettingStartsAtMs: 0,
  bettingEndsAtMs: 0,
  startedAtMs: 0,
  crashPointX100: 0,
  myBetAmountMinor: 0,
  myBetStatus: null,
  myAutoCashoutX100: null,
  myCashoutX100: null,
  myPayoutMinor: null,
}

function errorMessageForCode(code: string, fallback: string): string {
  switch (code) {
    case 'UNAUTHORIZED':
      return '請先登入或建立遊客帳號。'
    case 'INSUFFICIENT_BALANCE':
      return '可用餘額不足，請降低下注金額。'
    case 'BETTING_CLOSED':
      return '本局已停止下注，請勾選預約下一局。'
    case 'BET_ALREADY_EXISTS':
      return '本局已有進行中或預約的注單。'
    case 'ROUND_ALREADY_CRASHED':
      return '請求抵達時已達爆點。'
    case 'ALREADY_CASHED_OUT':
      return '此注單已完成跳車結算。'
    case 'BET_NOT_FOUND':
      return '目前沒有可操作的注單。'
    default:
      return fallback || '操作失敗，請稍後再試。'
  }
}

export function App() {
  const clockSync = useMemo(() => new ClockSync(7), [])
  const liveRef = useRef<LiveGameState>({ ...INITIAL_LIVE })
  const cashoutPayoutRef = useRef<HTMLSpanElement | null>(null)
  const wsRef = useRef<CrashWsClient | null>(null)
  const userRef = useRef<UserProfile | null>(null)

  const [token, setToken] = useState<string | null>(() => loadStoredToken())
  const [user, setUser] = useState<UserProfile | null>(null)
  const [authDialogOpen, setAuthDialogOpen] = useState(false)
  const [authBusy, setAuthBusy] = useState(false)
  const [authError, setAuthError] = useState<string | null>(null)

  const [walletOpen, setWalletOpen] = useState(() => {
    const params = new URLSearchParams(window.location.search)
    return params.get('wallet') === 'return'
  })
  const [walletTab, setWalletTab] = useState<WalletTab>(() => {
    const params = new URLSearchParams(window.location.search)
    return params.get('wallet') === 'return' ? 'transactions' : 'deposit'
  })
  const [walletEventSeq, setWalletEventSeq] = useState(0)

  const [connState, setConnState] = useState<ConnectionState>('connecting')
  const [rttMs, setRttMs] = useState<number | null>(null)
  const [onlineCount, setOnlineCount] = useState(1)
  const [round, setRound] = useState<RoundPublic | null>(null)
  const [activeBets, setActiveBets] = useState<BetPublic[]>([])
  const [myBet, setMyBet] = useState<MyBetPublic | null>(null)
  const [myQueuedBet, setMyQueuedBet] = useState<MyBetPublic | null>(null)
  const [history, setHistory] = useState<HistoryItem[]>([])
  const [feedback, setFeedback] = useState<{ kind: 'error' | 'info'; message: string } | null>(null)

  useEffect(() => {
    userRef.current = user
  }, [user])

  // Clean ?wallet=return from the URL after initializing WalletModal state.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    if (params.get('wallet') === 'return') {
      params.delete('wallet')
      const qs = params.toString()
      const cleanUrl = `${window.location.pathname}${qs ? `?${qs}` : ''}${window.location.hash}`
      window.history.replaceState({}, '', cleanUrl)
    }
  }, [])

  const syncLiveMyBet = useCallback((next: MyBetPublic | null) => {
    liveRef.current.myBetAmountMinor = next?.amountMinor ?? 0
    liveRef.current.myBetStatus = next?.status ?? null
    liveRef.current.myAutoCashoutX100 = next?.autoCashoutX100 ?? null
    liveRef.current.myCashoutX100 = next?.cashoutX100 ?? null
    liveRef.current.myPayoutMinor = next?.payoutMinor ?? null
  }, [])

  const applyBalanceMinor = useCallback((balanceMinor: number) => {
    setUser((prev) => (prev ? { ...prev, balance: { ...prev.balance, amountMinor: balanceMinor } } : prev))
  }, [])

  const handleWsMessage = useCallback(
    (env: WsEnvelope) => {
      switch (env.type) {
        case 'round:snapshot': {
          const snap = env.data as SnapshotData
          if (typeof snap.onlineCount === 'number') setOnlineCount(snap.onlineCount)
          if (snap.recentHistory) setHistory(snap.recentHistory)
          setActiveBets(snap.activeBets ?? [])
          setMyBet(snap.myBet ?? null)
          setMyQueuedBet(snap.myQueuedBet ?? null)
          syncLiveMyBet(snap.myBet ?? null)
          if (typeof snap.myBalanceMinor === 'number') {
            applyBalanceMinor(snap.myBalanceMinor)
          }
          if (snap.round) {
            setRound(snap.round)
            liveRef.current.roundId = snap.round.roundId
            liveRef.current.state = snap.round.state
            liveRef.current.bettingStartsAtMs = snap.round.bettingStartsAtMs ?? 0
            liveRef.current.bettingEndsAtMs = snap.round.bettingEndsAtMs ?? 0
            liveRef.current.startedAtMs = snap.round.startedAtMs ?? 0
            liveRef.current.crashPointX100 = snap.round.crashPointX100 ?? 0
          }
          break
        }

        case 'round:waiting': {
          const d = env.data as RoundWaitingData
          liveRef.current.roundId = d.roundId
          liveRef.current.state = 'WAITING'
          liveRef.current.bettingStartsAtMs = d.bettingStartsAtMs
          liveRef.current.bettingEndsAtMs = d.bettingEndsAtMs
          liveRef.current.startedAtMs = 0
          liveRef.current.crashPointX100 = 0
          syncLiveMyBet(null)

          setRound({
            roundId: d.roundId,
            state: 'WAITING',
            bettingStartsAtMs: d.bettingStartsAtMs,
            bettingEndsAtMs: d.bettingEndsAtMs,
            previousGameHash: d.previousGameHash,
            terminatingHash: d.terminatingHash,
            betCount: 0,
            totalWageredMinor: 0,
          })
          setActiveBets([])
          setMyBet(null)
          break
        }

        case 'round:started': {
          const d = env.data as RoundStartedData
          liveRef.current.roundId = d.roundId
          liveRef.current.state = 'RUNNING'
          liveRef.current.startedAtMs = d.startedAtMs
          liveRef.current.crashPointX100 = 0

          setRound((prev) =>
            prev
              ? {
                  ...prev,
                  roundId: d.roundId,
                  state: 'RUNNING',
                  startedAtMs: d.startedAtMs,
                  betCount: d.betCount,
                  totalWageredMinor: d.totalWageredMinor,
                }
              : prev,
          )
          break
        }

        case 'round:heartbeat': {
          const d = env.data as RoundHeartbeatData
          clockSync.nudgeFromHeartbeat(d.serverNowMs, Date.now())
          break
        }

        case 'round:crashed': {
          const d = env.data as RoundCrashedData
          liveRef.current.roundId = d.roundId
          liveRef.current.state = 'CRASHED'
          liveRef.current.crashPointX100 = d.crashPointX100

          setRound((prev) =>
            prev
              ? {
                  ...prev,
                  roundId: d.roundId,
                  state: 'CRASHED',
                  crashPointX100: d.crashPointX100,
                  gameHash: d.gameHash,
                  crashedAtMs: d.crashedAtMs,
                }
              : prev,
          )
          setActiveBets((prev) =>
            prev.map((b) => (b.status === 'ACTIVE' ? { ...b, status: 'BUSTED' } : b)),
          )
          setMyBet((prev) => {
            if (prev && prev.status === 'ACTIVE') {
              const next: MyBetPublic = { ...prev, status: 'BUSTED' }
              syncLiveMyBet(next)
              return next
            }
            return prev
          })
          setHistory((prev) => {
            if (prev.some((h) => h.roundId === d.roundId)) return prev
            return [{ roundId: d.roundId, crashPointX100: d.crashPointX100, gameHash: d.gameHash }, ...prev].slice(0, 30)
          })
          break
        }

        case 'bet:placed': {
          const b = env.data as BetPublic
          const currentUID = userRef.current?.userId ?? null
          if (b.status === 'ACTIVE') {
            setActiveBets((prev) => {
              if (prev.some((item) => item.betId === b.betId)) return prev
              return [...prev, b].sort((a, z) => z.amountMinor - a.amountMinor)
            })
            setRound((prev) =>
              prev
                ? {
                    ...prev,
                    betCount: prev.betCount + 1,
                    totalWageredMinor: prev.totalWageredMinor + b.amountMinor,
                  }
                : prev,
            )
            if (currentUID && b.userId === currentUID) {
              setMyQueuedBet((prevQ) => (prevQ?.betId === b.betId ? null : prevQ))
              setMyBet((prev) => {
                const next: MyBetPublic = {
                  betId: b.betId,
                  roundId: b.roundId,
                  amountMinor: b.amountMinor,
                  autoCashoutX100: prev?.betId === b.betId ? prev.autoCashoutX100 : undefined,
                  status: 'ACTIVE',
                }
                syncLiveMyBet(next)
                return next
              })
            }
          } else if (b.status === 'QUEUED' && currentUID && b.userId === currentUID) {
            setMyQueuedBet({
              betId: b.betId,
              amountMinor: b.amountMinor,
              status: 'QUEUED',
            })
            setFeedback({ kind: 'info', message: `已預約下一局下注 ${formatUsdMinor(b.amountMinor)}` })
          }
          break
        }

        case 'bet:cancelled': {
          const d = env.data as BetCancelledData
          const currentUID = userRef.current?.userId ?? null
          setActiveBets((prev) => prev.filter((b) => b.betId !== d.betId))
          if (d.roundId !== null) {
            setRound((prev) =>
              prev && prev.roundId === d.roundId
                ? {
                    ...prev,
                    betCount: Math.max(0, prev.betCount - 1),
                    totalWageredMinor: Math.max(0, prev.totalWageredMinor - d.refundedMinor),
                  }
                : prev,
            )
          }
          if (currentUID && d.userId === currentUID) {
            setMyBet((prev) => {
              if (prev?.betId === d.betId) {
                syncLiveMyBet(null)
                return null
              }
              return prev
            })
            setMyQueuedBet((prev) => (prev?.betId === d.betId ? null : prev))
            setFeedback({ kind: 'info', message: `已取消下注並退還 ${formatUsdMinor(d.refundedMinor)}` })
          }
          break
        }

        case 'bet:cashed_out': {
          const d = env.data as BetCashedOutData
          const currentUID = userRef.current?.userId ?? null
          setActiveBets((prev) =>
            prev.map((b) =>
              b.betId === d.betId
                ? {
                    ...b,
                    status: 'CASHED_OUT',
                    cashoutX100: d.cashoutX100,
                    payoutMinor: d.payoutMinor,
                    profitMinor: d.profitMinor,
                    isAutoCashout: d.auto,
                  }
                : b,
            ),
          )
          if (currentUID && d.userId === currentUID) {
            setMyBet((prev) => {
              const next: MyBetPublic = {
                betId: d.betId,
                roundId: d.roundId,
                amountMinor: prev?.amountMinor ?? d.payoutMinor - d.profitMinor,
                autoCashoutX100: prev?.autoCashoutX100,
                status: 'CASHED_OUT',
                cashoutX100: d.cashoutX100,
                payoutMinor: d.payoutMinor,
                profitMinor: d.profitMinor,
                isAutoCashout: d.auto,
              }
              syncLiveMyBet(next)
              return next
            })
            setFeedback({
              kind: 'info',
              message: `${d.auto ? '自動' : '手動'}跳車成功 @ ${formatMultiplier(d.cashoutX100)}，派彩 ${formatUsdMinor(d.payoutMinor)}`,
            })
          }
          break
        }

        case 'wallet:balance_updated': {
          const d = env.data as WalletBalanceUpdatedData
          if (typeof d.balanceMinor === 'number') {
            applyBalanceMinor(d.balanceMinor)
          }
          setWalletEventSeq((seq) => seq + 1)
          const balText = typeof d.balanceMinor === 'number' ? formatUsdMinor(d.balanceMinor) : ''
          switch (d.reason) {
            case 'DEPOSIT':
              setFeedback({ kind: 'info', message: `入金成功！目前餘額 ${balText}` })
              break
            case 'DEPOSIT_FAILED':
              setFeedback({ kind: 'error', message: '入金失敗，餘額未變動。' })
              break
            case 'DEPOSIT_EXPIRED':
              setFeedback({ kind: 'error', message: '入金連結已逾時未付款。' })
              break
            case 'WITHDRAW_LOCK':
              setFeedback({ kind: 'info', message: `出金申請已凍結款項，目前可用餘額 ${balText}` })
              break
            case 'WITHDRAW_REFUND':
              setFeedback({ kind: 'info', message: `出金失敗已自動補償退款，目前餘額 ${balText}` })
              break
            case 'PAYOUT_SUCCEEDED':
              setFeedback({ kind: 'info', message: `出金撥款已完成！目前餘額 ${balText}` })
              break
          }
          break
        }

        case 'presence:count': {
          const d = env.data as PresenceCountData
          if (typeof d.onlineCount === 'number') setOnlineCount(d.onlineCount)
          break
        }

        case 'error': {
          const d = env.data as WsErrorData
          setFeedback({ kind: 'error', message: errorMessageForCode(d.code, d.message) })
          break
        }
      }
    },
    [applyBalanceMinor, clockSync, syncLiveMyBet],
  )

  // Restore stored session on initial mount.
  useEffect(() => {
    const stored = loadStoredToken()
    if (!stored) return
    let cancelled = false
    getMe(stored)
      .then((profile) => {
        if (!cancelled) {
          setUser(profile)
          setToken(stored)
        }
      })
      .catch((err) => {
        if (!cancelled && err instanceof ApiError && err.status === 401) {
          clearStoredToken()
          setToken(null)
          wsRef.current?.setToken(null)
        }
      })
    return () => {
      cancelled = true
    }
  }, [])

  // Initialize WebSocket client once.
  useEffect(() => {
    const client = new CrashWsClient({
      clockSync,
      onMessage: handleWsMessage,
      onStateChange: setConnState,
      onClockUpdated: (nextRtt) => setRttMs(nextRtt),
    })
    wsRef.current = client
    client.start(loadStoredToken())
    return () => {
      client.stop()
      wsRef.current = null
    }
  }, [clockSync, handleWsMessage])

  const completeAuth = (nextToken: string, profile: UserProfile) => {
    saveStoredToken(nextToken)
    setToken(nextToken)
    setUser(profile)
    setAuthError(null)
    setAuthDialogOpen(false)
    setFeedback({ kind: 'info', message: `歡迎，${profile.username}（餘額 ${formatUsdMinor(profile.balance.amountMinor)}）` })
    wsRef.current?.setToken(nextToken)
  }

  const handleGuestStart = async () => {
    setAuthBusy(true)
    setAuthError(null)
    try {
      const res = await guestAuth()
      completeAuth(res.token, res.user)
    } catch (err) {
      const msg = err instanceof Error ? err.message : '建立遊客帳號失敗'
      setAuthError(msg)
      setFeedback({ kind: 'error', message: msg })
    } finally {
      setAuthBusy(false)
    }
  }

  const handleLogin = async (username: string) => {
    setAuthBusy(true)
    setAuthError(null)
    try {
      const res = await loginAuth(username)
      completeAuth(res.token, res.user)
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : '登入失敗')
    } finally {
      setAuthBusy(false)
    }
  }

  const handleLogout = () => {
    clearStoredToken()
    setToken(null)
    setUser(null)
    setMyBet(null)
    setMyQueuedBet(null)
    syncLiveMyBet(null)
    setAuthDialogOpen(false)
    setWalletOpen(false)
    setFeedback({ kind: 'info', message: '已登出，目前為匿名觀戰模式。' })
    wsRef.current?.setToken(null)
  }

  const handlePlaceBet = (amountMinor: number, autoCashoutX100: number | null, queueIfRunning: boolean) => {
    if (!token || !user) {
      setAuthDialogOpen(true)
      return
    }
    setFeedback(null)
    if (autoCashoutX100 !== null) {
      liveRef.current.myAutoCashoutX100 = autoCashoutX100
    }
    wsRef.current?.send('bet:place', {
      roundId: round?.roundId ?? 0,
      amountMinor,
      autoCashoutX100,
      queueIfRunning,
    })
  }

  const handleCancelBet = () => {
    setFeedback(null)
    wsRef.current?.send('bet:cancel', { roundId: myQueuedBet ? 0 : (round?.roundId ?? 0) })
  }

  const handleCashout = () => {
    setFeedback(null)
    wsRef.current?.send('bet:cashout', { roundId: round?.roundId ?? 0 })
  }

  const totalWageredMinor = round?.totalWageredMinor ?? activeBets.reduce((sum, b) => sum + b.amountMinor, 0)

  return (
    <div className="app-frame">
      <TopBar
        connState={connState}
        rttMs={rttMs}
        onlineCount={onlineCount}
        user={user}
        onOpenAuth={() => {
          setAuthError(null)
          setAuthDialogOpen(true)
        }}
        onOpenWallet={() => {
          if (!token || !user) {
            setAuthError(null)
            setAuthDialogOpen(true)
            return
          }
          setWalletTab('deposit')
          setWalletOpen(true)
        }}
      />

      <HistoryBar items={history} />

      <main className="workspace">
        <div className="primary-col">
          <CrashCanvas
            liveRef={liveRef}
            clockSync={clockSync}
            cashoutPayoutRef={cashoutPayoutRef}
          />

          <BetPanel
            round={round}
            user={user}
            myBet={myBet}
            myQueuedBet={myQueuedBet}
            connected={connState === 'connected'}
            cashoutPayoutRef={cashoutPayoutRef}
            feedback={feedback}
            authBusy={authBusy}
            onQuickGuest={handleGuestStart}
            onOpenAuth={() => {
              setAuthError(null)
              setAuthDialogOpen(true)
            }}
            onPlaceBet={handlePlaceBet}
            onCancelBet={handleCancelBet}
            onCashout={handleCashout}
          />
        </div>

        <PlayersTable
          bets={activeBets}
          currentUserId={user?.userId ?? null}
          totalWageredMinor={totalWageredMinor}
        />
      </main>

      <AuthDialog
        open={authDialogOpen}
        user={user}
        busy={authBusy}
        error={authError}
        onClose={() => setAuthDialogOpen(false)}
        onGuestStart={handleGuestStart}
        onLogin={handleLogin}
        onLogout={handleLogout}
      />

      <WalletModal
        open={walletOpen}
        activeTab={walletTab}
        onTabChange={setWalletTab}
        token={token}
        user={user}
        walletEventSeq={walletEventSeq}
        onClose={() => setWalletOpen(false)}
        onNeedAuth={() => {
          setWalletOpen(false)
          setAuthError(null)
          setAuthDialogOpen(true)
        }}
        onBalanceChanged={applyBalanceMinor}
      />
    </div>
  )
}

export default App
