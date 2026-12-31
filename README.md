# `bustabit-frontend`

Bustabit Demo 的前端應用程式（**React + Vite + TypeScript**）。

> **當前狀態**：**M4 已完成**（在 M3 核心與雙向錢包基礎上新增即時聊天室 `ChatPanel`、可配置虛擬玩家 Bots 控制列、`BetPanel` 自動下注策略機、與純瀏覽器 Web Crypto `ProvablyFairModal` 獨立驗證器）。正式容器編排與快速上線指引將於 **M5** 完成。

## 目錄結構

```text
src/
  api/
    client.ts             # REST API client（Auth、錢包、聊天室、Bots、回合查詢）
    types.ts              # 共享 API / WebSocket / 錢包 / 聊天 / Bots 型別
  components/
    AuthDialog.tsx        # 原生 <dialog closedby="any"> 遊客／帳號登入視窗
    BetPanel.tsx          # 手動下注／預約／自動跳車 + Auto-Bet 策略分頁
    ChatPanel.tsx         # 純文字 XSS 防護即時聊天室與 >=10x 系統賀喜
    CrashCanvas.tsx       # React.memo 60fps DPR Canvas、Nice Numbers 動態軸
    HistoryBar.tsx        # 可點擊歷史爆點膠囊列（一鍵開啟公平驗證）
    PlayersTable.tsx      # 當局玩家列表與可動態開關/調量 Bots 控制列
    ProvablyFairModal.tsx # 純前端 Web Crypto 單局驗證與雜湊鏈回溯視窗
    TopBar.tsx            # 連線延遲、線上人數、公平驗證、互動錢包與帳號列
    WalletModal.tsx       # 原生 <dialog> 雙向錢包、故障注入開關與帳本流水
  core/
    autoBet.ts            # Auto-Bet 確定性策略機（止盈/止損/最大局數/Martingale 上限）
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
