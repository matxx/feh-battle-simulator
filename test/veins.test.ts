/** Divine Veins. The definitions are the ones feh-data-builder gives. */
import { describe, expect, it } from 'vitest'
import type {
  BattleMap,
  BattleState,
  Terrain,
  UnitSetup,
} from '../src/index.js'
import { engineWith, skill } from './fixtures.js'

const combat = (...effects: object[]) => ({ scope: 'combat', effects })
const change = (stats: string[], value: number, who: string) => ({
  type: value > 0 ? 'grant' : 'inflict',
  items: [{ type: 'stat_change', stats, value }],
  target: { who },
})
const slow = (range?: number) => ({
  effects: [{ type: 'difficult_terrain', who: 'foes', within: 0, range }],
})
const burn = (value: number) => ({
  timing: 'start_of_enemy_phase',
  effects: [{ type: 'fixed_damage', value, target: { who: 'foe' } }],
})
const noWarp = {
  effects: [{ type: 'prevent_warp', within: 0, from: true }],
}
const ice = [
  { effects: [{ type: 'impassable', who: 'foes', destructible: true }] },
  { effects: [{ type: 'allies_can_enter' }] },
  { effects: [{ type: 'ally_hit_first' }] },
]
const control = {
  type: 'inflict',
  items: [{ type: 'status', status: 'Canto Control' }],
  target: { who: 'foes', canto_here: true },
}
skill('definitions', {}, [], '', {
  'Divine Vein (Stone)': [
    { space: 'allies' },
    combat(change(['def', 'res'], 6, 'unit')),
  ],
  'Divine Vein (Flame)': [
    { space: 'foes' },
    slow(2),
    burn(7),
    {
      effects: [{ type: 'precombat_damage', value: 7, target: { who: 'foe' } }],
    },
  ],
  'Divine Vein (Hell)': [{ space: 'foes' }, slow(), burn(10)],
  'Divine Vein (Haze)': [
    { space: 'foes' },
    combat(change(['atk', 'spd', 'def', 'res'], -5, 'foe')),
  ],
  'Divine Vein (Vert)': [
    { space: 'foes' },
    noWarp,
    { scope: 'next_action', effects: [control] },
  ],
  'Divine Vein (Ice)': [{ space: 'foes' }, ...ice],
  'Divine Vein (Icicle)': [
    { space: 'foes' },
    ...ice,
    { effects: [{ type: 'becomes_vein', vein: 'Vert' }] },
  ],
})

const sword = skill('v sword', { category: 'weapon', might: 10, range: 1 })
const bow = skill('v bow', { category: 'weapon', might: 10, range: 2 })
let count = 0
const passive = (effects: object[], clause = {}, category = 'passiveb') =>
  skill(`v${count++}`, { category }, [{ effects, ...clause }])
const vein = (name: string, area: object, more = {}) => ({
  type: 'apply_vein',
  vein: name,
  area,
  turns: 1,
  ...more,
})
/** A skill which applies a vein, by default after the unit acts. */
const veins = (
  name: string,
  area: object = { of: 'unit', within: 1 },
  clause: object = { timing: 'after_action' },
  more = {},
) => passive([vein(name, area, more)], clause)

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
let { engine } = engineWith()
const start = (
  player: UnitSetup[],
  enemy: UnitSetup[] = [],
  ...rows: Terrain[][]
) => {
  engine = engineWith().engine
  const plain = Array.from({ length: 6 }, (): Terrain => 'plain')
  const map: BattleMap = {
    width: 6,
    height: 8,
    terrain: Array.from({ length: 8 }, (_, y) => [
      ...(rows[y] ?? []),
      ...plain.slice(rows[y]?.length ?? 0),
    ]),
  }
  return engine.createBattle({ player, enemy, map }).state
}
const stay = (state: BattleState, id: string) => {
  const { position } = state.units.find((u) => u.id === id)!
  return engine.apply(state, { type: 'move', unit: id, to: position }).state
}
const endPhase = (state: BattleState) =>
  engine.apply(state, { type: 'end_phase' }).state
const attack = (state: BattleState, by: string, target: string) =>
  engine.apply(state, { type: 'attack', unit: by, target }).state
