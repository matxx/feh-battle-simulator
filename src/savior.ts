/** Savior: who fights in the place of an ally. */
import { isOfClass, type Effect } from './compile.js'
import type { Movement } from './movement.js'
import type { Position, UnitState } from './types.js'
import { distance, type World } from './world.js'

type Of<T extends Effect['type']> = Extract<Effect, { type: T }>

/** The unit which takes the place of `ally`, if one can and only one. */
export function findSavior(
  world: World,
  movement: Movement,
  attacker: UnitState,
  ally: UnitState,
): UnitState | null {
  const effects = <T extends Effect['type']>(
    unit: UnitState,
    foe: UnitState,
    type: T,
  ) =>
    world
      .rules(unit)
      .filter(
        (rule) =>
          rule.effect.type === type && world.applies(rule, unit, foe) === true,
      )
      .map(({ effect, skillId }) => ({ effect: effect as Of<T>, skillId }))
  const stops = (unit: UnitState, foe: UnitState, what: string) =>
    effects(unit, foe, 'stop_savior').some(({ effect }) => effect.of === what)

  if (stops(attacker, ally, 'foes')) return null
  if (
    stops(ally, attacker, 'for_unit') &&
    effects(ally, attacker, 'ignore_undefended').length === 0
  )
    return null

  const triggers = (unit: UnitState): boolean => {
    const all = effects(unit, attacker, 'savior')
    const skills = Object.values(unit.skills)
    const equipped = all.filter(({ skillId }) => skills.includes(skillId))
    // a status only works without a skill of this kind, and when it is alone
    const used = equipped.length > 0 ? equipped : all
    if (
      equipped.length === 0 &&
      new Set(all.map(({ skillId }) => skillId)).size !== 1
    )
      return false
    return used.some(({ effect }) => {
      const { within, range, weapons } = effect
      const foe = world.range(attacker)
      return (
        distance(unit.position, ally.position) <= within &&
        (range === undefined ||
          foe === (range === 'unit' ? world.range(unit) : range)) &&
        (!weapons || weapons.some((w) => isOfClass(world.hero(attacker), w)))
      )
    })
  }
  const found = world
    .allies(ally)
    .filter(
      (unit) =>
        !stops(unit, attacker, 'by_unit') &&
        movement.canEnter(unit, ally.position) &&
        triggers(unit),
    )
  return found.length === 1 ? found[0]! : null
}

/** What a combat needs to know of the Savior which triggered. */
export interface SaviorUse {
  ally: UnitState
  /** Where the unit was. */
  home: Position
  hpBefore: number
  /** Damage of the Special before combat, for the ally. */
  aoeDamage: number | null
}
