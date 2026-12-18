import { env } from '@/shared/config'
import { pushApi, type PushSubscriptionBody } from '../api/pushApi'

const SW_URL = '/sw.js'

/**
 * 웹 푸시를 쓸 수 있는지 — HTTPS(또는 localhost)와 Push API 가 필요
 * 목 API(MSW) 모드는 MSW 서비스 워커가 같은 범위('/')를 쓰고 서버도 없어 끈다
 */
export function isWebPushSupported() {
  return (
    !env.apiMocking &&
    typeof window !== 'undefined' &&
    window.isSecureContext &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  )
}

/**
 * 알림 권한 요청 — Safari·Firefox 는 사용자 클릭 안에서만 물어보므로 클릭 핸들러에서 바로(await 전에) 부른다
 * 이미 정했으면 다시 묻지 않는다. 허용됐으면 true
 */
export async function requestNotificationPermission() {
  if (!isWebPushSupported()) return false
  if (Notification.permission !== 'default') return Notification.permission === 'granted'
  try {
    return (await Notification.requestPermission()) === 'granted'
  } catch {
    return false
  }
}

/** base64url → 바이트 (applicationServerKey) */
export function base64UrlToBytes(value: string) {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(value.length / 4) * 4, '=')
  const raw = atob(base64)
  const bytes = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i)
  return bytes
}

/** 기존 구독이 지금 서버 키로 만든 것인지 */
export function sameKey(current: ArrayBuffer | null | undefined, expected: Uint8Array) {
  if (!current) return false
  const a = new Uint8Array(current)
  return a.length === expected.length && a.every((b, i) => b === expected[i])
}

const toBody = (subscription: PushSubscription) => subscription.toJSON() as PushSubscriptionBody

/**
 * 로그인한 고객의 웹 푸시 구독을 서버와 맞춘다 — 로그인할 때마다 불러도 된다
 * 권한이 허용된 경우에만 구독한다(권한이 없는 사용자는 따로 대응하지 않음)
 * 서버 키가 바뀌었으면 ① 옛 endpoint DELETE ② unsubscribe() ③ 새로 구독 후 PUT
 * (unsubscribe() 만으로는 서버의 옛 구독이 지워지지 않는다)
 */
export async function syncWebPush() {
  if (!isWebPushSupported() || Notification.permission !== 'granted') return
  const { enabled, publicKey } = await pushApi.getVapidKey()
  if (!enabled || !publicKey) return

  // 서비스 워커는 Vite 환경변수를 못 읽어 수신 확인 API 주소를 쿼리로 넘긴다
  const registration = await navigator.serviceWorker.register(`${SW_URL}?apiBase=${encodeURIComponent(env.apiBaseUrl)}`)
  await navigator.serviceWorker.ready
  const key = base64UrlToBytes(publicKey)

  let subscription = await registration.pushManager.getSubscription()
  if (subscription && !sameKey(subscription.options.applicationServerKey, key)) {
    await pushApi.unsubscribe(subscription.endpoint).catch(() => undefined)
    await subscription.unsubscribe()
    subscription = null
  }
  subscription ??= await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key })
  await pushApi.subscribe(toBody(subscription))
}

/**
 * 로그아웃(다른 회원으로 바꾸기) — 이 브라우저 구독을 서버에서 지운다
 * 브라우저 구독은 남겨 두고 다음 로그인 때 PUT 으로 다시 연결한다
 */
export async function removeWebPush(memberId: number) {
  if (!isWebPushSupported()) return
  const registration = await navigator.serviceWorker.getRegistration(SW_URL)
  const subscription = await registration?.pushManager.getSubscription()
  if (subscription) await pushApi.unsubscribe(subscription.endpoint, memberId)
}
