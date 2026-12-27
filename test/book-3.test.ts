/** What the base kits of book 3 brought: weaknesses, cooldowns reset, bonuses shared stat by stat, late changes of stats. */
import { describe, expect, it } from 'vitest'
import type { UnitSetup } from '../src/index.js'
import { duel, engineWith, sequence, skill } from './fixtures.js'

const sword = skill('b3 sword', { category: 'weapon', might: 10, range: 1 })
const tome = skill('b3 tome', { category: 'weapon', might: 10, range: 2 })
// 20 damage per strike, no follow-up
const stats = { hp: 60, atk: 40, spd: 30, def: 20, res: 20 }
let count = 0
const register = (body: object[], raw: object = {}) =>
  skill(`b3 ${count++}`, { category: 'passiveb', ...raw }, body)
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
const damageTo = (
  passiveb: string,
  player: UnitSetup[],
  enemy: UnitSetup[],
) => {
  const { engine, state } = start(
    [unit('a', 2, 3, { skills: { passiveb } }), ...player],
    [unit('x', 2, 4), ...enemy],
  )
  return engine.preview(state, attack).sequence[0]!.damage
}

it.each([
  ['blue_mage', [], 20],
  ['blue_mage', ['blue tome'], 40],
  // 20% less against blue
  ['mage', ['blue tome'], 12],
])('is weak to the tomes of a color: %s %j', (hero, weapons, damage) => {
  const weak = register([
    { effects: [{ type: 'weakness', who: 'unit', weapons }] },
  ])
  const { forecast } = duel(
    { hero, stats, skills: { weapon: tome } },
    { hero: 'blue', stats, skills: { weapon: sword, passiveb: weak } },
    2,
  )
  expect(forecast.sequence[0]!.damage).toBe(damage)
})

it('resets the cooldowns after the other changes', () => {
  const special = register([], { category: 'special', cd: 4 })
  const around = { who: 'foes', include: 'target', within: 2, of: 'target' }
  const after = (effect: object, category: string) =>
    register(
      [
        {
          timing: 'after_combat',
          if: { type: 'attacked', who: 'unit' },
          effects: [effect],
        },
      ],
      { category },
    )
  const reset = after({ type: 'reset_cooldown', target: around }, 'passiveb')
  const faster = after(
    { type: 'cooldown_count', value: -1, target: { who: 'unit' } },
    'passivec',
  )
  const foe = (id: string, x: number, y: number) =>
    unit(id, x, y, { cooldown: 2, skills: { special, passivec: faster } })
  const { engine, state } = start(
    [unit('a', 2, 3, { skills: { passiveb: reset } })],
    [foe('x', 2, 4), foe('y', 3, 5), foe('z', 5, 7)],
  )
  const after3 = engine.apply(state, attack).state
  expect(['x', 'y', 'z'].map((id) => find(after3, id).cooldown)).toEqual([
    4, 4, 2,
  ])
})

it('knows which team the player controls', () => {
  const passiveb = register([
    {
      if: {
        all: [
          { type: 'player_controlled', who: 'unit' },
          { type: 'initiates', who: 'unit' },
        ],
      },
      effects: [{ type: 'prevent_follow_up', who: 'foe' }],
    },
  ])
  const slow = { skills: { passiveb }, stats: { ...stats, spd: 20 } }
  const { engine, state } = start([unit('a', 2, 3, slow)], [unit('x', 2, 4)])
  const other = start([unit('x', 2, 4)], [unit('a', 2, 3, slow)])
  const enemyPhase = other.engine.apply(other.state, { type: 'end_phase' })
  expect([
    sequence(engine.preview(state, attack)),
    sequence(other.engine.preview(enemyPhase.state, attack)),
  ]).toEqual(['a20 x20', 'a20 x20 x20'])
})

