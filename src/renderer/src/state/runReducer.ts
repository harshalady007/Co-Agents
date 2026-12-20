import type { RunEvent, RunRecord, Turn } from '../../../shared/types'

export type ViewTurn = Turn & { live?: boolean }
export interface RunViewState {
  turns: ViewTurn[]
  record?: RunRecord
}
export const emptyRunView: RunViewState = { turns: [] }

const same = (t: Turn, e: { round: number; agent: string; role: string }): boolean =>
  t.round === e.round && t.agent === e.agent && t.role === e.role

export function runReducer(state: RunViewState, e: RunEvent): RunViewState {
  switch (e.type) {
    case 'turn_start':
      return {
        ...state,
        turns: [
          ...state.turns,
          {
            round: e.round,
            agent: e.agent,
            role: e.role,
            text: '',
            startedAt: new Date().toISOString(),
            live: true
          }
        ]
      }
    case 'text': {
      const i = state.turns.findIndex((t) => t.live && same(t, e))
      if (i < 0) return state
      const turns = state.turns.slice()
      turns[i] = { ...turns[i], text: turns[i].text + e.chunk }
      return { ...state, turns }
    }
    case 'turn_end': {
      const i = state.turns.findIndex((t) => t.live && same(t, e.turn))
      const done: ViewTurn = { ...e.turn, live: false }
      if (i < 0) return { ...state, turns: [...state.turns, done] }
      const turns = state.turns.slice()
      turns[i] = done
      return { ...state, turns }
    }
    case 'finished':
      return { record: e.record, turns: e.record.turns.map((t) => ({ ...t, live: false })) }
  }
}
