/** The skills of the New Year heroes of book 11. */
import { describe, expect, it } from 'vitest'
import type { Action, UnitSetup } from '../src/index.js'
import { engineWith, skill } from './fixtures.js'

const sword = skill('ny sword', { category: 'weapon', might: 10, range: 1 })
// 20 damage per strike, no follow-up
const stats = { hp: 99, atk: 40, spd: 30, def: 20, res: 20 }
let count = 0
const register = (body: object[], category: string, raw: object = {}) =>
  skill(`ny ${count++}`, { category, ...raw }, body)
const unit = (
  id: string,
  x: number,
  y: number,
  skills: UnitSetup['skills'] = {},
): UnitSetup => ({
  id,
  heroId: 'red',
  position: { x, y },
  stats,
  skills: { weapon: sword, ...skills },
})
const allies = { who: 'allies', map: true }

describe('the protection of the units with Savior', () => {
  const guard = register(
    [
      {
        for: {
          ...allies,
          include: 'unit',
          savior_skill: true,
          savior_status: true,
        },
        if: { type: 'initiates', who: 'foe' },
        scope: 'combat',
        effects: [{ type: 'damage_cap', value: 1, on: 'follow_up' }],
        uses: 2,
        uses_per: 'map_turn',
        notes: [
          {
            type: 'reminder',
            text: "only twice per turn for player's whole team",
          },
          { type: 'used_without_follow_up' },
        ],
      },
    ],
    'passivea',
  )
  const save = {
    if: { type: 'foe_attacks_ally', within: 1, range: 2 },
    effects: [{ type: 'keyword', keyword: 'Savior', target: { who: 'unit' } }],
  }
  const savior = register([save], 'passivec')
  skill('ny statuses', {}, [], '', { 'Ny Save': [save] })
  const granted = register(
    [
      {
        timing: 'start_of_turn',
        effects: [
          {
            type: 'grant',
            items: [{ type: 'status', status: 'Ny Save' }],
            target: { who: 'unit' },
          },
        ],
      },
    ],
    'passivec',
  )
  const double = register(
    [{ scope: 'combat', effects: [{ type: 'follow_up', who: 'unit' }] }],
    'passiveb',
  )
  const { engine } = engineWith()
  /** Each foe attacks the unit in front of it; the damage of its strikes, by foe. */
  const damage = (
    player: UnitSetup['skills'][],
    foes: UnitSetup['skills'][] = player.map(() => ({ passiveb: double })),
  ) => {
    let { state } = engine.createBattle({
      player: player.map((skills, i) => unit(`p${i}`, i * 2, 0, skills)),
      enemy: foes.map((skills, i) => unit(`e${i}`, i * 2, 1, skills)),
    })
    const play = (action: Action) => {
      const result = engine.apply(state, action)
      state = result.state
      return result.events
    }
    play({ type: 'end_phase' })
    return foes.map((_, i) =>
      play({ type: 'attack', unit: `e${i}`, target: `p${i}` })
        .flatMap((e) => (e.type === 'combat' ? e.forecast.sequence : []))
        .filter(({ by }) => by === `e${i}`)
        .map((strike) => strike.damage),
    )
  }

  it('is for unit, whatever its skills, not for the other allies', () => {
    expect(damage([{ passivea: guard }, {}])).toEqual([
      [20, 1],
      [20, 20],
    ])
  })
  it('is for the allies with a Savior skill or status', () => {
    const [, skilled] = damage([{ passivea: guard }, { passivec: savior }])
    const [, status] = damage([{ passivea: guard }, { passivec: granted }])
    expect([skilled, status]).toEqual([
      [20, 1],
      [20, 1],
    ])
  })
  it('works twice per turn for the whole team', () => {
    const protects = { passivec: savior }
    expect(damage([{ passivea: guard }, protects, protects])).toEqual([
      [20, 1],
      [20, 1],
      [20, 20],
    ])
  })
  it('is used by the combats without follow-up', () => {
    const protects = { passivec: savior }
    expect(
      damage(
        [{ passivea: guard }, protects, protects],
        [{}, {}, { passiveb: double }],
      ),
    ).toEqual([[20], [20], [20, 20]])
  })
  it('works again on the next turn', () => {
    let { state } = engine.createBattle({
      player: [unit('p', 0, 0, { passivea: guard })],
      enemy: ['x', 'y', 'z'].map((id, i) =>
        unit(
          id,
          ...([
            [1, 0],
            [0, 1],
            [5, 5],
          ][i] as [number, number]),
          {
            passiveb: double,
          },
        ),
      ),
    })
    const attack = (id: string) => {
      const result = engine.apply(state, {
        type: 'attack',
        unit: id,
        target: 'p',
      })
      state = result.state
      const [combat] = result.events.filter((e) => e.type === 'combat')
      return combat!.forecast.sequence
        .filter(({ by }) => by === id)
        .map((s) => s.damage)
    }
    const next = () =>
      (state = engine.apply(state, { type: 'end_phase' }).state)
    next()
    state.units.find((u) => u.id === 'p')!.hp = 99
    expect([attack('x'), attack('y')]).toEqual([
      [20, 1],
      [20, 1],
    ])
    state.units.find((u) => u.id === 'p')!.hp = 99
    next()
    next()
    expect(attack('x')).toEqual([20, 1])
  })
})