describe('"at start of combat or during combat"', () => {
  const compare = (at: string) => ({
    ...{ type: 'stat_compare', who: 'unit', stat: 'spd', op: '>' },
    ...{ other: 'foe', other_stat: 'spd', at },
  })
  const bow = register([
    {
      if: { any: [compare('start_of_combat'), compare('after_stat_changes')] },
      scope: 'combat',
      effects: [
        {
          type: 'inflict',
          items: [
            { stats: ['atk', 'spd', 'def'], value: -5, type: 'stat_change' },
          ],
          target: { who: 'foe' },
        },
      ],
    },
  ])
  const faster = register(
    [
      {
        scope: 'combat',
        effects: [
          {
            type: 'grant',
            items: [{ stats: ['spd'], value: 4, type: 'stat_change' }],
            target: { who: 'unit' },
          },
        ],
      },
    ],
    { category: 'passivec' },
  )
  const side = (spd: number, passivec?: string) => ({
    stats: { ...stats, spd },
    skills: { weapon: sword, passiveb: bow, ...(passivec && { passivec }) },
  })
  it.each([
    ['nobody is faster', side(30), side(30), 'a20 d20'],
    ['only in combat', side(30, faster), side(30), 'a25 d15 a25'],
    // d would be faster in combat, but a has already slowed it
    ['the attacker first', side(32), side(30, faster), 'a25 d15'],
  ])('%s', (_, a, d, expected) => {
    expect(sequence(duel(a, d).forecast)).toBe(expected)
  })
})

it('shares each bonus of the owner with the allies', () => {
  const passivec = register(
    [
      {
        for: { who: 'allies', within: 2 },
        effects: [
          {
            type: 'grant',
            items: [
              {
                stats: ['atk', 'spd', 'def', 'res'],
                value: { formula: { each: 'bonus', of: 'owner' } },
                type: 'stat_change',
              },
            ],
            target: { who: 'ally' },
            scope: 'combat',
          },
        ],
      },
    ],
    { category: 'passivec' },
  )
  const { engine, state } = start(
    [unit('a', 2, 3), unit('b', 2, 2, { skills: { passivec } })],
    [unit('x', 2, 4)],
  )
  Object.assign(find(state, 'b').bonuses, { atk: 6, def: 3 })
  expect(sequence(engine.preview(state, attack))).toBe('a26 x17')
})

describe('units counted', () => {
  const crowd = register([
    {
      if: {
        type: 'count_compare',
        op: '≥',
        value: 0,
        formula: {
          sum: [
            { count: { who: 'foes', within: 2, without_target: true } },
            { product: [{ count: { who: 'allies', within: 2 } }, -1] },
          ],
        },
      },
      scope: 'combat',
      effects: [{ type: 'damage', value: 5 }],
    },
  ])
  it.each([
    ['nobody', [], [], 25],
    // the foe in combat does not make up for the ally
    ['an ally', [unit('b', 2, 2)], [], 20],
    ['an ally and a foe', [unit('b', 2, 2)], [unit('y', 3, 4)], 25],
  ])('leaves out the foe in combat: %s', (_, allies, foes, damage) => {
    expect(damageTo(crowd, allies, foes)).toBe(damage)
  })

  it('counts dragons and the allies effective against them', () => {
    const slayer = register(
      [{ effects: [{ type: 'effective', against: ['dragon'] }] }],
      { category: 'weapon', might: 10, range: 1 },
    )
    const passiveb = register([
      {
        scope: 'combat',
        effects: [
          {
            type: 'damage',
            value: {
              formula: {
                product: [
                  {
                    count: {
                      who: 'allies',
                      within: 2,
                      weapons: ['dragon'],
                      or_effective: 'dragon',
                    },
                  },
                  3,
                ],
              },
            },
          },
        ],
      },
    ])
    const allies = [
      unit('b', 2, 2, { heroId: 'dragon' }),
      unit('c', 1, 3, { skills: { weapon: slayer } }),
      unit('d', 3, 3),
    ]
    expect(damageTo(passiveb, allies, [])).toBe(26)
  })
})

it('heals the ally who has lost the most HP', () => {
  const passiveb = register([
    {
      timing: 'start_of_turn',
      effects: [
        { type: 'heal', value: 20, target: { who: 'most_damaged_ally' } },
      ],
    },
  ])
  const { state } = start(
    [
      unit('a', 0, 0, { hp: 1, skills: { passiveb } }),
      unit('b', 1, 0, { hp: 30 }),
      unit('c', 2, 0, { hp: 20, stats: { ...stats, hp: 40 } }),
    ],
    [unit('x', 2, 7)],
  )
  expect(['a', 'b', 'c'].map((id) => find(state, id).hp)).toEqual([1, 50, 20])
})
