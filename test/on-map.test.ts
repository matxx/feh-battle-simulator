/** What skills do on the map around a combat, an Assist or Canto. */
import { describe, expect, it } from 'vitest'
import type { Action, BattleState, UnitSetup } from '../src/index.js'
import { engineWith, skill } from './fixtures.js'

const ALL = ['atk', 'spd', 'def', 'res']
let count = 0
const passive = (sentences: object[], category = 'passiveb') =>
  skill(`om ${count++}`, { category }, sentences)
const keyword = (name: string) => ({
  effects: [{ type: 'keyword', keyword: name }],
})
const again = (who: string) => ({ type: 'another_action', target: { who } })
const once = {
  notes: [{ type: 'reminder', text: 'once per turn' }],
  uses: 1,
  uses_per: 'turn',
}
const whenCanto = (effect: object, more = {}) => ({
  if: { type: 'canto_triggers' },
  effects: [effect],
  ...more,
})
const give = (
  type: string,
  stats: string[],
  value: unknown,
  target: object,
) => ({
  type: type === 'bonus' ? 'grant' : 'inflict',
  items: [{ type, stats, value }],
  target,
})

const sword = skill('om sword', { category: 'weapon', might: 10, range: 1 })
const staff = skill('om staff', { category: 'weapon', might: 10, range: 2 })
const reposition = skill('om reposition', { category: 'assist', range: 1 }, [
  { effects: [{ type: 'assist_move', kind: 'reposition' }] },
])
const sing = skill('om sing', { category: 'assist', range: 1 }, [
  { effects: [again('target_ally')] },
  { notes: [{ type: 'sing_or_dance' }] },
])
const canto = passive([keyword('Canto (2)')], 'passivec')
const cantoWith = (name: string) =>
  passive([whenCanto({ type: 'keyword', keyword: name })])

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
  stats: { hp: 60, atk: 40, spd: 30, def: 20, res: 20 },
  ...more,
})
/** A foe next to `a`, which is in (2, 2). */
const foe = unit('foe', 2, 3)

let { engine } = engineWith()
const start = (player: UnitSetup[], enemy: UnitSetup[] = [foe]) => {
  engine = engineWith().engine
  return engine.createBattle({ player, enemy }).state
}
const run = (state: BattleState, ...actions: Action[]) =>
  actions.reduce((s, action) => engine.apply(s, action).state, state)
const get = (state: BattleState, id: string) =>
  state.units.find((u) => u.id === id)!
const at = (state: BattleState, id: string) => {
  const { x, y } = get(state, id).position
  return [x, y]
}
const attack: Action = { type: 'attack', unit: 'a', target: 'foe' }
const wait = (id: string, x: number, y: number): Action => ({
  type: 'move',
  unit: id,
  to: { x, y },
})

describe('after the combat of an ally', () => {
  const near = { type: 'ally_initiates', within: 3 }
  const after = (condition: object, effect: object) =>
    passive([
      {
        timing: 'after_ally_combat',
        if: condition,
        effects: [effect],
        ...once,
      },
    ])

  it('gives it another action, once per turn', () => {
    const passiveb = after(near, again('that_ally'))
    const state = run(
      start([unit('a', 2, 2), unit('b', 0, 2, { passiveb })]),
      attack,
    )
    expect(get(state, 'a').acted).toBe(false)
    expect(get(run(state, attack), 'a').acted).toBe(true)
  })

  it('needs the ally to be near, or to be the support partner', () => {
    const acted = (condition: object, supported = false) => {
      const passiveb = after(condition, again('that_ally'))
      const { engine } = engineWith()
      const { state } = engine.createBattle({
        player: [
          unit('a', 2, 2),
          unit('b', 5, 7, { passiveb }, { heroId: 'blue' }),
        ],
        enemy: [foe],
        ...(supported && {
          supports: [{ units: ['a', 'b'], rank: 'S' as const }],
        }),
      })
      return get(engine.apply(state, attack).state, 'a').acted
    }
    const partner = { ...near, or_partner: true }
    expect(acted(near, true)).toBe(true)
    expect(acted(partner)).toBe(true)
    expect(acted(partner, true)).toBe(false)
  })

  it('is not spent when the ally already has another action', () => {
    const passiveb = after(near, again('that_ally'))
    const own = passive([
      { timing: 'after_combat', effects: [again('unit')], ...once },
    ])
    const state = start([
      unit('a', 2, 2, { passiveb: own }),
      unit('b', 0, 2, { passiveb }),
    ])
    const second = run(state, attack, attack)
    expect(get(run(state, attack), 'b').usedThisTurn).toEqual([])
    expect(get(second, 'a').acted).toBe(false)
    expect(get(run(second, attack), 'a').acted).toBe(true)
  })

  it('gives another action to the unit only if it has acted', () => {
    const condition = { all: [{ type: 'acted', who: 'unit' }, near] }
    const passiveb = after(condition, again('unit'))
    const state = start([unit('a', 2, 2), unit('b', 0, 2, { passiveb })])
    const later = run(state, wait('b', 0, 1), attack)
    expect(get(later, 'b').acted).toBe(false)
    expect(get(run(state, attack), 'b').usedThisTurn).toEqual([])
  })
})

