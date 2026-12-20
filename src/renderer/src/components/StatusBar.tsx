import { AGENT_LABEL, type AgentId, type ToolStatus } from '../../../shared/types'

interface Props {
  statuses?: Record<AgentId, ToolStatus>
  checking: boolean
  onRecheck(): void
  onSignIn(agent: AgentId): void
  onSettings(): void
}

const AGENTS: AgentId[] = ['claude', 'codex']

export function StatusBar({
  statuses,
  checking,
  onRecheck,
  onSignIn,
  onSettings
}: Props): React.JSX.Element {
  return (
    <header className="status-bar">
      <div className="brand">Co-Agents</div>
      <div className="status-items">
        {AGENTS.map((a) => {
          const s = statuses?.[a]
          const state = !s ? 'unknown' : !s.installed ? 'missing' : s.signedIn ? 'ok' : 'signed-out'
          const label = !s
            ? 'checking…'
            : !s.installed
              ? 'not installed'
              : s.signedIn
                ? 'signed in'
                : 'not signed in'
          return (
            <span key={a} className={`status-pill ${state}`} title={s?.path ?? s?.detail ?? ''}>
              <span className="dot" aria-hidden="true" />
              {AGENT_LABEL[a]}: {label}
              {s?.installed && !s.signedIn && (
                <button className="link" onClick={() => onSignIn(a)}>
                  Sign in
                </button>
              )}
            </span>
          )
        })}
        <button className="ghost" onClick={onRecheck} disabled={checking}>
          {checking ? 'Checking…' : 'Recheck'}
        </button>
        <button className="ghost icon" onClick={onSettings} aria-label="Settings" title="Settings">
          ⚙
        </button>
      </div>
    </header>
  )
}
