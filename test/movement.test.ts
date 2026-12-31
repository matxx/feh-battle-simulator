/** Movement range, terrain, warps and Canto. Units are on a 6x8 map, `red` is infantry. */
import { describe, expect, it } from 'vitest'
import {
  gameMap,
  type BattleMap,
  type BattleState,
  type Terrain,
  type UnitSetup,
} from '../src/index.js'
import { engineWith, skill } from './fixtures.js'

const sword = skill('m sword', { category: 'weapon', might: 10, range: 1 })
const bow = skill('m bow', { category: 'weapon', might: 10, range: 2 })
let count = 0
const passive = (effects: object[], clause = {}, category = 'passiveb') =>
  skill(`m${count++}`, { category }, [{ effects, ...clause }])
const keyword = (name: string) => passive([{ type: 'keyword', keyword: name }])
const status = (name: string, clause: object = {}) =>
  passive(
    [
      {
        type: 'inflict',
        items: [{ type: 'status', status: name }],
        target: { who: 'foes', within: 9 },
      },
    ],
    { timing: 'start_of_turn', ...clause },
  )

const LETTERS: Record<string, Terrain> = {
  '.': 'plain',
  f: 'forest',
  t: 'trench',
  m: 'mountain',
  '#': 'wall',
  b: 'breakable',
  2: 'breakable_2',
  d: 'defensive',
}
/** Rows from y = 0. */
const map = (...rows: string[]): BattleMap => ({
  width: 6,
  height: 8,
  terrain: Array.from({ length: 8 }, (_, y) =>
    [...(rows[y] ?? '').padEnd(6, '.')].map((c) => LETTERS[c]!),
  ),
})
const unit = (
  id: string,
  x: number,
  y: number,
  skills: object = {},
  heroId = 'red',
): UnitSetup => ({
  id,
  heroId,
  skills: { weapon: sword, ...skills },
  position: { x, y },
  stats: { hp: 90, atk: 40, spd: 30, def: 20, res: 20 },
})
// made at each battle: the skills are registered by the tests
let { engine } = engineWith()
const start = (player: UnitSetup[], enemy: UnitSetup[] = [], m = map()) => {
  engine = engineWith().engine
  return engine.createBattle({ player, enemy, map: m }).state
}
/** "0,1 1,0": where `a` can go, without its own space. */
const moves = (state: BattleState, id = 'a') =>
  engine
    .reach(state, id)
    .moves.map(({ to }) => `${to.x},${to.y}`)
    .filter((p) => {
      const { x, y } = state.units.find((u) => u.id === id)!.position
      return p !== `${x},${y}`
    })
    .sort()
    .join(' ')

