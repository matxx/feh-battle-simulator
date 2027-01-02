/** What the base kits of book 8 brought: other areas, Specials which last, statuses taken from foes. */
import { describe, expect, it } from 'vitest'
import type { Action, UnitSetup } from '../src/index.js'
import { duel, engineWith, sequence, skill, type Side } from './fixtures.js'

const sword = skill('b8 sword', { category: 'weapon', might: 10, range: 1 })
const bow = skill('b8 bow', { category: 'weapon', might: 10, range: 2 })
// 20 damage per strike, no follow-up
const stats = { hp: 60, atk: 40, spd: 30, def: 20, res: 20 }
let count = 0
const register = (body: object[], raw: object = {}) =>
  skill(`b8 ${count++}`, { category: 'passiveb', ...raw }, body)
const combat = (...effects: object[]) =>
  register([{ scope: 'combat', effects }])
const atStart = (...effects: object[]) =>
  register([{ timing: 'start_of_turn', effects }])
const glow = (cd: number, ...more: object[]) =>
  register(
    [
      {
        timing: 'special_triggers',
        effects: [{ type: 'damage', value: 10 }],
      },
      ...more,
    ],
    { category: 'special', cd },
  )
const percent = (n: number) => ({ type: 'pierce_damage_reduction', percent: n })
const half = combat({
  type: 'damage_reduction',
  percent: 50,
  from: "foe's attacks",
  strikes: 'all',
})
const fight = (a: Side, d: Side, gap = 1) =>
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
    gap,
  ).forecast
const hits = (a: Side, d: Side, gap = 1) => sequence(fight(a, d, gap))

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
function play(player: UnitSetup[], enemy: UnitSetup[], ...actions: Action[]) {
  const { engine } = engineWith()
  let { state } = engine.createBattle({ player, enemy })
  for (const action of actions) state = engine.apply(state, action).state
  return (id: string) => state.units.find((u) => u.id === id)!
}
const attack = (id: string, target: string): Action => ({
  type: 'attack',
  unit: id,
  target,
})
const end: Action = { type: 'end_phase' }

describe('which units an effect hits', () => {
  const panic = (target: object, more: object = {}) =>
    register([
      {
        timing: 'start_of_turn',
        ...more,
        effects: [
          {
            type: 'inflict',
            items: [{ type: 'status', status: 'Panic' }],
            target,
          },
        ],
      },
    ])
  const panicked = (passiveb: string, ...enemy: UnitSetup[]) => {
    const get = play([unit('a', 0, 0, { skills: { passiveb } })], enemy)
    return enemy
      .map((u) => u.id!)
      .filter((id) => get(id).negativeStatuses.includes('Panic'))
  }

  it('foes weaker than the unit and next to another foe', () => {
    const passiveb = panic(
      { who: 'foe' },
      { if: { type: 'foe_stat_adjacent_foe', stat: 'res', op: '<', plus: 0 } },
    )
    expect(
      panicked(
        passiveb,
        unit('weak', 0, 5, { stats: { ...stats, res: 19 } }),
        unit('equal', 1, 5),
        unit('alone', 5, 5, { stats: { ...stats, res: 5 } }),
      ),
    ).toEqual(['weak'])
  })

  it('the lowest Def of each Range', () => {
    const passiveb = panic({
      who: 'nearest_foes',
      splash: 2,
      lowest: ['def'],
      by_range: true,
    })
    const ranged = { skills: { weapon: bow } }
    expect(
      panicked(
        passiveb,
        unit('x', 0, 4, { stats: { ...stats, def: 15 } }),
        unit('y', 1, 4),
        unit('z', 0, 5, ranged),
        unit('far', 5, 7, { stats: { ...stats, def: 1 } }),
      ),
    ).toEqual(['x', 'z'])
  })

  it('foes with a Savior skill', () => {
    const save = register(
      [
        {
          if: { type: 'foe_attacks_ally', within: 2, range: 1 },
          effects: [{ type: 'keyword', keyword: 'Savior' }],
        },
      ],
      { category: 'passivec' },
    )
    const target = { who: 'nearest_foes', within: 5, splash: 2 }
    const passiveb = panic({ ...target, savior_skill: true })
    const savior = { skills: { passivec: save } }
    expect(
      panicked(passiveb, unit('x', 0, 4), unit('y', 0, 5, savior)),
    ).toEqual(['y'])
  })

  it('foes with less HP than the maximum of the unit', () => {
    const passiveb = panic({
      who: 'foes',
      cardinal: true,
      filter: { stat: 'hp', op: '<', than: 'max_hp' },
    })
    const get = play(
      [unit('a', 0, 0, { hp: 10, skills: { passiveb } })],
      [unit('x', 0, 4, { hp: 59 }), unit('y', 4, 0)],
    )
    expect(['x', 'y'].map((id) => get(id).negativeStatuses.length)).toEqual([
      1, 0,
    ])
  })
})

