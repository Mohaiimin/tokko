// Only allow plain, single-line host data to reach a terminal or export.
export function clean(value, limit = 512) {
  return typeof value === 'string'
    ? value
        .replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, ' ')
        .replace(/\s+/gu, ' ')
        .trim()
        .slice(0, limit)
    : ''
}

export function amount(s) {
  const m = /^(\d+)([km]?)$/i.exec(s)
  const n = m && Number(m[1]) * { '': 1, k: 1000, m: 1000000 }[m[2].toLowerCase()]
  if (!Number.isSafeInteger(n) || n < 0)
    throw Error('Expected whole tokens, optionally followed by k or m.')
  return n
}

export const commands = ['report', 'tasks', 'context', 'scope', 'tokens', 'agents', 'history', 'help']
