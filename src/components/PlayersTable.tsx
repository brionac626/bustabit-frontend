import type { BetPublic } from '../api/types.ts'
import { formatMultiplier, formatUsdMinor } from '../core/math.ts'

export interface PlayersTableProps {
  bets: BetPublic[]
  currentUserId: string | null
  totalWageredMinor: number
}

export function PlayersTable({ bets, currentUserId, totalWageredMinor }: PlayersTableProps) {
  return (
    <aside className="players-panel" aria-label="當局玩家列表">
      <div className="players-header">
        <h2 className="players-title">當局玩家（{bets.length}）</h2>
        <span className="players-total tabular-nums">{formatUsdMinor(totalWageredMinor)}</span>
      </div>

      <div className="table-wrap">
        <table className="players-table" data-testid="players-table">
          <caption className="visually-hidden">本局下注玩家、跳車倍率與損益</caption>
          <thead>
            <tr>
              <th scope="col">玩家</th>
              <th scope="col" className="num-col">下注</th>
              <th scope="col" className="num-col">倍率</th>
              <th scope="col" className="num-col">損益</th>
            </tr>
          </thead>
          <tbody>
            {bets.length === 0 ? (
              <tr>
                <td colSpan={4} className="empty-cell">
                  尚無玩家下注
                </td>
              </tr>
            ) : (
              bets.map((bet) => {
                const isMe = currentUserId !== null && bet.userId === currentUserId
                const rowClasses = [
                  bet.status === 'CASHED_OUT' ? 'row-win' : '',
                  bet.status === 'BUSTED' ? 'row-busted' : '',
                  isMe ? 'row-me' : '',
                ]
                  .filter(Boolean)
                  .join(' ')

                let multText = '—'
                let profitText = '進行中'
                if (bet.status === 'CASHED_OUT' && bet.cashoutX100) {
                  multText = formatMultiplier(bet.cashoutX100)
                  profitText = `+${formatUsdMinor(bet.profitMinor ?? 0)}`
                } else if (bet.status === 'BUSTED') {
                  multText = '爆點'
                  profitText = `-${formatUsdMinor(bet.amountMinor)}`
                } else if (bet.status === 'QUEUED') {
                  profitText = '已預約'
                }

                return (
                  <tr key={bet.betId} className={rowClasses}>
                    <td>
                      {bet.username}
                      {isMe && <span className="role-badge me">我</span>}
                      {bet.isBot && <span className="role-badge">BOT</span>}
                    </td>
                    <td className="num-col tabular-nums">{formatUsdMinor(bet.amountMinor)}</td>
                    <td className="num-col tabular-nums">{multText}</td>
                    <td className="num-col tabular-nums profit-cell">{profitText}</td>
                  </tr>
                )
              })
            )}
          </tbody>
        </table>
      </div>
    </aside>
  )
}
