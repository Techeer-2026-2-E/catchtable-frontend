/**
 * 이미 처리한 id 기억 — 같은 이벤트가 한 번 더 와도 한 번만 처리하려고 쓴다
 * 오래된 것부터 잊어서 최근 limit 개만 기억
 */
export function createSeenIds(limit = 200) {
  const seen = new Set<string>()
  return {
    /** 처음 보는 id 면 기억하고 true, 이미 본 id 면 false */
    add: (id: string) => {
      if (seen.has(id)) return false
      seen.add(id)
      if (seen.size > limit) seen.delete(seen.values().next().value!)
      return true
    },
    clear: () => seen.clear(),
  }
}
