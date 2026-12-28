/** Rival Domains, and the uses of Light Eternal; skipped where feh-data or feh-skill-effects is not checked out. */
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  createEngine,
  gameMap,
  type Action,
  type BattleEvent,
  type BattleSetup,
  type BattleState,
  type UnitSetup,
} from '../src/index.js'
import { defaultPaths, loadDatabase } from '../src/node.js'

const paths = defaultPaths()
const available =
  existsSync(join(paths.fehData, 'units.json')) &&
  existsSync(paths.skillEffects)

/** The map Q0020 of the game, from the bottom: 27 and 28 are fortresses, 29 and 30 camps. */
const map = gameMap({
  width: 8,
  height: 10,
  terrain: [
    [5, 0, 28, 0, 0, 3, 3, 0],
    [0, 0, 0, 0, 0, 0, 0, 5],
    [0, 0, 0, 0, 5, 0, 5, 5],
    [5, 5, 17, 0, 5, 0, 0, 0],
    [5, 0, 0, 0, 3, 0, 30, 0],
    [0, 29, 0, 16, 16, 0, 0, 0],
    [0, 0, 0, 0, 5, 5, 17, 0],
    [0, 3, 5, 0, 0, 5, 0, 3],
    [0, 5, 5, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 27, 0, 5],
  ],
})