describe('the statuses of the others', () => {
  const grant = (...names: string[]) =>
    register(
      [
        {
          timing: 'start_of_turn',
          effects: [
            {
              type: 'grant',
              items: names.map((status) => ({ type: 'status', status })),
              target: { who: 'unit' },
            },
          ],
        },
      ],
      { category: 'passivea' },
    )
  // the statuses which the foes gave themselves in their phase
  const thief = atStart(
    {
      type: 'copy_bonuses',
      from: 'foe_with_most',
      target: { who: 'allies', include: 'unit', within: 2 },
    },
    {
      type: 'neutralize',
      what: 'bonus_effects',
      statuses_only: true,
      target: { who: 'foes', map: true, most_bonus_effects: true },
    },
  )

  it('go from the foe with the most of them to the allies', () => {
    const get = play(
      [
        unit('a', 0, 0, { skills: { passiveb: thief } }),
        unit('b', 1, 0),
        unit('c', 5, 0),
      ],
      [
        unit('x', 0, 7, { skills: { passivea: grant('One', 'Two') } }),
        unit('y', 5, 7, { skills: { passivea: grant('Three') } }),
      ],
      end,
      end,
    )
    expect(
      ['a', 'b', 'c', 'x', 'y'].map((id) => get(id).positiveStatuses),
    ).toEqual([['One', 'Two'], ['One', 'Two'], [], [], ['Three']])
  })

  it('penalties go to the foes', () => {
    const passiveb = atStart(
      {
        type: 'copy_penalties',
        from: 'unit',
        target: { who: 'nearest_foes', splash: 2 },
      },
      { type: 'neutralize', what: 'penalty_effects', who: 'unit' },
    )
    const curse = register(
      [
        {
          timing: 'start_of_turn',
          effects: [
            {
              type: 'inflict',
              items: [
                { type: 'penalty', stats: ['atk'], value: -6 },
                { type: 'status', status: 'Guard' },
              ],
              target: { who: 'foes', within: 9 },
            },
          ],
        },
      ],
      { category: 'passivea' },
    )
    const get = play(
      [unit('a', 0, 0, { skills: { passiveb } })],
      [unit('x', 0, 5, { skills: { passivea: curse } })],
      end,
      end,
    )
    expect([get('a').penalties.atk, get('x').penalties.atk]).toEqual([0, 6])
    expect(get('x').negativeStatuses).toEqual(['Guard'])
  })
})

