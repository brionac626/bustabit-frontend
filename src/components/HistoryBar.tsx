import type { HistoryItem } from '../api/types.ts'
import { formatMultiplier } from '../core/math.ts'

export interface HistoryBarProps {
  items: HistoryItem[]
}

export function HistoryBar({ items }: HistoryBarProps) {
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
            <span
              key={item.roundId}
              className={`history-pill tabular-nums ${tier}`}
              title={`第 #${item.roundId} 局 · Hash: ${item.gameHash.slice(0, 12)}…`}
            >
              {formatMultiplier(item.crashPointX100)}
            </span>
          )
        })
      )}
    </section>
  )
}
