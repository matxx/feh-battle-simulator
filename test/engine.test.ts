import { describe, expect, it } from 'vitest'
import { IllegalActionError, type BattleSetup } from '../src/index.js'
import { engineWith, skill } from './fixtures.js'

const sword = skill('sword', { category: 'weapon', might: 10, range: 1 })
const visible = (type: string, stats: string[], value: number) => ({
  stats,
  value,
  type,
})
const hone = skill('hone', { category: 'passivec' }, [
  {
    timing: 'start_of_turn',
    scope: 'turn',
    effects: [
      {
        type: 'grant',
        items: [visible('bonus', ['atk'], 6)],
        target: { who: 'allies', within: 1 },
      },
    ],
  },
])
const smoke = skill('smoke', { category: 'passivec' }, [
  {
    scope: 'next_action',
    timing: 'after_combat',
    effects: [
      {
        type: 'inflict',
        items: [visible('penalty', ['def'], -7)],
        target: { who: 'foes', within: 2, of: 'foe', include: 'foe' },
      },
    ],
  },
])
const spur = skill('spur', { category: 'passivec' }, [
  {
    scope: 'combat',
    effects: [
      {
        type: 'grant',
        items: [visible('stat_change', ['atk'], 5)],
        target: { who: 'allies', within: 2 },
      },
    ],
  },
])

const unit = (id: string, x: number, y: number, passivec?: string) => ({
  id,
  heroId: 'red',
  skills: { weapon: sword, ...(passivec && { passivec }) },
  position: { x, y },
})

function battle(setup: Partial<BattleSetup>) {
  const { engine } = engineWith()
  return { engine, ...engine.createBattle({ player: [], enemy: [], ...setup }) }
}

describe('a turn', () => {
  it('grants the bonuses of the start of turn, to units in range', () => {
    const { state, events } = battle({
      player: [unit('p1', 0, 0, hone), unit('p2', 0, 1), unit('p3', 0, 3)],
      enemy: [unit('e1', 5, 7, hone), unit('e2', 5, 6)],
    })
    const atk = Object.fromEntries(
      state.units.map((u) => [u.id, u.bonuses.atk]),
    )
    // the enemies wait for their own phase
    expect(atk).toEqual({ p1: 0, p2: 6, p3: 0, e1: 0, e2: 0 })
    expect(events).toContainEqual({
      type: 'stats_changed',
      unit: 'p2',
      by: 'p1',
      skillId: 'hone',
      kind: 'bonus',
      stats: { atk: 6 },
    })
  })

  it('keeps bonuses through the enemy phase, then renews them', () => {
    const { engine, state } = battle({
      player: [unit('p1', 0, 0, hone), unit('p2', 0, 1)],
      enemy: [unit('e1', 5, 7)],
    })
    const enemy = engine.apply(state, { type: 'end_phase' }).state
    expect(enemy).toMatchObject({ turn: 1, phase: 'enemy' })
    expect(enemy.units[1]!.bonuses.atk).toBe(6)
    const far = structuredClone(enemy)
    far.units[1]!.position = { x: 4, y: 4 }
    const next = engine.apply(far, { type: 'end_phase' }).state
    expect(next).toMatchObject({ turn: 2, phase: 'player' })
    expect(next.units[1]!.bonuses.atk).toBe(0)
  })

  it('previews without changing anything, then applies the same result', () => {
    const { engine, state } = battle({
      player: [unit('p1', 0, 0)],
      enemy: [unit('e1', 0, 3)],
    })
    const before = structuredClone(state)
    const action = {
      type: 'attack',
      unit: 'p1',
      target: 'e1',
      to: { x: 0, y: 2 },
    } as const
    const forecast = engine.preview(state, action)
    const result = engine.apply(state, action)
    expect(state).toEqual(before)
    expect(result.events).toContainEqual({ type: 'combat', forecast })
    expect(result.state.units[0]).toMatchObject({
      hp: 20,
      acted: true,
      position: { x: 0, y: 2 },
    })
    expect(JSON.parse(JSON.stringify(result.state))).toEqual(result.state)
  })

  it('leaves penalties after combat until the next action', () => {
    const { engine, state } = battle({
      player: [unit('p1', 0, 0, smoke), unit('p2', 1, 1)],
      enemy: [unit('e1', 0, 1), unit('e2', 0, 2), unit('e3', 5, 5)],
    })
    const after = engine.apply(state, {
      type: 'attack',
      unit: 'p1',
      target: 'e1',
    }).state
    const def = (s: typeof state) =>
      s.units.filter((u) => u.team === 'enemy').map((u) => u.penalties.def)
    expect(def(after)).toEqual([7, 7, 0])
    const second = engine.preview(after, {
      type: 'attack',
      unit: 'p2',
      target: 'e1',
    })
    expect(second.defender.visibleStats.def).toBe(13)
    const enemy = engine.apply(after, { type: 'end_phase' }).state
    const moved = engine.apply(enemy, {
      type: 'move',
      unit: 'e1',
      to: { x: 0, y: 3 },
    }).state
    expect(def(moved)).toEqual([0, 7, 0])
  })

  it('counts the in-combat help of allies in range', () => {
    const setup = (y: number) => ({
      player: [unit('p1', 0, 0), unit('p2', 2, y, spur)],
      enemy: [unit('e1', 0, 1)],
    })
    const attack = { type: 'attack', unit: 'p1', target: 'e1' } as const
    const near = battle(setup(0))
    const far = battle(setup(3))
    expect(
      near.engine.preview(near.state, attack).attacker.combatStats.atk,
    ).toBe(45)
    expect(far.engine.preview(far.state, attack).attacker.combatStats.atk).toBe(
      40,
    )
  })
})

describe('illegal actions', () => {
  const { engine, state } = battle({
    map: {
      width: 6,
      height: 8,
      terrain: Array.from({ length: 8 }, (_, y) =>
        Array.from({ length: 6 }, (_, x) =>
          x === 1 && y === 0 ? 'wall' : 'plain',
        ),
      ),
    },
    player: [unit('p1', 0, 0)],
    enemy: [unit('e1', 0, 2)],
  })
  it.each([
    [{ type: 'attack', unit: 'p1', target: 'e1' }, 'not in the range'],
    [{ type: 'attack', unit: 'e1', target: 'p1' }, 'not the phase'],
    [{ type: 'move', unit: 'p1', to: { x: 1, y: 0 } }, 'not free'],
    [{ type: 'move', unit: 'p1', to: { x: 0, y: 2 } }, 'not free'],
    [{ type: 'move', unit: 'p1', to: { x: 6, y: 0 } }, 'not on the map'],
    [{ type: 'move', unit: 'zz', to: { x: 2, y: 0 } }, 'unknown unit'],
  ] as const)('refuses %j', (action, message) => {
    expect(() => engine.apply(state, action)).toThrow(IllegalActionError)
    expect(() => engine.apply(state, action)).toThrow(message)
  })
  it('refuses a second action', () => {
    const moved = engine.apply(state, {
      type: 'move',
      unit: 'p1',
      to: { x: 0, y: 1 },
    }).state
    expect(() =>
      engine.apply(moved, { type: 'attack', unit: 'p1', target: 'e1' }),
    ).toThrow('already acted')
  })
})
