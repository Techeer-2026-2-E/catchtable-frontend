import { useCallback, useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import type { NotificationMessage } from '@/entities'
import { useAuthStore } from '@/features/auth'
import { notificationKeys, removeWebPush, syncWebPush, useNotificationStream } from '@/features/notification'
import { reservationKeys } from '@/features/reservation'
import { waitingKeys } from '@/features/waiting'
import { toast } from '@/shared/ui'

/**
 * 실시간 알림(SSE) 연결 — 알림이 오면 관련 화면 데이터를 갱신하고 토스트로 알려줌
 * (feature 끼리 서로 import 하지 않도록 app 레이어에서 연결)
 */
export function RealtimeNotifications() {
  const member = useAuthStore((s) => s.member)
  const queryClient = useQueryClient()

  // 이용 내역(GET /api/user/reservations?type=…)은 예약·웨이팅을 함께 보여주므로 두 쪽을 모두 갱신
  // 웨이팅 쪽에는 열려 있는 대기표도 들어 있어, WAITING_REGISTERED 가 오면 대기표 화면이 다시 조회해 번호 화면으로 넘어간다
  // 알림함과 빨간 점도 새 알림이 저장됐을 수 있어 함께 갱신
  const refreshAll = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: waitingKeys.all })
    queryClient.invalidateQueries({ queryKey: reservationKeys.all })
    queryClient.invalidateQueries({ queryKey: notificationKeys.all })
  }, [queryClient])

  const onMessage = useCallback(
    (message: NotificationMessage) => {
      refreshAll()
      // 방금 한 예약의 확정은 화면에서 이미 안내하고, 순번 변경은 웨이팅 화면 숫자로 보여주므로 토스트 생략
      if (message.type !== 'RESERVATION_CONFIRMED' && message.type !== 'WAITING_POSITION_CHANGED') toast(message.message)
    },
    [refreshAll],
  )

  // 웹 푸시 — 탭을 닫아도 받아야 하는 알림. 고객으로 로그인하면 구독을 서버와 맞춘다
  const customerId = member?.userType === 'CUSTOMER' ? member.id : null
  useEffect(() => {
    if (customerId != null) syncWebPush().catch(() => undefined)
  }, [customerId])

  // 연결·재연결("connect") 때는 끊긴 동안 놓친 변화가 있을 수 있어 다시 조회 (서버가 이벤트를 재생하지 않음)
  useNotificationStream(customerId, onMessage, refreshAll)
  return null
}

// 고객이 로그아웃하거나 다른 회원으로 바뀌면 이 브라우저의 웹 푸시 구독을 서버에서 지운다
// 회원 id 가 이미 지워진 뒤라 이전 고객 id 를 직접 넘긴다
useAuthStore.subscribe((state, prev) => {
  const before = prev.member?.userType === 'CUSTOMER' ? prev.member.id : null
  if (before != null && state.member?.id !== before) removeWebPush(before).catch(() => undefined)
})
