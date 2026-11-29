import type { ReactNode } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import { AxiosError, type InternalAxiosRequestConfig } from 'axios'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { NotificationMessage, WaitingReceipt } from '@/entities'
import { useLiveNotificationStore, useNotificationStream } from '@/features/notification'
import { usePendingWaitingReceipts, useRegisterWaiting } from '@/features/waiting'
import { apiClient, createSeenIds, waitingReceiptStorage } from '@/shared/lib'

const ME = 1

let restoreAdapter = () => {}
const mockApi = (handler: (config: InternalAxiosRequestConfig) => { status: number; data: unknown; headers?: Record<string, string> }) => {
  const previous = apiClient.defaults.adapter
  apiClient.defaults.adapter = async (config) => {
    const { status, data, headers = {} } = handler(config)
    const res = { config, data, status, statusText: String(status), headers }
    if (status >= 400) throw new AxiosError('검증용 응답', undefined, config, undefined, res)
    return res
  }
  restoreAdapter = () => {
    apiClient.defaults.adapter = previous
  }
}

const wrapper = () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>
}

const receipt = (over: Partial<WaitingReceipt> = {}): WaitingReceipt => ({
  receiptId: 'r-1',
  storeId: 4,
  receivedDate: '2026-11-29',
  intakeSequence: 3,
  partyCount: 2,
  status: 'PENDING',
  ...over,
})

beforeEach(() => localStorage.clear())
afterEach(() => restoreAdapter())

describe('대기표 보관 (앱을 다시 열면 복구)', () => {
  it('보관, 최신순 목록, 매장당 하나, 지우기', () => {
    waitingReceiptStorage.save(ME, { receiptId: 'a', storeId: 4, storeName: '연남동 한상' })
    waitingReceiptStorage.save(ME, { receiptId: 'b', storeId: 5 })
    expect(waitingReceiptStorage.list(ME).map((r) => r.receiptId).sort()).toEqual(['a', 'b'])
    // 같은 매장에 새 표를 받으면 예전 표를 대신한다
    waitingReceiptStorage.save(ME, { receiptId: 'c', storeId: 4 })
    expect(waitingReceiptStorage.list(ME).map((r) => r.receiptId).sort()).toEqual(['b', 'c'])
    waitingReceiptStorage.remove(ME, 'b')
    expect(waitingReceiptStorage.list(ME).map((r) => r.receiptId)).toEqual(['c'])
    // 다른 회원과 섞이지 않음
    expect(waitingReceiptStorage.list(2)).toEqual([])
  })

  it('하루가 지난 표는 버린다', () => {
    const now = Date.now()
    vi.spyOn(Date, 'now').mockReturnValue(now - 25 * 60 * 60 * 1000)
    waitingReceiptStorage.save(ME, { receiptId: 'old', storeId: 4 })
    vi.spyOn(Date, 'now').mockReturnValue(now)
    expect(waitingReceiptStorage.list(ME)).toEqual([])
  })

  it('조회해서 번호가 나왔으면 보관함에서 지우고 알려 준다, 진행 중이면 남긴다', async () => {
    waitingReceiptStorage.save(ME, { receiptId: 'done', storeId: 4, storeName: '연남동 한상' })
    waitingReceiptStorage.save(ME, { receiptId: 'wait', storeId: 5 })
    mockApi((config) =>
      config.url?.endsWith('/done')
        ? { status: 200, data: receipt({ receiptId: 'done', status: 'REGISTERED', waitingId: 9, waitNumber: 12, teamsAhead: 2 }) }
        : { status: 200, data: receipt({ receiptId: 'wait', storeId: 5, status: 'PROCESSING' }), headers: { 'retry-after': '60' } },
    )
    const onRegistered = vi.fn()
    const { result } = renderHook(() => usePendingWaitingReceipts(ME, onRegistered), { wrapper: wrapper() })
    await waitFor(() => expect(onRegistered).toHaveBeenCalledTimes(1))
    expect(onRegistered.mock.calls[0][1]).toMatchObject({ waitNumber: 12 })
    expect(waitingReceiptStorage.list(ME).map((r) => r.receiptId)).toEqual(['wait'])
    expect(result.current.map((p) => p.saved.receiptId)).toEqual(['wait'])
  })

  it('없는 대기표(404)는 보관함에서 지운다', async () => {
    waitingReceiptStorage.save(ME, { receiptId: 'gone', storeId: 4 })
    mockApi(() => ({ status: 404, data: { code: 'WAITING_RECEIPT_NOT_FOUND' } }))
    const { result } = renderHook(() => usePendingWaitingReceipts(ME), { wrapper: wrapper() })
    await waitFor(() => expect(waitingReceiptStorage.list(ME)).toEqual([]))
    expect(result.current).toEqual([])
  })
})

