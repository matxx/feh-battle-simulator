/** The effects of the Emblem Heroes, with those of the game; skipped where feh-data or feh-skill-effects is not checked out. */
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  createEngine,
  type Action,
  type BattleState,
  type UnitSetup,
} from '../src/index.js'
import { defaultPaths, loadDatabase } from '../src/node.js'

const paths = defaultPaths()
const available =
  existsSync(join(paths.fehData, 'units.json')) &&
  existsSync(paths.skillEffects)

describe.skipIf(!available)('Emblem Heroes', () => {
  const db = available ? loadDatabase(paths) : (null as never)
  const engine = available ? createEngine(db) : (null as never)

  const named = (name: string) => {
    const found = [...db.skills.values()].find(
      (s) => s.name === name && s.id.startsWith('SID'),
    )
    if (!found) throw new Error(`no skill ${name}`)
    return { [db.skill(found.id).slot]: found.id }
  }
  const HEROES = {
    red: ['PID_アルフォンス', 'Iron Sword'],
    blue: ['PID_シャロン', 'Iron Lance'],
    green: ['PID_アンナ', 'Iron Axe'],
  } as const
  const unit = (
    id: string,
    [x, y]: [number, number],
    names: string[] = [],
    emblem?: string,
    color: keyof typeof HEROES = 'red',
    more: Partial<UnitSetup> = {},
  ): UnitSetup => ({
    id,
    heroId: HEROES[color][0],
    skills: Object.assign(
      {},
      ...[HEROES[color][1], 'Moonbow', ...names].map(named),
    ),
    position: { x, y },
    stats: { hp: 60, atk: 50, spd: 30, def: 30, res: 30 },
    ...(emblem && {
      build: { engage: { hero: `PID_紋章${emblem}`, merges: 0 } },
    }),
    ...more,
  })
  const start = (player: UnitSetup[], enemy: UnitSetup[]) =>
    engine.createBattle({ player, enemy }).state
  const get = (state: BattleState, id: string) =>
    state.units.find((u) => u.id === id)!
  const run = (state: BattleState, ...actions: Action[]) =>
    actions.reduce((s, action) => engine.apply(s, action).state, state)
  const attack = (unit: string, target: string) => ({
    type: 'attack' as const,
    unit,
    target,
  })

  it('knows all their effects', () => {
    const skills = [...db.heroes.values()].flatMap(
      ({ emblemSkill }) => emblemSkill ?? [],
    )
    expect(skills.length).toBeGreaterThan(10)
    expect(skills.flatMap((id) => db.skill(id).ignored)).toEqual([])
  })

  describe('Edelgard', () => {
    const fight = (names: string[], emblem?: string) => {
      const a = unit('a', [2, 3], names, emblem)
      const enemy = [unit('foe', [2, 4]), unit('x', [2, 7])]
      return get(run(start([a], enemy), attack('a', 'foe')), 'a')
    }

    it('gives another action once per turn', () => {
      const a = unit('a', [2, 3], [], 'エーデル')
      const once = run(start([a], [unit('foe', [2, 4])]), attack('a', 'foe'))
      expect(get(once, 'a').acted).toBe(false)
      expect(get(run(once, attack('a', 'foe')), 'a').acted).toBe(true)
    })

    it('stops the other skill, with what comes with it', () => {
      const lone = fight(['Lone Wolf'])
      expect(lone.acted).toBe(false)
      expect(lone.negativeStatuses).toContain('Isolation')
      const both = fight(['Lone Wolf'], 'エーデル')
      expect(both.acted).toBe(false)
      expect(both.negativeStatuses).not.toContain('Isolation')
    })
  })

  it('Celica: warps at its range from a foe within 5 spaces', () => {
    const spaces = (emblem?: string) =>
      engine
        .reach(
          start([unit('a', [2, 0], [], emblem)], [unit('foe', [2, 5])]),
          'a',
        )
        .moves.map(({ to }) => `${to.x},${to.y}`)
    expect(spaces()).not.toContain('2,4')
    expect(spaces('セリカ')).toContain('2,4')
    expect(spaces('セリカ')).not.toContain('1,5')
  })

  describe('Byleth', () => {
    const help = (assist: string, emblem?: string, target: string[] = []) => {
      const player = [
        unit('a', [2, 2], [assist], emblem),
        unit('b', [2, 1], target),
      ]
      const state = run(
        start(player, [unit('foe', [5, 7])]),
        { type: 'move', unit: 'b', to: { x: 2, y: 1 } },
        { type: 'assist', unit: 'a', target: 'b' },
      )
      return get(state, 'b').acted
    }

    it('gives another action to the target of an Assist', () => {
      expect(help('Reposition')).toBe(true)
      expect(help('Reposition', 'ベレト')).toBe(false)
    })

    it('does nothing for an ally with Sing or Dance, or who counts as one', () => {
      expect(help('Reposition', 'ベレト', ['Dance'])).toBe(true)
      const b = unit('b', [2, 1], [], 'ベレト')
      const state = run(
        start([unit('a', [2, 2], ['Dance']), b], [unit('foe', [5, 7])]),
        { type: 'move', unit: 'b', to: { x: 2, y: 1 } },
      )
      expect(engine.reach(state, 'a').assists).toEqual([])
    })

    it('does nothing with an Assist of its own', () => {
      expect(help('Future Vision II', 'ベレト')).toBe(true)
    })
  })

  describe('Micaiah', () => {
    const player = [
      unit('a', [2, 2], ['Reposition'], 'ミカヤ'),
      unit('b', [2, 1], [], undefined, 'red', { hp: 10 }),
    ]
    const once = () =>
      run(start(player, [unit('foe', [5, 7])]), {
        type: 'assist',
        unit: 'a',
        target: 'b',
      })

    it('heals the ally and acts again, isolated', () => {
      const state = once()
      expect(get(state, 'b').hp).toBe(30)
      expect(get(state, 'a').acted).toBe(false)
      // without Gravity: its Range is 1
      expect(get(state, 'a').negativeStatuses).toEqual(['Isolation'])
      expect(engine.reach(state, 'a').assists).toEqual([])
    })
  })

  describe('Leif', () => {
    const triangles = (color: keyof typeof HEROES, foe: keyof typeof HEROES) =>
      ['リーフ', undefined].map((emblem) => {
        const state = start(
          [unit('foe', [2, 4], [], undefined, foe)],
          [unit('a', [2, 5], [], emblem, color)],
        )
        return engine.preview(state, attack('foe', 'a')).defender.triangle
      })

    it('changes a disadvantage into an advantage', () => {
      expect(triangles('green', 'red')).toEqual([1, -1])
      expect(triangles('red', 'blue')).toEqual([1, -1])
      expect(triangles('blue', 'green')).toEqual([1, -1])
    })

    it('changes nothing else', () => {
      expect(triangles('red', 'green')).toEqual([1, 1])
      expect(triangles('red', 'red')).toEqual([0, 0])
    })

    it('works once per turn against near foes', () => {
      const state = start(
        [
          unit('x', [1, 5], [], undefined, 'blue'),
          unit('y', [3, 5], [], undefined, 'blue'),
        ],
        [unit('a', [2, 5], [], 'リーフ')],
      )
      const [first, second] = [state, run(state, attack('x', 'a'))].map(
        (s) => engine.preview(s, attack('y', 'a')).defender.triangle,
      )
      expect([first, second]).toEqual([1, -1])
    })
  })

  it('Hector: a combat against a far foe is not the first one against a near foe', () => {
    const state = start(
      [
        unit('x', [2, 4], [], undefined, 'red', {
          stats: { hp: 60, atk: 50, spd: 60, def: 30, res: 30 },
        }),
      ],
      [unit('a', [2, 5], [], 'ヘクトル')],
    )
    const followUp = (spaces: number) => {
      const after = structuredClone(state)
      Object.assign(get(after, 'a'), {
        combats: { own: 0, foe: 1 },
        foesFought: [{ foe: 'y', own: false, spaces }],
      })
      return engine
        .preview(after, attack('x', 'a'))
        .sequence.filter(({ by }) => by === 'x')[1]!.damage
    }
    expect(followUp(5)).toBe(1)
    expect(followUp(2)).toBeGreaterThan(1)
  })
})
