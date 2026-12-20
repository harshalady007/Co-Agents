import { AGENT_LABEL, type AgentId, type FinalResult, type ToolError } from '../../../shared/types'

const INSTALL: Record<AgentId, string> = {
  claude: 'npm i -g @anthropic-ai/claude-code',
  codex: 'npm i -g @openai/codex'
}

const MODEL_HELP: Record<AgentId, string> = {
  claude:
    'claude in a terminal, type /model and pick another one, or set --model <model> in Settings → Extra options for Claude Code',
  codex:
    'codex in a terminal, type /model and pick another one, or set -m <model> in Settings → Extra options for Codex'
}

export function errorText(error: ToolError & { agent?: AgentId }, timeoutMin: number): string {
  const who = error.agent ? AGENT_LABEL[error.agent] : 'The AI'
  switch (error.kind) {
    case 'not_installed':
      return error.agent
        ? `${who} isn't installed. Install it with: ${INSTALL[error.agent]}`
        : `${who} isn't installed.`
    case 'not_signed_in':
      return `Sign in to ${who} and try again.`
    case 'usage_limit':
      return `${who} has reached its usage limit. Try again later.`
    case 'model_unavailable':
      return error.agent
        ? `${who} can't use the model it was set to with your plan (${error.message}). Run ${MODEL_HELP[error.agent]}. Then try again.`
        : `${who} can't use the model it was set to with your plan (${error.message}).`
    case 'timeout':
      return `${who} took longer than ${timeoutMin} minutes.`
    case 'stopped':
      return 'Stopped.'
    case 'crashed':
      return `${who} stopped unexpectedly: ${error.message}`
  }
}

export function finalSummary(final: FinalResult, reviewer: AgentId): string {
  return final.approved
    ? `Approved by ${AGENT_LABEL[reviewer]} in round ${final.rounds}`
    : `Not approved after ${final.rounds} round${final.rounds === 1 ? '' : 's'}`
}
