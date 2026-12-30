# `bustabit-frontend`

Bustabit Demo 的前端應用程式（**React + Vite + TypeScript**）。

> **當前狀態**：**M3 已完成**（在 M2 即時遊戲循環基礎上新增 `WalletModal` 雙向出入金中心：入金模擬／Mock Checkout、出金凍結與失敗自動補償退款、故障注入開關、即時交易紀錄與不可變帳本流水）。聊天室、Bots、Auto-Bet 與驗證器弹窗將於 **M4** 實作。

## 目錄結構

```text
src/
  api/
    client.ts             # REST API client（RFC 7807 錯誤解析、錢包 API 與 token 儲存）
    types.ts              # 共享 API / WebSocket / 錢包與帳本型別
  components/
    AuthDialog.tsx        # 原生 <dialog closedby="any"> 遊客／帳號登入視窗
    BetPanel.tsx          # 下注、預約下一局、自動跳車與 60fps 跳車按鈕
    CrashCanvas.tsx       # 60fps DPR Canvas、Nice Numbers 動態軸、零 React 重繪
    HistoryBar.tsx        # 歷史爆點膠囊列
    PlayersTable.tsx      # 當局玩家列表與彩池
    TopBar.tsx            # 連線延遲、線上人數、互動餘額/錢包按鈕與帳號列
    WalletModal.tsx       # 原生 <dialog> 雙向錢包、故障注入開關與帳本流水
  core/
    clockSync.ts          # 最小 RTT 滑動視窗時鐘偏移校準
    math.ts               # BigInt 52-bit 爆點計算、成長公式與整數金額解析/賠付
    niceAxis.ts           # 1-2-5 Nice Numbers 動態座標軸刻度
    provablyFair.ts       # Web Crypto API（SHA-256 雜湊鏈與 HMAC-SHA256）
  realtime/
    wsClient.ts           # 自動重連 WebSocket 客戶端與 clock:ping 探針
  styles/
    tokens.css            # 深淺色設計 Token（color-scheme + light-dark()）
    app.css               # 交易終端風格響應式樣式
tests/
  clockSync.test.ts       # NTP 時鐘校準單元測試
  math.test.ts            # Vitest 黃金向量測試
  niceAxis.test.ts        # 動態座標軸單元測試
  fixtures/game-math-and-vectors.json
```

## 常用指令

```bash
npm run dev         # 啟動開發伺服器（:5173，代理 /api 與 /ws 至 :8080）
npm run typecheck   # TypeScript 型別檢查（tsc -b --noEmit）
npm run lint        # oxlint 靜態檢查
npm test            # 執行 Vitest 測試
npm run build       # 正式建置
```

## 規格與進度

請參閱 sibling 倉庫 [`../bustabit-hub/README.md`](../bustabit-hub/README.md)。