describe('after the movements which follow a combat', () => {
  const storm = passive([
    {
      timing: 'after_combat',
      if: { type: 'near_ally', who: 'unit', within: 1, negated: true },
      effects: [again('unit')],
      uses: 1,
      uses_per: 'turn',
      notes: [{ type: 'after_movements' }],
    },
  ])
  const hitAndRun = passive(
    [
      {
        timing: 'after_combat',
        effects: [{ type: 'move_away', who: 'unit', value: 1 }],
      },
    ],
    'passivec',
  )

  it('reads where the unit is then', () => {
    const acted = (skills: object, x: number, y: number) => {
      const state = start([unit('a', 2, 2, skills), unit('b', x, y)])
      return get(run(state, attack), 'a').acted
    }
    const both = { passiveb: storm, passivec: hitAndRun }
    expect(acted({ passiveb: storm }, 1, 2)).toBe(true)
    expect(acted(both, 1, 2)).toBe(false)
    expect(acted({ passiveb: storm }, 2, 0)).toBe(false)
    expect(acted(both, 2, 0)).toBe(true)
  })

  it('counts once for the whole combat', () => {
    const state = start([unit('a', 2, 2, { passiveb: storm })])
    expect(get(run(state, attack), 'a').acted).toBe(false)
    expect(get(run(state, attack, attack), 'a').acted).toBe(true)
  })
})

describe('Blazing Lion', () => {
  it('applies its Divine Vein even when the unit is defeated, if its Special triggered', () => {
    const special = skill('om blaze', { category: 'special', cd: 2 }, [
      {
        timing: 'special_triggers',
        effects: [{ type: 'damage', value: 1 }],
      },
      {
        timing: 'after_combat',
        effects: [
          {
            type: 'apply_vein',
            vein: 'Flame',
            area: { of: 'foe', within: 1 },
            turns: 1,
          },
        ],
        notes: [{ type: 'not_if_defeated_without_special' }],
      },
    ])
    const veins = (hp: number, cooldown: number) => {
      const state = start([unit('a', 2, 2, { special }, { hp, cooldown })])
      const end = run(state, attack)
      return [get(end, 'a').hp > 0, end.veins.length > 0]
    }
    expect(veins(60, 2)).toEqual([true, true])
    expect(veins(1, 0)).toEqual([false, true])
    expect(veins(1, 2)).toEqual([false, false])
  })
})

