import { useState } from 'react'
import type { Settings } from '../../../shared/types'

interface Props {
  settings: Settings
  onSave(s: Settings): void
  onClose(): void
}

export function SettingsDialog({ settings, onSave, onClose }: Props): React.JSX.Element {
  const [s, setS] = useState(settings)
  const set = (p: Partial<Settings>): void => setS({ ...s, ...p })
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal"
        role="dialog"
        aria-label="Settings"
        onClick={(e) => e.stopPropagation()}
      >
        <h2>Settings</h2>
        <label>
          Claude Code program (leave empty to find it automatically)
          <input
            value={s.claudePath ?? ''}
            placeholder="claude"
            onChange={(e) => set({ claudePath: e.target.value || undefined })}
          />
        </label>
        <label>
          Codex program for ChatGPT (leave empty to find it automatically)
          <input
            value={s.codexPath ?? ''}
            placeholder="codex"
            onChange={(e) => set({ codexPath: e.target.value || undefined })}
          />
        </label>
        <label>
          Time limit per turn (minutes)
          <input
            type="number"
            min={1}
            max={120}
            value={s.turnTimeoutMin}
            onChange={(e) => set({ turnTimeoutMin: Number(e.target.value) || 10 })}
          />
        </label>
        <label>
          Extra options for Claude Code
          <input
            value={s.claudeExtraArgs}
            placeholder="e.g. --model opus"
            onChange={(e) => set({ claudeExtraArgs: e.target.value })}
          />
        </label>
        <label>
          Extra options for Codex
          <input
            value={s.codexExtraArgs}
            placeholder="e.g. -m gpt-5"
            onChange={(e) => set({ codexExtraArgs: e.target.value })}
          />
        </label>
        <div className="actions">
          <button className="ghost" onClick={onClose}>
            Cancel
          </button>
          <button className="primary" onClick={() => onSave(s)}>
            Save
          </button>
        </div>
      </div>
    </div>
  )
}