describe('Specials', () => {
  it('lower the cooldown after the first one of the combat', () => {
    const special = glow(3)
    const again = combat({
      type: 'cooldown_count',
      value: -2,
      target: { who: 'unit' },
      after: 'first_special',
    })
    const a = { cooldown: 0, stats: { spd: 40 } }
    const run = (passiveb?: string) =>
      fight({ ...a, skills: { special, ...(passiveb && { passiveb }) } }, {})
        .attacker.cooldownAfter
    // back to 3, then the attack of the foe and the follow-up
    expect(run()).toBe(1)
    // 1, then 0: it triggers again, without the effect
    expect(run(again)).toBe(3)
  })

  it('give back what they reduced, with a minimum', () => {
    const special = register(
      [
        {
          timing: 'special_triggers',
          if: { type: 'distance', who: 'foe', spaces: 1 },
          effects: [
            {
              type: 'damage_reduction',
              percent: 40,
              from: "foe's attacks",
              strikes: 'all',
            },
          ],
        },
        {
          effects: [
            {
              type: 'next_attack_damage',
              value: {
                expr: 'greater of the damage reduced or 40% of Res',
                formula: {
                  greatest: [
                    { damage_reduced: 'special' },
                    { percent: 40, term: { stat: 'res', of: 'unit' } },
                  ],
                },
              },
              ignores_reduction: true,
            },
          ],
        },
      ],
      { category: 'special', cd: 1 },
    )
    const d = { skills: { special }, cooldown: 0 }
    // 40% of 20 is 8, both reduced and as a minimum
    expect(hits({}, d)).toBe('a12 d28')
    expect(hits({ stats: { atk: 60 } }, d)).toBe('a24 d36')
    expect(hits({ skills: { passiveb: half } }, d)).toMatch(/ d28$/)
  })

  it('reduce more with a better cooldown', () => {
    const special = register(
      [
        {
          if: {
            type: 'stat_compare',
            who: 'unit',
            stat: 'res',
            op: '>',
            other: 'foe',
            other_stat: 'res',
          },
          effects: [
            {
              type: 'dodge',
              multiplier: {
                expr: '4 - cooldown',
                formula: { sum: [4, { product: [{ cooldown: 'unit' }, -1] }] },
              },
            },
          ],
        },
      ],
      { category: 'special', cd: 3 },
    )
    const d = (cooldown: number) => ({
      skills: { special },
      cooldown,
      stats: { res: 30 },
    })
    expect(hits({}, d(3))).toMatch(/^a18 /)
    expect(hits({}, d(1))).toMatch(/^a14 /)
    // it is the reduction of a Special
    const ignore = combat({
      type: 'neutralize',
      what: 'foe_non_special_damage_reduction',
    })
    expect(hits({ skills: { passiveb: ignore } }, d(1))).toMatch(/^a14 /)
  })

  it('pierce the reductions of the foe when they trigger', () => {
    const passivec = register(
      [
        {
          if: { type: 'special_triggers', who: 'unit' },
          scope: 'combat',
          effects: [percent(100)],
        },
      ],
      { category: 'passivec' },
    )
    const a = { skills: { special: glow(2), passivec } }
    const d = { skills: { passiveb: half } }
    expect(hits({ ...a, cooldown: 0 }, d)).toMatch(/^a30\* /)
    expect(hits({ ...a, cooldown: 2 }, d)).toMatch(/^a10 /)
  })

  it('heal the team after combat, even when the unit is defeated', () => {
    const special = glow(
      2,
      {
        scope: 'after_combat',
        effects: [
          { type: 'heal', value: 10, target: { who: 'unit_and_allies' } },
        ],
      },
      {
        notes: [{ type: 'even_if_defeated' }],
      },
    )
    const run = (cooldown: number, hp: number) =>
      play(
        [
          unit('a', 0, 0, { hp, cooldown, skills: { special } }),
          unit('b', 5, 0, { hp: 30 }),
        ],
        [unit('x', 0, 1)],
        attack('a', 'x'),
      )
    expect(run(0, 5)('a').hp).toBe(0)
    expect(run(0, 5)('b').hp).toBe(40)
    expect(run(2, 40)('b').hp).toBe(30)
  })

  it('heal the team even when the unit is defeated, told in an "also" clause', () => {
    const special = glow(2, {
      scope: 'after_combat',
      effects: [{ type: 'heal', value: 10, target: { who: 'unit' } }],
      also: [
        {
          scope: 'after_combat',
          effects: [
            {
              type: 'heal',
              value: 10,
              target: { who: 'unit_and_allies' },
              notes: [{ type: 'even_if_defeated' }],
            },
          ],
        },
      ],
    })
    const after = play(
      [
        unit('a', 0, 0, { hp: 5, cooldown: 0, skills: { special } }),
        unit('b', 5, 0, { hp: 30 }),
      ],
      [unit('x', 0, 1)],
      attack('a', 'x'),
    )
    expect(after('a').hp).toBe(0)
    expect(after('b').hp).toBe(40)
  })

  // https://feheroes.fandom.com/wiki/Template:Wrath
  it('Wrath reads the HP when the Special triggers', () => {
    const wrath = register([
      {
        if: { type: 'hp_percent', who: 'unit', op: '≤', value: 75 },
        effects: [{ type: 'special_damage', value: 10 }],
      },
    ])
    const a = {
      skills: { special: glow(1), passiveb: wrath },
      stats: { spd: 40 },
      cooldown: 1,
    }
    // 60 HP, then 40 for the follow-up
    expect(hits(a, {})).toBe('a20 d20 a40*')
    expect(hits({ ...a, cooldown: 0 }, {})).toMatch(/^a30\* /)
  })
})

