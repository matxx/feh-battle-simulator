import { describe, expect, it } from 'vitest'
import type { Action, BattleState, UnitSetup } from '../src/index.js'
import { engineWith, sequence, skill } from './fixtures.js'

const weapon = { category: 'weapon', might: 10 } as const
const sword = skill('c-sword', { ...weapon, range: 1 })
const bow = skill('c-bow', { ...weapon, range: 2 })
const initiates = { type: 'initiates', who: 'unit' }
const cadenza = (more: object) => ({
  if: initiates,
  scope: 'after_combat',
  effects: [{ type: 'cadenza', per_turn: 1, ...more }],
})
const passive = (id: string, ...body: object[]) =>
  skill(id, { category: 'passivea' }, body)
const range1 = passive(
  'c-range',
  cadenza({ area: { of: 'unit', range_plus: 1 } }),
)
const square = skill('c-square', { category: 'passiveb' }, [
  cadenza({ area: { of: 'target', square: 3 } }),
])
const repeated = passive(
  'c-repeated',
  cadenza({ area: { of: 'unit', within: 2 }, repeats: true, per_turn: 2 }),
)
const fought = passive(
  'c-fought',
  cadenza({ area: { of: 'unit', within: 3 }, only: 'fought' }),
)
const team = skill('c-team', { category: 'passivec' }, [
  {
    ...cadenza({ area: { of: 'unit', within: 2 }, shared: true }),
    for: { who: 'allies', include: 'unit', map: true },
    if: { type: 'initiates', who: 'unit_or_ally' },
  },
])
const canto = skill('c-canto', { category: 'passivec' }, [
  { effects: [{ type: 'keyword', keyword: 'Canto (1)' }] },
])
const galeforce = skill('c-galeforce', { category: 'passivec' }, [
  {
    if: initiates,
    scope: 'after_combat',
    effects: [{ type: 'another_action', target: { who: 'unit' } }],
    uses: 1,
    uses_per: 'turn',
  },
])
const run = skill('c-run', { category: 'passivec' }, [
  {
    if: initiates,
    scope: 'after_combat',
    effects: [{ type: 'move_away', who: 'unit', value: 1 }],
  },
])
const bonus = skill('c-bonus', { category: 'passivec' }, [
  {
    if: { type: 'cadenza', who: 'unit' },
    scope: 'combat',
    effects: [{ type: 'damage', value: 7, on: 'first_follow_up' }],
  },
])

const unit = (
  id: string,
  x: number,
  y: number,
  more: Partial<UnitSetup> = {},
): UnitSetup => ({
  id,
  heroId: 'red',
  position: { x, y },
  stats: { hp: 60, atk: 30, spd: 20, def: 20, res: 20 },
  ...more,
  skills: { weapon: sword, ...more.skills },
})

function battle(player: UnitSetup[], enemy: UnitSetup[]) {
  const { engine } = engineWith()
  let { state } = engine.createBattle({ player, enemy })
  const attack = (target: string, by = 'a') =>
    ({ type: 'attack', unit: by, target }) as const
  return {
    engine,
    attack,
    get state() {
      return state
    },
    play(...actions: Action[]) {
      const events = actions.flatMap((action) => {
        const result = engine.apply(state, action)
        state = result.state
        return result.events
      })
      return events
    },
  }
}
const get = (state: BattleState, id: string) =>
  state.units.find((u) => u.id === id)!
const stay = { type: 'move', unit: 'a', to: { x: 2, y: 2 } } as const

