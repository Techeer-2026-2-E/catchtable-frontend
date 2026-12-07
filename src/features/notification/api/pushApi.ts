import { apiClient } from '@/shared/lib'

export interface VapidKey {
  /** false 면 서버에 키가 없어 웹 푸시가 꺼져 있음 → 구독하지 않는다 */
  enabled: boolean
  publicKey: string | null
}

/** PushSubscription.toJSON() 모양 */
export interface PushSubscriptionBody {
  endpoint: string
  keys: { p256dh: string; auth: string }
}

export const pushApi = {
  /** GET /api/user/push/vapid-public-key — 로그인 불필요 */
  getVapidKey: async () => {
    const { data } = await apiClient.get<VapidKey>('/user/push/vapid-public-key')
    return data
  },
  /** PUT 구독 저장 — 같은 endpoint 면 갱신(다른 계정이면 그 계정으로 옮김) */
  subscribe: async (body: PushSubscriptionBody) => {
    await apiClient.put('/user/members/me/push-subscriptions', body)
  },
  /**
   * DELETE 구독 삭제 — endpoint 는 접근 로그에 남지 않도록 본문으로 보낸다
   * 로그아웃 때는 회원 id 가 이미 지워질 수 있어 memberId 를 직접 받는다
   */
  unsubscribe: async (endpoint: string, memberId?: number) => {
    await apiClient.delete('/user/members/me/push-subscriptions', {
      data: { endpoint },
      headers: memberId != null ? { 'X-Member-Id': memberId } : undefined,
    })
  },
}
