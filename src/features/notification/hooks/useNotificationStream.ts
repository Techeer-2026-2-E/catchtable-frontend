import { useEffect } from 'react'
import type { NotificationMessage, NotificationType } from '@/entities'
import { createSeenIds } from '@/shared/lib'
import { notificationApi } from '../api/notificationApi'
import { useLiveNotificationStore } from '../store/liveNotificationStore'

/** 고객 SSE 로 오는 이벤트 이름 (WAITING_CHANGED 는 점주 구독 전용) */
const EVENT_TYPES: NotificationType[] = [
  'RESERVATION_CONFIRMED',
  'RESERVATION_CANCELED',
  'RESERVATION_CHANGED',
  'WAITING_CALLED',
  'WAITING_EXPIRED',
  'WAITING_CANCELED',
  'WAITING_POSITION_CHANGED',
]

/** 이번 접속에서 처리한 이벤트 id — 재연결이나 화면 재마운트에도 유지 */
const handledEvents = createSeenIds()

/**
 * 실시간 알림(SSE) 구독 — 로그인한 동안 한 번만 연결
 * 알림이 오면 이번 접속 알림 목록에 쌓고 onMessage 로 넘겨 다른 화면 데이터도 갱신하게 함
 */
export function useNotificationStream(
  memberId: number | null,
  onMessage?: (message: NotificationMessage) => void,
  /** 연결·재연결 직후 ("connect" 이벤트) — 끊긴 동안 놓친 변경은 재생되지 않으므로 다시 조회 */
  onConnect?: () => void,
) {
  useEffect(() => {
    if (memberId == null || typeof EventSource === 'undefined') return
    const source = new EventSource(notificationApi.subscribeUrl(memberId))

    const handle = (event: Event) => {
      try {
        const message = JSON.parse((event as MessageEvent<string>).data) as NotificationMessage
        // 서버가 같은 알림을 같은 eventId 로 한 번 더 보낼 수 있어 이미 처리한 건 무시 (토스트, 목록, 화면 갱신 모두)
        if (message.eventId && !handledEvents.add(message.eventId)) return
        useLiveNotificationStore.getState().push(message)
        onMessage?.(message)
      } catch {
        /* 알 수 없는 형식 — 무시 */
      }
    }
    const connected = () => onConnect?.()
    EVENT_TYPES.forEach((type) => source.addEventListener(type, handle))
    source.addEventListener('connect', connected)
    // EventSource 는 끊기면 자동 재연결

    return () => source.close()
  }, [memberId, onMessage, onConnect])
}
