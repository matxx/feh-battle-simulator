/** What the base kits of book 6 brought: damage of the first attack, new areas, amounts and conditions, False Start. */
import { describe, expect, it } from 'vitest'
import type { UnitSetup } from '../src/index.js'
import { duel, engineWith, sequence, skill, type Side } from './fixtures.js'

const sword = skill('b6 sword', { category: 'weapon', might: 10, range: 1 })
const bow = skill('b6 bow', { category: 'weapon', might: 10, range: 2 })
// 20 damage per strike, no follow-up
const stats = { hp: 60, atk: 40, spd: 30, def: 20, res: 20 }
let count = 0
const register = (body: object[], raw: object = {}) =>
  skill(`b6 ${count++}`, { category: 'passiveb', ...raw }, body)
const atStart = (...effects: object[]) =>
  register([{ timing: 'start_of_turn', effects }])
const plus = (condition: object) =>
  register([{ if: condition, effects: [{ type: 'damage', value: 5 }] }])
const deals = (formula: object, more: object = {}) =>
  register([
    {
      scope: 'combat',
      effects: [{ type: 'damage', value: { expr: 'x', formula }, ...more }],
    },
  ])
const fight = (a: Side, d: Side) => {
  const side = (s: Side): Side => ({
    ...s,
    stats: { ...stats, ...s.stats },
    skills: { weapon: sword, ...s.skills },
  })
  return duel(side(a), side(d)).forecast
}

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
  return { engine, state, get: (id: string) => find(state, id) }
}
const find = <T extends { id: string }>(state: { units: T[] }, id: string) =>
  state.units.find((u) => u.id === id)!
/** What `a` deals to `x` with its first strike. */
const first = (player: UnitSetup[], enemy: UnitSetup[]) => {
  const { engine, state } = start(player, enemy)
  const action = { type: 'attack', unit: 'a', target: 'x' } as const
  return engine.preview(state, action).sequence[0]!.damage
}

describe('the damage of the first attack', () => {
  const passiveb = register([
    {
      scope: 'combat',
      effects: [{ type: 'damage', value: 7, on: 'first' }],
    },
  ])

  it('is not dealt by the follow-up attack', () => {
    const forecast = fight({ stats: { spd: 40 }, skills: { passiveb } }, {})
    expect(sequence(forecast)).toBe('a27 d20 a20')
  })

  it('is dealt by both strikes of a unit which attacks twice', () => {
    const passivec = register(
      [{ scope: 'combat', effects: [{ type: 'attacks_twice', who: 'unit' }] }],
      { category: 'passivec' },
    )
    const a = { stats: { spd: 40, atk: 35 }, skills: { passiveb, passivec } }
    expect(sequence(fight(a, { stats: { hp: 99 } }))).toBe(
      'a22 a22 d20 a15 a15',
    )
  })
})

describe('areas', () => {
  const penalty = (target: object) =>
    atStart({
      type: 'inflict',
      items: [{ stats: ['atk'], value: -5, type: 'penalty' }],
      target: { who: 'foes', map: true, ...target },
    })

  it('go around the foes with the lowest stat', () => {
    const passiveb = penalty({ lowest: ['spd'], splash: 2 })
    const { get } = start(
      [unit('a', 0, 0, { skills: { passiveb } })],
      [
        unit('x', 0, 7, { stats: { spd: 10 } }),
        unit('y', 2, 7),
        unit('z', 4, 7),
      ],
    )
    expect(['x', 'y', 'z'].map((id) => get(id).penalties.atk)).toEqual([
      5, 5, 0,
    ])
  })

  it('choose the lowest HP among the foes whose Special is ready', () => {
    const special = register([], { category: 'special', cd: 3 })
    const passiveb = atStart({
      type: 'cooldown_count',
      value: 2,
      target: {
        who: 'foes',
        map: true,
        lowest: ['hp'],
        filter: { stat: 'hp', op: '<' },
        special_ready: true,
      },
    })
    const foe = (id: string, x: number, hp: number, cooldown: number) =>
      unit(id, x, 7, { skills: { special }, hp, cooldown })
    const { get } = start(
      [unit('a', 0, 0, { skills: { passiveb }, hp: 50 })],
      [
        foe('x', 0, 10, 1),
        foe('y', 1, 30, 0),
        foe('z', 2, 40, 0),
        foe('w', 3, 50, 0),
      ],
    )
    expect(['x', 'y', 'z', 'w'].map((id) => get(id).cooldown)).toEqual([
      1, 2, 0, 0,
    ])
  })

  it('leave out some kinds of allies', () => {
    const near = {
      type: 'near_ally',
      who: 'unit',
      within: 2,
      other_than: ['dragon', 'beast'],
    }
    const passiveb = register([
      {
        timing: 'start_of_turn',
        if: near,
        effects: [
          {
            type: 'grant',
            items: [{ stats: ['atk'], value: 6, type: 'bonus' }],
            target: {
              who: 'allies',
              within: 2,
              other_than: ['dragon', 'beast'],
            },
          },
          {
            type: 'grant',
            items: [{ stats: ['spd'], value: 6, type: 'bonus' }],
            target: { who: 'unit' },
          },
        ],
      },
    ])
    const a = unit('a', 0, 0, { skills: { passiveb } })
    const b = unit('b', 1, 0, { heroId: 'dragon' })
    const foes = [unit('x', 0, 7)]
    const { get } = start([a, b, unit('c', 0, 1)], foes)
    expect(['b', 'c'].map((id) => get(id).bonuses.atk)).toEqual([0, 6])
    expect(get('a').bonuses.spd).toBe(6)
    expect(start([a, b], foes).get('a').bonuses.spd).toBe(0)
  })

  it('hurt the closest allies after the combat', () => {
    const passiveb = register([
      {
        timing: 'after_combat',
        effects: [
          { type: 'fixed_damage', value: 15, target: { who: 'nearest_ally' } },
        ],
      },
    ])
    const { engine, state } = start(
      [
        unit('a', 1, 1, { skills: { passiveb } }),
        unit('b', 1, 0),
        unit('c', 0, 1),
        unit('e', 3, 1),
      ],
      [unit('x', 1, 2)],
    )
    const after = engine.apply(state, {
      type: 'attack',
      unit: 'a',
      target: 'x',
    }).state
    expect(['b', 'c', 'e'].map((id) => find(after, id).hp)).toEqual([
      45, 45, 60,
    ])
  })
})

