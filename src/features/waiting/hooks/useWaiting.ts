import { useEffect } from 'react'
import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query'
import { isAxiosError } from 'axios'
import { ACTIVE_WAITING_STATUSES, UNFINISHED_RECEIPT_STATUSES, type WaitingReceipt } from '@/entities'
import { getErrorCode, waitingReceiptStorage, type SavedWaitingReceipt } from '@/shared/lib'
import { waitingKeys } from '../api/queryKeys'
import { waitingApi, type RegisterWaitingRequest, type WaitingReceiptView } from '../api/waitingApi'

/** 진행 중인 웨이팅은 순번을 주기적으로 다시 받아옴 (SSE 알림이 오면 즉시 갱신) */
const POLLING_MS = 5_000

export function useWaitingDetail(waitingId: number) {
  return useQuery({
    queryKey: waitingKeys.detail(waitingId),
    queryFn: () => waitingApi.getDetail(waitingId),
    enabled: Number.isFinite(waitingId),
    refetchInterval: (query) => (query.state.data && ACTIVE_WAITING_STATUSES.includes(query.state.data.status) ? POLLING_MS : false),
  })
}

/** 결과를 모르는 실패 — 응답이 없거나 저장 결과 확인 불가(503). 같은 키로 다시 보내면 안전하다 */
const isUnconfirmed = (error: unknown) =>
  isAxiosError(error) && (!error.response || getErrorCode(error) === 'WAITING_RECEIPT_UNCONFIRMED' || error.response.status === 503)

/** 실패 응답의 Retry-After(초) — 없으면 null */
export const retryAfterOf = (error: unknown) => {
  const sec = isAxiosError(error) ? Number(error.response?.headers['retry-after']) : NaN
  return Number.isFinite(sec) && sec > 0 ? sec : null
}

/** 접수가 몰려 잠시 막힘(429) — 서버가 알려 준 시간 뒤 같은 키로 다시 보내면 된다 */
export const isIntakeFull = (error: unknown) => getErrorCode(error) === 'WAITING_INTAKE_FULL' || (isAxiosError(error) && error.response?.status === 429)

/** 결과를 모를 때(503, 응답 없음) 같은 키로 자동 재전송하는 횟수 */
const UNCONFIRMED_RETRIES = 2
/** 접수가 몰렸을 때(429) 같은 키로 자동 재전송하는 횟수 */
const INTAKE_FULL_RETRIES = 3
/** 서버가 아주 길게 기다리라고 해도 화면에서 자동으로 기다리는 최대 시간 */
const MAX_AUTO_WAIT_SEC = 30

/** 자동 재전송까지 기다릴 시간(초) — 서버 Retry-After, 없으면 2초. 동시에 몰리지 않게 0~1초 더함 */
export const registerRetryDelaySec = (error: unknown) => Math.min(retryAfterOf(error) ?? 2, MAX_AUTO_WAIT_SEC) + Math.random()

/**
 * 웨이팅 신청 — 키는 화면이 회원, 매장, 인원별로 보관한 값 (waitingIntakeKeyStorage)
 * 결과를 모르거나(503) 접수가 몰리면(429) 서버가 알려 준 간격(Retry-After) 뒤 같은 키로 다시 보낸다
 */
export function useRegisterWaiting() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ body, key }: { body: RegisterWaitingRequest; key: string }) => waitingApi.register(body, key),
    retry: (failureCount, error) =>
      isIntakeFull(error) ? failureCount < INTAKE_FULL_RETRIES : failureCount < UNCONFIRMED_RETRIES && isUnconfirmed(error),
    retryDelay: (_count, error) => registerRetryDelaySec(error) * 1000,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: waitingKeys.all }),
  })
}

/** 대기표 다음 조회 간격 — 결과가 나올 때까지 서버가 알려 준 간격(Retry-After)에 0~0.5초 무작위 지연을 더한다 */
const receiptRefetchInterval = (view: WaitingReceiptView | undefined) => {
  if (!view || !UNFINISHED_RECEIPT_STATUSES.includes(view.receipt.status)) return false as const
  return (view.retryAfterSec ?? 2) * 1000 + Math.round(Math.random() * 500)
}

