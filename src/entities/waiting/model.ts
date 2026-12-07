import type { BadgeTone } from '@/shared/ui'

/*
 * 웨이팅 도메인 타입 — 백엔드 dev waiting/dto 기준 (catchtable-backend dev@7d32049)
 * 고객 경로 /api/user/waitings, 점주 경로 /api/owner/...
 */

/** waiting.entity.WaitingStatus — 웨이팅은 CANCELED 철자 (예약은 CANCELLED) */
export type WaitingStatus =
  | 'WAITING' // 대기 중
  | 'CALLED' // 입장 호출됨
  | 'CONFIRMED' // 기존 상태 호환 — 새 호출 수락은 CALLED 유지
  | 'SEATED' // 착석 완료
  | 'CANCELED' // 취소 (고객/점주)
  | 'NO_SHOW' // 미응답·노쇼·자동 만료 (알림 이벤트 이름은 WAITING_EXPIRED)

/** 진행 중 상태 */
export const ACTIVE_WAITING_STATUSES: WaitingStatus[] = ['WAITING', 'CALLED', 'CONFIRMED']

/** 웨이팅 종료 사유 — waiting.entity.WaitingEndReason */
export type WaitingEndReason =
  | 'OWNER_CANCELED'
  | 'CUSTOMER_CANCELED'
  | 'NO_RESPONSE'
  | 'NO_SHOW'
  | 'AUTO_EXPIRED'
  | 'UNATTENDED_EXPIRED' // 한 번도 호출되지 않은 채 접수일이 지나 다음 날 06:00에 정리됨 (상태는 NO_SHOW)
  | 'LEGACY_EXPIRED' // 예전 만료 기록

/** POST /api/user/waitings 응답 — WaitingResponse (처음 신청 201, 이미 진행 중이면 200) */
export interface WaitingRegistration {
  waitingId: number
  storeId: number
  waitNumber: number
  partyCount: number
  status: WaitingStatus
  teamsAhead: number
}

/**
 * 대기표 상태 — 접수 정책이 켜진 매장의 신청 (백엔드 docs/frontend/waiting-receipt-lifecycle.md)
 * PENDING 접수됨, PROCESSING 번호 발급 중, REGISTERED 번호 발급 완료, CANCEL_REQUESTED 취소 확인 중,
 * WITHDRAWN 번호 발급 전 철회, CANCELED 번호 발급 후 취소
 */
export type WaitingReceiptStatus = 'PENDING' | 'PROCESSING' | 'REGISTERED' | 'CANCEL_REQUESTED' | 'WITHDRAWN' | 'CANCELED'

/** 대기표 — WaitingReceiptResponse. 아직 정해지지 않은 값은 응답에서 빠진다 */
export interface WaitingReceipt {
  receiptId: string
  storeId: number
  /** 서울 기준 접수일 */
  receivedDate: string
  /** 매장, 접수일별 접수 순번 (대기번호와 다름) */
  intakeSequence: number
  partyCount: number
  status: WaitingReceiptStatus
  /** REGISTERED 부터 */
  waitingId?: number
  waitNumber?: number
  teamsAhead?: number
  waitingStatus?: WaitingStatus
  cancelOutcome?: 'WITHDRAWN' | 'CANCELED' | 'REJECTED'
}

/** 서버가 결과를 내는 중이라 다시 조회해야 하는 대기표 상태 */
export const UNFINISHED_RECEIPT_STATUSES: WaitingReceiptStatus[] = ['PENDING', 'PROCESSING', 'CANCEL_REQUESTED']

/** GET /api/user/waitings/{waitingId} — WaitingPositionResponse */
export interface Waiting {
  waitingId: number
  storeId: number
  storeName: string
  /** 웨이팅 날짜 (YYYY-MM-DD, 한국 시간) */
  waitingDate: string
  /** 대기번호 */
  waitNumber: number
  /** 현재 순번 (앞 팀 수 + 1) — 진행 중이 아니면 null */
  currentPosition: number | null
  /** 내 앞 대기 팀 수 — 진행 중이 아니면 null */
  teamsAhead: number | null
  /** 인원수 */
  partyCount: number
  status: WaitingStatus
  /** 호출 시각 */
  calledAt: string | null
  /** 호출 응답·입장 제한 시각 */
  expiresAt: string | null
  /** 방문 의사 응답 시각 — 호출 전·종료 후 null */
  respondedAt: string | null
  arrivalIntent: 'COMING' | null
  /** 종료 사유 — 진행 중이면 null. 같은 NO_SHOW라도 사유로 문구를 나눈다 */
  endReason: WaitingEndReason | null
}

/** 종료 결과 — 고객 취소·점주 노쇼 응답 (WaitingTerminationResponse) */
export interface WaitingTermination {
  waitingId: number
  status: WaitingStatus
  reason: WaitingEndReason
  detail: string | null
  endedAt: string
}

/** 점주용 대기 고객 — GET /api/owner/stores/{storeId}/waitings (OwnerWaitingResponse) */
export interface OwnerWaiting {
  id: number
  storeId: number
  storeName: string
  waitingNumber: number
  partySize: number
  status: WaitingStatus
  customerName: string
  createdAt: string
  /** 설정·인원이 맞는 테이블 — 실제 공석 보장은 아님 */
  compatibleTables: { id: number; tableNumber: number; minCapacity: number; capacity: number; status: 'ACTIVE' | 'INACTIVE' }[]
  calledAt: string | null
  callExpiresAt: string | null
  /** 고객이 도착 의사를 응답한 시각 */
  respondedAt: string | null
  arrivalIntent: 'COMING' | null
  /** 호출 알림(알림톡·대체 문자)이 끝내 전달되지 않음 — 점주가 직접 연락해야 함 (호출 중일 때만 true) */
  callNoticeFailed: boolean
  /** callNoticeFailed 일 때만 오는 고객 전화번호, 그 외 null */
  customerPhone: string | null
}

/** 점주 웨이팅 운영 설정 — GET·PUT /settings, POST /open·/close 응답 (WaitingPolicyResponse) */
export interface WaitingSettings {
  storeId: number
  /** 웨이팅 접수 중 여부 */
  open: boolean
  /** 호출 후 도착 제한시간(분) */
  arrivalLimitMinutes: number
}

export const WAITING_STATUS_LABEL: Record<WaitingStatus, string> = {
  WAITING: '대기 중',
  CALLED: '입장 호출',
  CONFIRMED: '방문 예정',
  SEATED: '착석 완료',
  CANCELED: '취소됨',
  NO_SHOW: '순번 만료',
}

/** 호출되지 않은 채 끝난 웨이팅인지 — 손님 잘못이 아니므로 노쇼·순번 만료 문구를 쓰지 않는다 */
export const isUnattendedExpiry = (status: WaitingStatus, endReason?: WaitingEndReason | null) =>
  status === 'NO_SHOW' && endReason === 'UNATTENDED_EXPIRED'

/** 상태 이름 — 종료 사유까지 본다 */
export const waitingStatusLabel = (status: WaitingStatus, endReason?: WaitingEndReason | null) =>
  isUnattendedExpiry(status, endReason) ? '자동 종료' : WAITING_STATUS_LABEL[status]

/** 입장 호출은 즉시 행동이 필요한 특수 상황이라 primary(노랑) 강조 */
export const WAITING_STATUS_TONE: Record<WaitingStatus, BadgeTone> = {
  WAITING: 'brand',
  CALLED: 'primary',
  CONFIRMED: 'primary',
  SEATED: 'neutral',
  CANCELED: 'neutral',
  NO_SHOW: 'danger',
}
