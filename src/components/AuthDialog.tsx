import { type FormEvent, useEffect, useId, useRef, useState } from 'react'
import type { UserProfile } from '../api/types.ts'
import { formatUsdMinor } from '../core/math.ts'

export interface AuthDialogProps {
  open: boolean
  user: UserProfile | null
  busy: boolean
  error: string | null
  onClose: () => void
  onGuestStart: () => Promise<void>
  onLogin: (username: string) => Promise<void>
  onLogout: () => void
}

export function AuthDialog({
  open,
  user,
  busy,
  error,
  onClose,
  onGuestStart,
  onLogin,
  onLogout,
}: AuthDialogProps) {
  const titleId = useId()
  const usernameId = useId()
  const hintId = useId()
  const errId = useId()
  const dialogRef = useRef<HTMLDialogElement | null>(null)
  const [username, setUsername] = useState('')
  const [invalid, setInvalid] = useState(false)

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

  const handleCloseEvent = () => {
    const dialog = dialogRef.current
    if (dialog) dialog.returnValue = ''
    setInvalid(false)
    onClose()
  }

  const handleLoginSubmit = async (e: FormEvent) => {
    e.preventDefault()
    const clean = username.trim()
    if (clean.length < 2 || clean.length > 24) {
      setInvalid(true)
      return
    }
    setInvalid(false)
    await onLogin(clean)
  }

  return (
    <dialog
      ref={dialogRef}
      className="auth-dialog"
      aria-labelledby={titleId}
      onClose={handleCloseEvent}
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div className="dialog-inner">
        <div className="dialog-head">
          <h2 id={titleId} className="dialog-title">
            {user ? '帳號管理' : '登入 / 遊客體驗'}
          </h2>
          <button
            type="button"
            className="dialog-close"
            onClick={() => dialogRef.current?.close()}
            aria-label="關閉視窗"
          >
            關閉
          </button>
        </div>

        {user && (
          <div className="current-account-box">
            <div>
              目前帳號：<strong>{user.username}</strong>
              {user.isGuest && <span className="role-badge">遊客</span>}
            </div>
            <div className="tabular-nums">
              可用餘額：<strong>{formatUsdMinor(user.balance.amountMinor)}</strong>
            </div>
          </div>
        )}

        <p className="dialog-desc">
          MVP Demo 採用輕量帳號驗證。輸入既有帳號名稱即可接續餘額，或直接建立遊客領取 $1,000.00 虛擬測試金。
        </p>

        <form className="dialog-form" onSubmit={handleLoginSubmit} noValidate>
          <div className="field">
            <label htmlFor={usernameId} className="field-label">
              玩家名稱
            </label>
            <span id={hintId} className="field-hint">
              2 至 24 個字元
            </span>
            <input
              id={usernameId}
              className="text-input"
              type="text"
              minLength={2}
              maxLength={24}
              required
              autoFocus
              autoComplete="username"
              placeholder="例如：AlexDemo"
              value={username}
              aria-invalid={invalid}
              aria-describedby={invalid ? `${hintId} ${errId}` : hintId}
              onChange={(e) => {
                setUsername(e.target.value)
                if (invalid) setInvalid(false)
              }}
            />
            <div id={errId} className="field-error">
              請輸入 2 至 24 個字元的玩家名稱。
            </div>
          </div>

          {error && (
            <div className="feedback-line error" role="alert">
              {error}
            </div>
          )}

          <div className="dialog-actions">
            <button type="submit" className="cta-btn cta-primary" disabled={busy}>
              {busy ? '處理中…' : user ? '切換帳號' : '登入 / 建立帳號'}
            </button>
            {!user && (
              <button
                type="button"
                className="cta-btn cta-secondary"
                disabled={busy}
                onClick={onGuestStart}
              >
                遊客快速開始 ($1,000.00)
              </button>
            )}
          </div>
        </form>

        {user && (
          <>
            <hr className="dialog-divider" />
            <button type="button" className="cta-btn cta-danger" onClick={onLogout}>
              登出並切換為觀戰模式
            </button>
          </>
        )}
      </div>
    </dialog>
  )
}
