/** Assists: who moves where, healing, other actions, and what they trigger. */
import { describe, expect, it } from 'vitest'
import type { BattleState, Terrain, UnitSetup } from '../src/index.js'
import { engineWith, skill } from './fixtures.js'

const sword = skill('as sword', { category: 'weapon', might: 10, range: 1 })
const staff = skill('as staff', { category: 'weapon', might: 10, range: 2 })
let count = 0
const assist = (
  effects: object[],
  { clauses = [] as object[], name = '', range = 1 } = {},
) => {
  const id = name || `assist ${count++}`
  return skill(id, { category: 'assist', range }, [
    ...effects.map((e) => ({ effects: [e] })),
    ...clauses,
  ])
}
const passive = (clause: object, category = 'passiveb', more = {}) =>
  skill(`as ${count++}`, { category, ...more }, [clause])
const move = (kind: string, more = {}) => ({
  type: 'assist_move',
  kind,
  ...more,
})
const stats = (type: 'bonus' | 'penalty', value: number, target: object) => ({
  type: type === 'bonus' ? 'grant' : 'inflict',
  items: [{ type, stats: ['atk'], value }],
  target,
})
const again = (who: string) => ({ type: 'another_action', target: { who } })
const heal = (value: unknown, who = 'target_ally') => ({
  type: 'heal',
  value,
  target: { who },
})
const singing = { notes: [{ type: 'sing_or_dance' }] }
const once = { notes: [{ type: 'reminder', text: 'once per turn' }], uses: 1 }

const reposition = assist([move('reposition')])
const smite = assist([move('push', { spaces: 2 })])
const sing = assist([again('target_ally')], { clauses: [singing] })
const rally = assist([stats('bonus', 4, { who: 'target_ally' })], {
  name: 'Rally Test',
})
const mend = assist([heal(10)])

const unit = (
  id: string,
  x: number,
  y: number,
  skills: object = {},
  more: Partial<UnitSetup> = {},
): UnitSetup => ({
  id,
  heroId: 'red',
  skills: { weapon: sword, ...skills },
  position: { x, y },
  stats: { hp: 40, atk: 40, spd: 30, def: 20, res: 20 },
  ...more,
})
const healer = (skills: object, more: Partial<UnitSetup> = {}) =>
  unit('a', 2, 2, { weapon: staff, ...skills }, { heroId: 'healer', ...more })

let { engine } = engineWith()
const start = (
  player: UnitSetup[],
  enemy: UnitSetup[] = [unit('foe', 5, 7)],
  walls: [number, number, Terrain][] = [],
) => {
  engine = engineWith().engine
  const terrain = Array.from({ length: 8 }, () =>
    Array.from({ length: 6 }, (): Terrain => 'plain'),
  )
  for (const [x, y, kind] of walls) terrain[y]![x] = kind
  const map = { width: 6, height: 8, terrain }
  return engine.createBattle({ player, enemy, map }).state
}
const help = (state: BattleState, target = 'b', user = 'a') =>
  engine.apply(state, { type: 'assist', unit: user, target }).state
const get = (state: BattleState, id: string) =>
  state.units.find((u) => u.id === id)!
const at = (state: BattleState, id: string) => {
  const { x, y } = get(state, id).position
  return [x, y]
}

