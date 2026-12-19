import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, waitFor } from '@testing-library/react'
import { AxiosError } from 'axios'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Member, NotificationMessage, WaitingReceipt } from '@/entities'
import { RealtimeNotifications } from '@/app/providers/RealtimeNotifications'
import { useAuthStore } from '@/features/auth'
import { notificationApi } from '@/features/notification/api/notificationApi'
import { WaitingReceiptPage } from '@/pages/waiting-receipt/WaitingReceiptPage'
import { apiClient } from '@/shared/lib'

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
  emit(message: NotificationMessage) {
    this.listeners.get(message.type)?.(new MessageEvent(message.type, { data: JSON.stringify(message) }))
  }
}

const registered = (eventId: string, receiptId: string): NotificationMessage => ({
  eventId,
  type: 'WAITING_REGISTERED',
  targetId: 901,
  message: '연남동 한상 웨이팅 12번이 발급되었습니다.',
  payload: { status: 'REGISTERED', receiptId, waitingId: 901, waitNumber: 12, storeId: 4, storeName: '연남동 한상', waitingDate: '2026-12-18' },
  occurredAt: '2026-12-18T12:00:01',
})

/** 서버 대기표 — 이벤트를 보내기 전에 바꿔 발급 상태를 흉내 */
let serverReceipt: WaitingReceipt
let receiptGets = 0
const previousAdapter = apiClient.defaults.adapter

beforeEach(() => {
  localStorage.clear()
  vi.stubGlobal('EventSource', FakeEventSource)
  vi.spyOn(notificationApi, 'ack').mockResolvedValue()
  receiptGets = 0
  serverReceipt = { receiptId: 'r-1', storeId: 4, receivedDate: '2026-12-18', intakeSequence: 3, partyCount: 2, status: 'PENDING' }
  apiClient.defaults.adapter = async (config) => {
    if (config.url === '/user/waitings/receipts/r-1') {
      receiptGets++
      // 폴링이 끼어들지 않게 Retry-After 를 길게
      return { config, data: serverReceipt, status: 200, statusText: 'OK', headers: { 'retry-after': '600' } }
    }
    throw new AxiosError('없음', undefined, config, undefined, { config, data: {}, status: 404, statusText: 'NF', headers: {} })
  }
  useAuthStore.getState().setMember({ id: 1, userType: 'CUSTOMER', name: '고객' } as Member)
})
afterEach(() => {
  apiClient.defaults.adapter = previousAdapter
  vi.unstubAllGlobals()
})

const renderReceiptPage = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={['/waitings/receipts/r-1']}>
        <RealtimeNotifications />
        <Routes>
          <Route path="/waitings/receipts/:receiptId" element={<WaitingReceiptPage />} />
          <Route path="/waitings/:waitingId" element={<p>웨이팅 화면</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )

describe('대기표 화면의 번호 발급 알림 (W1)', () => {
  it('내 대기표의 WAITING_REGISTERED 를 받으면 다시 조회해 번호 화면으로 넘어간다', async () => {
    renderReceiptPage()
    await screen.findByText('접수됨')
    expect(receiptGets).toBe(1)

    serverReceipt = { ...serverReceipt, status: 'REGISTERED', waitingId: 901, waitNumber: 12, teamsAhead: 2 }
    act(() => FakeEventSource.last.emit(registered('701', 'r-1')))
    await screen.findByText('웨이팅 화면')
    expect(receiptGets).toBe(2)
    expect(notificationApi.ack).toHaveBeenCalledWith('701', 'SSE')
  })

  it('다른 대기표의 이벤트는 번호 화면으로 넘기지 않고, 같은 이벤트가 다시 와도 한 번만 조회한다', async () => {
    renderReceiptPage()
    await screen.findByText('접수됨')
    act(() => FakeEventSource.last.emit(registered('702', 'other-receipt')))
    await waitFor(() => expect(receiptGets).toBe(2))
    act(() => FakeEventSource.last.emit(registered('702', 'other-receipt')))
    await new Promise((r) => setTimeout(r, 20))
    expect(receiptGets).toBe(2)
    expect(screen.getByText('접수됨')).toBeTruthy()
    expect(screen.queryByText('웨이팅 화면')).toBeNull()
  })
})