describe('신청이 몰릴 때(429) 자동 재시도', () => {
  it('Retry-After 뒤 같은 키로 다시 보내 접수된다', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0)
    const keys: string[] = []
    let calls = 0
    mockApi((config) => {
      keys.push(String(config.headers['Idempotency-Key']))
      calls += 1
      return calls < 3
        ? { status: 429, data: { code: 'WAITING_INTAKE_FULL' }, headers: { 'retry-after': '1' } }
        : { status: 202, data: receipt(), headers: { 'retry-after': '2' } }
    })
    const { result } = renderHook(() => useRegisterWaiting(), { wrapper: wrapper() })
    act(() => result.current.mutate({ body: { storeId: 4, partyCount: 2 }, key: 'key-429' }))
    await waitFor(() => expect(result.current.isSuccess).toBe(true), { timeout: 5000 })
    expect(keys).toEqual(['key-429', 'key-429', 'key-429'])
    expect(result.current.data).toMatchObject({ kind: 'receipt', receipt: { receiptId: 'r-1' } })
  })

  it('409 는 다시 보내지 않는다', async () => {
    let calls = 0
    mockApi(() => {
      calls += 1
      return { status: 409, data: { code: 'WAITING_RECEIPT_KEY_CONFLICT' } }
    })
    const { result } = renderHook(() => useRegisterWaiting(), { wrapper: wrapper() })
    act(() => result.current.mutate({ body: { storeId: 4, partyCount: 3 }, key: 'key-409' }))
    await waitFor(() => expect(result.current.isError).toBe(true))
    expect(calls).toBe(1)
  })
})

describe('실시간 알림 중복 제거 (eventId)', () => {
  class FakeEventSource {
    static last: FakeEventSource | null = null
    listeners: Record<string, ((e: MessageEvent) => void)[]> = {}
    constructor() {
      FakeEventSource.last = this
    }
    addEventListener(type: string, fn: (e: MessageEvent) => void) {
      ;(this.listeners[type] ??= []).push(fn)
    }
    close() {}
    emit(type: string, data: unknown) {
      this.listeners[type]?.forEach((fn) => fn(new MessageEvent(type, { data: JSON.stringify(data) })))
    }
  }

  it('같은 eventId 가 다시 오면 목록, 토스트, 화면 갱신 모두 한 번만', () => {
    vi.stubGlobal('EventSource', FakeEventSource)
    useLiveNotificationStore.getState().clear()
    const onMessage = vi.fn()
    renderHook(() => useNotificationStream(ME, onMessage))
    const message: NotificationMessage = {
      eventId: 'evt-dup-1',
      type: 'WAITING_CALLED',
      targetId: 9,
      message: '입장할 차례예요',
      occurredAt: '2026-11-29T20:00:00',
    } as NotificationMessage
    FakeEventSource.last!.emit('WAITING_CALLED', message)
    FakeEventSource.last!.emit('WAITING_CALLED', message)
    FakeEventSource.last!.emit('WAITING_CALLED', { ...message, eventId: 'evt-dup-2' })
    expect(onMessage).toHaveBeenCalledTimes(2)
    expect(useLiveNotificationStore.getState().items.map((n) => n.id)).toEqual(['evt-dup-2', 'evt-dup-1'])
    vi.unstubAllGlobals()
  })

  it('최근 것만 기억한다', () => {
    const seen = createSeenIds(2)
    expect(seen.add('a')).toBe(true)
    expect(seen.add('a')).toBe(false)
    seen.add('b')
    seen.add('c')
    expect(seen.add('a')).toBe(true)
  })
})