describe('movement', () => {
  it.each([
    ['reposition', {}, [2, 2], [2, 1]],
    ['push', { spaces: 1 }, [2, 2], [2, 4]],
    ['push', { spaces: 2 }, [2, 2], [2, 5]],
    ['pivot', {}, [2, 4], [2, 3]],
    ['draw_back', {}, [2, 1], [2, 2]],
  ])('%s %o', (kind, more, user, target) => {
    const skills = { assist: assist([move(kind, more)]) }
    const state = help(start([unit('a', 2, 2, skills), unit('b', 2, 3)]))
    expect([at(state, 'a'), at(state, 'b')]).toEqual([user, target])
    expect(get(state, 'a').acted).toBe(true)
    expect(get(state, 'b').acted).toBe(false)
  })

  it('swaps', () => {
    const skills = { assist: assist([{ type: 'swap' }]) }
    const state = help(start([unit('a', 2, 2, skills), unit('b', 2, 3)]))
    expect([at(state, 'a'), at(state, 'b')]).toEqual([
      [2, 3],
      [2, 2],
    ])
  })

  it('moves the unit first', () => {
    const state = start([
      unit('a', 2, 1, { assist: reposition }),
      unit('b', 2, 3),
    ])
    expect(() => help(state)).toThrow(/cannot use/)
    const action = { type: 'assist', unit: 'a', target: 'b' } as const
    const { state: next } = engine.apply(state, {
      ...action,
      to: { x: 2, y: 2 },
    })
    expect(at(next, 'b')).toEqual([2, 1])
    expect(engine.reach(state, 'a').assists).toEqual([
      {
        target: 'b',
        from: [{ x: 2, y: 2 }],
      },
    ])
  })

  it('needs a free space the unit can stand on', () => {
    const team = [unit('a', 2, 2, { assist: reposition }), unit('b', 2, 3)]
    expect(() => help(start(team, undefined, [[2, 1, 'mountain']]))).toThrow()
    expect(() => help(start([...team, unit('c', 2, 1)]))).toThrow()
  })

  it('Smite goes over a unit or a mountain, not a wall, else one space', () => {
    const team = [unit('a', 2, 2, { assist: smite }), unit('b', 2, 3)]
    const push = (...args: Parameters<typeof start>) =>
      at(help(start(...args)), 'b')
    expect(push(team, undefined, [[2, 4, 'mountain']])).toEqual([2, 5])
    expect(push(team, [unit('foe', 2, 4)])).toEqual([2, 5])
    expect(push(team, [unit('foe', 2, 5)])).toEqual([2, 4])
    expect(() => push(team, undefined, [[2, 4, 'wall']])).toThrow()
  })
})

describe('who can be helped', () => {
  it('not a foe, not itself, nobody with Isolation', () => {
    const isolate = passive({
      timing: 'start_of_turn',
      effects: [
        {
          type: 'inflict',
          items: [{ type: 'status', status: 'Isolation' }],
          target: { who: 'foes' },
        },
      ],
    })
    const state = start(
      [unit('a', 2, 2, { assist: rally }), unit('b', 2, 3)],
      [unit('foe', 2, 1)],
    )
    expect(() => help(state, 'foe')).toThrow()
    expect(() => help(state, 'a')).toThrow()
    const alone = start([
      unit('a', 2, 2, { assist: rally }),
      unit('b', 2, 3, { passiveb: isolate }),
    ])
    expect(get(help(alone), 'b').bonuses.atk).toBe(4)
    get(alone, 'b').negativeStatuses.push('Isolation')
    expect(() => help(alone)).toThrow()
  })

  it('Sing: only a unit which has acted, without Sing', () => {
    const state = start([
      unit('a', 2, 2, { assist: sing }),
      unit('b', 2, 3),
      unit('c', 1, 2, { assist: sing }),
    ])
    expect(() => help(state)).toThrow()
    const tired = engine.apply(state, {
      type: 'move',
      unit: 'b',
      to: { x: 2, y: 3 },
    }).state
    const next = help(tired)
    expect(get(next, 'b').acted).toBe(false)
    expect(get(next, 'a').acted).toBe(true)
    get(tired, 'c').acted = true
    expect(() => help(tired, 'c')).toThrow()
  })
})

