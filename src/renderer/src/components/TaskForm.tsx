import { AGENT_LABEL, MAX_ROUNDS, MIN_ROUNDS, type AgentId, type Mode } from '../../../shared/types'

export interface TaskDraft {
  task: string
  mode: Mode
  folder?: string
  lead: AgentId
  maxRounds: number
}

interface Props {
  draft: TaskDraft
  running: boolean
  blockedReason?: string
  onChange(d: TaskDraft): void
  onChooseFolder(): void
  onStart(): void
  onStop(): void
}

export function TaskForm({
  draft,
  running,
  blockedReason,
  onChange,
  onChooseFolder,
  onStart,
  onStop
}: Props): React.JSX.Element {
  const set = (p: Partial<TaskDraft>): void => onChange({ ...draft, ...p })
  const canStart =
    !running &&
    draft.task.trim().length > 0 &&
    !blockedReason &&
    (draft.mode === 'discussion' || !!draft.folder)
  return (
    <section className="task-form">
      <textarea
        value={draft.task}
        placeholder="Describe your task…"
        disabled={running}
        onChange={(e) => set({ task: e.target.value })}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && canStart) onStart()
        }}
      />
      <div className="controls">
        <fieldset className="mode" disabled={running}>
          <label>
            <input
              type="radio"
              checked={draft.mode === 'discussion'}
              onChange={() => set({ mode: 'discussion' })}
            />
            Discussion
          </label>
          <label>
            <input
              type="radio"
              checked={draft.mode === 'folder'}
              onChange={() => (draft.folder ? set({ mode: 'folder' }) : onChooseFolder())}
            />
            Work in a folder
          </label>
          {draft.mode === 'folder' && (
            <button className="ghost folder" onClick={onChooseFolder} title={draft.folder}>
              {draft.folder ? shorten(draft.folder) : 'Choose…'}
            </button>
          )}
        </fieldset>
        <label className="inline" title="The lead writes the answer; the other AI reviews it">
          Lead
          <select
            value={draft.lead}
            disabled={running}
            onChange={(e) => set({ lead: e.target.value as AgentId })}
          >
            <option value="claude">{AGENT_LABEL.claude}</option>
            <option value="codex">{AGENT_LABEL.codex}</option>
          </select>
        </label>
        <label className="inline" title="Most review rounds before stopping">
          Rounds
          <select
            value={draft.maxRounds}
            disabled={running}
            onChange={(e) => set({ maxRounds: Number(e.target.value) })}
          >
            {Array.from({ length: MAX_ROUNDS - MIN_ROUNDS + 1 }, (_, i) => i + MIN_ROUNDS).map(
              (n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              )
            )}
          </select>
        </label>
        <div className="spacer" />
        {running ? (
          <button className="danger" onClick={onStop}>
            Stop
          </button>
        ) : (
          <button
            className="primary"
            onClick={onStart}
            disabled={!canStart}
            title={blockedReason ?? 'Ctrl/⌘ + Enter'}
          >
            Start
          </button>
        )}
      </div>
      {blockedReason && !running && <p className="hint">{blockedReason}</p>}
    </section>
  )
}

function shorten(p: string): string {
  return p.length > 40 ? `…${p.slice(-38)}` : p
}