/** "Stone 1,0 0,1", in the order of the rows. */
const spaces = (state: BattleState) => {
  const names = [...new Set(state.veins.map((v) => v.vein))]
  return names
    .map((name) =>
      [
        name,
        ...state.veins
          .filter((v) => v.vein === name)
          .map(({ at }) => `${at.x},${at.y}`),
      ].join(' '),
    )
    .join(' | ')
}
const at = (state: BattleState, id: string) =>
  engine
    .reach(state, id)
    .moves.map(({ to }) => `${to.x},${to.y}`)
    .sort()
const hp = (state: BattleState, id: string) =>
  state.units.find((u) => u.id === id)!.hp

describe('the spaces of a Divine Vein', () => {
  const after = (area: object, clause: object = { scope: 'after_combat' }) =>
    spaces(
      attack(
        start(
          [unit('a', 2, 2, { passiveb: veins('Stone', area, clause) })],
          [unit('d', 2, 3)],
        ),
        'a',
        'd',
      ),
    )
  it('around a unit', () => {
    expect(after({ of: 'unit', within: 1 })).toBe('Stone 2,1 1,2 2,2 3,2 2,3')
    expect(after({ of: 'unit', at: 1 })).toBe('Stone 2,1 1,2 3,2 2,3')
    expect(after({ of: 'target', diagonal: true })).toBe(
      'Stone 1,2 3,2 2,3 1,4 3,4',
    )
    expect(after({ of: 'foe', square: 3 }).split(' ')).toHaveLength(10)
    // 3 rows or 3 columns of a 6x8 map
    expect(after({ of: 'unit', cross: 3 }).split(' ')).toHaveLength(1 + 33)
  })
  it('in a line across the direction of the attack', () => {
    expect(after({ of: 'foe', line: 5, rows: 1 })).toBe(
      'Stone 0,3 1,3 2,3 3,3 4,3',
    )
    expect(after({ of: 'foe', line: 5, rows: 2 })).toBe(
      'Stone 0,3 1,3 2,3 3,3 4,3 0,4 1,4 2,4 3,4 4,4',
    )
    const state = start(
      [
        unit('a', 3, 2, {
          passiveb: veins(
            'Stone',
            { of: 'foe', line: 3, rows: 2 },
            {
              timing: 'after_combat',
            },
          ),
        }),
      ],
      [unit('d', 2, 2)],
    )
    expect(spaces(attack(state, 'a', 'd'))).toBe(
      'Stone 1,1 2,1 1,2 2,2 1,3 2,3',
    )
  })
  it('in a line on the other diagonal when the foe is diagonal', () => {
    const diagonal = (x: number, y: number, rows: number) =>
      spaces(
        attack(
          start(
            [
              unit('a', 2, 3, {
                weapon: bow,
                passiveb: veins(
                  'Stone',
                  { of: 'foe', line: 5, rows },
                  { scope: 'after_combat' },
                ),
              }),
            ],
            [unit('d', x, y)],
          ),
          'a',
          'd',
        ),
      )
    expect(diagonal(3, 4, 1)).toBe('Stone 5,2 4,3 3,4 2,5 1,6')
    expect(diagonal(1, 4, 1)).toBe('Stone 0,3 1,4 2,5 3,6')
    expect(diagonal(3, 4, 2)).toBe('Stone 5,2 4,3 3,4 5,4 2,5 4,5 1,6 3,6 2,7')
  })
  it('around the nearest foes with the lowest stat', () => {
    const skills = {
      passiveb: veins(
        'Stone',
        { of: 'nearest_foes', lowest: 'def', within: 0 },
        { timing: 'start_of_turn' },
      ),
    }
    const weak = unit('e', 4, 2)
    weak.stats!.def = 10
    const far = unit('f', 5, 7)
    far.stats!.def = 1
    const state = start([unit('a', 2, 2, skills)], [unit('d', 2, 4), weak, far])
    expect(spaces(state)).toBe('Stone 4,2')
  })
  it('leaves out walls, and what the skill excludes', () => {
    const exclude = { exclude: ['foes', 'destructible'] }
    const skills = {
      passiveb: veins(
        'Stone',
        { of: 'unit', at: 1 },
        { timing: 'start_of_turn' },
        exclude,
      ),
    }
    const state = start(
      [unit('a', 1, 1, skills), unit('b', 1, 0)],
      [unit('d', 0, 1)],
      [],
      [],
      ['plain', 'breakable'],
    )
    expect(spaces(state)).toBe('Stone 1,0 2,1')
    const wall = start(
      [unit('a', 0, 0, { passiveb: veins('Stone') })],
      [],
      ['plain', 'wall'],
    )
    expect(spaces(stay(wall, 'a'))).toBe('Stone 0,0 0,1')
  })
})

