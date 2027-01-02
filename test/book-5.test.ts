/** What the base kits of book 5 brought: actions given by a Special, structures, Mythic allies, Absorb. */
import { describe, expect, it } from 'vitest'
import type { BattleMap, UnitSetup } from '../src/index.js'
import { duel, engineWith, sequence, skill } from './fixtures.js'

const sword = skill('b5 sword', { category: 'weapon', might: 10, range: 1 })
// 20 damage per strike, no follow-up
const stats = { hp: 60, atk: 40, spd: 30, def: 20, res: 20 }
let count = 0
const register = (body: object[], raw: object = {}) =>
  skill(`b5 ${count++}`, { category: 'passiveb', ...raw }, body)
const atStart = (...effects: object[]) =>
  register([{ timing: 'start_of_turn', effects }])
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
function start(player: UnitSetup[], enemy: UnitSetup[], map?: BattleMap) {
  const { engine } = engineWith()
  const { state } = engine.createBattle({
    player,
    enemy,
    ...(map && { map }),
  })
  return { engine, state, get: (id: string) => find(state, id) }
}
const attack = { type: 'attack', unit: 'a', target: 'x' } as const
const once = { uses: 1, uses_per: 'turn' }
const note = (text: string) => ({ notes: [{ type: 'text', text }] })

describe('a Special which gives an action after combat', () => {
  const gravity = (target: object) => ({ type: 'gravity', target })
  // Requiem Dance
  const strongest = {
    who: 'ally',
    highest: ['hp'],
    only_one: true,
    within: 2,
    acted: true,
  }
  const requiem = register(
    [
      {
        timing: 'after_combat',
        if: { type: 'initiates', who: 'unit' },
        effects: [
          { type: 'another_action', target: strongest },
          gravity(strongest),
        ],
        ...once,
      },
    ],
    { category: 'special', cd: 4 },
  )
  const dance = (cooldown: number, hp = 40) => {
    const { engine, state } = start(
      [
        unit('a', 2, 3, { skills: { special: requiem }, cooldown }),
        unit('b', 1, 3, { hp: 50 }),
        unit('c', 3, 3, { hp }),
      ],
      [unit('x', 2, 4)],
    )
    find(state, 'b').acted = find(state, 'c').acted = true
    return engine.apply(state, attack).state
  }

  it('lets the ally with the highest HP act again, not the unit', () => {
    const after = dance(0)
    expect(['a', 'b', 'c'].map((id) => find(after, id).acted)).toEqual([
      true,
      false,
      true,
    ])
    expect(find(after, 'b').negativeStatuses).toEqual(['Gravity'])
    expect(find(after, 'a').cooldown).toBe(4)
  })

  it('does nothing before it is ready, or when two allies are equal', () => {
    for (const after of [dance(4), dance(0, 50)]) {
      expect(find(after, 'b').acted).toBe(true)
      expect(find(after, 'b').negativeStatuses).toEqual([])
    }
    expect(find(dance(0, 50), 'a').cooldown).toBe(0)
  })

  // Njörun's Zeal II
  const zeal = register(
    [
      {
        if: {
          all: [
            { type: 'initiates', who: 'unit' },
            { type: 'special_triggered', who: 'unit' },
          ],
        },
        scope: 'after_combat',
        effects: [{ type: 'another_action', target: { who: 'unit' } }],
        ...note(
          'activates after combat where Special is triggered; once per turn',
        ),
        ...once,
      },
      {
        timing: 'special_triggers',
        scope: 'next_action',
        effects: [gravity({ who: 'pair_up_cohort', include: 'unit' })],
      },
    ],
    { category: 'special', cd: 4 },
  )

  it.each([
    [0, false, ['Gravity']],
    [4, true, []],
  ])('with a cooldown of %i, acted: %s', (cooldown, acted, statuses) => {
    const { engine, state } = start(
      [unit('a', 2, 3, { skills: { special: zeal }, cooldown })],
      [unit('x', 2, 4)],
    )
    const a = find(engine.apply(state, attack).state, 'a')
    expect([a.acted, a.negativeStatuses]).toEqual([acted, statuses])
  })
})