describe('movement', () => {
  it('depends on the move type', () => {
    const spaces = (hero: string) =>
      engine.reach(start([unit('a', 2, 3, {}, hero)]), 'a').moves.length
    // infantry, flying, armored
    expect([spaces('red'), spaces('green'), spaces('blue')]).toEqual([
      13, 13, 5,
    ])
  })
  it('pays for terrain', () => {
    const m = map('.f.', '#m.')
    expect(moves(start([unit('a', 0, 0)], [], m))).toBe('1,0')
    expect(moves(start([unit('a', 0, 0, {}, 'green')], [], m))).toBe(
      '1,0 1,1 2,0',
    )
    const steady = passive([{ type: 'ignore_terrain' }])
    expect(moves(start([unit('a', 0, 0, { passiveb: steady })], [], m))).toBe(
      '1,0 2,0',
    )
  })
  it('goes through allies, not through foes', () => {
    const m = map('......', '######')
    const ally = start([unit('a', 0, 0), unit('b', 1, 0)], [], m)
    expect(moves(ally)).toBe('2,0')
    expect(moves(start([unit('a', 0, 0)], [unit('d', 1, 0)], m))).toBe('')
    const pass = passive([{ type: 'pass' }])
    expect(
      moves(start([unit('a', 0, 0, { passiveb: pass })], [unit('d', 1, 0)], m)),
    ).toBe('2,0')
  })
  it('enters any terrain it can stand on with 1 space, under Gravity', () => {
    const gravity = status('Gravity', { timing: 'start_of_phase' })
    const near = (terrain: string, heroId: string) =>
      moves(
        start(
          [unit('a', 0, 0, {}, heroId)],
          [unit('d', 0, 7, { passiveb: gravity })],
          map(`.${terrain}....`, '######'),
        ),
      )
    expect(near('f', 'red')).toBe('1,0')
    expect(near('m', 'red')).toBe('')
  })
  it('adds the highest extra movement, unless Gravity or Stall is active', () => {
    const m = map('......', '######')
    const extra = passive(
      [{ type: 'extra_movement', value: 1, target: { who: 'unit' } }],
      { timing: 'start_of_turn' },
    )
    const gallop = passive(
      [
        {
          type: 'grant',
          items: [{ type: 'status', status: 'Gallop' }],
          target: { who: 'unit' },
        },
      ],
      { timing: 'start_of_turn' },
      'passivec',
    )
    const far = (skills: object, foe: object = {}) => {
      const enemy = [unit('d', 0, 7, foe)]
      const state = start([unit('a', 0, 0, skills)], enemy, m)
      return engine.reach(state, 'a').movement
    }
    const always = (name: string) => status(name, { timing: 'start_of_phase' })
    expect(far({ passiveb: extra })).toBe(3)
    expect(far({ passiveb: extra, passivec: gallop })).toBe(4)
    expect(far({ passiveb: extra }, { passiveb: always('Gravity') })).toBe(1)
    expect(far({ passiveb: extra }, { passiveb: always('Stall') })).toBe(1)
    expect(far({}, { passiveb: always('Stall') })).toBe(2)
  })
  it('gives extra movement to allies of some move types', () => {
    const march = passive(
      [
        {
          type: 'extra_movement',
          value: 1,
          target: {
            who: 'allies',
            include: 'unit',
            within: 1,
            move: ['armored', 'flying'],
          },
        },
      ],
      {
        timing: 'start_of_turn',
        if: { type: 'near_ally', who: 'unit', within: 1, move: 'armored' },
      },
    )
    const alone = start([
      unit('a', 1, 1, { passiveb: march }),
      unit('foot', 2, 1),
    ])
    expect(engine.reach(alone, 'a').movement).toBe(2)
    const state = start([
      unit('a', 1, 1, { passiveb: march }),
      unit('armor', 0, 1, {}, 'blue'),
      unit('foot', 2, 1),
      unit('far', 5, 5, {}, 'green'),
    ])
    expect(state.units.map((u) => engine.reach(state, u.id).movement)).toEqual([
      3, 2, 2, 2,
    ])
  })
  it('stops in the spaces foes obstruct', () => {
    const obstruct = passive([
      { type: 'obstruct', who: 'foes', range: 1, within: 1 },
    ])
    const m = map('......', '######')
    const foe = [unit('d', 2, 1, { passiveb: obstruct }, 'green')]
    const open = map()
    open.terrain[1] = [...m.terrain[1]!]
    open.terrain[1]![2] = 'plain'
    expect(moves(start([unit('a', 1, 0)], foe, open))).toBe('0,0 2,0')
    // only for the Range it tells
    expect(moves(start([unit('a', 1, 0, { weapon: bow })], foe, open))).toBe(
      '0,0 2,0 3,0',
    )
  })
  it('slows foes on difficult terrain, never more than their movement', () => {
    const slow = passive([
      { type: 'difficult_terrain', who: 'foes', diagonal: true },
    ])
    const m = map('......', '#.####')
    const foe = [unit('d', 1, 1, { passiveb: slow })]
    // (2, 0) costs 2
    expect(moves(start([unit('a', 3, 0)], foe, m))).toBe('2,0 4,0 5,0')
    expect(moves(start([unit('a', 3, 0, {}, 'blue')], foe, m))).toBe('2,0 4,0')
  })
  it('uses Pathfinder and Leap', () => {
    const m = map('..m...', '######')
    const path = start(
      [unit('a', 0, 0), unit('b', 1, 0, { passiveb: keyword('Pathfinder') })],
      [],
      map('......', '######'),
    )
    expect(moves(path)).toBe('2,0 3,0')
    expect(moves(start([unit('a', 1, 0)], [], m))).toBe('0,0')
    expect(
      moves(start([unit('a', 1, 0, { passiveb: keyword('Leap') })], [], m)),
    ).toBe('0,0 3,0')
  })
})

