/** What the base kits of book 7 brought: effects after a Special, penalties on the highest stats, copied bonuses. */
import { describe, expect, it } from 'vitest'
import type { UnitSetup } from '../src/index.js'
import { duel, engineWith, sequence, skill, type Side } from './fixtures.js'

const sword = skill('b7 sword', { category: 'weapon', might: 10, range: 1 })
// 20 damage per strike, no follow-up
const stats = { hp: 60, atk: 40, spd: 30, def: 20, res: 20 }
let count = 0
const register = (body: object[], raw: object = {}) =>
  skill(`b7 ${count++}`, { category: 'passiveb', ...raw }, body)
const combat = (...effects: object[]) =>
  register([{ scope: 'combat', effects }])
const atStart = (...effects: object[]) =>
  register([{ timing: 'start_of_turn', effects }])
const glow = (
  cd: number,
  effects: object[] = [{ type: 'damage', value: 10 }],
) =>
  register([{ timing: 'special_triggers', effects }], {
    category: 'special',
    cd,
  })
const fight = (a: Side, d: Side) =>
  duel(
    {
      ...a,
      stats: { ...stats, ...a.stats },
      skills: { weapon: sword, ...a.skills },
    },
    {
      ...d,
      stats: { ...stats, ...d.stats },
      skills: { weapon: sword, ...d.skills },
    },
  ).forecast
const hits = (a: Side, d: Side) => sequence(fight(a, d))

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
function start(player: UnitSetup[], enemy: UnitSetup[]) {
  const { engine } = engineWith()
  const { state } = engine.createBattle({ player, enemy })
  return (id: string) => state.units.find((u) => u.id === id)!
}
const far = unit('x', 5, 7)

describe('after a Special', () => {
  it('protects from the next attack, and strengthens the next one of unit', () => {
    const passiveb = combat(
      {
        type: 'damage_reduction',
        percent: 75,
        from: "foe's next attack",
        strikes: 'next',
        after: 'own_special',
      },
      { type: 'next_attack_damage', value: 6, after: 'own_special' },
    )
    const a = { stats: { spd: 40 }, skills: { special: glow(3), passiveb } }
    expect(hits({ ...a, cooldown: 0 }, {})).toBe('a30* d5 a26')
    expect(hits({ ...a, cooldown: 3 }, {})).toBe('a20 d20 a20')
  })

  it('counts whether it is the first one of the combat', () => {
    const percent = (n: number, negated: boolean) => ({
      if: { type: 'first_special', who: 'unit', ...(negated && { negated }) },
      value: { expr: `${n}`, formula: n },
    })
    const special = register(
      [
        {
          timing: 'special_triggers',
          effects: [
            {
              type: 'damage',
              value: {
                expr: "X% of unit's Def",
                formula: {
                  percent: { variable: 'X' },
                  term: { stat: 'def', of: 'unit' },
                },
              },
            },
          ],
          variables: { X: { cases: [percent(25, false), percent(45, true)] } },
        },
      ],
      { category: 'special', cd: 1 },
    )
    const a = { stats: { spd: 40 }, skills: { special }, cooldown: 0 }
    expect(hits(a, {})).toBe('a25* d20 a29*')
  })
})

describe('conditions', () => {
  const plus = (condition: object) =>
    register([{ if: condition, effects: [{ type: 'damage', value: 5 }] }])

  it('read the name of the Special', () => {
    const special = register([], { name: 'Ignis', category: 'special', cd: 4 })
    const named = (...names: string[]) =>
      plus({ type: 'special_named', who: 'unit', names })
    const run = (passiveb: string) =>
      hits({ skills: { special, passiveb } }, {})
    expect(run(named('Bonfire', 'Ignis'))).toBe('a25 d20')
    expect(run(named('Bonfire'))).toBe('a20 d20')
  })

  it('read the penalties which nothing neutralizes', () => {
    const passiveb = plus({
      type: 'penalties_neutralized',
      who: 'foe',
      stats: ['def'],
      negated: true,
    })
    const shield = combat({
      type: 'neutralize',
      what: 'penalties',
      who: 'unit',
      stats: ['atk', 'spd', 'def', 'res'],
    })
    const a = { skills: { passiveb } }
    expect(hits(a, {})).toBe('a25 d20')
    expect(hits(a, { skills: { passiveb: shield } })).toBe('a20 d20')
  })

  it('"and also, if unit\'s Spd > foe\'s Spd" reads the stats in combat', () => {
    const faster = {
      type: 'stat_compare',
      who: 'unit',
      stat: 'spd',
      op: '>',
      other: 'foe',
      other_stat: 'spd',
    }
    const spd = (value: number) => ({
      type: 'grant',
      items: [{ type: 'stat_change', stats: ['spd'], value }],
      target: { who: 'unit' },
    })
    const deal = (...effects: object[]) =>
      register([
        {
          timing: 'start_of_combat',
          if: { type: 'hp_percent', who: 'unit', op: '≥', value: 25 },
          scope: 'combat',
          effects: [spd(3)],
          also: [{ if: faster, effects }],
        },
      ])
    const run = (passiveb: string) => fight({ skills: { passiveb } }, {})
    expect(sequence(run(deal({ type: 'damage', value: 5 })))).toBe('a25 d20')
    // the changes of stats read those from before
    expect(run(deal(spd(1))).attacker.combatStats.spd).toBe(33)
  })
})