describe('conditions', () => {
  it('tell whether the foe is in a cardinal direction', () => {
    const run = (x: number, y: number, negated: boolean) => {
      const passiveb = plus({
        type: 'cardinal',
        who: 'foe',
        ...(negated && { negated }),
      })
      const a = unit('a', 0, 0, { skills: { weapon: bow, passiveb } })
      return first([a], [unit('x', x, y)])
    }
    expect([run(0, 2, false), run(1, 1, false)]).toEqual([25, 20])
    expect([run(0, 2, true), run(1, 1, true)]).toEqual([20, 25])
  })

  it('count the defeated allies', () => {
    const passiveb = plus({ type: 'allies_defeated', op: '≥', value: 1 })
    const { engine, state } = start(
      [unit('a', 0, 0, { skills: { passiveb } }), unit('b', 1, 1, { hp: 1 })],
      [unit('x', 0, 1), unit('y', 1, 2)],
    )
    const action = { type: 'attack', unit: 'a', target: 'x' } as const
    const strike = (s: typeof state) =>
      engine.preview(s, action).sequence[0]!.damage
    expect(strike(state)).toBe(20)
    const defeat = { type: 'attack', unit: 'b', target: 'y' } as const
    const after = engine.apply(state, defeat).state
    expect(find(after, 'b').hp).toBe(0)
    expect(strike(after)).toBe(25)
  })

  it('tell whether the owner of the skill fought during this phase', () => {
    const passiveb = register([
      {
        for: { who: 'allies', within: 2 },
        if: {
          type: 'entered_combat_this_phase',
          who: 'owner',
          negated: true,
        },
        scope: 'combat',
        effects: [
          {
            type: 'grant',
            items: [{ stats: ['atk'], value: 4, type: 'stat_change' }],
            target: { who: 'ally' },
          },
        ],
      },
    ])
    const { engine, state } = start(
      [unit('a', 0, 1), unit('b', 1, 1, { skills: { passiveb } })],
      [unit('x', 0, 2), unit('y', 1, 2)],
    )
    const attack = (id: string, target: string) =>
      ({ type: 'attack', unit: id, target }) as const
    const strike = (s: typeof state) =>
      engine.preview(s, attack('a', 'x')).sequence[0]!.damage
    expect(strike(state)).toBe(24)
    const fought = engine.apply(state, attack('b', 'y')).state
    expect(strike(fought)).toBe(20)
    // another phase
    const next = engine.apply(fought, { type: 'end_phase' }).state
    const defended = engine.preview(next, attack('x', 'a'))
    expect(defended.defender.combatStats.atk).toBe(
      defended.defender.visibleStats.atk + 4,
    )
  })
})

