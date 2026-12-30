/**
 * Rules found by comparing with the game, one by one.
 * The whole map is replayed in `in-game/skill-studies/338.test.ts`.
 */
import { describe, expect, it } from 'vitest'
import type { BattleSetup, UnitSetup } from '../src/index.js'
import { duel, engineWith, skill } from './fixtures.js'

const sword = skill('g sword', { category: 'weapon', might: 10, range: 1 })
const area = skill('g area', { category: 'special', cd: 3, area_shape: 4 }, [
  {
    timing: 'before_combat',
    effects: [{ type: 'special_aoe', percent: 100 }],
  },
])
const lower = { type: 'lower_def_res' }
const excluded = [{ type: 'text', text: 'excluding area-of-effect Specials' }]
const combat = (id: string, sentence: object, slot = 'passiveb') =>
  skill(id, { category: slot }, [{ scope: 'combat', ...sentence }])
const lowest = combat('g lowest', { effects: [lower] })
const lowestInCombat = combat('g lowest in combat', {
  effects: [lower],
  notes: excluded,
})

const stats = { hp: 60, atk: 40, spd: 20, def: 20, res: 10 }
const unit = (
  id: string,
  x: number,
  y: number,
  more: Partial<UnitSetup> = {},
): UnitSetup => ({
  id,
  heroId: 'red',
  stats,
  position: { x, y },
  ...more,
  skills: { weapon: sword, ...more.skills },
})
const start = (setup: BattleSetup) => {
  const { engine } = engineWith()
  return { engine, ...engine.createBattle(setup) }
}

describe('area-of-effect Special', () => {
  const special = (passiveb?: string, terrain = 'plain') => {
    const { engine, state } = start({
      map: { width: 2, height: 1, terrain: [['plain', terrain]] } as never,
      player: [
        unit('a', 0, 0, {
          cooldown: 0,
          skills: { special: area, ...(passiveb && { passiveb }) },
        }),
      ],
      enemy: [unit('d', 1, 0)],
    })
    return engine.preview(state, { type: 'attack', unit: 'a', target: 'd' })
      .attacker
  }

  it('is reduced by defensive terrain', () => {
    expect(special().aoeDamage).toBe(20)
    expect(special(undefined, 'defensive').aoeDamage).toBe(14)
  })

  it('uses the lower of Def and Res unless the skill excludes it', () => {
    expect(special(lowest)).toMatchObject({ aoeDamage: 30, damage: 30 })
    expect(special(lowestInCombat)).toMatchObject({ aoeDamage: 20, damage: 30 })
  })
})

it('reduces consecutive attacks from some weapons only', () => {
  const twice = skill('g twice', { category: 'weapon', might: 10, range: 1 }, [
    { effects: [{ type: 'attacks_twice', who: 'unit' }] },
  ])
  const deflect = (weapon: string) =>
    combat(`g deflect ${weapon}`, {
      if: { type: 'consecutive_attacks', weapons: [weapon] },
      effects: [
        { type: 'damage_reduction', percent: 80, strikes: 'second_onward' },
      ],
    })
  const damages = (weapon: string) =>
    duel(
      { skills: { weapon: twice }, stats },
      { skills: { weapon: sword, passiveb: deflect(weapon) }, stats },
    )
      .forecast.sequence.filter((s) => s.by === 'a')
      .map((s) => s.damage)
  expect(damages('sword')).toEqual([20, 4])
  expect(damages('lance')).toEqual([20, 20])
})

it('shows the cooldown after what changes it before combat', () => {
  const pulse = combat('g pulse', {
    effects: [
      {
        type: 'cooldown_count',
        value: -1,
        target: { who: 'unit' },
        before: 'Special triggers before combat',
      },
    ],
  })
  const special = skill('g luna', { category: 'special', cd: 3 })
  const { engine, state } = start({
    player: [unit('a', 0, 0, { skills: { special, passiveb: pulse } })],
    enemy: [unit('d', 1, 0)],
  })
  const { attacker } = engine.preview(state, {
    type: 'attack',
    unit: 'a',
    target: 'd',
  })
  expect(attacker.cooldownBefore).toBe(2)
})

it('limits what is healed as combat begins to a part of the maximum HP', () => {
  const breath = (value: number) =>
    skill(`g breath ${value}`, { category: 'passivec' }, [
      { effects: [{ type: 'precombat_heal', value, max_percent: 40 }] },
    ])
  const healed = (value: number) => {
    const { engine, state } = start({
      player: [unit('a', 0, 0)],
      enemy: [unit('d', 1, 0, { skills: { passivec: breath(value) } })],
    })
    state.units.find((u) => u.id === 'd')!.hp = 21
    return engine.preview(state, { type: 'attack', unit: 'a', target: 'd' })
      .defender.hpAfter
  }
  expect(healed(10)).toBe(11)
  expect(healed(50)).toBe(25)
})

