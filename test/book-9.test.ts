/** What the base kits of book 9 brought: missing HP, defensive Specials, copied statuses, other areas. */
import { describe, expect, it } from 'vitest'
import type { Action, UnitSetup } from '../src/index.js'
import { duel, engineWith, sequence, skill, type Side } from './fixtures.js'

const sword = skill('b9 sword', { category: 'weapon', might: 10, range: 1 })
const bow = skill('b9 bow', { category: 'weapon', might: 10, range: 2 })
// 20 damage per strike, no follow-up
const stats = { hp: 60, atk: 40, spd: 30, def: 20, res: 20 }
let count = 0
const register = (body: object[], raw: object = {}) =>
  skill(`b9 ${count++}`, { category: 'passiveb', ...raw }, body)
const combat = (...effects: object[]) =>
  register([{ scope: 'combat', effects }])
const shield = (cd: number) =>
  register(
    [
      {
        if: { type: 'distance', who: 'foe', spaces: 1 },
        effects: [
          {
            type: 'damage_reduction',
            percent: 50,
            from: "foe's attack",
            strikes: 'all',
          },
        ],
      },
    ],
    { category: 'special', cd },
  )
const glow = register(
  [
    {
      timing: 'special_triggers',
      effects: [{ type: 'damage', value: 10 }],
    },
  ],
  { category: 'special', cd: 2 },
)
const taken = (who: string) => ({
  formula: { damage_taken: who },
  expr: 'damage dealt',
})
const hits = (a: Side, d: Side) =>
  sequence(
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
    ).forecast,
  )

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
/** Plays the actions, and gives the units by id. */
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

it('counts the damage dealt to a unit as what is missing from its HP', () => {
  const passiveb = combat({ type: 'damage', value: taken('unit') })
  expect(hits({ skills: { passiveb } }, {})).toMatch(/^a20 /)
  // hurt before the combat
  expect(hits({ skills: { passiveb }, hp: 47 }, {})).toMatch(/^a33 /)
})

describe('defensive Specials', () => {
  const twelve = { expr: '12', formula: { sum: [6, 6] } }
  const next = (more = {}) =>
    combat({ type: 'next_attack_damage', value: twelve, ...more })

  it('help the next attack of the unit', () => {
    const special = shield(1)
    const d = { skills: { special, passiveb: next() }, cooldown: 0 }
    expect(hits({}, d)).toBe('a10 d32')
    // it did not trigger
    expect(hits({}, { ...d, cooldown: 1 })).toBe('a20 d20')
  })

  it('make it ignore the reductions of the foe', () => {
    const passiveb = combat({
      type: 'damage_reduction',
      percent: 50,
      from: "foe's attacks",
      strikes: 'all',
    })
    const d = (ignoring: boolean) => ({
      skills: {
        special: shield(1),
        passiveb: next(ignoring ? { ignores_reduction: true } : {}),
      },
      cooldown: 0,
    })
    expect(hits({ skills: { passiveb } }, d(false))).toBe('a10 d16')
    expect(hits({ skills: { passiveb } }, d(true))).toBe('a10 d32')
  })

  it('trigger twice, or reduce a little more', () => {
    const d = (effect: object) => ({
      skills: { special: shield(1), passiveb: combat(effect) },
      cooldown: 0,
    })
    expect(hits({}, d({ type: 'special_twice', value: 2 }))).toMatch(/^a3 /)
    expect(hits({}, d({ type: 'special_block', value: 2 }))).toMatch(/^a8 /)
  })

  it('are prevented by the Special of the foe', () => {
    const prevent = register([
      {
        timing: 'special_triggers',
        effects: [{ type: 'prevent_special_on_hit' }],
      },
    ])
    const d = { skills: { special: shield(1) }, cooldown: 0 }
    const a = (cooldown: number) => ({
      skills: { special: glow, passiveb: prevent },
      cooldown,
    })
    expect(hits(a(0), d)).toMatch(/^a30\* /)
    expect(hits(a(2), d)).toMatch(/^a10 /)
  })
})

it('does not add up the damage before combat which does not stack', () => {
  const hurt = (value: number, alone: boolean, category: string) =>
    register(
      [
        {
          scope: 'combat',
          effects: [
            { type: 'precombat_damage', value, target: { who: 'foe' } },
          ],
          ...(alone && {
            notes: [
              {
                type: 'text',
                text: 'only highest value applied; does not stack with other "deals X damage as combat begins" effects',
              },
            ],
          }),
        },
      ],
      { category },
    )
  const lost = (alone: boolean) => {
    const passiveb = hurt(7, alone, 'passiveb')
    const passivea = hurt(5, false, 'passivea')
    const skills = { weapon: sword, passiveb, passivea }
    const { defender } = duel({ stats, skills }, { stats }).forecast
    return stats.hp - 20 - defender.hpAfter
  }
  expect(lost(false)).toBe(12)
  expect(lost(true)).toBe(7)
})

it('reduces only the second strike of the first attack', () => {
  const passiveb = combat({
    type: 'damage_reduction',
    value: 8,
    from: "the second strike of foe's first attack",
    strikes: 'second_of_first',
  })
  const twice = combat({ type: 'attacks_twice', who: 'unit' })
  expect(
    hits(
      { skills: { passiveb: twice }, stats: { ...stats, spd: 40 } },
      { skills: { passiveb } },
    ),
  ).toBe('a20 a12 d20 a20 a20')
})

