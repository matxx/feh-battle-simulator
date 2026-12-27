/** Effects found in one or two skills only. */
import { describe, expect, it } from 'vitest'
import type { Action, BattleState, UnitSetup } from '../src/index.js'
import { engineWith, skill } from './fixtures.js'

let count = 0
const passive = (sentences: object[], category = 'passiveb') =>
  skill(`remainder ${count++}`, { category }, sentences)

const sword = skill(
  'remainder sword',
  { category: 'weapon', might: 10, range: 1 },
  [],
)
const staff = skill('remainder staff', { category: 'assist', range: 1 }, [
  { effects: [{ type: 'heal', value: 7, target: { who: 'target_ally' } }] },
])
const imbue = skill('remainder imbue', { category: 'special', cd: 1 }, [
  {
    if: { type: 'staff_heal' },
    effects: [
      {
        type: 'additional_heal',
        value: 10,
        target: { who: 'target_ally' },
      },
    ],
  },
])
const VANTAGE = [{ effects: [{ type: 'vantage' }] }]
const DESPERATION = [{ effects: [{ type: 'desperation' }] }]
const own = { effects: [{ type: 'disable_priority_change', who: 'unit' }] }

const unit = (
  id: string,
  x: number,
  y: number,
  skills: object = {},
  more: Partial<UnitSetup> = {},
): UnitSetup => ({
  id,
  heroId: 'red',
  skills: { weapon: sword, ...skills },
  position: { x, y },
  stats: { hp: 60, atk: 40, spd: 30, def: 20, res: 20 },
  ...more,
})
let { engine } = engineWith()
const start = (player: UnitSetup[], enemy: UnitSetup[]) => {
  engine = engineWith().engine
  return engine.createBattle({ player, enemy }).state
}
const get = (state: BattleState, id: string) =>
  state.units.find((u) => u.id === id)!
const attack: Action = { type: 'attack', unit: 'a', target: 'foe' }
const order = (state: BattleState) =>
  engine.preview(state, attack).sequence.map((s) => s.by)

describe('"disables unit\'s skills that change attack priority"', () => {
  it('disables the Vantage of the unit', () => {
    const plain = unit('foe', 2, 3, { passiveb: passive(VANTAGE) })
    const steady = unit('foe', 2, 3, { passiveb: passive([...VANTAGE, own]) })
    expect(order(start([unit('a', 2, 2)], [plain]))[0]).toBe('foe')
    expect(order(start([unit('a', 2, 2)], [steady]))[0]).toBe('a')
  })

  it('leaves the Desperation of the foe', () => {
    const fast = unit(
      'a',
      2,
      2,
      { passiveb: passive(DESPERATION) },
      { stats: { hp: 60, atk: 40, spd: 40, def: 20, res: 20 } },
    )
    const steady = unit('foe', 2, 3, { passiveb: passive([own]) })
    expect(order(start([fast], [steady])).slice(0, 2)).toEqual(['a', 'a'])
  })
})

describe('Specials', () => {
  it('restores 10 more HP with a staff, and uses the Special', () => {
    const heal = (special?: string) => {
      const state = start(
        [
          unit('a', 2, 2, { weapon: undefined, assist: staff, special }, {
            heroId: 'healer',
            cooldown: 0,
          } as Partial<UnitSetup>),
          unit('b', 2, 1, {}, { hp: 20 } as Partial<UnitSetup>),
        ],
        [unit('foe', 5, 7)],
      )
      return engine.apply(state, { type: 'assist', unit: 'a', target: 'b' })
        .state
    }
    expect(get(heal(imbue), 'b').hp - get(heal(), 'b').hp).toBe(10)
    expect(get(heal(imbue), 'a').cooldown).toBe(1)
  })

  it('survives with a Special skill which is not ready, as a non-Special effect', () => {
    const survives = (note: string) => {
      const special = skill(
        `remainder circlet ${count++}`,
        { category: 'special', cd: 3 },
        [
          {
            if: { type: 'would_die', who: 'unit' },
            effects: [{ type: 'survive' }],
            notes: [{ type: 'text', text: note }],
          },
        ],
      )
      const weak = { hp: 20, atk: 10, spd: 30, def: 0, res: 0 }
      const state = start(
        [unit('a', 2, 2)],
        [unit('foe', 2, 3, { special }, { stats: weak })],
      )
      return engine.preview(state, attack).defender.hpAfter
    }
    expect(survives('considered a non-Special effect')).toBe(1)
    expect(survives('rounded down')).toBe(0)
  })
})
