import { sse } from 'msw'
import { subscribe } from '../logic'
import { API } from '../utils'

/** 실시간 알림 — 백엔드 NotificationController. 알림함 목록, 읽음, 삭제는 notificationInbox.ts */
export const notificationHandlers = [
  /**
   * GET /api/user/notifications/subscribe?memberId=
   * 연결 직후 "connect" 이벤트, 이후 이벤트 이름 = NotificationType, data = NotificationMessage(JSON)
   * 고객 알림은 SSE id = 알림함 id, 순번 변경은 id 없음 (백엔드 N2). Last-Event-ID 재전송은 목에서 하지 않는다
   */
  sse(`${API}/user/notifications/subscribe`, ({ client, request }) => {
    const memberId = Number(new URL(request.url).searchParams.get('memberId'))
    client.send({ event: 'connect', data: 'connected' } as never)
    const unsubscribe = subscribe(memberId, (message) => {
      const id = message.type === 'WAITING_POSITION_CHANGED' ? undefined : message.eventId
      client.send({ id, event: message.type, data: JSON.stringify(message) } as never)
    })
    request.signal.addEventListener('abort', unsubscribe)
  }),
]
