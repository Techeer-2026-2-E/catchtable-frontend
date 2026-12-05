import { describe, expect, it } from 'vitest'
import { isUnattendedExpiry, waitingStatusLabel } from '@/entities'

describe('웨이팅 종료 사유 표시', () => {
  it('호출되지 않고 자동 정리된 웨이팅은 노쇼와 다른 이름을 쓴다', () => {
    expect(isUnattendedExpiry('NO_SHOW', 'UNATTENDED_EXPIRED')).toBe(true)
    expect(waitingStatusLabel('NO_SHOW', 'UNATTENDED_EXPIRED')).toBe('자동 종료')
  })

  it('다른 NO_SHOW와 사유가 없는 응답은 기존 이름 그대로다', () => {
    for (const reason of ['NO_SHOW', 'NO_RESPONSE', 'AUTO_EXPIRED', null, undefined] as const) {
      expect(isUnattendedExpiry('NO_SHOW', reason)).toBe(false)
      expect(waitingStatusLabel('NO_SHOW', reason)).toBe('순번 만료')
    }
    expect(waitingStatusLabel('CANCELED', 'CUSTOMER_CANCELED')).toBe('취소됨')
  })
})
