import Checking from './Checking'
import { buildFactory } from './factory'
import Signal from './Signal'
import { buildTailor } from './tailor'

// Every kind of building. `build(home)` returns its parts in metres from the middle of its floor, +z out of the front:
//   timber, brick, room, glass, snow (a list), ice   geometries, each optional, worn by the material of that name
//   sign { texture, at, size or geometry }, lamp { position, size }, smoke { position, size }   optional
//   colliders [{ box: half sizes, at }]
// `Live` is optional too: a component for whatever moves or changes on it, given the parts and the home.
export const MODELS = { factory: { build: buildFactory, Live: Signal }, tailor: { build: buildTailor, Live: Checking } }
