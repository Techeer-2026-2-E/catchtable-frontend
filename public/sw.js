/* 웹 푸시 서비스 워커 — 탭을 닫아도 받아야 하는 고객 알림을 OS 알림으로 띄운다
 * 본문: {"title", "body", "type", "targetId", "tag"} (백엔드 docs/frontend/feature-315-web-push.md)
 */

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
      // 보이는 탭이 있으면 그 탭이 SSE 로 같은 알림을 토스트로 보여준다
      // Safari 는 알림 없는 푸시가 반복되면 구독을 끊을 수 있어 항상 띄운다
      const tabs = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      const visible = tabs.some((tab) => tab.visibilityState === 'visible')
      const ua = self.navigator.userAgent
      const safari = /Safari/.test(ua) && !/Chrome|Chromium|Edg/.test(ua)
      if (visible && !safari) return
      // tag 는 SSE eventId 와 같아 같은 알림이 두 번 쌓이지 않는다
      await self.registration.showNotification(data.title || '알림', {
        body: data.body,
        tag: data.tag,
        icon: '/favicon.svg',
        data,
      })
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