describe('warps', () => {
  const m = map('.#....', '######')
  it('reaches the spaces near allies, or the ones they offer', () => {
    const wings = passive([{ type: 'warp', within: 1, of: 'that_ally' }], {
      if: { type: 'any_ally_hp', op: '≤', value: 50 },
    })
    const player = [unit('a', 0, 0, { passiveb: wings }), unit('b', 4, 0)]
    const state = start(player, [], m)
    expect(moves(state)).toBe('')
    state.units[1]!.hp = 40
    expect(moves(state)).toBe('3,0 5,0')
    const guidance = passive([{ type: 'guidance', within: 1, ally_within: 4 }])
    expect(
      moves(
        start(
          [unit('a', 0, 0), unit('b', 4, 0, { passiveb: guidance })],
          [],
          m,
        ),
      ),
    ).toBe('3,0 5,0')
  })
  it('is stopped by the foes which prevent it, not with Pass', () => {
    const guidance = passive([{ type: 'guidance', within: 1, ally_within: 4 }])
    const guard = passive([{ type: 'prevent_warp', range: 1, within: 2 }])
    const at = (own: object) =>
      moves(
        start(
          [unit('a', 0, 0, own), unit('b', 4, 0, { passiveb: guidance })],
          [unit('d', 5, 2, { passiveb: guard })],
          map('.#....', '#####.'),
        ),
      )
    expect(at({})).toBe('3,0')
    expect(at({ passiveb: passive([{ type: 'pass' }]) })).toBe('3,0 5,0')
  })
  it('checks the move types', () => {
    const offered = (move: string) => {
      const warp = passive([
        { type: 'guidance', within: 1, ally_within: 4, move },
      ])
      return moves(
        start([unit('a', 0, 0), unit('b', 4, 0, { passiveb: warp })], [], m),
      )
    }
    expect([offered('infantry'), offered('armored')]).toEqual(['3,0 5,0', ''])
    const formation = passive([{ type: 'warp', within: 1, move: 'flying' }])
    const near = (hero: string) =>
      moves(
        start(
          [unit('a', 0, 0, { passiveb: formation }), unit('b', 4, 0, {}, hero)],
          [],
          m,
        ),
      )
    expect([near('green'), near('red')]).toEqual(['3,0 5,0', ''])
  })
  it('charges in a line', () => {
    const charge = keyword('Charge')
    const state = start(
      [unit('a', 0, 0, { passiveb: charge })],
      [unit('d', 0, 2)],
    )
    expect(moves(state)).toContain('3,0')
    expect(moves(state)).not.toContain('0,3')
  })
})

describe('actions', () => {
  it('refuses a space out of reach', () => {
    const state = start([unit('a', 0, 0)], [unit('d', 0, 5)])
    expect(() =>
      engine.apply(state, { type: 'move', unit: 'a', to: { x: 3, y: 0 } }),
    ).toThrow('cannot reach')
    expect(engine.reach(state, 'a').attacks).toEqual([])
  })
  it('tells what can be attacked, and from where', () => {
    const state = start([unit('a', 0, 0)], [unit('d', 0, 3)])
    expect(engine.reach(state, 'a').attacks).toEqual([
      { target: 'd', from: [{ x: 0, y: 2 }] },
    ])
  })
  it('breaks a structure in one or two hits', () => {
    const state = start([unit('a', 0, 0)], [], map('.b', '2'))
    const hit = (s: BattleState, x: number, y: number) =>
      engine.apply(s, { type: 'break', unit: 'a', at: { x, y } }).state
    expect(engine.reach(state, 'a').breaks).toHaveLength(2)
    expect(hit(state, 1, 0).map.terrain[0]![1]).toBe('plain')
    expect(hit(state, 0, 1).map.terrain[1]![0]).toBe('breakable')
    expect(() => hit(state, 2, 0)).toThrow('not breakable')
  })
  it('protects the unit on defensive terrain', () => {
    const damage = (m: BattleMap) =>
      engine.preview(start([unit('a', 0, 0)], [unit('d', 0, 1)], m), {
        type: 'attack',
        unit: 'a',
        target: 'd',
      }).attacker.damage
    // 40 - 20, then 40 - 26
    expect([damage(map()), damage(map('', 'd'))]).toEqual([20, 14])
  })
})

