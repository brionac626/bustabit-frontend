# `bustabit-frontend`

Bustabit Demo 的前端應用程式（**React + Vite + TypeScript**）。

> **當前狀態**：**M0 骨架已完成**（設計 Token、數學核心、零依賴 Web Crypto Provably Fair 驗證模組與黃金測試向量全數通過）。60fps Canvas 曲線、WebSocket 即時同步與遊戲 UI 將於 **M2–M4** 實作。

## 目錄結構

```text
src/
  core/
    math.ts               # BigInt 52-bit 爆點計算、成長公式與整數 Floor 賠付
    provablyFair.ts       # Web Crypto API（SHA-256 雜湊鏈與 HMAC-SHA256）
  styles/tokens.css       # 深淺色設計 Token（color-scheme + light-dark()）
  App.tsx                 # M0 契約檢查殼層
tests/
  math.test.ts            # Vitest 黃金向量測試
  fixtures/game-math-and-vectors.json
```

## 常用指令

```bash
npm run dev         # 啟動開發伺服器
npm run typecheck   # TypeScript 型別檢查（tsc --noEmit）
npm test            # 執行 Vitest 測試
npm run build       # 正式建置
```

## 規格與進度

請參閱 sibling 倉庫 [`../bustabit-hub/README.md`](../bustabit-hub/README.md)。
