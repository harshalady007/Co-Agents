import { useState } from 'react'
import { AGENT_LABEL, type RunRecord } from '../../../shared/types'
import { errorText, finalSummary } from '../state/messages'
import type { ViewTurn } from '../state/runReducer'

interface Props {
  turns: ViewTurn[]
  record?: RunRecord
  running: boolean
  timeoutMin: number
  readOnly: boolean
  onExport(): void
}

export function RunView({
  turns,
  record,
  running,
  timeoutMin,
  readOnly,
  onExport
}: Props): React.JSX.Element {
  // The parent remounts this view when a run finishes, so a finished run opens on its final answer.
  const [tab, setTab] = useState<'final' | 'conversation'>(record?.final ? 'final' : 'conversation')
  const [copied, setCopied] = useState(false)
  const shownTab = record?.final && !running ? tab : 'conversation'

  if (turns.length === 0 && !record) {
    return (
      <section className="run-view empty">
        <p>
          Type a task and press Start. The lead AI answers, the other reviews, and they go back and
          forth until the reviewer approves.
        </p>
      </section>
    )
  }

  const copy = async (): Promise<void> => {
    if (!record?.final) return
    await navigator.clipboard.writeText(record.final.answer)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  return (
    <section className="run-view">
      <div className="tabs" role="tablist">
        <button
          role="tab"
          aria-selected={shownTab === 'final'}
          disabled={!record?.final || running}
          onClick={() => setTab('final')}
        >
          Final
        </button>
        <button
          role="tab"
          aria-selected={shownTab === 'conversation'}
          onClick={() => setTab('conversation')}
        >
          Conversation
        </button>
        {readOnly && <span className="badge">From history</span>}
        <div className="spacer" />
        {record && !running && (
          <button className="ghost" onClick={onExport}>
            Export…
          </button>
        )}
      </div>

      {record?.error && !running && (
        <div className={`banner ${record.error.kind === 'stopped' ? 'info' : 'error'}`}>
          {errorText(record.error, timeoutMin)}
        </div>
      )}

      {shownTab === 'final' && record?.final ? (
        <div className="final">
          <div className={`summary ${record.final.approved ? 'approved' : 'not-approved'}`}>
            {finalSummary(record.final, record.reviewer)}
            <button className="ghost" onClick={copy}>
              {copied ? 'Copied' : 'Copy'}
            </button>
          </div>
          <div className="text">{record.final.answer}</div>
          {!record.final.approved && record.final.openObjections && (
            <>
              <h3>Open objections from {AGENT_LABEL[record.reviewer]}</h3>
              <div className="text objections">{record.final.openObjections}</div>
            </>
          )}
        </div>
      ) : (
        <div className="conversation">
          {turns.map((t, i) => (
            <article key={i} className={`turn ${t.agent} ${t.live ? 'live' : ''}`}>
              <header>
                Round {t.round} · {AGENT_LABEL[t.agent]} ({t.role})
                {t.verdict && (
                  <span className={`verdict ${t.verdict === 'APPROVED' ? 'approved' : 'changes'}`}>
                    {t.verdict === 'APPROVED' ? 'Approved' : 'Changes needed'}
                  </span>
                )}
                {t.live && <span className="working">working…</span>}
              </header>
              <div className="text">{t.text || (t.live ? '' : '(no text)')}</div>
            </article>
          ))}
        </div>
      )}
    </section>
  )
}
