import type { ConnectionState, UserProfile } from '../api/types.ts'
import { formatUsdMinor } from '../core/math.ts'

export interface TopBarProps {
  connState: ConnectionState
  rttMs: number | null
  onlineCount: number
  user: UserProfile | null
  onOpenAuth: () => void
  onOpenWallet: () => void
  onOpenFairness: () => void
}

export function TopBar({
  connState,
  rttMs,
  onlineCount,
  user,
  onOpenAuth,
  onOpenWallet,
  onOpenFairness,
}: TopBarProps) {
  const connLabel =
    connState === 'connected'
      ? rttMs !== null
        ? `已連線 · ${Math.round(rttMs)}ms`
        : '已連線'
      : connState === 'reconnecting'
        ? '重新連線中…'
        : '連線中…'

  return (
    <header className="topbar">
      <div className="brand-group">
        <h1 className="brand-title">Bustabit Demo</h1>
        <span className="brand-tag">Provably Fair · M5</span>
      </div>

      <div className="topbar-meta">
        <span className="conn-status" data-testid="conn-status">
          <span className={`conn-dot ${connState}`} aria-hidden="true" />
          <span className="tabular-nums">{connLabel}</span>
        </span>

        <span className="online-count tabular-nums" data-testid="online-count">
          線上 {onlineCount} 人
        </span>

        <button
          id="open-fairness-btn"
          type="button"
          className="account-btn"
          onClick={onOpenFairness}
          data-testid="fairness-btn"
        >
          公平驗證
        </button>

        {user && (
          <button
            id="open-wallet-btn"
            type="button"
            className="balance-btn tabular-nums"
            onClick={onOpenWallet}
            data-testid="wallet-btn"
          >
            <span data-testid="wallet-balance">{formatUsdMinor(user.balance.amountMinor)}</span>
            <span className="balance-btn-label">錢包</span>
          </button>
        )}

        <button
          id="open-auth-btn"
          type="button"
          className="account-btn"
          onClick={onOpenAuth}
          data-testid="account-btn"
        >
          {user ? user.username : '登入 / 遊客'}
        </button>
      </div>
    </header>
  )
}
