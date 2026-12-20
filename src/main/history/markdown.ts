import { AGENT_LABEL, type RunRecord } from '../../shared/types'

function title(task: string): string {
  const first = task.trim().split(/\r?\n/)[0] || 'Task'
  return first.length > 80 ? `${first.slice(0, 79)}…` : first
}

export function toMarkdown(r: RunRecord): string {
  const out: string[] = [`# ${title(r.task)}`, '']
  out.push(
    `${new Date(r.createdAt).toLocaleString()} · ${AGENT_LABEL[r.lead]} led, ${AGENT_LABEL[r.reviewer]} reviewed · ${r.mode === 'folder' ? `folder: ${r.folder}` : 'discussion'}`,
    ''
  )
  out.push('## Task', '', r.task, '')
  if (r.final) {
    out.push('## Final answer', '')
    out.push(
      r.final.approved
        ? `_Approved by ${AGENT_LABEL[r.reviewer]} in round ${r.final.rounds}._`
        : `_Not approved after ${r.final.rounds} rounds._`,
      '',
      r.final.answer,
      ''
    )
    if (!r.final.approved && r.final.openObjections) {
      out.push('## Open objections', '', r.final.openObjections, '')
    }
  }
  if (r.error) {
    out.push(
      `## Run ${r.status}`,
      '',
      `${r.error.agent ? `${AGENT_LABEL[r.error.agent]}: ` : ''}${r.error.message}`,
      ''
    )
  }
  out.push('## Conversation', '')
  for (const t of r.turns) {
    out.push(
      `### Round ${t.round} · ${AGENT_LABEL[t.agent]} (${t.role})`,
      '',
      t.text || '_(no text)_',
      ''
    )
  }
  return out.join('\n')
}