describe('the life of a Divine Vein', () => {
  it('lasts until the next phase of its team', () => {
    let state = stay(
      start([unit('a', 0, 0, { passiveb: veins('Stone') })]),
      'a',
    )
    expect(state.veins).toHaveLength(3)
    state = endPhase(state)
    expect(state.veins).toHaveLength(3)
    expect(endPhase(state).veins).toHaveLength(0)
  })
  it('replaces the one before', () => {
    let state = start([
      unit('a', 0, 0, { passiveb: veins('Stone') }),
      unit('b', 1, 0, { passiveb: veins('Haze') }),
    ])
    state = stay(stay(state, 'a'), 'b')
    expect(spaces(state)).toBe('Stone 0,1 | Haze 0,0 1,0 2,0 1,1')
  })
  it('cancels another one applied at the same moment', () => {
    const skills = (name: string) => ({
      passiveb: veins(name, undefined, { timing: 'start_of_turn' }),
    })
    const state = start([
      unit('a', 0, 0, skills('Stone')),
      unit('b', 1, 0, skills('Haze')),
    ])
    expect(spaces(state)).toBe('Stone 0,1 | Haze 2,0 1,1')
  })
  it('keeps one of two equal ones applied at the same moment', () => {
    const passiveb = veins('Stone', undefined, { timing: 'start_of_turn' })
    const state = start([
      unit('a', 0, 0, { passiveb }),
      unit('b', 1, 0, { passiveb }),
    ])
    expect(spaces(state)).toBe('Stone 0,0 1,0 0,1 2,0 1,1')
  })
  it('leaves the spaces of the other vein of the same skill', () => {
    const both = passive(
      [
        vein('Icicle', { of: 'unit', at: 1 }),
        vein('Vert', { of: 'unit', within: 1 }, { exclude_vein: 'Icicle' }),
      ],
      { timing: 'start_of_turn' },
    )
    const state = start([unit('a', 0, 0, { passiveb: both })])
    expect(spaces(state)).toBe('Icicle 1,0 0,1 | Vert 0,0')
  })
  it('surrounds the closest foes with the lowest Def with Ice and Water', () => {
    const area = { of: 'nearest_foes', lowest: 'def' }
    const both = passive(
      [
        vein('Ice', { ...area, at: 2 }),
        vein('Water', { ...area, within: 2 }, { exclude_vein: 'Ice' }),
      ],
      { timing: 'start_of_turn' },
    )
    const state = start(
      [unit('a', 0, 0, { passiveb: both })],
      [unit('d', 0, 4), unit('far', 5, 7)],
    )
    const at = (name: string) =>
      state.veins
        .filter((v) => v.vein === name)
        .map(({ at: { x, y } }) => [x, y])
    const away = ([x, y]: number[]) => x! + Math.abs(y! - 4)
    expect(new Set(at('Ice').map(away))).toEqual(new Set([2]))
    expect(new Set(at('Water').map(away))).toEqual(new Set([0, 1]))
  })
  it('is applied once when none is on the map', () => {
    const once = veins('Ice', undefined, {
      timing: 'after_action',
      if: { type: 'no_vein', veins: ['Ice'] },
    })
    let state = start([
      unit('a', 0, 0, { passiveb: once }),
      unit('b', 4, 4, { passiveb: once }),
    ])
    state = stay(stay(state, 'a'), 'b')
    expect(state.veins.every((v) => v.by === 'a')).toBe(true)
  })
  it('comes after the action, and again after Canto', () => {
    const canto = passive(
      [{ type: 'keyword', keyword: 'Canto (1)' }],
      {},
      'passivec',
    )
    const twice = veins(
      'Stone',
      { of: 'unit', within: 0 },
      { timing: 'after_action_and_canto' },
    )
    let state = start(
      [unit('a', 1, 1, { passiveb: twice, passivec: canto })],
      [unit('d', 2, 1)],
    )
    state = attack(state, 'a', 'd')
    expect(spaces(state)).toBe('Stone 1,1')
    state = engine.apply(state, {
      type: 'move',
      unit: 'a',
      to: { x: 0, y: 1 },
    }).state
    expect(spaces(state)).toBe('Stone 1,1 0,1')
  })
})

