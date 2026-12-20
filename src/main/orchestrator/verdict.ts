import type { Verdict } from '../../shared/types'

const VERDICT_LINE = /^\s*[*_#>\s]*verdict[*_\s]*:[*_\s]*(approved|changes needed)\b/i

/** The last explicit `VERDICT:` line wins; anything else means changes are needed. */
export function parseVerdict(text: string): Verdict {
  let verdict: Verdict = 'CHANGES NEEDED'
  for (const line of text.split(/\r?\n/)) {
    const m = VERDICT_LINE.exec(line)
    if (m) verdict = m[1].toUpperCase() as Verdict
  }
  return verdict
}
