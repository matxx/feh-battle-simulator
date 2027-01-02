/** What the base kits of book 4 brought: totals of some stats, "effective against dragons", allies who have acted. */
import { describe, expect, it } from 'vitest'
import type { UnitSetup } from '../src/index.js'
import { duel, engineWith, skill } from './fixtures.js'

const sword = skill('b4 sword', { category: 'weapon', might: 10, range: 1 })
// 20 damage per strike, no follow-up
const stats = { hp: 60, atk: 40, spd: 30, def: 20, res: 20 }
let count = 0
const register = (body: object[], raw: object = {}) =>
  skill(`b4 ${count++}`, { category: 'passiveb', ...raw }, body)
const unit = (
  id: string,
  x: number,
  y: number,
  more: Partial<UnitSetup> = {},
): UnitSetup => ({
  id,
  heroId: 'red',
  position: { x, y },
  ...more,
  stats: { ...stats, ...more.stats },
  skills: { weapon: sword, ...more.skills },
})
const find = <T extends { id: string }>(state: { units: T[] }, id: string) =>
  state.units.find((u) => u.id === id)!
const attack = { type: 'attack', unit: 'a', target: 'x' } as const
const start = (player: UnitSetup[], enemy: UnitSetup[]) => {
  const { engine } = engineWith()
  return { engine, ...engine.createBattle({ player, enemy }) }
}
/** +5 damage in combat when the condition is met. */
const when = (condition: object) =>
  register([
    {
      if: condition,
      scope: 'combat',
      effects: [{ type: 'damage', value: 5 }],
    },
  ])

describe('conditions', () => {
  const noEffective = when({
    type: 'has_effective',
    who: 'foe',
    against: 'dragon',
    negated: true,
  })
  const slayer = register(
    [{ effects: [{ type: 'effective', against: ['dragon'] }] }],
    { category: 'weapon', might: 10, range: 1 },
  )
  it.each([
    ['nothing', sword, 25],
    ['a weapon effective against dragons', slayer, 20],
  ])('looks for "effective against dragons": %s', (_, weapon, damage) => {
    const { forecast } = duel(
      { stats, skills: { weapon: sword, passiveb: noEffective } },
      { stats, skills: { weapon } },
    )
    expect(forecast.sequence[0]!.damage).toBe(damage)
  })

  const boosted = when({
    any: [
      { type: 'rally_bonus_active', who: 'unit' },
      { type: 'status_active', who: 'unit', status: 'Mobility increased' },
    ],
  })
  it.each([
    ['nothing', 0, [], 20],
    ['a bonus on a stat', 6, [], 25],
    ['an extra movement', 0, ['Mobility increased'], 25],
  ])('reads a bonus or an extra movement: %s', (_, res, statuses, damage) => {
    const { engine, state } = start(
      [unit('a', 2, 3, { skills: { passiveb: boosted } })],
      [unit('x', 2, 4)],
    )
    find(state, 'a').bonuses.res = res
    find(state, 'a').positiveStatuses.push(...statuses)
    expect(engine.preview(state, attack).sequence[0]!.damage).toBe(damage)
  })

  it.each([
    [false, 20],
    [true, 25],
  ])('knows whether an ally has already acted: %s', (acted, damage) => {
    const passiveb = when({ type: 'initiates_after_ally_acted' })
    const { engine, state } = start(
      [unit('a', 2, 3, { skills: { passiveb } }), unit('b', 0, 0)],
      [unit('x', 2, 4)],
    )
    find(state, 'b').acted = acted
    expect(engine.preview(state, attack).sequence[0]!.damage).toBe(damage)
  })
})

describe('values', () => {
  // "150% of total Def/Res bonuses on unit"
  it('adds up the bonuses of the listed stats only', () => {
    const passiveb = register([
      {
        scope: 'combat',
        effects: [
          {
            type: 'damage',
            value: {
              formula: {
                total: 'bonus',
                of: ['unit'],
                stats: ['def', 'res'],
              },
            },
          },
        ],
      },
    ])
    const { engine, state } = start(
      [unit('a', 2, 3, { skills: { passiveb } })],
      [unit('x', 2, 4)],
    )
    Object.assign(find(state, 'a').bonuses, { spd: 6, def: 4, res: 3 })
    expect(engine.preview(state, attack).sequence[0]!.damage).toBe(27)
  })

  // Vital Astra: faster at the start of combat, then slower in combat
  // Libération: the same words after "and also, if" are read in combat
  it.each([
    [{}, [14, 20]],
    [{ at: 'combat' }, [14, 20]],
  ])('reads the difference in combat to reduce damage: %j', (at, expected) => {
    const passiveb = register([
      {
        timing: 'start_of_combat',
        if: {
          type: 'stat_compare',
          who: 'unit',
          stat: 'spd',
          op: '>',
          other: 'foe',
          other_stat: 'spd',
          ...at,
        },
        effects: [
          {
            type: 'damage_reduction',
            percent: {
              formula: { product: [{ difference: 'compared' }, 3] },
              max: 30,
            },
            from: 'attacks during combat',
            strikes: 'all',
          },
        ],
      },
    ])
    const slow = register(
      [
        {
          scope: 'combat',
          effects: [
            {
              type: 'inflict',
              items: [{ stats: ['spd'], value: -12, type: 'stat_change' }],
              target: { who: 'foe' },
            },
          ],
        },
      ],
      { category: 'passivec' },
    )
    const damage = (passivec?: string) =>
      duel(
        {
          stats: { ...stats, spd: 40 },
          skills: { weapon: sword, passiveb },
        },
        { stats, skills: { weapon: sword, ...(passivec && { passivec }) } },
      ).forecast.sequence.find((s) => s.by === 'd')!.damage
    // 30% of 20, and nothing once unit is slower
    expect([damage(), damage(slow)]).toEqual(expected)
  })
})

it('only inflicts on the foes who are not adjacent to another foe', () => {
  const passiveb = register([
    {
      timing: 'start_of_turn',
      effects: [
        {
          type: 'inflict',
          items: [{ stats: ['atk'], value: -4, type: 'penalty' }],
          target: {
            who: 'foes',
            map: true,
            filter: { stat: 'hp', op: '≤', plus: -3 },
            alone: true,
          },
        },
      ],
    },
  ])
  const low = { hp: 40 }
  const { state } = start(
    [unit('a', 0, 0, { skills: { passiveb } })],
    [
      unit('x', 0, 7, low),
      unit('y', 1, 7, low),
      unit('z', 4, 7, low),
      unit('w', 5, 5),
    ],
  )
  expect(
    ['x', 'y', 'z', 'w'].map((id) => find(state, id).penalties.atk),
  ).toEqual([0, 0, 4, 0])
})