describe('Canto with an Assist', () => {
  const help = (to: [number, number]): Action => ({
    type: 'assist',
    unit: 'a',
    target: 'b',
    to: { x: to[0], y: to[1] },
  })

  it.each([
    ['Reposition', [2, 1], [1, 1], [3, 1]],
    ['Shove', [2, 1], [1, 1], [0, 1]],
    ['Distant Swap', [3, 1], [1, 1], [3, 1]],
    ['Foul Play', [4, 1], [1, 1], [4, 1]],
  ] as const)('%s', (name, from, ally, to) => {
    const skills = { passiveb: cantoWith(name), passivec: canto }
    const state = start(
      [unit('a', from[0], from[1] + 1, skills), unit('b', ally[0], ally[1])],
      [unit('foe', from[0], from[1] + 2)],
    )
    const during = run(state, attack)
    expect(engine.reach(during, 'a').assists).toEqual([
      expect.objectContaining({
        target: 'b',
        from: expect.arrayContaining([{ x: from[0], y: from[1] }]),
      }),
    ])
    const end = run(during, help([from[0], from[1]]))
    expect(at(end, 'b')).toEqual(to)
    expect(end.canto).toBeNull()
    expect(get(end, 'a').acted).toBe(true)
    expect(get(end, 'a').assists.used).toBe(0)
  })

  it('is optional, and nothing without Canto', () => {
    const skills = { passiveb: cantoWith('Reposition') }
    const allies = (more: object) =>
      start([unit('a', 2, 2, { ...skills, ...more }), unit('b', 1, 1)])
    expect(run(allies({}), attack).canto).toBeNull()
    const moved = run(allies({ passivec: canto }), attack, wait('a', 2, 1))
    expect([at(moved, 'a'), at(moved, 'b')]).toEqual([
      [2, 1],
      [1, 1],
    ])
  })

  it('does nothing with two such skills', () => {
    const skills = {
      passivea: passive([keyword('Canto (2)')], 'passivea'),
      passiveb: cantoWith('Reposition'),
      passivec: passive(
        [whenCanto({ type: 'keyword', keyword: 'Smite' })],
        'passivec',
      ),
    }
    const state = run(start([unit('a', 2, 2, skills), unit('b', 1, 1)]), attack)
    expect(state.canto).not.toBeNull()
    expect(engine.reach(state, 'a').assists).toEqual([])
    expect(() => run(state, help([2, 1]))).toThrow('cannot help')
  })

  it('triggers for a unit which cannot move', () => {
    const skills = { passiveb: cantoWith('Reposition'), passivec: canto }
    const around: [number, number][] = [
      [1, 2],
      [3, 2],
      [2, 3],
    ]
    const foes = around.map(([x, y], i) => unit(i ? `e${i}` : 'foe', x, y))
    const state = run(
      start(
        [unit('a', 2, 2, skills), unit('b', 2, 1)],
        [
          ...foes.slice(0, 2),
          unit('e3', 2, 0),
          unit('e4', 1, 1),
          unit('e5', 3, 1),
        ],
      ),
      attack,
    )
    expect(at(run(state, help([2, 2])), 'b')).toEqual([2, 3])
  })

  it('sings once per turn, with the Canto of another skill', () => {
    const special = (clause: object) =>
      skill(`om ${count++}`, { category: 'special', cd: 4 }, [
        keyword('Canto (2)'),
        whenCanto({ type: 'canto_refresh' }, clause),
      ])
    const song = (note: object) => ({
      special: special({ uses: 1, uses_per: 'turn', notes: [note] }),
    })
    const songs = song({ type: 'other_canto' })
    const after = (skills: object) =>
      run(
        start([unit('a', 2, 2, skills), unit('b', 1, 1)]),
        wait('b', 1, 1),
        attack,
      )
    const alone = after(songs)
    expect(alone.canto).not.toBeNull()
    expect(engine.reach(alone, 'a').assists).toEqual([])
    const state = after({ ...songs, passivec: canto })
    expect(get(run(state, help([2, 1])), 'b').acted).toBe(false)
    // the text of this note, in older data: not executed without its restriction
    const text =
      'can be triggered by any Canto effect other than the Canto effect from this Special'
    const older = after({ ...song({ type: 'text', text }), passivec: canto })
    expect(older.canto).not.toBeNull()
    expect(engine.reach(older, 'a').assists).toEqual([])
  })
})