describe('amounts', () => {
  const allies = { who: 'allies', map: true }
  const near = [unit('x', 0, 1)]
  const a = (formula: object) =>
    unit('a', 0, 0, { skills: { passiveb: deals(formula) } })

  it('read the second-lowest HP of the allies', () => {
    const own = a({
      percent: 40,
      term: { nth_lowest_hp: 2, among: allies },
    })
    const ally = (id: string, x: number, hp: number) => unit(id, x, 0, { hp })
    const [b, c, e] = [ally('b', 1, 20), ally('c', 2, 4), ally('e', 3, 30)]
    expect(first([own, b, c, e], near)).toBe(28)
    expect(first([own, b], near)).toBe(20)
  })

  it('count the movement types', () => {
    const own = a({ move_types: true, among: allies })
    const ally = (id: string, x: number, heroId: string) =>
      unit(id, x, 0, { heroId })
    const [b, c, e] = [
      ally('b', 1, 'red'),
      ally('c', 2, 'green'),
      ally('e', 3, 'mage'),
    ]
    expect(first([own, b, c, e], near)).toBe(22)
  })

  it('count the conditions which are met', () => {
    const own = a({
      product: [
        {
          conditions: [
            { type: 'near_ally', who: 'unit', within: 3 },
            {
              type: 'target_exists',
              target: { who: 'foes', within: 2, of: 'foe' },
            },
            { type: 'status_active', who: 'unit', status: 'Bonus' },
          ],
        },
        3,
      ],
    })
    expect(first([own], near)).toBe(20)
    expect(first([own, unit('b', 1, 0)], near)).toBe(23)
    expect(first([own, unit('b', 1, 0)], [...near, unit('y', 1, 2)])).toBe(26)
  })
})

describe('False Start', () => {
  const inflict = atStart({
    type: 'inflict',
    items: [{ status: 'False Start', type: 'status' }],
    target: { who: 'foes', cardinal: true },
  })
  const bonus = register([
    {
      timing: 'start_of_turn',
      effects: [
        {
          type: 'grant',
          items: [{ stats: ['atk'], value: 6, type: 'bonus' }],
          target: { who: 'unit' },
        },
      ],
    },
  ])

  it('stops the skills of the start of the turn, but not the transformation', () => {
    const passivec = register(
      [{ timing: 'start_of_turn', effects: [{ type: 'transform' }] }],
      { category: 'passivec' },
    )
    const foe = (id: string, x: number) =>
      unit(id, x, 7, {
        heroId: 'beast',
        skills: { passiveb: bonus, passivec },
      })
    const { engine, state } = start(
      [unit('a', 0, 0, { skills: { passiveb: inflict } })],
      [foe('x', 0), foe('y', 2)],
    )
    const next = engine.apply(state, { type: 'end_phase' }).state
    expect(['x', 'y'].map((id) => find(next, id).bonuses.atk)).toEqual([0, 6])
    expect(find(next, 'x').transformed).toBe(true)
  })

  it('does not stop the skills of the start of a phase', () => {
    const passiveb = register([
      {
        timing: 'start_of_phase',
        effects: [
          {
            type: 'grant',
            items: [{ stats: ['atk'], value: 6, type: 'bonus' }],
            target: { who: 'unit' },
          },
        ],
      },
    ])
    const { engine, state } = start(
      [unit('a', 0, 0, { skills: { passiveb: inflict } })],
      [unit('x', 0, 7, { skills: { passiveb } })],
    )
    const next = engine.apply(state, { type: 'end_phase' }).state
    expect(find(next, 'x').bonuses.atk).toBe(6)
  })

  it('gives the healing back once it is neutralized', () => {
    const heal = atStart(
      { type: 'heal', value: 10, target: { who: 'unit' } },
      {
        type: 'grant',
        items: [{ stats: ['atk'], value: 6, type: 'bonus' }],
        target: { who: 'unit' },
      },
    )
    const cleanse = atStart({
      type: 'neutralize',
      what: 'penalty_effects',
      target: { who: 'allies', within: 2 },
    })
    const run = (passiveb: string) => {
      const { engine, state } = start(
        [unit('a', 0, 0, { skills: { passiveb: inflict } })],
        [
          unit('x', 0, 7, { skills: { passiveb: heal }, hp: 30 }),
          unit('y', 1, 7, { skills: { passiveb } }),
        ],
      )
      return find(engine.apply(state, { type: 'end_phase' }).state, 'x')
    }
    expect(run(heal)).toMatchObject({ hp: 30, bonuses: { atk: 0 } })
    expect(run(cleanse)).toMatchObject({ hp: 40, bonuses: { atk: 0 } })
  })

  it('undoes the healing and the vein of the moment it comes at', () => {
    const own = atStart(
      { type: 'heal', value: 10, target: { who: 'unit' } },
      {
        type: 'apply_vein',
        vein: 'Stone',
        area: { of: 'unit', within: 1 },
        turns: 1,
      },
    )
    const run = (skills: object) => {
      const { engine, state } = start(
        [unit('a', 0, 0, { skills })],
        [unit('x', 0, 7, { skills: { passiveb: own }, hp: 30 })],
      )
      const next = engine.apply(state, { type: 'end_phase' }).state
      return [find(next, 'x').hp, next.veins.length]
    }
    const late = register([
      {
        timing: 'start_of_enemy_phase',
        effects: [
          {
            type: 'inflict',
            items: [{ status: 'False Start', type: 'status' }],
            target: { who: 'foes', cardinal: true },
          },
        ],
      },
    ])
    expect(run({})[0]).toBe(40)
    expect(run({})[1]).toBeGreaterThan(0)
    expect(run({ passiveb: late })).toEqual([30, 0])
  })
})
