import { readFileSync } from 'node:fs'
import { renderHook } from '@testing-library/react'
import { getResponse } from 'msw'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { notificationApi } from '@/features/notification/api/notificationApi'
import { useNotificationStream } from '@/features/notification/hooks/useNotificationStream'
import { resetDb } from '@/mocks/db'
import { notificationInboxHandlers } from '@/mocks/handlers/notificationInbox'
import { notify, subscribe } from '@/mocks/logic'

/** EventSource 대역 — 열린 URL 을 남기고 이벤트를 직접 흘려 넣는다 */
class FakeEventSource {
  static last: FakeEventSource
  listeners = new Map<string, (event: Event) => void>()
  constructor(public url: string) {
    FakeEventSource.last = this
  }
  addEventListener(type: string, fn: (event: Event) => void) {
    this.listeners.set(type, fn)
  }
  close() {}
  emit(type: string, eventId: string) {
    const data = JSON.stringify({ eventId, type, targetId: 1, message: 'm', payload: null, occurredAt: '2026-12-18T12:00:00' })
    this.listeners.get(type)?.(new MessageEvent(type, { data, lastEventId: eventId }))
  }
  connect(lastEventId = '') {
    this.listeners.get('connect')?.(new MessageEvent('connect', { data: 'connected', lastEventId }))
  }
}

const setVisibility = (state: DocumentVisibilityState) =>
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state })

describe('SSE 수신 확인 (N3)', () => {
  let ack: ReturnType<typeof vi.fn>
  beforeEach(() => {
    vi.stubGlobal('EventSource', FakeEventSource)
    ack = vi.spyOn(notificationApi, 'ack').mockRejectedValue(new Error('404')) as never
    setVisibility('visible')
  })

  it('보이는 화면에서 받은 고객 알림만 확인하고, 순번·UUID·숨은 탭은 확인하지 않는다', () => {
    renderHook(() => useNotificationStream(11))
    const source = FakeEventSource.last
    source.emit('WAITING_CALLED', '101')
    source.emit('WAITING_POSITION_CHANGED', '102')
    source.emit('RESERVATION_CONFIRMED', 'b3f1c1de-0000-4000-8000-000000000000')
    setVisibility('hidden')
    source.emit('WAITING_EXPIRED', '103')
    expect(ack.mock.calls).toEqual([['101', 'SSE']])
  })

  it('다시 연결할 때 마지막 고객 알림 id 를 lastEventId 로 넘긴다', () => {
    const first = renderHook(() => useNotificationStream(12))
    expect(FakeEventSource.last.url).not.toContain('lastEventId')
    // 실시간 205 가 재전송 묶음(203, 204)보다 먼저 온 경우 — 묶음 도중에 끊겨도 204 뒤부터 다시 받는다
    FakeEventSource.last.emit('RESERVATION_CHANGED', '205')
    FakeEventSource.last.emit('RESERVATION_CANCELED', '203')
    FakeEventSource.last.emit('WAITING_POSITION_CHANGED', '999')
    first.unmount()
    const second = renderHook(() => useNotificationStream(12))
    expect(FakeEventSource.last.url).toMatch(/memberId=12&lastEventId=203$/)
    // 다시 온 205 는 화면에 두 번 처리하지 않는다
    const onMessage = vi.fn()
    second.unmount()
    renderHook(() => useNotificationStream(12, onMessage))
    FakeEventSource.last.emit('RESERVATION_CHANGED', '205')
    FakeEventSource.last.emit('RESERVATION_CHANGED', '206')
    expect(onMessage.mock.calls.map(([m]) => m.eventId)).toEqual(['206'])
  })

  it('connect 의 id 도 기준으로 저장해 0 까지 lastEventId 로 넘기고, 확인·중복 거르기에는 쓰지 않는다', () => {
    const onConnect = vi.fn()
    const onMessage = vi.fn()
    const first = renderHook(() => useNotificationStream(13, onMessage, onConnect))
    FakeEventSource.last.connect('0')
    expect(onConnect).toHaveBeenCalledOnce()
    first.unmount()
    const second = renderHook(() => useNotificationStream(13, onMessage))
    expect(FakeEventSource.last.url).toMatch(/memberId=13&lastEventId=0$/)
    // 재전송을 끈 서버의 connect (id 없음) 는 저장값을 지우지 않는다
    FakeEventSource.last.connect()
    FakeEventSource.last.connect('300')
    // connect id 300 과 같은 알림 id 가 와도 처리한다
    FakeEventSource.last.emit('WAITING_CALLED', '300')
    second.unmount()
    renderHook(() => useNotificationStream(13))
    expect(FakeEventSource.last.url).toMatch(/lastEventId=300$/)
    expect(ack.mock.calls).toEqual([['300', 'SSE']])
    expect(onMessage.mock.calls.map(([m]) => m.eventId)).toEqual(['300'])
  })
})