describe('amounts', () => {
  const atk = (value: object, build?: Side['build'], foe: Side = {}) =>
    fight(
      {
        skills: {
          passiveb: combat({
            type: 'grant',
            items: [{ type: 'stat_change', stats: ['atk'], value: 'X' }],
            target: { who: 'unit' },
            variables: { X: { cases: [{ value }] } },
          }),
        },
        ...(build && { build }),
      },
      foe,
    ).attacker.combatStats.atk

  it('read the level of the unit', () => {
    const value = {
      expr: "25% of unit's level",
      formula: { percent: 25, term: { level: 'unit' } },
    }
    const base = { rarity: 5 as const, merges: 0 }
    expect(atk(value, { ...base, level: 40 })).toBe(50)
    expect(atk(value, { ...base, level: 1 })).toBe(40)
  })

  it('count the stats at most 5 below those of the foe', () => {
    const value = {
      expr: "number of unit's stats ≤ foe's stats+5 × 2",
      formula: {
        product: [
          { stats_reached: ['hp', 'atk', 'spd', 'def', 'res'], plus: 5 },
          2,
        ],
      },
    }
    expect(atk(value)).toBe(50)
    expect(
      atk(value, undefined, { stats: { hp: 54, spd: 25, def: 24, res: 14 } }),
    ).toBe(46)
  })
})

describe('at the start of turn', () => {
  it('lowers the two highest stats of each ally, Atk counting for 15 less', () => {
    const passiveb = atStart({
      type: 'inflict_highest',
      value: -6,
      count: 2,
      atk_handicap: 15,
      target: { who: 'allies', within: 2 },
    })
    const get = start(
      [
        unit('a', 0, 0, { skills: { passiveb } }),
        // 50 - 15 = 35
        unit('b', 1, 0, { stats: { ...stats, atk: 50, def: 36, res: 34 } }),
        unit('c', 0, 1, { stats: { ...stats, spd: 40, res: 38 } }),
      ],
      [far],
    )
    expect(get('b').penalties).toEqual({ atk: 6, spd: 0, def: 6, res: 0 })
    expect(get('c').penalties).toEqual({ atk: 0, spd: 6, def: 0, res: 6 })
    expect(get('a').penalties.atk).toBe(0)
  })

  it('shares the bonuses of unit, except the movement', () => {
    const passiveb = register([
      {
        timing: 'start_of_turn',
        effects: [
          {
            type: 'grant',
            items: [
              { type: 'bonus', stats: ['atk'], value: 6 },
              { type: 'status', status: 'Hexblade' },
              { type: 'status', status: 'Pathfinder' },
            ],
            target: { who: 'unit' },
          },
        ],
      },
      {
        timing: 'after_start_of_turn',
        effects: [
          {
            type: 'copy_bonuses',
            from: 'unit',
            with_stats: true,
            without: ['Mobility increased', 'Pathfinder'],
            target: { who: 'allies', within: 2 },
          },
        ],
      },
    ])
    const get = start(
      [
        unit('a', 0, 0, { skills: { passiveb } }),
        unit('b', 1, 0),
        unit('c', 5, 0),
      ],
      [far],
    )
    expect(['b', 'c'].map((id) => get(id).bonuses.atk)).toEqual([6, 0])
    expect(['b', 'c'].map((id) => get(id).positiveStatuses)).toEqual([
      ['Hexblade'],
      [],
    ])
  })

  it('heals the ally with the most damage', () => {
    const passiveb = atStart({
      type: 'heal',
      value: 5,
      target: { who: 'allies', map: true, most_damaged: true },
    })
    const get = start(
      [
        unit('a', 0, 0, { hp: 10, skills: { passiveb } }),
        unit('b', 1, 0, { hp: 50 }),
        unit('c', 5, 0, { hp: 40 }),
      ],
      [far],
    )
    expect(['a', 'b', 'c'].map((id) => get(id).hp)).toEqual([10, 50, 45])
  })

  it('delays the Specials about to trigger with an attack', () => {
    const passiveb = atStart({
      type: 'cooldown_count',
      value: 1,
      target: {
        who: 'foes',
        rows: 3,
        columns: 3,
        attack_special: true,
        cooldown_up_to: 1,
      },
    })
    const foe = (id: string, x: number, special: string, cooldown: number) =>
      unit(id, x, 5, { skills: { special }, cooldown })
    const attack = glow(3)
    const defense = glow(3, [
      {
        type: 'damage_reduction',
        percent: 40,
        from: "foe's attacks",
        strikes: 'all',
      },
    ])
    const get = start(
      [unit('a', 1, 0, { skills: { passiveb } })],
      [
        foe('x', 0, attack, 1),
        foe('y', 1, attack, 2),
        foe('z', 2, defense, 1),
        foe('w', 5, attack, 1),
      ],
    )
    expect(['x', 'y', 'z', 'w'].map((id) => get(id).cooldown)).toEqual([
      2, 2, 1, 1,
    ])
  })
})
