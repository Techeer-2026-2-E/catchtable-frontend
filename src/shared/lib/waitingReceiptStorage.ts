/*
 * 번호 발급 중인 대기표 — 앱을 다시 열면 대기표 화면으로 돌아가기 위해 보관
 * 대기표 목록 API 가 없어서 신청한 기기에만 남는다 (잃어버려도 같은 매장에 다시 신청하면 기존 표가 200 으로 돌아옴)
 * 번호가 나오거나 취소되면 지운다. 접수는 하루 단위라 하루가 지난 건 읽을 때 버린다
 */
export interface SavedWaitingReceipt {
  receiptId: string
  storeId: number
  storeName?: string
  /** 보관한 시각 (ms) */
  savedAt: number
}

const MAX_AGE_MS = 24 * 60 * 60 * 1000
const storageKey = (memberId: number) => `catchtable:waiting-receipts:${memberId}`

const read = (memberId: number): SavedWaitingReceipt[] => {
  try {
    const raw = localStorage.getItem(storageKey(memberId))
    const list = raw ? (JSON.parse(raw) as SavedWaitingReceipt[]) : []
    return Array.isArray(list) ? list.filter((r) => r && typeof r.receiptId === 'string' && Date.now() - r.savedAt < MAX_AGE_MS) : []
  } catch {
    return []
  }
}

const write = (memberId: number, list: SavedWaitingReceipt[]) => {
  try {
    if (list.length === 0) localStorage.removeItem(storageKey(memberId))
    else localStorage.setItem(storageKey(memberId), JSON.stringify(list))
  } catch {
    // 보관 실패해도 지금 화면은 계속 동작
  }
}

export const waitingReceiptStorage = {
  /** 최근에 보관한 것부터 */
  list: (memberId: number) => read(memberId).sort((a, b) => b.savedAt - a.savedAt),
  /** 같은 매장은 하나만 (진행 중인 신청은 매장당 하나) */
  save: (memberId: number, receipt: { receiptId: string; storeId: number; storeName?: string }) => {
    const list = read(memberId)
    const prev = list.find((r) => r.receiptId === receipt.receiptId)
    // 이미 보관한 표면 처음 시각과 매장 이름을 유지 (대기표 화면은 매장 이름을 늦게 받음)
    if (prev && (receipt.storeName == null || receipt.storeName === prev.storeName)) return
    const rest = list.filter((r) => r.receiptId !== receipt.receiptId && r.storeId !== receipt.storeId)
    write(memberId, [...rest, { ...receipt, storeName: receipt.storeName ?? prev?.storeName, savedAt: prev?.savedAt ?? Date.now() }])
  },
  remove: (memberId: number, receiptId: string) => {
    const list = read(memberId)
    if (list.some((r) => r.receiptId === receiptId)) write(memberId, list.filter((r) => r.receiptId !== receiptId))
  },
}
