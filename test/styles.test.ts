/** Styles; the sources are in docs/rules.md. */
import { describe, expect, it } from 'vitest'
import type { Action, BattleState, UnitSetup } from '../src/types.js'
import { engineWith, skill } from './fixtures.js'

const style = (name: string, body: object[], more: object = {}) => ({
  style: name,
  kind: 'Style',
  body,
  ...more,
})
const effect = (type: string, more: object = {}) => ({
  effects: [{ type, ...more }],
})
const rule = (...rules: string[]) => ({ rule: rules[0], rules })
const weapon = (id: string, range: number, body: object[] = [], name = id) =>
  skill(id, { name, category: 'weapon', might: 5, range }, body)

const REACH_2 = [
  effect('attack_range', { range: 2 }),
  effect('style_bulwark', { within: 'range' }),
  effect('style_counter', { armored: 1, same_distance: true }),
  rule('no_movement_effects'),
]
const AREA = [
  effect('attack_area', { within: 5, rows: 3 }),
  effect('no_damage'),
  rule('style_no_move', 'style_no_structures'),
  rule('style_no_canto_remaining'),
  effect('style_counter', { armored: 'any', same_distance: true }),
]
const ONCE = rule('style_once_per_turn')

weapon('blade', 1)
weapon('bow', 2)
weapon('counter', 1, [effect('counter_any_range', { who: 'unit' })])
weapon('reach', 1, [style('Reach', [...REACH_2, ONCE])])
weapon('area', 1, [style('Area', [...AREA, ONCE])])
weapon('late', 1, [
  style('Late', [
    ...REACH_2,
    rule('style_not_on_turn_1'),
    rule('style_cooldown_2_turns'),
  ]),
])
weapon(
  'arcane',
  1,
  [
    style(
      'Arcane',
      [effect('attack_range', { range: 2, arcane_range: 3 }), ONCE],
      { kind: 'Arcane Style' },
    ),
  ],
  'Arcane Edge',
)
weapon('twice', 1, [
  style('Twice', [
    effect('attack_range', { range: 2 }),
    { scope: 'combat', ...effect('attacks_twice', { who: 'unit' }) },
  ]),
])
weapon('capped', 1, [
  style('Capped', [
    effect('attack_range', { range: 2 }),
    {
      scope: 'combat',
      uses: 1,
      uses_per: 'turn',
      ...effect('damage_cap', { value: 1, on: 'first' }),
    },
  ]),
])
skill('other', { category: 'passivea' }, [style('Other', [...REACH_2, ONCE])])
skill('hit-and-run', { category: 'passiveb' }, [
  {
    if: { type: 'initiates', who: 'unit' },
    timing: 'after_combat',
    effects: [{ type: 'move_away', who: 'unit', value: 1 }],
  },
])
weapon('mounted', 1, [
  style('Mounted', [
    effect('attack_range', { range: 2 }),
    effect('triangle_advantage', { moves: ['infantry'] }),
  ]),
])
weapon('green', 1, [
  style('Green', [
    effect('attack_range', { range: 2 }),
    effect('counts_as_color', { color: 'green' }),
  ]),
])
skill('st-heal', { category: 'assist', range: 1 }, [
  effect('heal', { value: 10, target: { who: 'target_ally' } }),
])
skill('st-far', { category: 'passivec' }, [
  style('Far', [
    effect('assist_area', { within: 5, rows: 3 }),
    rule('style_no_move'),
    ONCE,
  ]),
])
skill('st-canto', { category: 'passiveb' }, [
  effect('keyword', { keyword: 'Canto (Rem.)' }),
])
skill('st-bulwark', { category: 'passiveb' }, [
  effect('obstruct', { who: 'foes', range: 1, within: 1 }),
])
skill('SID_比翼ヘクトル', { category: 'duo' }, [
  effect('another_action', { target: { who: 'unit' } }),
])
skill(
  'st-give',
  { category: 'passivec' },
  [
    {
      timing: 'start_of_turn',
      ...effect('grant', {
        items: [{ type: 'status', status: 'Given' }],
        target: { who: 'unit' },
      }),
    },
  ],
  '',
  {
    Given: [
      style('Given', [
        effect('style_range', { range: 1 }),
        effect('attack_range', { range: 2 }),
        rule('style_ends_status'),
      ]),
    ],
  },
)

const { engine } = engineWith()
const at = (
  id: string,
  x: number,
  y: number,
  wielded = 'blade',
  more: Partial<UnitSetup> = {},
): UnitSetup => ({
  id,
  heroId: 'red',
  skills: { weapon: wielded },
  position: { x, y },
  ...more,
})
const battle = (player: UnitSetup[], enemy: UnitSetup[]) =>
  engine.createBattle({ player, enemy }).state
const unit = (state: BattleState, id: string) =>
  state.units.find((u) => u.id === id)!
const attack = (more: object = {}): Extract<Action, { type: 'attack' }> => ({
  type: 'attack',
  unit: 'a',
  target: 'd',
  style: true,
  ...more,
})
const counters = (state: BattleState) =>
  engine.preview(state, attack()).sequence.some((hit) => hit.by === 'd')