describe('목 서버 (N2·N3)', () => {
  beforeEach(() => resetDb())

  it('고객 알림 eventId 는 알림함 id, 순번 변경은 UUID 이고 ack 는 204', async () => {
    const got: string[] = []
    const off = subscribe(1, (m) => got.push(m.eventId))
    notify(1, 'WAITING_CALLED', 1, '입장해 주세요')
    notify(1, 'WAITING_POSITION_CHANGED', 1, '현재 2번째 순서예요')
    off()
    expect(got[0]).toMatch(/^\d+$/)
    expect(got[1]).not.toMatch(/^\d+$/)
    const post = (id: string) =>
      getResponse(
        notificationInboxHandlers,
        new Request(new URL(`/api/user/notifications/${id}/ack`, location.href), {
          method: 'POST',
          headers: { 'X-Member-Id': '1', 'Content-Type': 'application/json' },
          body: JSON.stringify({ channel: 'SSE' }),
        }),
      )
    expect((await post(got[0]))?.status).toBe(204)
    expect((await post(got[0]))?.status).toBe(204)
    expect((await post('999999'))?.status).toBe(404)
  })
})

/** public/sw.js 를 가짜 self 위에서 실행하고 push 이벤트를 흘려 넣는다 */
function loadServiceWorker({ visible, ua = 'Chrome' }: { visible: boolean; ua?: string }) {
  const handlers: Record<string, (event: unknown) => void> = {}
  const self = {
    location: new URL('https://app.test/sw.js?apiBase=https%3A%2F%2Fapi.test%2Fapi'),
    navigator: { userAgent: ua },
    addEventListener: (type: string, fn: (event: unknown) => void) => (handlers[type] = fn),
    clients: { matchAll: async () => [{ visibilityState: visible ? 'visible' : 'hidden' }], claim: async () => {} },
    registration: { showNotification: vi.fn(async () => {}) },
    skipWaiting: () => {},
  }
  const fetch = vi.fn(async () => new Response(null, { status: 404 }))
  new Function('self', 'fetch', readFileSync('public/sw.js', 'utf8'))(self, fetch)
  const push = async (data: object) => {
    let done: Promise<unknown> = Promise.resolve()
    handlers.push({ data: { json: () => data }, waitUntil: (p: Promise<unknown>) => (done = p) })
    await done
  }
  return { push, show: self.registration.showNotification, fetch }
}

describe('서비스 워커 푸시 (N3)', () => {
  const base = { title: '웨이팅 호출', body: 'b', type: 'WAITING_CALLED', targetId: 77, tag: '1234', eventId: '1234', memberId: 5 }

  it('staged 푸시는 보이는 탭이 있어도 띄우고 PUSH 로 확인한다', async () => {
    const sw = loadServiceWorker({ visible: true })
    await sw.push({ ...base, staged: true })
    expect(sw.show).toHaveBeenCalledWith('웨이팅 호출', expect.objectContaining({ tag: '1234' }))
    expect(sw.fetch).toHaveBeenCalledWith('https://api.test/api/user/notifications/1234/ack', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Member-Id': '5' },
      body: JSON.stringify({ channel: 'PUSH' }),
    })
  })

  it('staged 가 아니면 기존 규칙 — 보이는 탭이 있으면 띄우지 않고 확인도 보내지 않는다', async () => {
    const sw = loadServiceWorker({ visible: true })
    await sw.push(base)
    expect(sw.show).not.toHaveBeenCalled()
    expect(sw.fetch).not.toHaveBeenCalled()
  })

  it('staged 가 아니어도 보이는 탭이 없으면 띄우고 확인한다', async () => {
    const sw = loadServiceWorker({ visible: false })
    await sw.push(base)
    expect(sw.show).toHaveBeenCalledTimes(1)
    expect(sw.fetch).toHaveBeenCalledTimes(1)
  })

  it('이전 서버 푸시(UUID tag, memberId 없음)는 띄우기만 하고 확인하지 않는다', async () => {
    const sw = loadServiceWorker({ visible: false })
    await sw.push({ title: 't', body: 'b', type: 'WAITING_CALLED', targetId: 77, tag: 'b3f1c1de-0000-4000-8000-000000000000' })
    expect(sw.show).toHaveBeenCalledTimes(1)
    expect(sw.fetch).not.toHaveBeenCalled()
  })

  it('확인 요청이 네트워크 오류로 실패해도 푸시 처리는 끝난다', async () => {
    const sw = loadServiceWorker({ visible: false })
    sw.fetch.mockRejectedValueOnce(new TypeError('offline'))
    await expect(sw.push(base)).resolves.toBeUndefined()
    expect(sw.show).toHaveBeenCalledTimes(1)
  })
})