describe('healing', () => {
  it('restores half of the damage of each attack with Absorb', () => {
    const weapon = register(
      [{ effects: [{ type: 'special_drain', percent: 50 }] }],
      { category: 'weapon', might: 10, range: 1 },
    )
    const { forecast } = duel(
      { stats: { ...stats, spd: 40 }, skills: { weapon }, hp: 40 },
      { stats, skills: { weapon: sword } },
    )
    expect(sequence(forecast)).toBe('a20 d20 a20')
    // 40 + 10 - 20 + 10
    expect(forecast.attacker.hpAfter).toBe(40)
  })

  // Life Unending
  const heal = { type: 'heal', value: 30, target: { who: 'unit' } }
  const ignores = { type: 'neutralize', what: 'deep_wounds', who: 'unit' }
  it.each([
    ['is stopped by Deep Wounds', [heal], 20],
    ['is not when its skill neutralizes them', [ignores, heal], 50],
  ])('after combat %s', (_, effects, hp) => {
    const passiveb = register([{ timing: 'after_combat', effects }])
    const wounds = register(
      [
        {
          scope: 'combat',
          effects: [{ type: 'prevent_heal', who: 'foe' }],
        },
      ],
      { category: 'passivec' },
    )
    const { engine, state } = start(
      [unit('a', 2, 3, { skills: { passiveb }, hp: 40 })],
      [unit('x', 2, 4, { skills: { passivec: wounds } })],
    )
    expect(find(engine.apply(state, attack).state, 'a').hp).toBe(hp)
  })
})

describe('new targets and conditions', () => {
  // Kia Staff
  const target = {
    who: 'allies',
    within: 4,
    lowest: ['hp'],
    first_with: 'Penalty',
  }
  const passiveb = atStart({
    type: 'grant',
    items: [{ stats: ['atk'], value: 6, type: 'bonus' }],
    target,
  })
  it.each([
    [['Panic'], [0, 6]],
    [[], [6, 0]],
  ])('chooses among the allies with a Penalty first: %j', (list, bonuses) => {
    const { engine, state } = start(
      [
        unit('a', 2, 0, { skills: { passiveb } }),
        unit('b', 1, 0, { hp: 20 }),
        unit('c', 3, 0, { hp: 30 }),
      ],
      [unit('x', 2, 7)],
    )
    for (const id of ['b', 'c']) find(state, id).bonuses.atk = 0
    find(state, 'c').negativeStatuses.push(...list)
    const enemy = engine.apply(state, { type: 'end_phase' }).state
    find(enemy, 'c').negativeStatuses.push(
      ...list.filter((s) => !find(enemy, 'c').negativeStatuses.includes(s)),
    )
    const next = engine.apply(enemy, { type: 'end_phase' }).state
    expect(['b', 'c'].map((id) => find(next, id).bonuses.atk)).toEqual(bonuses)
  })

  // Wings of Light+
  it.each([
    ['mythic_fire', 25],
    ['legend_fire', 20],
  ])('counts Mythic allies: %s', (heroId, damage) => {
    const mythic = { count: { who: 'allies', map: true, mythic: true } }
    const passiveb = register([
      {
        if: { type: 'count_compare', formula: mythic, op: '≥', value: 1 },
        scope: 'combat',
        effects: [{ type: 'damage', value: 5 }],
      },
    ])
    const { engine, state } = start(
      [unit('a', 2, 3, { skills: { passiveb } }), unit('b', 0, 0, { heroId })],
      [unit('x', 2, 4)],
    )
    expect(engine.preview(state, attack).sequence[0]!.damage).toBe(damage)
  })

  // Charging Horn
  it.each([
    [2, 25],
    [1, 20],
  ])('looks for a structure around the unit: y = %i', (y, damage) => {
    const passiveb = register([
      {
        if: { type: 'near_structure', who: 'unit', within: 1 },
        scope: 'combat',
        effects: [{ type: 'damage', value: 5 }],
      },
    ])
    const terrain: BattleMap['terrain'] = Array.from({ length: 8 }, () =>
      Array.from({ length: 6 }, () => 'plain' as const),
    )
    terrain[y]![2] = 'breakable'
    const { engine, state } = start(
      [unit('a', 2, 3, { skills: { passiveb } })],
      [unit('x', 2, 4)],
      { width: 6, height: 8, terrain },
    )
    expect(engine.preview(state, attack).sequence[0]!.damage).toBe(damage)
  })

  it.each([
    ['offense', 25],
    ['defense', 20],
  ] as const)(
    'only looks for what the foes can destroy in Aether Raids: %s',
    (side, damage) => {
      const passiveb = register([
        {
          if: { type: 'near_structure', who: 'unit', within: 1 },
          scope: 'combat',
          effects: [{ type: 'damage', value: 5 }],
        },
      ])
      const { engine } = engineWith()
      const { state } = engine.createBattle({
        player: [unit('a', 2, 3, { skills: { passiveb } })],
        enemy: [unit('x', 2, 4)],
        aetherRaids: {
          structures: [{ name: 'Pots', side, at: { x: 2, y: 2 } }],
        },
      })
      expect(engine.preview(state, attack).sequence[0]!.damage).toBe(damage)
    },
  )
})
