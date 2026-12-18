import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { pushApi } from '@/features/notification/api/pushApi'
import { base64UrlToBytes, removeWebPush, sameKey, syncWebPush } from '@/features/notification/lib/webPush'

const OLD = 'AQID' // [1,2,3]
const NEW = 'BAUG' // [4,5,6]

const makeSub = (endpoint: string, key: string) => ({
  endpoint,
  options: { applicationServerKey: base64UrlToBytes(key).buffer },
  unsubscribe: vi.fn(async () => true),
  toJSON: () => ({ endpoint, keys: { p256dh: 'p', auth: 'a' } }),
})

let current: ReturnType<typeof makeSub> | null
const pushManager = {
  getSubscription: vi.fn(async () => current),
  subscribe: vi.fn(async () => (current = makeSub('https://fcm.googleapis.com/new', NEW))),
}

beforeEach(() => {
  current = null
  vi.stubGlobal('isSecureContext', true)
  vi.stubGlobal('PushManager', function PushManager() {})
  vi.stubGlobal('Notification', { permission: 'granted' })
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: { register: vi.fn(async () => ({ pushManager })), ready: Promise.resolve(), getRegistration: vi.fn(async () => ({ pushManager })) },
  })
  vi.spyOn(pushApi, 'getVapidKey').mockResolvedValue({ enabled: true, publicKey: NEW })
  vi.spyOn(pushApi, 'subscribe').mockResolvedValue()
  vi.spyOn(pushApi, 'unsubscribe').mockResolvedValue()
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  pushManager.subscribe.mockClear()
})

describe('웹 푸시 구독', () => {
  it('base64url 키를 바이트로 바꾸고 같은 키인지 비교한다', () => {
    expect([...base64UrlToBytes('-_8')]).toEqual([251, 255])
    expect(sameKey(base64UrlToBytes(NEW).buffer, base64UrlToBytes(NEW))).toBe(true)
    expect(sameKey(base64UrlToBytes(OLD).buffer, base64UrlToBytes(NEW))).toBe(false)
  })

  it('구독이 없으면 새로 구독하고 PUT 한다', async () => {
    await syncWebPush()
    expect(navigator.serviceWorker.register).toHaveBeenCalledWith('/sw.js?apiBase=%2Fapi')
    expect(pushManager.subscribe).toHaveBeenCalledWith(expect.objectContaining({ userVisibleOnly: true }))
    expect(pushApi.subscribe).toHaveBeenCalledWith({ endpoint: 'https://fcm.googleapis.com/new', keys: { p256dh: 'p', auth: 'a' } })
  })

  it('서버 키가 바뀌었으면 옛 endpoint 를 서버에서 지우고 다시 구독한다', async () => {
    const old = makeSub('https://fcm.googleapis.com/old', OLD)
    current = old
    await syncWebPush()
    expect(pushApi.unsubscribe).toHaveBeenCalledWith('https://fcm.googleapis.com/old')
    expect(old.unsubscribe).toHaveBeenCalled()
    expect(pushApi.subscribe).toHaveBeenCalledWith(expect.objectContaining({ endpoint: 'https://fcm.googleapis.com/new' }))
  })

  it('같은 키의 구독은 그대로 두고 PUT 만 다시 한다', async () => {
    current = makeSub('https://fcm.googleapis.com/same', NEW)
    await syncWebPush()
    expect(pushManager.subscribe).not.toHaveBeenCalled()
    expect(pushApi.unsubscribe).not.toHaveBeenCalled()
    expect(pushApi.subscribe).toHaveBeenCalledWith(expect.objectContaining({ endpoint: 'https://fcm.googleapis.com/same' }))
  })

  it('서버 웹 푸시가 꺼져 있거나 권한이 없으면 구독하지 않는다', async () => {
    vi.mocked(pushApi.getVapidKey).mockResolvedValue({ enabled: false, publicKey: null })
    await syncWebPush()
    vi.stubGlobal('Notification', { permission: 'default' })
    await syncWebPush()
    expect(pushManager.subscribe).not.toHaveBeenCalled()
    expect(pushApi.subscribe).not.toHaveBeenCalled()
  })

  it('로그아웃하면 이전 회원 id 로 이 브라우저 구독을 지운다', async () => {
    current = makeSub('https://fcm.googleapis.com/same', NEW)
    await removeWebPush(1)
    expect(pushApi.unsubscribe).toHaveBeenCalledWith('https://fcm.googleapis.com/same', 1)
  })
})
