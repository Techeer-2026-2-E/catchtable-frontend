/* 웹 푸시 서비스 워커 — 탭을 닫아도 받아야 하는 고객 알림을 OS 알림으로 띄운다
 * 본문: {"title", "body", "type", "targetId", "tag", "eventId", "memberId", "staged"} (백엔드 docs/frontend/feature-315-web-push.md)
 * eventId·memberId·staged 는 단계적 전달(N3) 서버만 보낸다
 */

/** 등록 URL 쿼리(/sw.js?apiBase=) — 서비스 워커는 Vite 환경변수를 못 읽는다 */
const API_BASE = new URL(self.location.href).searchParams.get('apiBase') || '/api'

/** 수신 확인 — 알림함 id(숫자)일 때만. 실패는 무시 (서버가 다음 단계로 넘어갈 뿐) */
async function ack(data) {
  if (!/^\d+$/.test(String(data.eventId)) || data.memberId == null) return
  try {
    await fetch(`${API_BASE}/user/notifications/${data.eventId}/ack`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Member-Id': String(data.memberId) },
      body: JSON.stringify({ channel: 'PUSH' }),
    })
  } catch {
    /* 무시 */
  }
}

/** 알림을 누르면 열 화면 — 서버가 경로를 주지 않아 type 과 targetId 로 정한다 */
function pathFor(data) {
  if (!data || data.targetId == null) return '/notifications'
  if (String(data.type).startsWith('WAITING_')) return `/waitings/${data.targetId}`
  if (String(data.type).startsWith('RESERVATION_')) return `/reservations/${data.targetId}`
  return '/notifications'
}

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))

self.addEventListener('push', (event) => {
  let data
  try {
    data = event.data ? event.data.json() : null
  } catch {
    data = null
  }
  if (!data) return
  event.waitUntil(
    (async () => {
      // staged: SSE 로 확인되지 않아 온 푸시(N3 서버는 모든 푸시) — 보이는 탭이 있어도 띄운다
      // 그 밖: 보이는 탭이 있으면 그 탭이 SSE 로 같은 알림을 토스트로 보여준다
      // Safari 는 알림 없는 푸시가 반복되면 구독을 끊을 수 있어 항상 띄운다
      const tabs = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      const visible = tabs.some((tab) => tab.visibilityState === 'visible')
      const ua = self.navigator.userAgent
      const safari = /Safari/.test(ua) && !/Chrome|Chromium|Edg/.test(ua)
      if (data.staged !== true && visible && !safari) return
      // tag 는 SSE eventId(알림함 id 또는 UUID)와 같아 같은 알림이 두 번 쌓이지 않는다
      await self.registration.showNotification(data.title || '알림', {
        body: data.body,
        tag: data.tag,
        icon: '/favicon.svg',
        data,
      })
      // 실제로 띄웠을 때만 확인 — 띄우지 않은 알림은 보이는 탭이 SSE 로 받아 확인한다
      await ack(data)
    })(),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = new URL(pathFor(event.notification.data), self.location.origin).href
  event.waitUntil(
    (async () => {
      const tabs = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      const tab = tabs.find((t) => new URL(t.url).origin === self.location.origin)
      if (tab) {
        await tab.focus()
        if ('navigate' in tab) {
          try {
            await tab.navigate(url)
            return
          } catch {
            /* 이 워커가 제어하지 않는 탭 — 새 창으로 */
          }
        }
      }
      await self.clients.openWindow(url)
    })(),
  )
})
