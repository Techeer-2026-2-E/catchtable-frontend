import type { WaitingStatus } from '../waiting/model'

/** 백엔드 notification.dto.NotificationType — SSE 이벤트 이름과 같음 (철자 그대로 사용) */
export type NotificationType =
  | 'RESERVATION_CONFIRMED'
  | 'RESERVATION_CANCELED'
  | 'RESERVATION_CHANGED'
  | 'WAITING_CALLED'
  /** 미응답·노쇼·자동 만료 — 웨이팅 상태는 NO_SHOW 로 조회됨 */
  | 'WAITING_EXPIRED'
  | 'WAITING_CANCELED'
  /** 점주용: 매장 대기 목록이 바뀜 (targetId = 매장 id) */
  | 'WAITING_CHANGED'
  /** 고객용: 내 순번이 바뀜 */
  | 'WAITING_POSITION_CHANGED'
  /** 대기표(202)로 접수한 웨이팅에 번호가 발급됨 (targetId = 웨이팅 id). 201 즉시 발급은 오지 않음 */
  | 'WAITING_REGISTERED'

/** WAITING_CALLED payload — WaitingCallPayload */
export interface WaitingCallPayload {
  status: WaitingStatus
  waitNumber: number
  storeName: string
  calledAt: string
  expiresAt: string
}

/** WAITING_POSITION_CHANGED payload — WaitingPositionPayload */
export interface WaitingPositionPayload {
  waitingId: number
  currentPosition: number
  teamsAhead: number
  status: WaitingStatus
}

/** WAITING_REGISTERED payload — 대기표 화면은 receiptId 로 자기 이벤트인지 판단 */
export interface WaitingRegisteredPayload {
  status: 'REGISTERED'
  receiptId: string
  waitingId: number
  waitNumber: number
  storeId: number
  storeName: string
  waitingDate: string
}

/** SSE 로 받는 실시간 알림 — NotificationMessage */
export interface NotificationMessage {
  eventId: string
  type: NotificationType
  /** 예약 id 또는 웨이팅 id (WAITING_CHANGED 는 매장 id) */
  targetId: number
  message: string
  /** 부가 데이터가 없는 알림은 null */
  payload: WaitingCallPayload | WaitingPositionPayload | WaitingRegisteredPayload | null
  /** LocalDateTime (오프셋 없음, 서버 Asia/Seoul 기준) */
  occurredAt: string
}

/** 알림함에 저장되는 종류 — 점주 화면 갱신(WAITING_CHANGED), 순번 변경(WAITING_POSITION_CHANGED)은 저장 안 됨 */
export type InboxNotificationType = Exclude<NotificationType, 'WAITING_CHANGED' | 'WAITING_POSITION_CHANGED'>

/** 알림함 알림 하나 — NotificationResponse (백엔드 feat/281-notification-list) */
export interface InboxNotification {
  id: number
  type: InboxNotificationType
  /** 예약 id 또는 웨이팅 id */
  targetId: number
  message: string
  read: boolean
  /** OffsetDateTime */
  createdAt: string
}

/** GET /api/user/notifications — 최신순, lastId 커서 */
export interface NotificationInbox {
  notifications: InboxNotification[]
  /** 다음 요청에 lastId 로 넘길 값 (더 없으면 null) */
  nextLastId: number | null
  hasNext: boolean
}

/** GET /api/user/notifications/unread — 종 아이콘 빨간 점 */
export interface NotificationUnread {
  hasUnread: boolean
}

/** 화면에 보여줄 실시간 알림 — SSE 로 받은 NotificationMessage 를 받아 만든 값 (토스트용) */
export interface Notification {
  /** eventId */
  id: string
  type: NotificationType
  targetId: number
  title: string
  message: string
  createdAt: string
}

export const NOTIFICATION_TITLE: Record<NotificationType, string> = {
  RESERVATION_CONFIRMED: '예약이 확정됐어요',
  RESERVATION_CANCELED: '예약이 취소됐어요',
  WAITING_CALLED: '입장 가능합니다!',
  WAITING_EXPIRED: '웨이팅 순번이 만료됐어요',
  WAITING_CANCELED: '웨이팅이 취소됐어요',
  RESERVATION_CHANGED: '예약이 변경됐어요',
  WAITING_CHANGED: '대기 목록이 바뀌었어요',
  WAITING_POSITION_CHANGED: '대기 순번이 바뀌었어요',
  WAITING_REGISTERED: '웨이팅 번호 발급',
}