it('reads the highest Great Talent of the allies, not of unit', () => {
  const talent = (value: number) => ({
    timing: 'start_of_turn',
    effects: [
      {
        type: 'great_talent',
        stats: ['res'],
        value,
        max: 20,
        target: { who: 'unit' },
      },
    ],
  })
  const reads = {
    scope: 'combat',
    effects: [
      {
        type: 'damage',
        value: {
          expr: '25% of the maximum Res 【Great Talent】 among allies on the map',
          formula: {
            percent: 25,
            term: { great_talent: ['res'], among: allies },
          },
          max: 3,
        },
      },
    ],
  }
  const dealt = (...others: number[]) => {
    const setup = {
      player: [
        unit('a', 0, 0, {
          passiveb: register([reads, talent(20)], 'passiveb'),
        }),
        ...others.map((n, i) =>
          unit(`b${i}`, i, 5, {
            passiveb: register([talent(n)], 'passiveb'),
          }),
        ),
      ],
      enemy: [unit('d', 0, 1)],
    }
    // once its skills are registered
    const { engine } = engineWith()
    const { state } = engine.createBattle(setup)
    return engine.preview(state, { type: 'attack', unit: 'a', target: 'd' })
      .sequence[0]!.damage
  }
  expect([dealt(), dealt(3), dealt(5, 11), dealt(20)]).toEqual([20, 20, 22, 23])
})

it('gives its bonus to the allies in the enemy phase, except in modes which are not simulated', () => {
  const hymn = register(
    [
      {
        scope: 'combat',
        if: {
          any: [
            { type: 'acted_this_turn', who: 'unit' },
            { type: 'initiates', who: 'foe' },
          ],
          notes: [
            {
              type: 'reminder',
              text: 'except for in Summoner Duels and Pawns of Loki',
            },
          ],
        },
        effects: [
          {
            type: 'grant',
            items: [{ type: 'stat_change', stats: ['def'], value: 4 }],
            target: { who: 'allies', rows: 3, columns: 3 },
          },
        ],
      },
    ],
    'passivec',
  )
  const { engine } = engineWith()
  const setup = {
    player: [unit('a', 0, 0), unit('b', 1, 0, { passivec: hymn })],
    enemy: [unit('d', 0, 1)],
  }
  let { state } = engine.createBattle(setup)
  const def = (action: Action, side: 'attacker' | 'defender') =>
    engine.preview(state, action as never)[side].combatStats.def
  const own = { type: 'attack', unit: 'a', target: 'd' } as const
  expect(def(own, 'attacker')).toBe(20)
  const acted = engine.apply(state, {
    type: 'move',
    unit: 'b',
    to: { x: 1, y: 0 },
  } as never)
  expect(engine.preview(acted.state, own).attacker.combatStats.def).toBe(24)
  state = engine.apply(state, { type: 'end_phase' }).state
  expect(def({ type: 'attack', unit: 'd', target: 'a' }, 'defender')).toBe(24)
})
