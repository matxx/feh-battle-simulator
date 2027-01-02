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
const excluded = [{ type: 'excluding_aoe' }]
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
  const forecast = (passiveb?: string, terrain = 'plain') => {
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
  }
  const special = (passiveb?: string, terrain?: string) =>
    forecast(passiveb, terrain).attacker

  it('is boosted by a value which depends on the Special triggering', () => {
    const boost = (id: string, more: object) =>
      special(combat(id, { timing: 'special_triggers', ...more })).aoeDamage
    const plain = boost('g boost 5', {
      effects: [{ type: 'damage', value: 5 }],
    })
    const cases = boost('g boost X', {
      effects: [{ type: 'damage', value: 'X' }],
      variables: {
        X: {
          cases: [
            {
              if: { type: 'special_triggers', who: 'unit' },
              value: { expr: '5', formula: 5 },
            },
            { value: { expr: '0', formula: 0 } },
          ],
        },
      },
    })
    expect(plain).toBe(25)
    expect(cases).toBe(25)
  })

  it('is not boosted by an effect with an exclusion the engine does not know', () => {
    const text = (text: string) => ({ type: 'text', text })
    const boosted = (...notes: object[]) => {
      const passiveb = combat(`g boost ${JSON.stringify(notes)}`, {
        timing: 'special_triggers',
        effects: [{ type: 'damage', value: 5, notes }],
      })
      const { attacker, ignored } = forecast(passiveb)
      return [attacker.aoeDamage, ignored.length]
    }
    expect(boosted()).toEqual([25, 0])
    expect(boosted(...excluded)).toEqual([20, 0])
    expect(boosted(text('rounded down'), ...excluded)).toEqual([20, 0])
    // only the type is read
    expect(boosted(text('excluding area-of-effect Specials'))).toEqual([20, 1])
    expect(boosted(text('rounded down; except on a Tuesday'))).toEqual([20, 1])
    // the text of a note which is typed since, in older data
    expect(boosted(text('only if unit can attack foe'))).toEqual([20, 1])
    expect(boosted(text('rounded down'))).toEqual([25, 0])
  })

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