describe('the effects of a Divine Vein', () => {
  const under = (name: string) => ({
    passiveb: veins(
      name,
      { of: 'unit', within: 2 },
      { timing: 'start_of_turn' },
    ),
  })
  it('helps its team only', () => {
    const state = start([unit('a', 2, 2, under('Stone'))], [unit('d', 2, 3)])
    const { attacker, defender } = engine.preview(state, {
      type: 'attack',
      unit: 'a',
      target: 'd',
    })
    expect(attacker.combatStats).toMatchObject({ atk: 40, def: 26, res: 26 })
    expect(defender.combatStats.def).toBe(20)
  })
  it('weakens the foes on it, in their fights with any unit', () => {
    const state = start(
      [unit('a', 2, 2, under('Haze')), unit('b', 3, 3)],
      [unit('d', 2, 3)],
    )
    const { attacker, defender } = engine.preview(state, {
      type: 'attack',
      unit: 'b',
      target: 'd',
    })
    expect(defender.combatStats).toEqual({ atk: 35, spd: 25, def: 15, res: 15 })
    expect(attacker.combatStats.atk).toBe(40)
  })
  it('burns at the start of their phase, and as combat begins', () => {
    const state = start([unit('a', 2, 2, under('Flame'))], [unit('d', 2, 3)])
    expect(hp(state, 'd')).toBe(90)
    expect(hp(endPhase(state), 'd')).toBe(83)
    // 7, then 10 + 40 - 20 of the strikes, both without follow-up
    const { state: after } = engine.apply(state, {
      type: 'attack',
      unit: 'a',
      target: 'd',
    })
    expect(hp(after, 'd')).toBe(90 - 7 - 20)
  })
  it('burns even an attacker whose target cannot counterattack', () => {
    let state = start(
      [unit('a', 2, 2, under('Flame'))],
      [unit('d', 2, 4, { weapon: bow })],
    )
    state = endPhase(state)
    expect(hp(state, 'd')).toBe(83)
    expect(hp(attack(state, 'd', 'a'), 'd')).toBe(76)
  })
  it('slows down', () => {
    const moves = (name: string, weapon: string) =>
      at(
        endPhase(
          start(
            [unit('a', 0, 0, under(name))],
            [unit('d', 2, 1, { weapon }), unit('e', 5, 7)],
          ),
        ),
        'd',
      )
    expect(moves('Hell', sword)).not.toContain('1,0')
    expect(moves('Hell', sword)).toContain('1,1')
    expect(moves('Flame', sword)).toContain('0,1')
    expect(moves('Flame', bow)).not.toContain('0,1')
  })
  it('stops warps, and limits Canto', () => {
    const warp = passive([{ type: 'warp', within: 1 }], {}, 'passivec')
    const far = unit('d', 5, 5, { passivec: warp })
    const near = unit('e', 1, 2)
    const plain = endPhase(start([unit('a', 0, 0)], [far, near]))
    expect(at(plain, 'd')).toContain('1,1')
    const state = endPhase(start([unit('a', 0, 0, under('Vert'))], [far, near]))
    expect(at(state, 'd')).not.toContain('1,1')
    expect(at(state, 'd')).toContain('2,2')

    const canto = passive(
      [{ type: 'keyword', keyword: 'Canto (3)' }],
      {},
      'passivec',
    )
    const guide = passive([
      { type: 'canto_guidance', within: 1, ally_within: 6 },
    ])
    const rider = (skills: object, name: string) =>
      attack(
        endPhase(
          start(
            [unit('a', 0, 0, under(name))],
            [
              unit('d', 0, 1, { passivec: canto, ...skills }),
              unit('guide', 3, 4, { passiveb: guide }),
            ],
          ),
        ),
        'd',
        'a',
      ).canto
    expect(rider({}, 'Stone')!.to.length).toBeGreaterThan(4)
    expect(rider({}, 'Vert')!.to).toHaveLength(3)

    // the warp an ally gives to Canto
    const nearGuide = { x: 3, y: 3 }
    const pass = passive([{ type: 'pass' }])
    expect(rider({}, 'Stone')!.to).toContainEqual(nearGuide)
    expect(rider({}, 'Vert')!.to).not.toContainEqual(nearGuide)
    expect(rider({ passiveb: pass }, 'Vert')!.to).toContainEqual(nearGuide)
  })
  it('is a wall of ice, which foes break and allies cross', () => {
    const wall = (name: string) =>
      start(
        [
          unit('a', 0, 0, {
            passiveb: veins(
              name,
              { of: 'unit', at: 2 },
              { timing: 'start_of_turn' },
            ),
          }),
          unit('b', 1, 0),
        ],
        [unit('d', 1, 2)],
      )
    let state = wall('Icicle')
    expect(spaces(state)).toBe('Icicle 2,0 1,1 0,2')
    expect(at(state, 'b')).toContain('1,1')
    state = endPhase(state)
    expect(at(state, 'd')).not.toContain('1,1')
    expect(engine.reach(state, 'd').breaks.map((b) => b.at)).toEqual([
      { x: 2, y: 0 },
      { x: 1, y: 1 },
      { x: 0, y: 2 },
    ])
    const hit = (s: BattleState) =>
      engine.apply(s, { type: 'break', unit: 'd', at: { x: 1, y: 1 } })
    const { state: after, events } = hit(state)
    expect(spaces(after)).toBe('Icicle 2,0 0,2 | Vert 1,1')
    expect(events).toContainEqual({
      type: 'vein_broken',
      by: 'd',
      at: { x: 1, y: 1 },
      vein: 'Icicle',
      becomes: 'Vert',
    })
    expect(spaces(hit(endPhase(wall('Ice'))).state)).toBe('Ice 2,0 0,2')
  })
  it('is not broken under a unit, which is hit instead', () => {
    const state = endPhase(
      start(
        [unit('a', 1, 1, under('Ice')), unit('b', 1, 3)],
        [unit('d', 1, 5)],
      ),
    )
    const { attacks, breaks } = engine.reach(state, 'd')
    expect(attacks.map((a) => a.target)).toEqual(['b'])
    expect(breaks.map((b) => b.at)).not.toContainEqual({ x: 1, y: 3 })
  })
})

