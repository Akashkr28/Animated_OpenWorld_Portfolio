import { robot } from '../../lib/audio'
import { useGameStore } from '../../store/useGameStore'
import { interactables } from './layout'

// The fire on the temple's altar. It's cold until a visitor lights it, and `heat` follows.
export const altar = { lit: false, heat: 0 }
if (import.meta.env.DEV) window.__altar = altar // for checking it lit

export function kindle() {
  const item = interactables.find((it) => it.id === 'altar'), game = useGameStore.getState()
  altar.lit = !altar.lit
  item.prompt = altar.lit ? 'Put out the fire' : 'Light the altar'
  useGameStore.setState({ nearby: { ...item } }) // a fresh copy, so the prompt on screen changes too
  if (altar.lit) { game.showToast('The altar is lit', 'Cold for a thousand years, and it still runs.'); robot('happy') }
}
