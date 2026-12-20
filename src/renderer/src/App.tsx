import { useCallback, useEffect, useReducer, useRef, useState } from 'react'
import {
  AGENT_LABEL,
  DEFAULT_SETTINGS,
  type AgentId,
  type RunSummary,
  type Settings,
  type ToolStatus
} from '../../shared/types'
import { HistoryList } from './components/HistoryList'
import { RunView } from './components/RunView'
import { SettingsDialog } from './components/SettingsDialog'
import { StatusBar } from './components/StatusBar'
import { TaskForm, type TaskDraft } from './components/TaskForm'
import { emptyRunView, runReducer, type RunViewState } from './state/runReducer'

type Action =
  | { type: 'reset'; state?: RunViewState }
  | { type: 'event'; event: Parameters<typeof runReducer>[1] }

function viewReducer(state: RunViewState, a: Action): RunViewState {
  return a.type === 'reset' ? (a.state ?? emptyRunView) : runReducer(state, a.event)
}

const api = window.coAgents

function blockedReason(statuses?: Record<AgentId, ToolStatus>): string | undefined {
  if (!statuses) return 'Checking Claude and ChatGPT…'
  const problems = (['claude', 'codex'] as AgentId[])
    .filter((a) => !statuses[a].installed || !statuses[a].signedIn)
    .map((a) => `${AGENT_LABEL[a]} is ${statuses[a].installed ? 'not signed in' : 'not installed'}`)
  return problems.length ? `${problems.join(' and ')}.` : undefined
}