describe('HP', () => {
  it('heals, from the Atk of the healer with its penalties', () => {
    const half = {
      expr: '',
      min: 8,
      formula: { percent: 50, term: { stat: 'atk', of: 'unit' } },
    }
    const state = start([
      healer({ assist: assist([heal(half)]) }),
      unit('b', 2, 3, {}, { hp: 5 }),
    ])
    get(state, 'a').penalties.atk = 6
    const next = help(state)
    expect(get(next, 'b').hp).toBe(22)
    expect(get(next, 'a').penalties.atk).toBe(0)
  })

  it('not when no HP is missing', () => {
    const state = start([healer({ assist: mend }), unit('b', 2, 3)])
    expect(() => help(state)).toThrow()
  })

  it('Reciprocal Aid swaps HP, Rehabilitate counts what is missing', () => {
    const skills = { assist: assist([{ type: 'swap_hp' }]) }
    const swapped = help(
      start([unit('a', 2, 2, skills), unit('b', 2, 3, {}, { hp: 5 })]),
    )
    expect([get(swapped, 'a').hp, get(swapped, 'b').hp]).toEqual([5, 40])
    const rehab = assist([
      { type: 'rehabilitate', min: 7, target: { who: 'target_ally' } },
    ])
    const state = start([
      healer({ assist: rehab }),
      unit('b', 2, 3, {}, { hp: 15 }),
    ])
    expect(get(help(state), 'b').hp).toBe(15 + 7 + 10)
  })

  it('Sacrifice loses what it restored', () => {
    const all = {
      expr: '',
      formula: { sum: [{ stat: 'hp', of: 'unit', at: 'current' }, -1] },
    }
    const sacrifice = assist([heal(all), { type: 'lose_restored_hp' }])
    const state = help(
      start([
        unit('a', 2, 2, { assist: sacrifice }),
        unit('b', 2, 3, {}, { hp: 30 }),
      ]),
    )
    expect([get(state, 'a').hp, get(state, 'b').hp]).toEqual([30, 40])
  })

  it('charges the Special of a staff, and triggers it when it is ready', () => {
    const balm = passive(
      {
        if: { type: 'staff_heal' },
        effects: [{ ...stats('bonus', 4, { who: 'allies' }), scope: 'turn' }],
      },
      'special',
      { cd: 1 },
    )
    const team = [
      healer({ assist: mend, special: balm }),
      unit('b', 2, 3, {}, { hp: 5 }),
      unit('c', 5, 5),
    ]
    const charged = help(start(team))
    expect(get(charged, 'a').cooldown).toBe(0)
    expect(get(charged, 'c').bonuses.atk).toBe(0)
    get(charged, 'a').acted = false
    const triggered = help(charged)
    expect(get(triggered, 'a').cooldown).toBe(1)
    expect(get(triggered, 'c').bonuses.atk).toBe(4)
  })
})

describe('penalties', () => {
  it('become bonuses, when they are greater', () => {
    const command = assist([
      { type: 'neutralize', what: 'penalty_effects', who: 'target_ally' },
      { type: 'penalties_to_bonuses', target: { who: 'target_ally' } },
    ])
    const state = start([unit('a', 2, 2, { assist: command }), unit('b', 2, 3)])
    const b = get(state, 'b')
    Object.assign(b.penalties, { atk: 7, def: 3 })
    b.bonuses.def = 6
    b.negativeStatuses.push('Guard')
    const next = get(help(state), 'b')
    expect(next.bonuses).toEqual({ atk: 7, spd: 0, def: 6, res: 0 })
    expect(next.penalties).toEqual({ atk: 0, spd: 0, def: 0, res: 0 })
    expect(next.negativeStatuses).toEqual([])
  })
})

