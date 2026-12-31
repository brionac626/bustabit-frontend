import type { HistoryItem } from '../api/types.ts'
import { formatMultiplier } from '../core/math.ts'

export interface HistoryBarProps {
  items: HistoryItem[]
  onSelectRound: (item: HistoryItem) => void
}

export function HistoryBar({ items, onSelectRound }: HistoryBarProps) {
  return (
    <section className="history-bar" aria-label="歷史爆點紀錄" data-testid="history-bar">
      <span className="history-label">歷史爆點</span>
      {items.length === 0 ? (
        <span className="history-empty">等待首局結束…</span>
      ) : (
        items.map((item) => {
          const tier =
            item.crashPointX100 < 200
              ? 'tier-low'
              : item.crashPointX100 >= 1000
                ? 'tier-high'
                : 'tier-mid'
          return (
            <button
              key={item.roundId}
              type="button"
              className={`history-pill tabular-nums ${tier}`}
              title={`點擊驗證第 #${item.roundId} 局 · Hash: ${item.gameHash.slice(0, 12)}…`}
              data-testid={`history-pill-${item.roundId}`}
              onClick={() => onSelectRound(item)}
            >
              {formatMultiplier(item.crashPointX100)}
            </button>
          )
        })
      )}
    </section>
  )
}