export default function App(): React.JSX.Element {
  const [statuses, setStatuses] = useState<Record<AgentId, ToolStatus>>()
  const [checking, setChecking] = useState(false)
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS)
  const [history, setHistory] = useState<RunSummary[]>([])
  const [draft, setDraft] = useState<TaskDraft>({
    task: '',
    mode: 'discussion',
    lead: 'claude',
    maxRounds: 3
  })
  const [runId, setRunId] = useState<string>()
  const [viewingId, setViewingId] = useState<string>()
  const [view, dispatch] = useReducer(viewReducer, emptyRunView)
  const [error, setError] = useState<string>()
  const [showSettings, setShowSettings] = useState(false)
  const [folderWarning, setFolderWarning] = useState<string>()
  const [loginHint, setLoginHint] = useState<string>()
  const [fromHistory, setFromHistory] = useState(false)
  const [starting, setStarting] = useState(false)
  // Events for a new run can arrive before startRun() resolves, so the id is also learned from the first event.
  const runIdRef = useRef<string | undefined>(undefined)
  const startingRef = useRef(false)

  const refreshStatus = useCallback(async () => {
    setChecking(true)
    try {
      setStatuses(await api.getStatus())
    } finally {
      setChecking(false)
    }
  }, [])
  const refreshHistory = useCallback(async () => setHistory(await api.listHistory()), [])

  useEffect(() => {
    void (async () => {
      const s = await api.getSettings()
      setSettings(s)
      setDraft((d) => ({ ...d, lead: s.lead, maxRounds: s.maxRounds }))
    })()
    void api.getStatus().then(setStatuses)
    void api.listHistory().then(setHistory)
    const onFocus = (): void => void refreshStatus()
    window.addEventListener('focus', onFocus)
    const off = api.onRunEvent((id, event) => {
      if (startingRef.current && runIdRef.current === undefined) runIdRef.current = id
      if (id !== runIdRef.current) return
      dispatch({ type: 'event', event })
      if (event.type === 'finished') {
        runIdRef.current = undefined
        setRunId(undefined)
        setViewingId(id)
        void refreshHistory()
      }
    })
    return () => {
      window.removeEventListener('focus', onFocus)
      off()
    }
  }, [refreshStatus, refreshHistory])

  const running = runId !== undefined || starting

  const start = async (): Promise<void> => {
    setError(undefined)
    dispatch({ type: 'reset' })
    setViewingId(undefined)
    setFromHistory(false)
    if (startingRef.current) return
    runIdRef.current = undefined
    startingRef.current = true
    setStarting(true)
    try {
      const id = await api.startRun({
        task: draft.task,
        mode: draft.mode,
        folder: draft.folder,
        lead: draft.lead,
        maxRounds: draft.maxRounds
      })
      runIdRef.current = id
      setRunId(id)
      void refreshHistory()
      // Remember lead and rounds as the defaults for next time.
      if (draft.lead !== settings.lead || draft.maxRounds !== settings.maxRounds) {
        const next = { ...settings, lead: draft.lead, maxRounds: draft.maxRounds }
        setSettings(next)
        void api.saveSettings(next)
      }
    } catch (e) {
      runIdRef.current = undefined
      setError(cleanError(e))
      void refreshStatus()
    } finally {
      startingRef.current = false
      setStarting(false)
    }
  }

  const chooseFolder = async (): Promise<void> => {
    const folder = await api.pickFolder()
    if (!folder) return
    if (!settings.folderWarningAcknowledged) {
      setFolderWarning(folder)
      return
    }
    setDraft((d) => ({ ...d, mode: 'folder', folder }))
  }

  const acceptFolderWarning = (): void => {
    const next = { ...settings, folderWarningAcknowledged: true }
    setSettings(next)
    void api.saveSettings(next)
    setDraft((d) => ({ ...d, mode: 'folder', folder: folderWarning }))
    setFolderWarning(undefined)
  }

  const signIn = async (agent: AgentId): Promise<void> => {
    const res = await api.openLogin(agent)
    setLoginHint(
      res.opened
        ? `A terminal window opened for ${AGENT_LABEL[agent]}. Finish signing in there, then click Recheck.`
        : `Open a terminal and run:\n\n${res.manualCommand}\n\nThen click Recheck.`
    )
  }

  const openHistory = async (id: string): Promise<void> => {
    const rec = await api.getRun(id)
    if (!rec) return void refreshHistory()
    setError(undefined)
    setViewingId(id)
    setFromHistory(true)
    dispatch({ type: 'reset', state: { record: rec, turns: rec.turns } })
  }

  const deleteHistory = async (id: string): Promise<void> => {
    if (!window.confirm('Delete this task from history?')) return
    await api.deleteRun(id)
    if (viewingId === id) newTask()
    void refreshHistory()
  }

  const newTask = (): void => {
    setViewingId(undefined)
    setFromHistory(false)
    setError(undefined)
    dispatch({ type: 'reset' })
    setDraft((d) => ({ ...d, task: '' }))
  }

  const saveSettings = async (s: Settings): Promise<void> => {
    try {
      await api.saveSettings(s)
    } catch (e) {
      window.alert(cleanError(e)) // keep the dialog open so the options can be fixed
      return
    }
    setSettings(await api.getSettings())
    setShowSettings(false)
    void refreshStatus()
  }

  return (
    <div className="app">
      <StatusBar
        statuses={statuses}
        checking={checking}
        onRecheck={refreshStatus}
        onSignIn={signIn}
        onSettings={() => setShowSettings(true)}
      />
      <div className="body">
        <HistoryList
          items={history}
          selectedId={runId ?? viewingId}
          disabled={running}
          onOpen={openHistory}
          onDelete={deleteHistory}
          onNew={newTask}
        />
        <main>
          <TaskForm
            draft={draft}
            running={running}
            blockedReason={blockedReason(statuses)}
            onChange={setDraft}
            onChooseFolder={chooseFolder}
            onStart={start}
            onStop={() => runId && api.stopRun(runId)}
          />
          {error && <div className="banner error">{error}</div>}
          <RunView
            key={`${viewingId ?? runId ?? 'new'}-${view.record ? 'done' : 'live'}`}
            turns={view.turns}
            record={view.record}
            running={running}
            timeoutMin={settings.turnTimeoutMin}
            readOnly={fromHistory && !running}
            onExport={() => view.record && api.exportRun(view.record.id)}
          />
        </main>
      </div>

      {showSettings && (
        <SettingsDialog
          settings={settings}
          onSave={saveSettings}
          onClose={() => setShowSettings(false)}
        />
      )}

      {folderWarning && (
        <div className="modal-backdrop">
          <div className="modal" role="alertdialog">
            <h2>Working in a folder</h2>
            <p>
              The lead AI will edit files in this folder without asking for each change. A folder
              under git lets you undo.
            </p>
            <p className="muted">{folderWarning}</p>
            <div className="actions">
              <button className="ghost" onClick={() => setFolderWarning(undefined)}>
                Cancel
              </button>
              <button className="primary" onClick={acceptFolderWarning}>
                OK
              </button>
            </div>
          </div>
        </div>
      )}

      {loginHint && (
        <div className="modal-backdrop" onClick={() => setLoginHint(undefined)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h2>Sign in</h2>
            <p className="pre">{loginHint}</p>
            <div className="actions">
              <button
                className="ghost"
                onClick={() => navigator.clipboard.writeText(loginHint.split('\n\n')[1] ?? '')}
              >
                Copy command
              </button>
              <button
                className="primary"
                onClick={() => {
                  setLoginHint(undefined)
                  void refreshStatus()
                }}
              >
                Recheck
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function cleanError(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e)
  return msg.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
}
