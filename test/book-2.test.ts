/** What the base kits of book 2 brought: Cancel Affinity, limits on movement types, units which count as dragons. */
import { describe, expect, it } from 'vitest'
import type { UnitSetup } from '../src/index.js'
import { duel, engineWith, sequence, skill } from './fixtures.js'

const sword = skill('b2 sword', { category: 'weapon', might: 10, range: 1 })
const stats = { hp: 60, atk: 50, spd: 30, def: 10, res: 10 }
let count = 0
const register = (body: object[], raw: object = {}) =>
  skill(`b2 ${count++}`, { category: 'passiveb', ...raw }, body)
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
const start = (player: UnitSetup[], enemy: UnitSetup[]) => {
  const { engine } = engineWith()
  return { engine, ...engine.createBattle({ player, enemy }) }
}

// https://feheroes.fandom.com/wiki/Weapon_triangle#Skill_interaction, "a blue lance unit attacking"
describe('Triangle Adept and Cancel Affinity', () => {
  const adept = register(
    [
      ['triangle_advantage', 20],
      ['triangle_disadvantage', -20],
    ].map(([type, percent]) => ({
      if: { type, who: 'unit' },
      effects: [{ type: 'stat_percent', stats: ['atk'], percent }],
    })),
    { category: 'passivea' },
  )
  const own = { effects: [{ type: 'cancel_affinity', who: 'unit' }] }
  const other = (more: object) => ({
    if: { type: 'triangle_disadvantage', who: 'unit' },
    effects: [{ type: 'cancel_affinity', who: 'foe', ...more }],
  })
  const levels = [
    undefined,
    register([{ effects: [{ type: 'neutralize', what: 'triangle_adept' }] }]),
    register([own, other({})]),
    register([own, other({ reverse: true })]),
  ]
  const damage = (foe: string, passiveb?: string, passivea?: string) =>
    duel(
      { hero: 'blue', stats, skills: { weapon: sword, passiveb } },
      { hero: foe, stats, skills: { weapon: sword, passivea } },
    ).forecast.sequence[0]!.damage

  // 50 Atk: -40%, -20%, -20% and 0% against green, +40%, +20%, +40% and +40% against red
  it.each([
    ['green', [20, 30, 30, 40]],
    ['red', [60, 50, 60, 60]],
  ])('changes the damage of both units: against %s', (foe, expected) => {
    expect(levels.map((level) => damage(foe, level, adept))).toEqual(expected)
  })
  it('leaves the usual 20%', () => {
    expect(levels.map((level) => damage('green', level))).toEqual([
      30, 30, 30, 30,
    ])
  })
  it('stops the boost of the unit which has it', () => {
    const boosted = (passiveb?: string) =>
      duel(
        {
          hero: 'blue',
          stats,
          skills: { weapon: sword, passivea: adept, passiveb },
        },
        { hero: 'green', stats, skills: { weapon: sword } },
      ).forecast.sequence[0]!.damage
    expect(levels.map((level) => boosted(level))).toEqual([20, 30, 30, 30])
  })
})

it.each([
  ['three of a type', [], [0, 0, 6]],
  ['once one is defeated', ['c'], [6, 0, 6]],
])('grants to the movement types of at most 2 units: %s', (_, gone, atk) => {
  const passivec = register(
    [
      {
        timing: 'start_of_turn',
        effects: [
          {
            type: 'grant',
            items: [{ stats: ['atk'], value: 6, type: 'bonus' }],
            target: { who: 'allies', within: 2 },
          },
        ],
      },
      { rule: 'movement_type_limit' },
    ],
    { category: 'passivec' },
  )
  const { state } = start(
    [
      unit('a', 2, 2, { heroId: 'blue', skills: { passivec } }),
      unit('b', 2, 1),
      unit('c', 1, 2),
      unit('d', 5, 0),
      unit('e', 3, 2, { heroId: 'green' }),
    ].filter((u) => !gone.includes(u.id as never)),
    [unit('x', 5, 7)],
  )
  expect([
    find(state, 'b').bonuses.atk,
    find(state, 'd').bonuses.atk,
    find(state, 'e').bonuses.atk,
  ]).toEqual(atk)
})

it.each([
  ['a human', [], 'a40 x40'],
  // 50 × 1.5
  ['counted as a dragon', [{ type: 'weakness', against: ['dragon'] }], 'a65'],
])('is effective against %s', (_, effects, expected) => {
  const slayer = register(
    [{ effects: [{ type: 'effective', against: ['dragon'] }] }],
    { category: 'weapon', might: 10, range: 1 },
  )
  const passiveb = register([
    { effects: effects.map((effect) => ({ ...effect, who: 'unit' })) },
  ])
  const { forecast } = duel(
    { stats, skills: { weapon: slayer } },
    { stats, skills: { weapon: sword, passiveb } },
  )
  expect(sequence(forecast).replaceAll('d', 'x')).toBe(expected)
})

it.each([
  ['no bonus', 0, 45],
  ['a bonus', 4, 40],
])('looks for a foe without a bonus: %s', (_, res, damage) => {
  const passiveb = register([
    {
      if: { type: 'rally_bonus_active', who: 'foe', negated: true },
      scope: 'combat',
      effects: [{ type: 'damage', value: 5 }],
    },
  ])
  const { engine, state } = start(
    [unit('a', 2, 3, { skills: { passiveb } })],
    [unit('x', 2, 4)],
  )
  find(state, 'x').bonuses.res = res
  const { sequence: strikes } = engine.preview(state, {
    type: 'attack',
    unit: 'a',
    target: 'x',
  })
  expect(strikes[0]!.damage).toBe(damage)
})
