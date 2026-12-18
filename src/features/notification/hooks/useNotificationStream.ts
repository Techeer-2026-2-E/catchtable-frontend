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
  'WAITING_REGISTERED',
]

/** 이번 접속에서 처리한 이벤트 id — 재연결이나 화면 재마운트에도 유지 */
const handledEvents = createSeenIds()

/** 회원별 마지막으로 받은 고객 알림 id 또는 connect id — 새 EventSource 를 열 때 lastEventId 로 넘겨 놓친 알림을 다시 받는다 */
const lastEventIds = new Map<number, string>()

/** 고객 알림 id 는 알림함 id(숫자 문자열). 이전 서버·스위치를 끈 서버의 UUID 는 확인·재전송 대상이 아니다 */
const isInboxId = (eventId: string | undefined): eventId is string => !!eventId && /^\d+$/.test(eventId)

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
    const source = new EventSource(notificationApi.subscribeUrl(memberId, lastEventIds.get(memberId)))

    const handle = (event: Event) => {
      try {
        const message = JSON.parse((event as MessageEvent<string>).data) as NotificationMessage
        if (message.type !== 'WAITING_POSITION_CHANGED' && isInboxId(message.eventId)) {
          // 보이는 화면에서 받았을 때만 확인 — 숨은 탭은 확인하지 않아야 서버가 웹 푸시로 OS 알림을 띄운다
          if (document.visibilityState === 'visible') notificationApi.ack(message.eventId, 'SSE').catch(() => undefined)
          // 최댓값이 아니라 마지막으로 받은 id (브라우저 Last-Event-ID 와 같음) — 실시간이 재전송 묶음보다 먼저 와도
          // 그 뒤 재전송을 받기 전에 다시 연결하면 빠뜨리지 않는다. 다시 온 알림은 handledEvents 가 거른다
          lastEventIds.set(memberId, message.eventId)
        }
        // 서버가 같은 알림을 같은 eventId 로 한 번 더 보낼 수 있어 이미 처리한 건 무시 (토스트, 목록, 화면 갱신 모두)
        if (message.eventId && !handledEvents.add(message.eventId)) return
        useLiveNotificationStore.getState().push(message)
        onMessage?.(message)
      } catch {
        /* 알 수 없는 형식 — 무시 */
      }
    }
    const connected = (event: Event) => {
      // 재전송을 켠 서버는 connect 에 기준 id 를 붙인다 (알림이 없으면 0) — 알림을 받은 적 없는 회원도 기준이 생긴다.
      // 알림 id 가 아니므로 확인·중복 거르기에는 쓰지 않는다
      const id = (event as MessageEvent).lastEventId
      if (/^\d+$/.test(id ?? '')) lastEventIds.set(memberId, id)
      onConnect?.()
    }
    EVENT_TYPES.forEach((type) => source.addEventListener(type, handle))
    source.addEventListener('connect', connected)
    // EventSource 는 끊기면 자동 재연결

    return () => source.close()
  }, [memberId, onMessage, onConnect])
}