describe('Assists', () => {
  const byUnit = { type: 'assist_used', kinds: ['any'] }
  const help: Action = { type: 'assist', unit: 'a', target: 'b' }

  it('does not charge the Special with a frozen cooldown', () => {
    const mend = skill('om mend', { category: 'assist', range: 1 }, [
      {
        effects: [{ type: 'heal', value: 10, target: { who: 'target_ally' } }],
      },
    ])
    const special = skill('om special', { category: 'special', cd: 3 })
    const frozen = passive([
      { if: byUnit, effects: [{ type: 'cooldown_frozen', who: 'unit' }] },
    ])
    const cooldown = (skills: object) => {
      const more = { heroId: 'healer' }
      const kit = { weapon: staff, assist: mend, special, ...skills }
      const state = start([
        unit('a', 2, 2, kit, more),
        unit('b', 1, 2, {}, { hp: 5 }),
      ])
      return get(run(state, help), 'a').cooldown
    }
    expect([cooldown({}), cooldown({ passiveb: frozen })]).toEqual([2, 3])
  })

  it('inflicts on the nearest foes to each unit, and on the Saviors around them', () => {
    const saves = passive(
      [
        {
          if: { type: 'foe_attacks_ally', within: 2, range: 2 },
          effects: [{ type: 'keyword', keyword: 'Savior' }],
        },
      ],
      'passivec',
    )
    const target = {
      who: 'nearest_foes',
      within: 4,
      of: 'unit_and_target',
      splash: 2,
      splash_savior_skill: true,
    }
    const passiveb = passive([
      {
        if: { type: 'assist_used', kinds: ['movement'] },
        effects: [give('penalty', ['atk'], -7, target)],
      },
    ])
    const state = start(
      [unit('a', 2, 2, { assist: reposition, passiveb }), unit('b', 1, 2)],
      [
        unit('near', 3, 4),
        unit('saves', 4, 5, { passivec: saves }),
        unit('beside', 3, 5),
        unit('far', 5, 7),
      ],
    )
    const penalties = run(state, help).units.map((u) => u.penalties.atk)
    expect(penalties).toEqual([0, 0, 7, 7, 0, 0])
  })

  it('gives the highest bonus to every stat', () => {
    const formula = { highest: 'bonus', of: 'target_ally' }
    const value = { expr: 'highest bonus on target ally', formula }
    const weapon = skill('om lyre', { category: 'weapon', range: 1 }, [
      {
        if: { type: 'refresh_used' },
        effects: [give('bonus', ALL, value, { who: 'target' })],
      },
    ])
    const own = passive([
      {
        timing: 'start_of_turn',
        effects: [give('bonus', ['def'], 6, { who: 'unit' })],
      },
    ])
    const state = start([
      unit('a', 2, 2, { weapon, assist: sing }),
      unit('b', 1, 2, { passiveb: own }),
    ])
    const end = run(state, wait('b', 1, 2), help)
    expect(get(end, 'b').bonuses).toEqual({ atk: 6, spd: 6, def: 6, res: 6 })
  })

  it('exchanges the bonuses of both units', () => {
    const gift = (from: unknown, who: string) => ({
      type: 'copy_bonuses',
      from,
      with_stats: true,
      target: { who },
    })
    const assist = skill('om exchange', { category: 'assist', range: 1 }, [
      {
        effects: [
          gift('unit', 'target_ally'),
          gift({ who: 'target_ally' }, 'unit'),
        ],
      },
    ])
    const own = (stat: string) =>
      passive([
        {
          timing: 'start_of_turn',
          effects: [give('bonus', [stat], 6, { who: 'unit' })],
        },
      ])
    const state = run(
      start([
        unit('a', 2, 2, { assist, passiveb: own('atk') }),
        unit('b', 1, 2, { passiveb: own('spd') }),
      ]),
      help,
    )
    const both = { atk: 6, spd: 6, def: 0, res: 0 }
    expect(['a', 'b'].map((id) => get(state, id).bonuses)).toEqual([both, both])
  })
})