it('heals the allies by the difference between their Def and the one of the foe', () => {
  const compare = { type: 'stat_compare', who: 'ally', stat: 'def', op: '>' }
  const share = { percent: 20, term: { max_hp: 'ally' } }
  const more = { product: [{ difference: 'compared' }, 4] }
  const breath = skill('g breath', { category: 'passivec' }, [
    {
      for: { who: 'allies', within: 2 },
      effects: [{ type: 'precombat_heal', value: 'X', max_percent: 40 }],
      variables: {
        X: {
          cases: [
            {
              if: { ...compare, other: 'foe', other_stat: 'def' },
              value: { expr: '', formula: { sum: [share, more] } },
            },
            { value: { expr: '', formula: share } },
          ],
        },
      },
    },
  ])
  const left = (def: number) => {
    const { engine, state } = start({
      player: [unit('a', 0, 0)],
      enemy: [
        unit('d', 1, 0, { stats: { ...stats, def } }),
        unit('b', 2, 0, { skills: { passivec: breath } }),
      ],
    })
    state.units.find((u) => u.id === 'd')!.hp = 30
    return engine.preview(state, { type: 'attack', unit: 'a', target: 'd' })
      .defender.hpAfter
  }
  // 30 + 12 - 20; 30 + 12 + 2 × 4 - 18
  expect(left(20)).toBe(22)
  expect(left(22)).toBe(32)
})

describe('reinforcements', () => {
  const setup = (x: number): BattleSetup => ({
    player: [unit('a', 0, 0)],
    enemy: [unit('d', 5, 0)],
    reinforcements: [{ ...unit('late', x, 0), turn: 2 }],
  })
  const turn = (x: number) => {
    const { engine, state } = start(setup(x))
    const enemy = engine.apply(state, { type: 'end_phase' })
    expect(enemy.state.units).toHaveLength(2)
    return engine.apply(enemy.state, { type: 'end_phase' })
  }

  it('come at the start of their turn', () => {
    const { state, events } = turn(3)
    expect(state.units.map((u) => [u.id, u.team])).toContainEqual([
      'late',
      'enemy',
    ])
    expect(events).toContainEqual({
      type: 'reinforcement',
      unit: 'late',
      at: { x: 3, y: 0 },
    })
  })

  it('wait while their space is taken', () => {
    const { state } = turn(0)
    expect(state.units).toHaveLength(2)
    expect(state.reinforcements).toHaveLength(1)
  })
})

// the wiki adds them up before rounding; the forecasts of the game are in `in-game/rounding.test.ts`
it('rounds each fixed damage before adding them', () => {
  const quarter = (slot: string) =>
    combat(
      `g quarter ${slot}`,
      {
        effects: [
          {
            type: 'damage',
            value: {
              formula: { percent: 25, term: { stat: 'spd', of: 'unit' } },
            },
          },
        ],
      },
      slot,
    )
  const { forecast } = duel(
    {
      skills: {
        weapon: sword,
        passivea: quarter('passivea'),
        passiveb: quarter('passiveb'),
      },
      stats: { ...stats, spd: 30 },
    },
    { skills: { weapon: sword }, stats: { ...stats, spd: 30 } },
  )
  // 7 + 7, not 7.5 + 7.5 = 15
  expect(forecast.attacker.damage).toBe(34)
})

it('rounds each fixed reduction before adding them', () => {
  const quarter = (slot: string) =>
    combat(
      `g quarter less ${slot}`,
      {
        effects: [
          {
            type: 'damage_reduction',
            strikes: 'all',
            value: {
              formula: { percent: 25, term: { stat: 'spd', of: 'unit' } },
            },
          },
        ],
      },
      slot,
    )
  const { forecast } = duel(
    { skills: { weapon: sword }, stats: { ...stats, spd: 30 } },
    {
      skills: {
        weapon: sword,
        passivea: quarter('passivea'),
        passiveb: quarter('passiveb'),
      },
      stats: { ...stats, spd: 30 },
    },
  )
  // 20 - 7 - 7, not 20 - (7.5 + 7.5)
  expect(forecast.sequence[0]!.damage).toBe(6)
})

it('counts no Spd difference for a slower unit when the skill says so', () => {
  const harrow = combat('g harrow', {
    effects: [
      {
        type: 'damage',
        value: {
          formula: { sum: [{ difference: 'spd', min: 0 }, 5] },
          max: 15,
        },
      },
    ],
  })
  const damage = (spd: number) =>
    duel(
      {
        skills: { weapon: sword, passiveb: harrow },
        stats: { ...stats, spd },
      },
      { skills: { weapon: sword }, stats },
    ).forecast.attacker.damage
  expect([10, 20, 24, 40].map(damage)).toEqual([25, 25, 29, 35])
})