const nextTurn = (state: BattleState) =>
  [1, 2].reduce((s) => engine.apply(s, { type: 'end_phase' }).state, state)

describe('Styles which change the Range', () => {
  const state = battle([at('a', 2, 0, 'reach')], [at('d', 2, 2)])

  it('attack from further, only when the Style is chosen', () => {
    expect(counters(state)).toBe(false)
    expect(() => engine.preview(state, attack({ style: false }))).toThrow(
      'not in the range',
    )
  })

  it('tell what the unit can do with it', () => {
    const { style, attacks } = engine.reach(state, 'a')
    expect(style).toMatchObject({ name: 'Reach', ready: true })
    const from = (list: typeof attacks) =>
      list.find((o) => o.target === 'd')!.from
    expect(from(style!.attacks)).toContainEqual({ x: 2, y: 0 })
    expect(from(attacks)).not.toContainEqual({ x: 2, y: 0 })
  })

  // seen in game
  it('break structures at the Range of the Style only', () => {
    const { state: s } = engine.createBattle({
      map: {
        width: 3,
        height: 3,
        terrain: [
          ['plain', 'breakable', 'breakable'],
          ['wall', 'wall', 'wall'],
          ['plain', 'plain', 'plain'],
        ],
      },
      player: [at('a', 0, 0, 'reach')],
      enemy: [at('d', 2, 2)],
    })
    const { breaks, style } = engine.reach(s, 'a')
    expect(breaks.map((b) => b.at)).toEqual([{ x: 1, y: 0 }])
    expect(style!.breaks.map((b) => b.at)).toEqual([{ x: 2, y: 0 }])
  })

  it.each([
    ['a foe with Range = 1', { weapon: 'blade' }, 'red', false],
    ['a foe with the Range of the distance', { weapon: 'bow' }, 'red', true],
    ['an armored foe with Range = 1', { weapon: 'blade' }, 'blue', true],
    ['a foe which reaches any distance', { weapon: 'counter' }, 'red', true],
  ])('counterattack of %s', (_, skills, heroId, expected) => {
    const foe = at('d', 2, 2, '', { skills, heroId })
    const s = battle([at('a', 2, 0, 'reach')], [foe])
    expect(counters(s)).toBe(expected)
  })

  it('are used once per turn, and are over with the action', () => {
    const after = engine.apply(state, attack())
    expect(after.events).toContainEqual(
      expect.objectContaining({ type: 'style', unit: 'a', style: 'Reach' }),
    )
    expect(unit(after.state, 'a').styleActive).toBe(false)
    expect(engine.reach(after.state, 'a').style!.ready).toBe(false)
    expect(engine.reach(nextTurn(after.state), 'a').style!.ready).toBe(true)
  })

  it('do not change the state for a preview', () => {
    engine.preview(state, attack())
    expect(unit(state, 'a').styleActive).toBe(false)
  })

  it('skip the movement after combat', () => {
    const run = { weapon: 'reach', passiveb: 'hit-and-run' }
    const s = battle([at('a', 2, 1, '', { skills: run })], [at('d', 2, 3)])
    const end = (action: Action) =>
      unit(engine.apply(s, action).state, 'a').position
    expect(end(attack())).toEqual({ x: 2, y: 1 })
    expect(end(attack({ style: false, to: { x: 2, y: 2 } }))).toEqual({
      x: 2,
      y: 1,
    })
  })

  it('apply their effects in combat only when used', () => {
    const s = battle([at('a', 2, 0, 'twice')], [at('d', 2, 2)])
    const hits = (action: Extract<Action, { type: 'attack' }>) =>
      engine.preview(s, action).sequence.filter((h) => h.by === 'a').length
    expect(hits(attack())).toBe(2)
    expect(hits(attack({ style: false, to: { x: 2, y: 1 } }))).toBe(1)
  })
})

describe('Styles which cannot be used at first', () => {
  it('wait for the turn 2, then skip two turns', () => {
    let state = battle([at('a', 2, 0, 'late')], [at('d', 2, 2)])
    const ready = () => engine.reach(state, 'a').style!.ready
    expect(ready()).toBe(false)
    expect(() => engine.apply(state, attack())).toThrow('on this turn')
    state = nextTurn(state)
    expect(ready()).toBe(true)
    state = nextTurn(engine.apply(state, attack()).state)
    expect([state.turn, ready()]).toEqual([3, false])
    state = nextTurn(state)
    expect([state.turn, ready()]).toEqual([4, false])
    state = nextTurn(state)
    expect([state.turn, ready()]).toEqual([5, true])
  })
})

describe('Styles which attack in an area', () => {
  const state = battle(
    [at('a', 2, 0, 'area')],
    [at('d', 3, 4), at('far', 4, 3)],
  )

  it('attack from the space of the unit, without damage', () => {
    const { style } = engine.reach(state, 'a')
    expect(style!.attacks).toEqual([{ target: 'd', from: [{ x: 2, y: 0 }] }])
    const forecast = engine.preview(state, attack())
    expect(forecast.sequence.every((hit) => hit.damage === 0)).toBe(true)
  })

  it('do not let the unit move', () => {
    expect(() => engine.apply(state, attack({ to: { x: 2, y: 1 } }))).toThrow()
  })
})

