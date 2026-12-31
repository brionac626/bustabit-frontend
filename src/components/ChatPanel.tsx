import { type FormEvent, useEffect, useId, useRef, useState } from 'react'
import type { ChatMessage, UserProfile } from '../api/types.ts'

export interface ChatPanelProps {
  messages: ChatMessage[]
  user: UserProfile | null
  connected: boolean
  chatError: string | null
  onSendMessage: (body: string) => void
  onNeedAuth: () => void
}

const MAX_LEN = 240

function formatChatTime(ms: number): string {
  const d = new Date(ms)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleTimeString('zh-TW', { hour12: false, hour: '2-digit', minute: '2-digit' })
}

export function ChatPanel({
  messages,
  user,
  connected,
  chatError,
  onSendMessage,
  onNeedAuth,
}: ChatPanelProps) {
  const inputId = useId()
  const logRef = useRef<HTMLDivElement | null>(null)
  const [draft, setDraft] = useState('')

  useEffect(() => {
    const el = logRef.current
    if (!el) return
    const distFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight
    if (distFromBottom < 80) {
      el.scrollTop = el.scrollHeight
    }
  }, [messages.length])

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    if (!user) {
      onNeedAuth()
      return
    }
    const clean = draft.trim()
    if (!clean || !connected) return
    onSendMessage(clean)
    setDraft('')
  }

  return (
    <section className="chat-panel" aria-label="即時聊天室">
      <div className="players-header">
        <h2 className="players-title">即時聊天室</h2>
        <span className="field-hint tabular-nums">{messages.length} 則</span>
      </div>

      <div
        ref={logRef}
        className="chat-log"
        role="log"
        aria-live="polite"
        data-testid="chat-log"
      >
        {messages.length === 0 ? (
          <p className="chat-empty">尚無訊息，來說聲嗨吧！</p>
        ) : (
          messages.map((m) => (
            <div
              key={m.id}
              className={`chat-row ${m.kind === 'system' ? 'chat-system' : ''}`}
            >
              {m.kind === 'system' ? (
                <div className="chat-body">
                  <span className="role-badge sys">系統賀喜</span>
                  <span>{m.body}</span>
                </div>
              ) : (
                <div className="chat-body">
                  <span className="chat-time tabular-nums">{formatChatTime(m.createdAtMs)}</span>
                  <strong className="chat-user">{m.username}</strong>
                  <span className="chat-text">{m.body}</span>
                </div>
              )}
            </div>
          ))
        )}
      </div>

      {chatError && (
        <div className="chat-error" role="alert" data-testid="chat-error">
          {chatError}
        </div>
      )}

      <form className="chat-form" onSubmit={handleSubmit}>
        <label htmlFor={inputId} className="visually-hidden">
          聊天訊息
        </label>
        <input
          id={inputId}
          data-testid="chat-input"
          type="text"
          className="text-input chat-input"
          maxLength={MAX_LEN}
          placeholder={user ? '輸入訊息（Enter 送出）…' : '登入後即可參與聊天'}
          value={draft}
          disabled={Boolean(user && !connected)}
          onChange={(e) => setDraft(e.target.value)}
        />
        <button
          type="submit"
          className="account-btn chat-send-btn"
          data-testid="chat-send-btn"
          disabled={Boolean(user && (!connected || draft.trim().length === 0))}
        >
          {user ? '送出' : '登入'}
        </button>
      </form>
      <div className="chat-foot tabular-nums">
        <span>純文字安全顯示 · Token Bucket 限流</span>
        <span>
          {draft.length}/{MAX_LEN}
        </span>
      </div>
    </section>
  )
}