describe('movement', () => {
  it('loses the extra movement of its skill to Stall', () => {
    const skills = {
      passiveb: passive([
        {
          timing: 'start_of_turn',
          effects: [
            {
              type: 'extra_movement',
              value: 1,
              target: { who: 'unit' },
            },
          ],
        },
        {
          timing: 'after_start_of_turn',
          if: { type: 'status_active', who: 'unit', status: 'Stall' },
          effects: [{ type: 'neutralize_extra_movement' }],
        },
      ]),
    }
    const stall = passive(
      [
        {
          timing: 'start_of_turn',
          effects: [
            {
              type: 'inflict',
              items: [{ type: 'status', status: 'Stall' }],
              target: { who: 'unit' },
            },
          ],
        },
      ],
      'passivec',
    )
    const spaces = (more: object) => {
      const state = start([unit('a', 2, 2, { ...skills, ...more })])
      return engine.reach(state, 'a').movement
    }
    expect([spaces({}), spaces({ passivec: stall })]).toEqual([3, 2])
  })

  it('moves through foes once an ally fought', () => {
    const passiveb = passive([
      {
        if: { type: 'ally_on_map', entered_combat: true },
        effects: [{ type: 'pass' }],
      },
    ])
    const state = start(
      [unit('a', 5, 3), unit('b', 0, 0, { passiveb })],
      [unit('foe', 5, 4), unit('e1', 1, 0), unit('e2', 0, 1)],
    )
    const moves = (s: BattleState) => engine.reach(s, 'b').moves.length
    expect(moves(state)).toBe(1)
    expect(moves(run(state, attack))).toBeGreaterThan(1)
  })
})

describe('statuses of the team', () => {
  const status = (name: string, who: object) => ({
    type: 'grant',
    items: [{ type: 'status', status: name }],
    target: who,
  })

  it('extends Dual Strike to 2 spaces', () => {
    skill('om definitions', {}, [], '', {
      'Dual Strike': [
        {
          if: {
            type: 'near_ally',
            who: 'unit',
            within: 1,
            status: 'Dual Strike',
          },
          effects: [{ type: 'attacks_twice', who: 'unit' }],
        },
      ],
    })
    const own = passive([
      {
        timing: 'start_of_turn',
        effects: [status('Dual Strike', { who: 'unit' })],
      },
    ])
    const extended = passive(
      [
        {
          effects: [
            { type: 'extended_status', status: 'Dual Strike', within: 2 },
          ],
        },
      ],
      'passivec',
    )
    const strikes = (x: number, more: object) => {
      const state = start([
        unit('a', 2, 2, { passiveb: own }),
        unit('b', x, 2, { passiveb: own }),
        unit('c', 0, 7, more),
      ])
      const { sequence } = engine.preview(state, attack)
      return sequence.filter((s) => s.by === 'a').length
    }
    expect(strikes(1, {})).toBe(2)
    expect(strikes(0, {})).toBe(1)
    expect(strikes(0, { passivec: extended })).toBe(2)
  })

  it('grants a Savior status only when nobody has it', () => {
    const condition = {
      type: 'ally_on_map',
      status: 'Physical Twin Save',
      include: 'unit',
      negated: true,
    }
    const assist = skill('om guardian', { category: 'assist', range: 1 }, [
      {
        effects: [give('bonus', ['def'], 6, { who: 'target_ally' })],
        also: [
          {
            if: condition,
            effects: [status('Physical Twin Save', { who: 'target_ally' })],
          },
        ],
      },
    ])
    const has = passive([
      {
        timing: 'start_of_turn',
        effects: [status('Physical Twin Save', { who: 'unit' })],
      },
    ])
    const granted = (own: object, others: object) => {
      const state = start([
        unit('a', 2, 2, { assist, ...own }),
        unit('b', 1, 2),
        unit('c', 0, 7, others),
      ])
      const help: Action = { type: 'assist', unit: 'a', target: 'b' }
      return get(run(state, help), 'b').positiveStatuses.length
    }
    expect(granted({}, {})).toBe(1)
    expect(granted({ passiveb: has }, {})).toBe(0)
    expect(granted({}, { passiveb: has })).toBe(0)
  })
})