describe('HP at the start of combat', () => {
  it('counts for what comes after combat', () => {
    const passiveb = register([
      {
        timing: 'start_of_combat',
        if: { type: 'hp_percent', who: 'unit', op: '≥', value: 50 },
        scope: 'after_combat',
        effects: [{ type: 'heal', value: 7, target: { who: 'unit' } }],
      },
    ])
    const left = (hp: number) =>
      play(
        [unit('a', 0, 0, { hp, skills: { passiveb } })],
        [unit('x', 0, 1)],
        attack('a', 'x'),
      )('a').hp
    expect([left(35), left(29)]).toEqual([22, 9])
  })
})

it('counts the combats of the phase', () => {
  const passiveb = register([
    {
      for: { who: 'foes', rows: 3, columns: 3 },
      scope: 'combat',
      effects: [
        {
          type: 'inflict',
          items: [
            {
              type: 'stat_change',
              stats: ['def'],
              value: {
                expr: 'combats × 4, + 4',
                max: 12,
                formula: { sum: [{ product: [{ combats: 'phase' }, 4] }, 4] },
              },
            },
          ],
          target: { who: 'foe' },
        },
      ],
    },
  ])
  const get = play(
    [unit('a', 0, 0, { skills: { passiveb } }), unit('b', 1, 1)],
    [unit('x', 0, 1, { stats: { ...stats, hp: 90, spd: 34 } })],
    attack('a', 'x'),
    attack('b', 'x'),
  )
  // 24, then 28
  expect(get('x').hp).toBe(90 - 24 - 28)
})

it('reads the HP of the owner of the skill, who pays for it', () => {
  const owner = {
    formula: { stat: 'hp', of: 'owner', at: 'start_of_combat' },
    expr: "owner's HP",
  }
  const passivec = register(
    [
      {
        for: { who: 'allies', within: 2 },
        scope: 'combat',
        effects: [
          {
            type: 'damage_reduction',
            percent: 'X',
            from: "foe's attacks",
            strikes: 'all',
          },
        ],
        variables: { X: { cases: [{ value: owner }], max: 60 } },
      },
      {
        for: { who: 'allies', within: 2 },
        if: { type: 'attacked', who: 'foe' },
        scope: 'after_combat',
        effects: [{ type: 'fixed_damage', value: 1, target: { who: 'owner' } }],
      },
    ],
    { category: 'passivec' },
  )
  const get = play(
    [unit('a', 0, 0), unit('b', 1, 0, { hp: 50, skills: { passivec } })],
    [unit('x', 0, 1)],
    attack('a', 'x'),
  )
  expect([get('a').hp, get('b').hp]).toEqual([50, 49])
})

