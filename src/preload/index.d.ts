import type { CoAgentsApi } from '../shared/api'

declare global {
  interface Window {
    coAgents: CoAgentsApi
  }
}
