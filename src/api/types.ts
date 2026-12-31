export type RoundState = 'WAITING' | 'RUNNING' | 'CRASHED'

export type BetStatus = 'QUEUED' | 'ACTIVE' | 'CASHED_OUT' | 'BUSTED' | 'CANCELLED'

export type ConnectionState = 'connecting' | 'connected' | 'reconnecting'

export interface Money {
  amountMinor: number
  currency: string
}

export interface UserProfile {
  userId: string
  username: string
  isGuest: boolean
  balance: Money
}

export interface AuthResponse {
  token: string
  user: UserProfile
}

export interface ProblemDetail {
  type: string
  title: string
  status: number
  detail: string
}

export interface RoundPublic {
  roundId: number
  state: RoundState
  bettingStartsAtMs?: number
  bettingEndsAtMs?: number
  startedAtMs?: number
  crashedAtMs?: number
  previousGameHash?: string
  terminatingHash?: string
  crashPointX100?: number
  gameHash?: string
  betCount: number
  totalWageredMinor: number
}

export interface BetPublic {
  betId: string
  roundId?: number
  userId: string
  username: string
  isBot: boolean
  amountMinor: number
  status: BetStatus
  cashoutX100?: number
  payoutMinor?: number
  profitMinor?: number
  isAutoCashout?: boolean
}

export interface MyBetPublic {
  betId: string
  roundId?: number
  amountMinor: number
  autoCashoutX100?: number
  status: BetStatus
  cashoutX100?: number
  payoutMinor?: number
  profitMinor?: number
  isAutoCashout?: boolean
}

export interface HistoryItem {
  roundId: number
  crashPointX100: number
  gameHash: string
}

export interface SnapshotData {
  serverNowMs: number
  onlineCount: number
  round: RoundPublic | null
  activeBets: BetPublic[]
  myBet: MyBetPublic | null
  myQueuedBet: MyBetPublic | null
  myBalanceMinor: number | null
  recentHistory: HistoryItem[]
}

export interface FairnessChainInfo {
  terminatingHash: string
  saltHex: string
  chainLength: number
  currentRoundId: number
  houseEdgePct: number
  maxCapX100: number
  growthRatePerMs: number
}

export interface WsEnvelope<T = unknown> {
  type: string
  reqId?: string
  ts: number
  data?: T
}

export interface ClockPongData {
  clientSentMs: number
  serverNowMs: number
}

export interface RoundWaitingData {
  roundId: number
  bettingStartsAtMs: number
  bettingEndsAtMs: number
  previousGameHash: string
  terminatingHash: string
}

export interface RoundStartedData {
  roundId: number
  startedAtMs: number
  betCount: number
  totalWageredMinor: number
}

export interface RoundHeartbeatData {
  roundId: number
  serverNowMs: number
  elapsedMs: number
}

export interface RoundCrashedData {
  roundId: number
  crashPointX100: number
  gameHash: string
  crashedAtMs: number
}

export interface BetCancelledData {
  betId: string
  roundId: number | null
  userId: string
  refundedMinor: number
}

export interface BetCashedOutData {
  betId: string
  roundId: number
  userId: string
  username: string
  isBot: boolean
  cashoutX100: number
  payoutMinor: number
  profitMinor: number
  auto: boolean
}

export interface WalletBalanceUpdatedData {
  balanceMinor: number
  currency: string
  reason: string
  txId: string
}

export interface PresenceCountData {
  onlineCount: number
}

export interface WsErrorData {
  code: string
  message: string
  reqId?: string
}

/**
 * Mutable game state read directly inside CrashCanvas's requestAnimationFrame loop
 * so 60fps curve updates never trigger React component re-renders.
 */
export interface LiveGameState {
  roundId: number
  state: RoundState
  bettingStartsAtMs: number
  bettingEndsAtMs: number
  startedAtMs: number
  crashPointX100: number
  myBetAmountMinor: number
  myBetStatus: BetStatus | null
  myAutoCashoutX100: number | null
  myCashoutX100: number | null
  myPayoutMinor: number | null
}

export type WalletDirection = 'DEPOSIT' | 'WITHDRAW'

export type WalletTxStatus = 'PENDING' | 'PROCESSING' | 'SUCCEEDED' | 'FAILED' | 'EXPIRED'

export type LedgerEntryKind =
  | 'DEPOSIT'
  | 'WITHDRAW_LOCK'
  | 'WITHDRAW_REFUND'
  | 'BET_WAGER'
  | 'BET_WIN'
  | 'BET_CANCEL_REFUND'

export type DepositSimulateMode = 'checkout' | 'instant_success' | 'delayed_success' | 'instant_fail'

export type FaultAutoOutcome = '' | 'succeeded' | 'failed' | 'processing'

export interface FaultOptions {
  autoOutcome?: FaultAutoOutcome
  autoOutcomeDelayMs?: number
  webhookDelayMs?: number
  corruptSignature?: boolean
  duplicateDeliveryCount?: number
}

export interface CreateDepositRequest {
  amountMinor: number
  currency?: string
  simulateMode: DepositSimulateMode
  faultConfig?: FaultOptions
}

export interface CreateWithdrawalRequest {
  amountMinor: number
  currency?: string
  destination: string
  faultConfig?: FaultOptions
}

export interface WalletTransaction {
  txId: string
  direction: WalletDirection
  status: WalletTxStatus
  amount: Money
  providerRefId?: string
  checkoutUrl?: string
  destination?: string
  failureReason?: string
  createdAt: string
  updatedAt: string
}

export interface LedgerEntry {
  id: string
  kind: LedgerEntryKind
  deltaMinor: number
  balanceAfterMinor: number
  currency: string
  refId?: string
  createdAt: string
}

export type ChatMessageKind = 'user' | 'system'

export interface ChatMessage {
  id: string
  kind: ChatMessageKind
  userId?: string
  username: string
  body: string
  meta?: Record<string, unknown>
  createdAtMs: number
}

export interface BotsConfig {
  enabled: boolean
  count: number
}