describe('what an Assist triggers', () => {
  const used = (kinds: string[], targets_unit = false) => ({
    type: 'assist_used',
    kinds,
    targets_unit,
  })

  it('another action, once per turn', () => {
    const more = passive({
      if: used(['Rally', 'movement']),
      effects: [again('unit')],
      ...once,
      uses_per: 'turn',
    })
    const team = [
      unit('a', 2, 2, { assist: rally, passiveb: more }),
      unit('b', 2, 3),
    ]
    const first = help(start(team))
    expect(get(first, 'a').acted).toBe(false)
    const second = help(first)
    expect(get(second, 'a').acted).toBe(true)
  })

  it('only for the kinds named, by or on the unit', () => {
    const link = passive({
      if: used(['movement'], true),
      effects: [
        stats('bonus', 6, { who: 'unit_and_target', scope: 'turn' }),
        stats('penalty', -5, {
          who: 'foes',
          within: 2,
          of: 'unit_and_target',
          scope: 'next_action',
        }),
      ],
    })
    const foes = [unit('near', 2, 0), unit('far', 5, 7)]
    const linked = { passiveb: link }
    const moved = help(
      start(
        [unit('a', 2, 2, { assist: reposition }), unit('b', 2, 3, linked)],
        foes,
      ),
    )
    // b is at (2, 1) now
    expect(moved.units.map((u) => u.bonuses.atk)).toEqual([6, 6, 0, 0])
    expect(moved.units.map((u) => u.penalties.atk)).toEqual([0, 0, 5, 0])
    const rallied = help(
      start([unit('a', 2, 2, { assist: rally, ...linked }), unit('b', 2, 3)]),
    )
    expect(rallied.units.map((u) => u.bonuses.atk)).toEqual([0, 4, 0])
  })

  it('allies around both units', () => {
    const around = passive({
      if: used(['Rally'], true),
      effects: [
        stats('bonus', 6, {
          who: 'allies',
          within: 1,
          of: 'unit_and_target',
          include: 'unit_and_target',
          scope: 'turn',
        }),
      ],
    })
    const state = help(
      start([
        unit('a', 2, 2, { assist: rally, passiveb: around }),
        unit('b', 2, 3),
        unit('c', 2, 4),
        unit('d', 5, 5),
      ]),
    )
    expect(state.units.map((u) => u.bonuses.atk)).toEqual([6, 6, 6, 0, 0])
  })

  it('Canto', () => {
    const canto = passive({
      effects: [{ type: 'keyword', keyword: 'Canto (1)' }],
    })
    const state = help(
      start([
        unit('a', 2, 2, { assist: rally, passiveb: canto }),
        unit('b', 2, 3),
      ]),
    )
    expect(state.canto?.unit).toBe('a')
  })

  it('after Canto, another action if the unit used an Assist', () => {
    const skills = {
      assist: rally,
      passiveb: passive({
        effects: [{ type: 'keyword', keyword: 'Canto (1)' }],
      }),
      passivec: passive(
        {
          timing: 'after_canto',
          if: { type: 'assist_used_this_turn', who: 'unit' },
          effects: [again('unit'), { type: 're_enable_canto' }],
          ...once,
          uses_per: 'turn',
        },
        'passivec',
      ),
    }
    const state = help(start([unit('a', 2, 2, skills), unit('b', 2, 3)]))
    const next = engine.apply(state, {
      type: 'move',
      unit: 'a',
      to: { x: 1, y: 2 },
    }).state
    expect(get(next, 'a')).toMatchObject({ acted: false, cantoUsed: false })
  })
})

it('gives another action after combat, once per turn', () => {
  const galeforce = passive({
    timing: 'after_combat',
    if: { type: 'initiates', who: 'unit' },
    effects: [again('unit')],
    ...once,
    uses_per: 'turn',
  })
  const state = start(
    [unit('a', 2, 2, { passiveb: galeforce })],
    [unit('foe', 2, 3, {}, { stats: { hp: 99 } })],
  )
  const attack = { type: 'attack', unit: 'a', target: 'foe' } as const
  const first = engine.apply(state, attack).state
  expect(get(first, 'a').acted).toBe(false)
  expect(get(engine.apply(first, attack).state, 'a').acted).toBe(true)
})

it('another action from an Assist, "not again for 2 turns after triggering"', () => {
  const shield = assist([], {
    clauses: [
      {
        if: { type: 'turn', op: '≥', value: 2 },
        effects: [again('unit')],
        uses: 1,
        uses_per: 'three_turns',
      },
    ],
  })
  let state = start([unit('a', 2, 2, { assist: shield }), unit('b', 2, 3)])
  const turns: number[] = []
  while (state.turn < 7) {
    const { turn } = state
    state = engine.apply(state, {
      type: 'assist',
      unit: 'a',
      target: 'b',
    }).state
    if (!get(state, 'a').acted) turns.push(turn)
    state = engine.apply(state, { type: 'end_phase' }).state
    state = engine.apply(state, { type: 'end_phase' }).state
  }
  expect(turns).toEqual([2, 4, 6])
})