describe('Canto', () => {
  const line = map('......', '######')
  const attack = (name: string, to?: number, foe = {}, own = {}) => {
    const skills = { passiveb: keyword(name), ...own }
    const state = start([unit('a', 1, 0, skills)], [unit('d', 4, 0, foe)], line)
    return engine.apply(state, {
      type: 'attack',
      unit: 'a',
      target: 'd',
      to: { x: to ?? 3, y: 0 },
    }).state
  }
  it('gives another move after an attack, once', () => {
    const state = attack('Canto (1)')
    expect(state.canto).toEqual({
      unit: 'a',
      to: [
        { x: 3, y: 0 },
        { x: 2, y: 0 },
      ],
    })
    expect(moves(state)).toBe('2,0')
    expect(() =>
      engine.apply(state, { type: 'attack', unit: 'a', target: 'd' }),
    ).toThrow('Canto')
    const end = engine.apply(state, {
      type: 'move',
      unit: 'a',
      to: { x: 2, y: 0 },
    }).state
    expect(end.canto).toBeNull()
    expect(end.units[0]).toMatchObject({
      acted: true,
      position: { x: 2, y: 0 },
    })
  })
  it('counts the movement left, or made', () => {
    // 2 spaces made, none left
    expect(attack('Canto (Rem.)').canto).toBeNull()
    expect(moves(attack('Canto (Rem. +1)'))).toBe('2,0')
    expect(moves(attack('Canto (Rem. +1; Min 2)'))).toBe('1,0 2,0')
    expect(moves(attack('Canto (Dist. +1; Max 4)'))).toBe('0,0 1,0 2,0')
    expect(moves(attack('Canto (Dist. +1; Max 2)'))).toBe('1,0 2,0')
    expect(moves(attack('Canto (Recall)'))).toBe('1,0')
  })
  it('is limited by Canto Control', () => {
    const control = status('Canto Control', { timing: 'start_of_phase' })
    expect(moves(attack('Canto (3)', 3, { passiveb: control }))).toBe('2,0')
    const ranged = { weapon: bow }
    expect(
      attack('Canto (3)', 2, { passiveb: control }, ranged).canto,
    ).toBeNull()
    expect(moves(attack('Canto (3)', 2, {}, ranged))).toBe('0,0 1,0 3,0')
  })
  it('waits before the effects after the action', () => {
    const after = passive(
      [
        {
          type: 'grant',
          items: [{ type: 'bonus', stats: ['atk'], value: 6 }],
          target: { who: 'unit' },
        },
      ],
      { timing: 'after_action' },
      'passivec',
    )
    const state = attack('Canto (1)', 3, {}, { passivec: after })
    const atk = (s: BattleState) => s.units[0]!.bonuses.atk
    expect(atk(state)).toBe(0)
    const stay = { type: 'move', unit: 'a', to: { x: 3, y: 0 } } as const
    expect(atk(engine.apply(state, stay).state)).toBe(6)
    expect(atk(engine.apply(state, { type: 'end_phase' }).state)).toBe(6)
  })
})

it('reads the maps of the game', () => {
  const field = { width: 3, height: 1, terrain: [[0, 17, 10]] }
  expect(gameMap(field).terrain).toEqual([
    ['plain', 'defensive_forest', 'breakable_2'],
  ])
  expect(() => gameMap({ ...field, terrain: [[99]] })).toThrow('unknown')
})