describe('Two Styles', () => {
  const styleOf = (skills: object) =>
    engine.reach(battle([at('a', 2, 0, '', { skills })], [at('d', 2, 2)]), 'a')
      .style?.name

  it('disable each other', () => {
    expect(styleOf({ weapon: 'reach', passivea: 'other' })).toBeUndefined()
  })

  it('of an arcane weapon give way to the other one', () => {
    expect(styleOf({ weapon: 'arcane' })).toBe('Arcane')
    expect(styleOf({ weapon: 'arcane', passivea: 'other' })).toBe('Other')
  })

  it('of an arcane weapon reach further', () => {
    const s = battle([at('a', 2, 0, 'arcane')], [at('d', 2, 3)])
    expect(() => engine.preview(s, attack())).not.toThrow()
  })
})

describe('Effects "first combat per turn" of a Style', () => {
  it('count once', () => {
    const s = battle([at('a', 2, 0, 'capped')], [at('d', 2, 2, 'bow')])
    const taken = (state: BattleState) =>
      engine.preview(state, attack()).sequence.find((h) => h.by === 'd')!.damage
    expect(taken(s)).toBe(1)
    const after = engine.apply(s, attack()).state
    unit(after, 'a').acted = false
    expect(taken(after)).toBeGreaterThan(1)
  })
})

describe('Styles and the rest of the map', () => {
  it('leave no movement for Canto to a unit which stayed', () => {
    const canto = (wielded: string, style: boolean) => {
      const skills = { weapon: wielded, passiveb: 'st-canto' }
      const foe = at('d', 2, 1)
      const s = battle([at('a', 2, 0, '', { skills })], [foe])
      return engine.apply(s, attack({ style })).state.canto
    }
    expect(canto('area', true)).toBeNull()
    expect(canto('area', false)).not.toBeNull()
  })

  it('are stopped by Bulwark within the Range of the Style', () => {
    const wall = { weapon: 'blade', passiveb: 'st-bulwark' }
    const s = battle(
      [at('a', 2, 0, 'reach')],
      [at('d', 2, 3, '', { skills: wall })],
    )
    const { style, moves } = engine.reach(s, 'a')
    const has = (list: typeof moves) =>
      list.some(({ to }) => to.x === 2 && to.y === 2)
    expect(has(moves)).toBe(true)
    expect(has(style!.moves)).toBe(false)
  })

  it('let the Duo Skill come only after the action', () => {
    const duo = at('a', 2, 0, 'reach', { heroId: 'PID_比翼ヘクトル' })
    const s = battle([duo], [at('d', 2, 2)])
    expect(engine.reach(s, 'a').duo).toBe(false)
    expect(engine.reach(engine.apply(s, attack()).state, 'a').duo).toBe(true)
  })
})

describe('A Style given by a status', () => {
  const given = (wielded: string, more: object = {}) =>
    battle(
      [
        at('a', 2, 0, '', {
          skills: { weapon: wielded, passivec: 'st-give', ...more },
        }),
      ],
      [at('d', 2, 2)],
    )

  it('goes away once used', () => {
    const s = given('blade')
    expect(engine.reach(s, 'a').style).toMatchObject({ name: 'Given' })
    expect(engine.reach(engine.apply(s, attack()).state, 'a').style).toBeNull()
  })

  it('gives way to the Style of a skill, and needs its Range', () => {
    expect(engine.reach(given('reach'), 'a').style!.name).toBe('Reach')
    expect(engine.reach(given('bow'), 'a').style).toBeNull()
  })
})

describe('Styles and the weapon triangle', () => {
  it('change the advantage for this attack', () => {
    const damage = (wielded: string, use = true) => {
      const s = battle([at('a', 2, 1, wielded)], [at('d', 2, 3)])
      const to = { x: 2, y: use ? 1 : 2 }
      return engine.preview(s, attack({ style: use, to })).sequence[0]!.damage
    }
    const neutral = damage('mounted', false)
    expect(damage('reach')).toBe(neutral)
    expect(damage('mounted')).toBeGreaterThan(neutral)
    // red against green, the other way round
    expect(damage('green')).toBeLessThan(neutral)
  })
})

describe('Styles for an Assist', () => {
  const skills = { weapon: 'blade', assist: 'st-heal', passivec: 'st-far' }
  const state = battle(
    [at('a', 2, 0, '', { skills }), at('b', 3, 4, 'blade', { hp: 5 })],
    [at('d', 2, 1)],
  )

  it('help further, and do not attack', () => {
    const { style, assists } = engine.reach(state, 'a')
    expect(style!.assists.map((o) => o.target)).toEqual(['b'])
    expect(style!.attacks).toEqual([])
    expect(assists.flatMap((o) => o.from)).not.toContainEqual({ x: 2, y: 0 })
    const after = engine.apply(state, {
      type: 'assist',
      unit: 'a',
      target: 'b',
      style: true,
    }).state
    expect(unit(after, 'b').hp).toBe(15)
    expect(() => engine.apply(state, attack())).toThrow('for this action')
  })
})