describe.skipIf(!available)('Rival Domains', () => {
  const db = available ? loadDatabase(paths) : (null as never)
  const engine = available ? createEngine(db) : (null as never)

  const slot = (id: string) => ({ [db.skill(id).slot]: id })
  const skill = (name: string) =>
    slot(
      [...db.skills.values()].find(
        (s) => s.name === name && s.id.startsWith('SID'),
      )!.id,
    )
  const unit = (
    id: string,
    x: number,
    y: number,
    more: Partial<UnitSetup> = {},
  ): UnitSetup => ({
    id,
    heroId: 'PID_アルフォンス',
    skills: skill('Iron Sword'),
    position: { x, y },
    stats: { hp: 60, atk: 50, spd: 30, def: 20, res: 20 },
    ...more,
  })
  const waiting = (id: string, more: Partial<UnitSetup> = {}) => {
    const { position: _position, ...rest } = unit(id, 0, 0, more)
    return rest
  }
  const start = (
    player: UnitSetup[],
    enemy: UnitSetup[],
    more: Partial<BattleSetup> = {},
  ) => engine.createBattle({ map, player, enemy, ...more }).state
  const play = (state: BattleState, ...actions: Action[]) => {
    const events: BattleEvent[] = []
    for (const action of actions) {
      const result = engine.apply(state, action)
      state = result.state
      events.push(...result.events)
    }
    return { state, events }
  }
  const end: Action = { type: 'end_phase' }
  const get = (state: BattleState, id: string) =>
    state.units.find((u) => u.id === id)!
  const far = () => unit('foe', 7, 0)
  const spaces = (state: BattleState, id: string) =>
    engine
      .reach(state, id)
      .moves.filter(({ warp }) => warp)
      .map(({ to }) => `${to.x},${to.y}`)

  it('reads the bases of the map', () => {
    const { domains } = start([unit('a', 7, 5)], [far()])
    expect(domains!.bases.map((b) => [b.kind, b.team, b.hp])).toEqual([
      ['fortress', 'enemy', 3],
      ['camp', 'enemy', 2],
      ['camp', 'player', 2],
      ['fortress', 'player', 3],
    ])
    expect(
      engine.createBattle({
        player: [unit('a', 0, 0)],
        enemy: [unit('foe', 5, 7)],
      }).state.domains,
    ).toBeUndefined()
  })

  it('a camp changes sides after two hits', () => {
    const hit = (id: string): Action => ({
      type: 'break',
      unit: id,
      at: { x: 6, y: 4 },
    })
    const state = start([unit('a', 6, 5), unit('b', 5, 4)], [far()])
    const { state: once } = play(state, hit('a'))
    expect(once.domains!.bases[1]).toMatchObject({ team: 'enemy', hp: 1 })
    const { state: taken, events } = play(once, hit('b'))
    expect(events).toContainEqual({
      type: 'base_hit',
      by: 'b',
      at: { x: 6, y: 4 },
      kind: 'camp',
      team: 'player',
      hp: 2,
      captured: true,
    })
    expect(taken.map.terrain[4]![6]).toBe('player_camp')
    expect(() => play(taken, end, end, hit('a'))).toThrow('not breakable')
  })

  it('a fortress falls after three hits, unless a foe is inside', () => {
    const at = { x: 2, y: 0 }
    const raiders = [unit('a', 1, 0), unit('b', 3, 0), unit('c', 2, 1)]
    const hits = ['a', 'b', 'c'].map((id): Action => ({
      type: 'break',
      unit: id,
      at,
    }))
    const { state } = play(start(raiders, [far()]), ...hits)
    expect(state.domains!.winner).toBe('player')
    expect(() => play(start(raiders, [unit('foe', 2, 0)]), hits[0]!)).toThrow(
      'not breakable',
    )
  })

  it('only lets its own team in, and restores 10 HP', () => {
    const hurt = { hp: 20 }
    const state = start([unit('a', 1, 5, hurt), unit('b', 5, 4, hurt)], [far()])
    expect([get(state, 'a').hp, get(state, 'b').hp]).toEqual([30, 20])
    const moves = engine.reach(state, 'b').moves.map(({ to }) => to)
    expect(moves).not.toContainEqual({ x: 6, y: 4 })
    expect(() => start([unit('a', 6, 4)], [far()])).toThrow('not free')
  })

  it('warps from a base to the others of the team', () => {
    // around the camp (1, 5) to around the fortress (5, 9), on the spaces the unit can enter
    const state = start([unit('a', 1, 4), unit('b', 3, 5)], [far()])
    expect(spaces(state, 'a').sort()).toEqual(['4,9', '5,8', '5,9', '6,9'])
    expect(spaces(state, 'b')).toEqual([])
  })

  it('no skill stops this warp', () => {
    const guard = [...db.skills.values()].find(
      ({ id }) =>
        id.startsWith('SID') &&
        db
          .skill(id)
          .rules.some(
            (r) =>
              r.when === 'map' &&
              r.if.length === 0 &&
              r.effect.type === 'prevent_warp' &&
              r.effect.range === undefined,
          ),
    )!
    const skills = { ...skill('Iron Sword'), ...slot(guard.id) }
    const state = start([unit('a', 1, 4)], [unit('foe', 4, 8, { skills })])
    expect(spaces(state, 'a')).toContain('5,9')
  })

  describe('brigades', () => {
    const weak = { stats: { hp: 1, atk: 0, spd: 0, def: 0, res: 0 } }
    const kill: Action = { type: 'attack', unit: 'a', target: 'foe' }
    const setup: Partial<BattleSetup> = {
      brigades: { enemy: { units: [waiting('two', weak)] } },
    }

    it('sends the next hero at the end of the turn of its team', () => {
      const state = start([unit('a', 5, 1)], [unit('foe', 6, 1, weak)], setup)
      const { state: enemy } = play(state, kill, end)
      expect(enemy.units.filter((u) => u.hp > 0)).toHaveLength(1)
      const { state: next, events } = play(enemy, end)
      expect(events).toContainEqual({
        type: 'reinforcement',
        unit: 'two',
        at: { x: 2, y: 0 },
      })
      // as many as at the start
      const later = play(next, end, end).state.units
      expect(later.filter((u) => u.hp > 0 && u.team === 'enemy')).toHaveLength(
        1,
      )
    })

    it('goes round: a defeated hero comes back', () => {
      const guards = [unit('a', 6, 0), unit('b', 3, 0)]
      const state = start(guards, [unit('foe', 6, 1, weak)], setup)
      const { state: second } = play(state, kill, end, end)
      const { state: third } = play(
        second,
        { type: 'attack', unit: 'b', target: 'two' },
        end,
        end,
      )
      expect(get(third, 'foe')).toMatchObject({
        hp: 1,
        position: { x: 2, y: 0 },
      })
      expect(third.units.filter((u) => u.id === 'foe')).toHaveLength(1)
      expect(get(third, 'two').hp).toBe(0)
    })

    it('waits when the spaces of the fortress are taken', () => {
      const around = [unit('a', 1, 0), unit('b', 3, 0), unit('c', 2, 1)]
      const limit = {
        enemy: { units: [waiting('two'), waiting('three')], limit: 3 },
      }
      const { state } = play(
        start(around, [far()], { brigades: limit }),
        end,
        end,
      )
      expect(state.units.filter((u) => u.team === 'enemy')).toHaveLength(2)
    })

    it('needs a fortress, and different ids', () => {
      expect(() =>
        engine.createBattle({
          player: [unit('a', 0, 0)],
          enemy: [unit('foe', 5, 7)],
          ...setup,
        }),
      ).toThrow('fortress')
      expect(() =>
        start([unit('a', 7, 5)], [far()], {
          brigades: { enemy: { units: [waiting('a')] } },
        }),
      ).toThrow('same id')
    })

    it('keeps the Ally Support of a hero which waits', () => {
      const state = start([unit('a', 7, 5)], [far()], {
        brigades: { player: { units: [waiting('b')], limit: 2 } },
        supports: [{ units: ['a', 'b'], rank: 'S' }],
      })
      expect(get(state, 'a').partner).toBe('b')
      expect(get(play(state, end).state, 'b').partner).toBe('a')
      expect(() =>
        start([unit('a', 7, 5)], [far()], {
          ...setup,
          supports: [{ units: ['x', 'y'], rank: 'S' }],
        }),
      ).toThrow('Ally Support')
    })
  })

  it('counts the uses left of Light Eternal, its Style included', () => {
    const light = [...db.skills.values()].find(
      (s) => s.name === 'Light Eternal',
    )!
    const canto = [...db.skills.values()].find(
      ({ id }) =>
        id.startsWith('SID') &&
        db.skill(id).slot === 'weapon' &&
        db
          .skill(id)
          .rules.some((r) => r.effect.type === 'canto' && r.if.length === 0) &&
        db.skill(id).range === 1,
    )!
    const state = start(
      [unit('a', 4, 1, { skills: { ...slot(canto.id), ...slot(light.id) } })],
      [
        unit('foe', 5, 1, {
          skills: {},
          stats: { hp: 99, atk: 0, spd: 0, def: 99, res: 99 },
        }),
      ],
    )
    const uses = (s: BattleState) => engine.reach(s, 'a').style
    expect(uses(state)).toMatchObject({ ready: true, uses: 2 })
    const act = (s: BattleState, style: boolean) => {
      const next = play(s, {
        type: 'attack',
        unit: 'a',
        target: 'foe',
        ...(style && { style }),
      }).state
      return next.canto
        ? play(next, {
            type: 'move',
            unit: 'a',
            to: { ...get(next, 'a').position },
          }).state
        : next
    }
    expect(uses(act(state, false))).toMatchObject({ ready: true, uses: 1 })
    // the Style, then the other action
    const styled = act(state, true)
    expect(get(styled, 'a').acted).toBe(false)
    expect(uses(styled)).toMatchObject({ ready: false, uses: 0 })
  })
})