describe('conditions on spaces', () => {
  const bonus = (state: BattleState) =>
    engine.preview(state, { type: 'attack', unit: 'a', target: 'd' }).attacker
      .combatStats.atk - 40
  const near = (terrain: string[], who = 'unit') =>
    passive([change(['atk'], 5, 'unit')], {
      if: { type: 'near_terrain', who, within: 2, terrain },
      scope: 'combat',
    })
  const atk = (passiveb: string, d: UnitSetup, ...rows: Terrain[][]) =>
    bonus(start([unit('a', 0, 0, { passiveb })], [d], ...rows))

  it('reads the terrain and the veins around', () => {
    const skill = near(['vein', 'difficult'])
    const d = unit('d', 0, 1)
    expect(atk(skill, d)).toBe(0)
    expect(atk(skill, d, ['plain', 'plain', 'forest'])).toBe(5)
    expect(atk(skill, d, ['plain', 'plain', 'mountain'])).toBe(0)
    expect(atk(skill, d, ['plain', 'plain', 'plain', 'forest'])).toBe(0)
    const all = near(
      ['vein', 'difficult', 'defensive', 'impassable'],
      'unit_or_foe',
    )
    expect(atk(all, d, ['plain', 'plain', 'mountain'])).toBe(5)
    // 2 spaces away from the foe only
    expect(atk(all, d, [], [], ['plain', 'defensive'])).toBe(5)
    const foe = unit('d', 0, 1, {
      passiveb: veins('Stone', undefined, { timing: 'start_of_phase' }),
    })
    expect(atk(skill, foe)).toBe(5)
  })
  it('reads the vein under a unit', () => {
    const on = (by?: string) =>
      passive(
        [change(['atk'], 5, 'unit')],
        {
          if: { type: 'on_vein', who: 'unit', by },
          scope: 'combat',
        },
        'passivea',
      )
    const own = veins('Stone', undefined, { timing: 'start_of_phase' })
    const read = (a: object, d: object) =>
      bonus(start([unit('a', 0, 0, a)], [unit('d', 0, 1, d)]))
    expect(read({ passivea: on() }, {})).toBe(0)
    expect(read({ passivea: on() }, { passiveb: own })).toBe(5)
    expect(read({ passivea: on('unit') }, { passiveb: own })).toBe(0)
    expect(read({ passivea: on('unit'), passiveb: own }, {})).toBe(5)
  })
})