describe('Cadenza', () => {
  it('attacks any foe of the area once more', () => {
    const b = battle(
      [unit('a', 2, 2, { skills: { passivea: range1 } })],
      [unit('d', 2, 3), unit('e', 3, 3), unit('f', 2, 5)],
    )
    const events = b.play(b.attack('d'))
    expect(events.at(-1)).toEqual({
      type: 'cadenza',
      unit: 'a',
      targets: ['d', 'e'],
    })
    expect(b.engine.reach(b.state, 'a').attacks.map((x) => x.target)).toEqual([
      'd',
      'e',
    ])
    expect(b.engine.preview(b.state, b.attack('e')).sequence).toHaveLength(2)
    b.play(b.attack('e'))
    expect(b.state.cadenza).toBeNull()
    expect(get(b.state, 'a').cadenzaActive).toBe(false)
    expect(get(b.state, 'a').acted).toBe(true)
    expect(get(b.state, 'a').combats.own).toBe(2)
  })

  it('lets the foes of the same Range counterattack from any distance', () => {
    const b = battle(
      [unit('a', 2, 2, { skills: { passivea: range1 } })],
      [
        unit('d', 2, 3),
        unit('same', 2, 4),
        unit('near', 1, 2, { skills: { weapon: bow } }),
        unit('there', 3, 3, { skills: { weapon: bow } }),
      ],
    )
    b.play(b.attack('d'))
    const by = (id: string) =>
      sequence(b.engine.preview(b.state, b.attack(id))).split(' ').length
    expect(by('same')).toBe(2)
    expect(by('near')).toBe(1)
    expect(by('there')).toBe(2)
  })

  it('can be given up, which starts Canto', () => {
    const b = battle(
      [unit('a', 2, 2, { skills: { passivea: range1, passivec: canto } })],
      [unit('d', 2, 3)],
    )
    b.play(b.attack('d'))
    expect(b.state.canto).toBeNull()
    expect(() => b.play({ ...stay, to: { x: 1, y: 2 } })).toThrow('Cadenza')
    b.play(stay)
    expect(b.state.cadenza).toBeNull()
    expect(b.state.canto?.unit).toBe('a')
  })

  it('comes before everything else', () => {
    const b = battle(
      [
        unit('a', 2, 2, { skills: { passivea: range1 } }),
        unit('b', 1, 3, { skills: { passivea: range1 } }),
      ],
      [unit('d', 2, 3), unit('far', 2, 6)],
    )
    b.play(b.attack('d'))
    expect(() => b.play(b.attack('d', 'b'))).toThrow('Cadenza')
    expect(() => b.play(b.attack('far'))).toThrow('area')
    b.play({ type: 'end_phase' })
    expect(b.state).toMatchObject({ cadenza: null, phase: 'enemy' })
  })

  it('is counted for each skill, and one attack uses all those which allow it', () => {
    const both = { skills: { passivea: range1, passiveb: square } }
    const enemy = [unit('d', 2, 3), unit('e', 3, 4), unit('f', 1, 2)]
    const b = battle([unit('a', 2, 2, both)], enemy)
    b.play(b.attack('d'))
    expect(b.state.cadenza!.targets).toEqual(['d', 'f', 'e'])
    b.play(b.attack('d'))
    expect(get(b.state, 'a').usedThisTurn).toHaveLength(2)
    // only once per turn, even with another action
    const c = battle(
      [
        unit('a', 2, 2, {
          skills: { passivea: range1, passivec: galeforce },
        }),
      ],
      [unit('d', 2, 3)],
    )
    c.play(c.attack('d'))
    expect(get(c.state, 'a').acted).toBe(false)
    c.play(c.attack('d'))
    expect(get(c.state, 'a').acted).toBe(false)
    c.play(c.attack('d'))
    expect(c.state.cadenza).toBeNull()
    expect(get(c.state, 'a').acted).toBe(true)
  })

  it('repeats when the skill says so', () => {
    const b = battle(
      [unit('a', 2, 2, { skills: { passivea: repeated } })],
      [unit('d', 2, 3), unit('e', 3, 3)],
    )
    b.play(b.attack('d'), b.attack('e'))
    expect(b.state.cadenza!.targets).toEqual(['d', 'e'])
    b.play(b.attack('d'))
    expect(b.state.cadenza).toBeNull()
  })

  it('shares its uses between the units of a team', () => {
    const b = battle(
      [unit('a', 2, 2, { skills: { passivec: team } }), unit('b', 1, 3)],
      [unit('d', 2, 3)],
    )
    b.play(b.attack('d', 'b'))
    expect(b.state.cadenza!.unit).toBe('b')
    b.play(b.attack('d', 'b'), b.attack('d'))
    expect(b.state.cadenza).toBeNull()
  })

  it('can ask for foes which already fought', () => {
    const b = battle(
      [unit('a', 2, 2, { skills: { passivea: fought } })],
      [unit('d', 2, 3), unit('e', 3, 3)],
    )
    b.play(b.attack('d'))
    expect(b.state.cadenza!.targets).toEqual(['d'])
  })

  it('does not move the unit after the second combat', () => {
    const b = battle(
      [unit('a', 2, 2, { skills: { passivea: range1, passivec: run } })],
      [unit('d', 2, 3)],
    )
    b.play(b.attack('d'))
    expect(get(b.state, 'a').position).toEqual({ x: 2, y: 1 })
    b.play(b.attack('d'))
    expect(get(b.state, 'a').position).toEqual({ x: 2, y: 1 })
  })

  it('boosts only the first follow-up attack', () => {
    const fast = { hp: 60, atk: 30, spd: 40, def: 20, res: 20 }
    const skills = { passivea: range1, passivec: bonus }
    const b = battle(
      [unit('a', 2, 2, { stats: fast, skills })],
      [unit('d', 2, 3)],
    )
    expect(sequence(b.engine.preview(b.state, b.attack('d')))).toBe(
      'a10 d10 a10',
    )
    b.play(b.attack('d'))
    expect(sequence(b.engine.preview(b.state, b.attack('d')))).toBe(
      'a10 d10 a17',
    )
  })
})