describe('Canto Control', () => {
  const curb = register([
    {
      effects: [
        {
          type: 'inflict',
          items: [{ type: 'status', status: 'Canto Control' }],
          target: { who: 'foes', canto_within: 4 },
        },
      ],
    },
  ])
  const canto = register([
    { effects: [{ type: 'keyword', keyword: 'Canto (2)' }] },
  ])
  const run = (y: number, weapon = sword) => {
    const { engine } = engineWith()
    const { state } = engine.createBattle({
      player: [unit('a', 0, 0, { skills: { weapon, passiveb: canto } })],
      enemy: [
        unit('x', 0, weapon === bow ? 2 : 1),
        unit('y', 5, y, { skills: { passiveb: curb } }),
      ],
    })
    return engine.apply(state, attack('a', 'x')).state
  }

  it('comes from the foes around, when Canto triggers', () => {
    // 6 spaces away
    expect(run(1).canto!.to).toHaveLength(4)
    const { engine } = engineWith()
    const { state } = engine.createBattle({
      player: [unit('a', 0, 0, { skills: { passiveb: canto } })],
      enemy: [unit('x', 0, 1, { skills: { passiveb: curb } })],
    })
    const after = engine.apply(state, attack('a', 'x')).state
    expect(after.canto!.to).toHaveLength(2)
    expect(after.units[0]!.negativeStatuses).toEqual(['Canto Control'])
    // and ends with it
    const over = engine.apply(after, {
      type: 'move',
      unit: 'a',
      to: { x: 0, y: 0 },
    }).state
    expect(over.units[0]!.negativeStatuses).toEqual([])
  })
})

describe('protected actions', () => {
  const name = 'After start-of-turn skills trigger, action ends immediately'
  const sleep = register([
    {
      timing: 'start_of_turn',
      effects: [
        {
          type: 'inflict',
          items: [
            {
              type: 'effect',
              effect: name,
              body: [
                {
                  timing: 'after_start_of_turn',
                  effects: [{ type: 'end_action', who: 'unit' }],
                },
              ],
            },
          ],
          target: { who: 'foes', within: 9 },
        },
      ],
    },
  ])
  const protect = register(
    [
      {
        effects: [
          {
            type: 'protect_action',
            target: { who: 'allies', include: 'unit', within: 3 },
          },
        ],
      },
    ],
    { category: 'passivec' },
  )

  it('are not ended by the skills of the foes', () => {
    const get = play(
      [unit('a', 0, 0, { skills: { passiveb: sleep } })],
      [
        unit('x', 0, 5, { skills: { passivec: protect } }),
        unit('y', 1, 5),
        unit('z', 4, 4),
      ],
    )
    expect(
      ['x', 'y', 'z'].map((id) => get(id).negativeStatuses.includes(name)),
    ).toEqual([false, false, true])
  })
})

describe('effects about both units', () => {
  it('no follow-up is prevented', () => {
    const block = combat({ type: 'prevent_follow_up', who: 'foe' })
    const free = register(
      [
        {
          scope: 'combat',
          effects: [{ type: 'neutralize', what: 'follow_up_preventions' }],
        },
      ],
      { category: 'passivec' },
    )
    const a = { stats: { spd: 40 } }
    const d = { skills: { passiveb: block } }
    expect(hits(a, d)).toBe('a20 d20')
    expect(hits({ ...a, skills: { passivec: free } }, d)).toBe('a20 d20 a20')
    expect(hits(a, { skills: { ...d.skills, passivec: free } })).toBe(
      'a20 d20 a20',
    )
  })

  it('a staff deals half damage again', () => {
    const staff = skill('b8 staff', {
      category: 'weapon',
      might: 10,
      range: 2,
    })
    const full = register([{ rule: 'staff_full_damage' }])
    const a = { hero: 'healer', skills: { weapon: staff, passiveb: full } }
    const boost = combat({ type: 'disable_staff_full_damage' })
    expect(hits(a, {}, 2)).toBe('a20')
    expect(hits(a, { skills: { passiveb: boost } }, 2)).toBe('a10')
  })
})