describe('a condition on stats and the difference it is about', () => {
  const reader = (id: string, who: string, other: string, more: object) =>
    skill(id, { category: 'passivea' }, [
      {
        timing: 'start_of_combat',
        if: {
          type: 'stat_compare',
          who,
          stat: 'spd',
          op: '>',
          other,
          other_stat: 'spd',
        },
        ...more,
      },
    ])
  const difference = { expr: '', formula: { difference: 'compared' } }
  const inline = { effects: [{ type: 'damage', value: difference }] }
  const named = {
    effects: [{ type: 'damage', value: 'X' }],
    variables: { X: { cases: [{ value: difference }] } },
  }
  const faster = combat('g faster', {
    effects: [
      {
        type: 'grant',
        items: [{ stats: ['spd'], value: 5, type: 'stat_change' }],
        target: { who: 'unit' },
      },
    ],
  })
  const damage = (passivea: string, spd: number, passiveb?: string) =>
    duel(
      {
        skills: { weapon: sword, passivea, ...(passiveb && { passiveb }) },
        stats: { ...stats, spd },
      },
      { skills: { weapon: sword }, stats },
    ).forecast.attacker.damage

  it('is the same through a variable: both are read in combat', () => {
    for (const [id, more] of Object.entries({ inline, named })) {
      const passive = reader(`g ${id}`, 'unit', 'foe', more)
      expect(damage(passive, 18)).toBe(20)
      expect(damage(passive, 23)).toBe(23)
      expect(damage(passive, 18, faster)).toBe(23)
    }
  })

  it('counts what the foe has more when the condition is about it', () => {
    const passive = reader('g slower', 'foe', 'unit', inline)
    expect(damage(passive, 17)).toBe(23)
    expect(damage(passive, 23)).toBe(20)
  })

  it('reads the comparison of a case of the variable before the one of the sentence', () => {
    const sturdier = {
      type: 'stat_compare',
      who: 'unit',
      stat: 'def',
      op: '>',
      other: 'foe',
      other_stat: 'def',
    }
    const zero = { expr: '0', formula: 0 }
    const passivea = reader('g slower but sturdier', 'foe', 'unit', {
      effects: [{ type: 'damage', value: 'X' }],
      variables: {
        X: { cases: [{ if: sturdier, value: difference }, { value: zero }] },
      },
    })
    const dealt = (spd: number, def: number, passiveb?: string) =>
      duel(
        {
          skills: { weapon: sword, passivea, ...(passiveb && { passiveb }) },
          stats: { ...stats, spd, def },
        },
        { skills: { weapon: sword }, stats },
      ).forecast.attacker.damage
    expect(dealt(18, 30)).toBe(30)
    expect(dealt(18, 20)).toBe(20)
    expect(dealt(23, 30)).toBe(20)
    // the comparison of the sentence stays at the start of combat
    expect(dealt(18, 30, faster)).toBe(30)
  })

  it('reads the comparison of a case and its difference at the same moment', () => {
    const passivea = reader('g sturdier in combat', 'unit', 'foe', {
      if: undefined,
      effects: [{ type: 'damage', value: 'X' }],
      variables: {
        X: {
          cases: [
            {
              if: {
                type: 'stat_compare',
                who: 'unit',
                stat: 'spd',
                op: '>',
                other: 'foe',
                other_stat: 'spd',
              },
              value: difference,
            },
            { value: { expr: '0', formula: 0 } },
          ],
        },
      },
    })
    expect(damage(passivea, 18)).toBe(20)
    expect(damage(passivea, 23)).toBe(23)
    expect(damage(passivea, 18, faster)).toBe(23)
  })

  it('keeps the comparison at the start of combat when its difference is read there', () => {
    const value = {
      expr: '',
      formula: { difference: 'compared', at: 'start_of_combat' },
    }
    const spd = {
      type: 'stat_compare',
      who: 'unit',
      stat: 'spd',
      op: '>',
      other: 'foe',
      other_stat: 'spd',
    }
    const zero = { expr: '0', formula: 0 }
    const passives = [
      reader('g inline at start', 'unit', 'foe', {
        effects: [{ type: 'damage', value }],
      }),
      reader('g case at start', 'unit', 'foe', {
        if: undefined,
        effects: [{ type: 'damage', value: 'X' }],
        variables: { X: { cases: [{ if: spd, value }, { value: zero }] } },
      }),
    ]
    for (const passive of passives) {
      expect(damage(passive, 18, faster)).toBe(20)
      expect(damage(passive, 23, faster)).toBe(23)
    }
  })

  it('does not take the text of a value for a reference to a variable', () => {
    const passive = reader('g text', 'unit', 'foe', {
      effects: [{ type: 'damage', value: { expr: 'X', formula: 5 } }],
      variables: { X: { cases: [{ value: difference }] } },
    })
    expect(damage(passive, 23)).toBe(25)
    expect(damage(passive, 18, faster)).toBe(20)
  })
})

// Vital Astra against Deadeye: "max 30%" in the same sentence does not hide the other note
it('lets a foe neutralize the limited reduction of a Special which counts as a non-Special one', () => {
  const taken = (id: string, notes: object[]) => {
    const special = skill(id, { category: 'special', cd: 3 }, [
      {
        timing: 'start_of_combat',
        if: {
          type: 'stat_compare',
          who: 'unit',
          stat: 'spd',
          op: '>',
          other: 'foe',
          other_stat: 'spd',
        },
        effects: [
          {
            type: 'damage_reduction',
            percent: {
              expr: 'difference between stats × 3',
              formula: { product: [{ difference: 'compared' }, 3] },
              max: 30,
            },
            strikes: 'all',
          },
        ],
        notes: [{ type: 'text', text: 'max 30' }, ...notes],
      },
    ])
    const passiveb = combat('g deadeye', {
      effects: [
        { type: 'neutralize', what: 'foe_non_special_damage_reduction' },
      ],
    })
    return duel(
      { skills: { weapon: sword, passiveb }, stats },
      { skills: { weapon: sword, special }, stats: { ...stats, spd: 40 } },
    ).forecast.sequence[0]!.damage
  }
  expect(taken('g special reduction', [])).toBe(14)
  expect(taken('g other reduction', [{ type: 'non_special' }])).toBe(20)
})

it('keeps the unknown notes of a condition under the one about area-of-effect Specials', () => {
  const ignored = (id: string, notes: string[]) =>
    duel(
      {
        skills: {
          weapon: sword,
          passiveb: combat(id, {
            if: {
              all: [
                { type: 'can_trigger_special', who: 'unit', notes },
                { type: 'initiates', who: 'unit' },
              ],
              notes: excluded,
            },
            effects: [{ type: 'damage', value: 5 }],
          }),
        },
        stats,
      },
      { skills: { weapon: sword }, stats },
    ).forecast.ignored.length
  expect(ignored('g known', [])).toBe(0)
  expect(ignored('g unknown', ['only on a Tuesday'])).toBe(1)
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
