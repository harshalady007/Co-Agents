import type { RunSummary } from '../../../shared/types'

interface Props {
  items: RunSummary[]
  selectedId?: string
  disabled: boolean
  onOpen(id: string): void
  onDelete(id: string): void
  onNew(): void
}

const STATUS: Record<RunSummary['status'], string> = {
  running: 'Running',
  done: 'Done',
  stopped: 'Stopped',
  failed: 'Failed'
}

export function HistoryList({
  items,
  selectedId,
  disabled,
  onOpen,
  onDelete,
  onNew
}: Props): React.JSX.Element {
  return (
    <aside className="history">
      <button className="primary wide" onClick={onNew} disabled={disabled}>
        New task
      </button>
      <h2>History</h2>
      {items.length === 0 && <p className="muted">No tasks yet.</p>}
      <ul>
        {items.map((it) => (
          <li key={it.id} className={it.id === selectedId ? 'selected' : ''}>
            <button
              className="item"
              onClick={() => onOpen(it.id)}
              disabled={disabled}
              title={it.task}
            >
              <span className="title">{it.task.trim().split('\n')[0] || 'Task'}</span>
              <span className="meta">
                {new Date(it.createdAt).toLocaleString()} · {STATUS[it.status]}
                {it.mode === 'folder' ? ' · folder' : ''}
              </span>
            </button>
            <button
              className="ghost icon delete"
              aria-label="Delete"
              title="Delete"
              disabled={disabled}
              onClick={() => onDelete(it.id)}
            >
              ×
            </button>
          </li>
        ))}
      </ul>
    </aside>
  )
}