/** 대기표 — 번호가 나오거나 취소될 때까지 다시 조회 */
export function useWaitingReceipt(receiptId: string | undefined) {
  return useQuery({
    queryKey: waitingKeys.receipt(receiptId ?? ''),
    queryFn: () => waitingApi.getReceipt(receiptId!),
    enabled: !!receiptId,
    refetchInterval: (query) => receiptRefetchInterval(query.state.data),
  })
}

/** 404 — 없는 대기표거나 남의 것 */
const isNotFound = (error: unknown) => isAxiosError(error) && error.response?.status === 404

export interface PendingWaitingReceipt {
  saved: SavedWaitingReceipt
  receipt?: WaitingReceipt
}

/**
 * 이 기기에 보관한 대기표 중 아직 번호가 안 나온 것 (앱을 다시 열었을 때 대기표 화면 복구용)
 * 조회해서 결과가 나온 건 보관함에서 지우고, onRegistered 로 알려 준다
 */
export function usePendingWaitingReceipts(memberId: number | undefined, onRegistered?: (saved: SavedWaitingReceipt, receipt: WaitingReceipt) => void) {
  const saved = memberId == null ? [] : waitingReceiptStorage.list(memberId)
  const results = useQueries({
    queries: saved.map((s) => ({
      queryKey: waitingKeys.receipt(s.receiptId),
      queryFn: () => waitingApi.getReceipt(s.receiptId),
      refetchInterval: (query: { state: { data?: WaitingReceiptView } }) => receiptRefetchInterval(query.state.data),
      retry: (count: number, error: unknown) => !isNotFound(error) && count < 2,
    })),
  })

  // 결과가 나왔거나 없어진 표는 보관함에서 정리
  const settled = results.map((r, i) => {
    const status = r.data?.receipt.status
    if (r.error && isNotFound(r.error)) return saved[i].receiptId + ':gone'
    return status && !UNFINISHED_RECEIPT_STATUSES.includes(status) ? `${saved[i].receiptId}:${status}` : ''
  })
  const settledKey = settled.join(',')
  useEffect(() => {
    if (memberId == null) return
    results.forEach((r, i) => {
      if (!settled[i]) return
      waitingReceiptStorage.remove(memberId, saved[i].receiptId)
      const receipt = r.data?.receipt
      if (receipt?.status === 'REGISTERED') onRegistered?.(saved[i], receipt)
    })
    // 조회마다 배열이 새로 만들어져 결과가 바뀔 때만 실행
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settledKey, memberId])

  return saved
    .map((s, i): PendingWaitingReceipt => ({ saved: s, receipt: results[i].data?.receipt }))
    .filter((_p, i) => !settled[i])
}

/** 대기표 취소 — 결과를 바로 캐시에 반영하고, 취소 확인 중(202)이면 위 조회가 이어서 확인 */
export function useWithdrawWaitingReceipt(receiptId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => waitingApi.withdrawReceipt(receiptId),
    onSuccess: (view) => {
      queryClient.setQueryData(waitingKeys.receipt(receiptId), view)
      queryClient.invalidateQueries({ queryKey: waitingKeys.all, refetchType: 'none' })
    },
    onError: (error) => {
      // 409 REJECTED 도 같은 대기표 형식으로 오므로 화면에 반영
      const data = isAxiosError(error) ? error.response?.data : undefined
      if (data && typeof data === 'object' && 'receiptId' in data) {
        queryClient.setQueryData(waitingKeys.receipt(receiptId), { receipt: data, retryAfterSec: null })
      }
    },
  })
}

/** 응답이 상세 형식과 달라서 성공하면 상세를 다시 조회 */
export function useWaitingActions(waitingId: number) {
  const queryClient = useQueryClient()
  const invalidate = () => queryClient.invalidateQueries({ queryKey: waitingKeys.all })

  return {
    accept: useMutation({ mutationFn: () => waitingApi.accept(waitingId), onSuccess: invalidate }),
    cancel: useMutation({ mutationFn: () => waitingApi.cancel(waitingId), onSuccess: invalidate }),
  }
}

/** 마이다이닝에서 여러 웨이팅 중 하나 취소 */
export function useCancelWaiting() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (waitingId: number) => waitingApi.cancel(waitingId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: waitingKeys.all }),
  })
}