describe('on the map', () => {
  it('turns the bonuses of the foe into penalties after combat', () => {
    const boost = register([
      {
        timing: 'start_of_turn',
        scope: 'turn',
        effects: [
          {
            type: 'grant',
            items: [{ type: 'bonus', stats: ['atk'], value: 6 }],
            target: { who: 'unit' },
          },
        ],
      },
    ])
    const reverse = register([
      {
        timing: 'after_combat',
        if: { type: 'attacked', who: 'unit' },
        scope: 'next_action',
        effects: [{ type: 'bonuses_to_penalties', target: { who: 'foe' } }],
      },
    ])
    const get = play(
      [unit('a', 2, 2, { skills: { passiveb: boost } })],
      [unit('d', 2, 3, { skills: { passiveb: reverse } })],
      attack('a', 'd'),
    )
    expect(get('a')).toMatchObject({
      bonuses: { atk: 0 },
      penalties: { atk: 6 },
    })
  })

  it('counts how many times the unit acted this turn', () => {
    const passiveb = (value: number) =>
      register([
        {
          timing: 'after_action',
          if: { type: 'times_acted', op: '≤', value },
          effects: [{ type: 'heal', value: 7, target: { who: 'unit' } }],
        },
      ])
    const hp = (value: number) =>
      play(
        [unit('a', 2, 2, { hp: 20, skills: { passiveb: passiveb(value) } })],
        [unit('d', 5, 5)],
        { type: 'move', unit: 'a', to: { x: 2, y: 1 } },
      )('a').hp
    expect(hp(0)).toBe(20)
    expect(hp(1)).toBe(27)
  })

  it('ends the action of the foes near the target who can still act', () => {
    const passiveb = register([
      {
        timing: 'after_combat',
        effects: [
          {
            type: 'end_action',
            target: {
              who: 'nearest_foes',
              within: 4,
              of: 'target',
              yet_to_act: true,
            },
          },
        ],
      },
    ])
    const get = play(
      [unit('a', 2, 2), unit('b', 2, 1), unit('c', 0, 0)],
      [unit('d', 2, 3, { skills: { passiveb } })],
      attack('a', 'd'),
    )
    expect(get('b').acted).toBe(true)
    expect(get('c').acted).toBe(false)
  })

  it('gives another action to an ally who used an Assist on someone else', () => {
    const rally = skill('Rally b9', { category: 'assist', range: 1 }, [
      {
        effects: [
          {
            type: 'grant',
            items: [{ type: 'bonus', stats: ['atk'], value: 4 }],
            target: { who: 'target_ally' },
          },
        ],
      },
    ])
    const nectar = register([
      {
        timing: 'start_of_phase',
        scope: 'turn',
        effects: [
          {
            type: 'grant',
            items: [{ type: 'status', status: 'Divine Nectar' }],
            target: { who: 'allies', within: 2 },
          },
        ],
      },
      {
        if: {
          type: 'ally_assist_used',
          kinds: ['Rally', 'movement'],
          status: 'Divine Nectar',
        },
        effects: [{ type: 'another_action', target: { who: 'that_ally' } }],
        uses: 1,
        uses_per: 'turn',
      },
    ])
    const acted = (y: number) =>
      play(
        [
          unit('user', 2, 2, { skills: { assist: rally } }),
          unit('target', 3, 2),
          unit('owner', 2, y, { skills: { passiveb: nectar } }),
        ],
        [unit('d', 5, 7)],
        { type: 'assist', unit: 'user', target: 'target' },
      )('user').acted
    expect(acted(3)).toBe(false)
    // too far to have the status
    expect(acted(6)).toBe(true)
  })

  it('copies the statuses of the other units', () => {
    const status = (name: string) =>
      register([
        {
          timing: 'start_of_phase',
          scope: 'turn',
          effects: [
            {
              type: 'grant',
              items: [{ type: 'status', status: name }],
              target: { who: 'unit' },
            },
          ],
        },
      ])
    const passiveb = register([
      {
        timing: 'after_start_of_phase',
        effects: [
          { type: 'copy_bonuses', from: 'map', target: { who: 'unit' } },
        ],
      },
    ])
    const get = play(
      [
        unit('a', 2, 2, { skills: { passiveb } }),
        unit('b', 0, 0, { skills: { passiveb: status('Dodge') } }),
      ],
      [unit('d', 5, 5)],
    )
    expect(get('a').positiveStatuses).toContain('Dodge')
  })
})

it('speeds up the Special of the allies which are at its maximum only', () => {
  const passiveb = register([
    {
      timing: 'start_of_turn',
      effects: [
        {
          type: 'cooldown_count',
          value: -1,
          target: { who: 'allies', within: 2, cooldown_from_max: 0 },
        },
      ],
    },
  ])
  const special = (cooldown: number) => ({
    skills: { special: glow },
    cooldown,
  })
  const get = play(
    [
      unit('a', 2, 2, { skills: { passiveb } }),
      unit('b', 2, 1, special(2)),
      unit('c', 1, 2, special(1)),
    ],
    [unit('d', 5, 5)],
  )
  expect([get('b').cooldown, get('c').cooldown]).toEqual([1, 1])
})

it('knows whether the unit can attack in this combat', () => {
  const passiveb = register([
    {
      if: { type: 'can_attack', who: 'unit' },
      scope: 'combat',
      effects: [
        {
          type: 'damage_reduction',
          value: 5,
          from: "foe's attacks",
          strikes: 'all',
        },
      ],
    },
  ])
  const taken = (gap: number) =>
    sequence(
      duel(
        { hero: 'archer', stats, skills: { weapon: gap === 2 ? bow : sword } },
        { stats, skills: { weapon: sword, passiveb } },
        gap,
      ).forecast,
    )
  expect(taken(1)).toMatch(/^a15 /)
  expect(taken(2)).toBe('a20')
})
