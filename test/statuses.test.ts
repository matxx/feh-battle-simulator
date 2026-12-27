/** What the definitions of the statuses do, given to the units directly. */
import { describe, expect, it } from 'vitest'
import type { BattleState, UnitSetup } from '../src/index.js'
import { engineWith, skill } from './fixtures.js'

const ALL = ['atk', 'spd', 'def', 'res']
const change = (who: string, value: unknown, type = 'grant') => ({
  type,
  items: [{ stats: ALL, value, type: 'stat_change' }],
  target: { who },
  scope: 'combat',
})
const army = (status?: string) => ({
  who: 'allies',
  include: 'unit',
  map: true,
  ...(status && { status }),
})
const stolen = { who: 'foes', include: 'target', within: 2, of: 'target' }
const first = "unit's first attack"
const canTrigger = (who: string) => ({ type: 'can_trigger_special', who })

skill('definitions', {}, [], '', {
  'Bonus Doubler': [
    { effects: [change('unit', { formula: { each: 'bonus', of: 'unit' } })] },
  ],
  Ploy: [
    {
      effects: [
        {
          type: 'disable_statuses',
          who: 'unit',
          statuses: ['Bonus Doubler', 'Treachery', 'Grand Strategy'],
        },
      ],
    },
  ],
  Schism: [
    {
      type: 'disable_statuses',
      who: 'unit',
      statuses: ['Dual Strike', 'Pathfinder'],
    },
    { type: 'not_counted', who: 'unit', statuses: ['Dual Strike'] },
    { type: 'removed_together', statuses: ['Dual Strike', 'Pathfinder'] },
  ].map((effect) => ({ effects: [effect] })),
  'Dual Strike': [
    {
      if: { type: 'near_ally', who: 'unit', within: 1, status: 'Dual Strike' },
      effects: [{ type: 'attacks_twice', who: 'unit' }],
    },
  ],
  "Time's Grip": [
    { effects: [change('unit', -4, 'inflict')] },
    { effects: [{ type: 'disable_own_skills_in_ally_combat' }] },
  ],
  Union: [
    {
      if: { type: 'ally_initiates', within: 3 },
      scope: 'turn',
      effects: [
        {
          type: 'grant',
          items: [{ status: 'Union', type: 'status' }],
          target: { who: 'that_ally', scope: 'after_their_combat' },
        },
      ],
    },
  ],
  'Rally Spectrum': [
    {
      if: canTrigger('unit'),
      scope: 'combat',
      effects: [
        {
          type: 'cooldown_count',
          value: 'X',
          negative: true,
          target: { who: 'unit' },
          before: first,
        },
      ],
      variables: {
        X: {
          cases: [
            {
              value: { expr: '1', formula: 1 },
              if: {
                any: [
                  { type: 'attacks_twice', who: 'unit' },
                  { type: 'special_accelerated', who: 'unit' },
                ],
              },
            },
            { value: { expr: '2', formula: 2 } },
          ],
        },
      },
    },
  ],
  'Divine Nectar': [{ effects: [{ type: 'precombat_heal', value: 20 }] }],
  Perform: [
    {
      timing: 'after_action',
      if: { type: 'acted', who: 'unit' },
      effects: [
        { type: 'another_action', target: { who: 'unit' } },
        { type: 're_enable_canto' },
        { type: 'remove_status', status: 'Perform', target: army() },
      ],
    },
    { rule: 'not_on_refreshers' },
  ],
  'Foresight Snare': [
    {
      if: { type: 'foe_attacks_first_in_phase' },
      effects: [
        { type: 'cancel_attack' },
        {
          type: 'inflict',
          items: [{ status: 'Isolation', type: 'status' }],
          target: { who: 'foe' },
        },
        { type: 'remove_status', status: 'Foresight Snare', target: army() },
      ],
    },
  ],
  'Null Foresight Snare': [
    { effects: [{ type: 'neutralize', what: 'foe_foresight_snare' }] },
  ],
  'En Garde': [
    { effects: [{ type: 'no_damage_outside_combat', who: 'unit' }] },
  ],
  'Goddess of Fate': [
    {
      scope: 'combat',
      effects: [{ type: 'damage_cap', value: 1, on: 'first' }],
      uses: 1,
      uses_per: 'map_phase',
    },
  ],
  'Inevitable Death': [
    { effects: [{ type: 'approached_by_foes', within: 5 }] },
  ],
  Salvage: [
    { effects: [{ type: 'keyword', keyword: 'Canto (2)' }] },
    { effects: [{ type: 'eased_canto_control', range_1: 2, range_2: 1 }] },
  ],
  'Essence Drain': [
    {
      timing: 'after_combat',
      if: { type: 'attacked', who: 'unit' },
      effects: [
        {
          type: 'copy_bonuses',
          from: stolen,
          with_stats: true,
          target: army('Essence Drain'),
        },
        { type: 'neutralize', what: 'bonus_effects', target: stolen },
      ],
    },
    {
      timing: 'after_combat',
      if: { type: 'defeated', who: 'foe' },
      effects: [{ type: 'heal', value: 10, target: army('Essence Drain') }],
    },
  ],
  'Drain Cancel': [{ effects: [{ type: 'prevent_bonus_theft', who: 'unit' }] }],
  'Grand Strategy': [
    { effects: [{ type: 'keep_stat_penalties', who: 'unit' }] },
  ],
})

const sword = skill('st sword', { category: 'weapon', might: 10, range: 1 })
const bow = skill('st bow', { category: 'weapon', might: 10, range: 2 })
const poison = skill('st poison', { category: 'passivec' }, [
  {
    if: { type: 'initiates', who: 'unit' },
    scope: 'after_combat',
    effects: [{ type: 'fixed_damage', value: 7, target: { who: 'foe' } }],
  },
])
const stats = { hp: 60, atk: 50, spd: 30, def: 20, res: 20 }
const unit = (
  id: string,
  x: number,
  y: number,
  more: Partial<UnitSetup> = {},
): UnitSetup => ({
  id,
  heroId: 'red',
  position: { x, y },
  ...more,
  stats: { ...stats, ...more.stats },
  skills: { weapon: sword, ...more.skills },
})

const NEGATIVE = [
  'Ploy',
  'Schism',
  "Time's Grip",
  'Canto Control',
  'Inevitable Death',
]
type Given = Record<string, string[]>
const start = (player: UnitSetup[], enemy: UnitSetup[], given: Given = {}) => {
  const { engine } = engineWith()
  const { state } = engine.createBattle({ player, enemy })
  for (const [id, names] of Object.entries(given))
    for (const name of names)
      find(state, id)[
        NEGATIVE.includes(name) ? 'negativeStatuses' : 'positiveStatuses'
      ].push(name)
  return { engine, state }
}
const find = (state: BattleState, id: string) =>
  state.units.find((u) => u.id === id)!
const attack = (unit: string, target: string) =>
  ({ type: 'attack', unit, target }) as const
const wait = (unit: string, x: number, y: number) =>
  ({ type: 'move', unit, to: { x, y } }) as const

describe('statuses about other statuses', () => {
  it('Ploy stops Bonus Doubler, which stays', () => {
    const atk = (...names: string[]) => {
      const { engine, state } = start([unit('a', 0, 0)], [unit('x', 0, 1)], {
        a: names,
      })
      find(state, 'a').bonuses.atk = 6
      const next = engine.apply(state, attack('a', 'x')).state
      expect(find(next, 'a').positiveStatuses).toEqual(['Bonus Doubler'])
      return engine.preview(state, attack('a', 'x')).attacker.combatStats.atk
    }
    expect(atk('Bonus Doubler')).toBe(62)
    expect(atk('Bonus Doubler', 'Ploy')).toBe(56)
  })

  it('Schism stops Dual Strike, for the unit and for its allies', () => {
    const strikes = (given: Given) => {
      const { engine, state } = start(
        [unit('a', 0, 0), unit('b', 1, 0)],
        [unit('x', 0, 1)],
        given,
      )
      return engine.preview(state, attack('a', 'x')).attacker.strikes
    }
    const dual = 'Dual Strike'
    expect(strikes({ a: [dual], b: [dual] })).toBe(2)
    expect(strikes({ a: [dual, 'Schism'], b: [dual] })).toBe(1)
    expect(strikes({ a: [dual], b: [dual, 'Schism'] })).toBe(1)
  })

  it('Schism neutralized takes Pathfinder away', () => {
    const passiveb = skill('st restore', { category: 'passiveb' }, [
      {
        timing: 'after_combat',
        effects: [
          {
            type: 'neutralize',
            what: 'penalty_effects',
            target: { who: 'allies', within: 2 },
          },
        ],
      },
    ])
    const { engine, state } = start(
      [unit('a', 0, 0, { skills: { passiveb } }), unit('b', 1, 0)],
      [unit('x', 0, 1)],
      { b: ['Pathfinder', 'Schism', 'En Garde'] },
    )
    const ally = find(engine.apply(state, attack('a', 'x')).state, 'b')
    expect(ally.negativeStatuses).toEqual([])
    expect(ally.positiveStatuses).toEqual(['En Garde'])
  })

  it('Grand Strategy keeps the stat penalties until it ends', () => {
    const { engine, state } = start([unit('a', 0, 0)], [unit('x', 5, 7)], {
      a: ['Grand Strategy', "Time's Grip"],
    })
    find(state, 'a').penalties.atk = 7
    const acted = engine.apply(state, wait('a', 0, 1)).state
    expect(find(acted, 'a').penalties.atk).toBe(7)
    expect(find(acted, 'a').negativeStatuses).toEqual([])
    let next = acted
    for (let i = 0; i < 2; i++)
      next = engine.apply(next, { type: 'end_phase' }).state
    expect(find(next, 'a').penalties.atk).toBe(0)
  })
})

describe('statuses in combat', () => {
  it("Time's Grip is on the unit, and stops its skills for the others", () => {
    const passivec = skill('st drive', { category: 'passivec' }, [
      {
        for: { who: 'allies', within: 2 },
        scope: 'combat',
        effects: [change('unit', 5)],
      },
    ])
    const atk = (by: string, given: Given = {}) => {
      const { engine, state } = start(
        [unit('a', 0, 0), unit('b', 1, 1, { skills: { passivec } })],
        [unit('x', 0, 1)],
        given,
      )
      const { attacker, defender } = engine.preview(state, attack(by, 'x'))
      return [attacker.combatStats.atk, defender.combatStats.atk]
    }
    expect(atk('a')).toEqual([55, 50])
    expect(atk('a', { b: ["Time's Grip"] })).toEqual([50, 50])
    expect(atk('b', { b: ["Time's Grip"] })).toEqual([46, 50])
  })

  it('Rally Spectrum counts one less when the Special is accelerated', () => {
    const special = skill('st special', { category: 'special', cd: 4 }, [
      {
        if: { type: 'special_triggers', who: 'unit' },
        effects: [{ type: 'damage', value: 10 }],
      },
    ])
    const passiveb = skill('st slaying', { category: 'passiveb' }, [
      { effects: [{ type: 'special_cooldown', value: -1 }] },
    ])
    const triggers = (cooldown: number, skills: object = {}) => {
      const { engine, state } = start(
        [unit('a', 0, 0, { cooldown, skills: { special, ...skills } })],
        [unit('x', 0, 1)],
        { a: ['Rally Spectrum'] },
      )
      return engine.preview(state, attack('a', 'x')).sequence[0]!.special
    }
    expect(triggers(2)).toBe(true)
    expect(triggers(2, { passiveb })).toBe(false)
    expect(triggers(1, { passiveb })).toBe(true)
  })

  it('Divine Nectar heals as the combat begins', () => {
    const hp = (...names: string[]) => {
      const { engine, state } = start(
        [unit('a', 0, 0, { hp: 30 })],
        [unit('x', 0, 1)],
        { a: names },
      )
      return engine.preview(state, attack('a', 'x')).attacker.hpAfter
    }
    expect(hp('Divine Nectar') - hp()).toBe(20)
  })

  it('Goddess of Fate works once per phase for the whole team', () => {
    const { engine, state } = start(
      [unit('a', 0, 0), unit('b', 1, 0)],
      [unit('x', 0, 1), unit('y', 1, 1)],
      { x: ['Goddess of Fate'], y: ['Goddess of Fate'] },
    )
    const one = engine.apply(state, attack('a', 'x'))
    const damage = ({ state: s }: typeof one, target: string) =>
      stats.hp - find(s, target).hp
    expect(damage(one, 'x')).toBe(1)
    const two = engine.apply(one.state, attack('b', 'y'))
    expect(damage(two, 'y')).toBe(30)
  })
})

describe('statuses around a combat', () => {
  it('Union goes to the ally which attacks near the unit', () => {
    const given = (x: number) => {
      const { engine, state } = start(
        [unit('a', 0, 0), unit('b', x, 0)],
        [unit('x', 0, 1)],
        { b: ['Union'] },
      )
      const next = engine.apply(state, attack('a', 'x')).state
      return find(next, 'a').positiveStatuses
    }
    expect(given(3)).toEqual(['Union'])
    expect(given(4)).toEqual([])
  })

  it('En Garde stops the damage after combat', () => {
    const lost = (...names: string[]) => {
      const { engine, state } = start(
        [unit('a', 0, 0, { skills: { passivec: poison } })],
        [unit('x', 0, 1)],
        { x: names },
      )
      return 60 - find(engine.apply(state, attack('a', 'x')).state, 'x').hp
    }
    expect(lost()).toBe(37)
    expect(lost('En Garde')).toBe(30)
  })

  describe('Essence Drain', () => {
    const steal = (given: Given) => {
      const { engine, state } = start(
        [unit('a', 0, 0, { hp: 55 }), unit('b', 5, 0, { hp: 30 })],
        [unit('x', 0, 1, { stats: { hp: 30 } }), unit('y', 2, 1)],
        {
          a: ['Essence Drain', 'Union'],
          b: ['Essence Drain'],
          ...given,
        },
      )
      find(state, 'y').bonuses.atk = 6
      return engine.apply(state, attack('a', 'x')).state
    }

    it('steals the bonuses around the target, for all who have it', () => {
      const next = steal({ y: ['En Garde'] })
      for (const id of ['a', 'b']) {
        expect(find(next, id).positiveStatuses).toContain('En Garde')
        expect(find(next, id).bonuses.atk).toBe(6)
      }
      expect(find(next, 'y').positiveStatuses).toEqual([])
      expect(find(next, 'y').bonuses.atk).toBe(0)
      expect(find(next, 'b').hp).toBe(40)
    })

    it('Drain Cancel turns the theft against the thief', () => {
      const next = steal({ y: ['Drain Cancel'] })
      expect(find(next, 'y').positiveStatuses).toEqual(['Drain Cancel'])
      expect(find(next, 'y').bonuses.atk).toBe(6)
      expect(find(next, 'a').positiveStatuses).toEqual([])
      expect(find(next, 'b').positiveStatuses).toEqual(['Essence Drain'])
    })
  })

  describe('Foresight Snare', () => {
    const trapped = (names: string[] = []) =>
      start(
        [unit('a', 0, 0), unit('b', 1, 0)],
        [unit('x', 0, 1), unit('y', 1, 1)],
        { a: names, x: ['Foresight Snare'], y: ['Foresight Snare'] },
      )

    it('ends the action of the first attacker, without a combat', () => {
      const { engine, state } = trapped()
      expect(engine.preview(state, attack('a', 'x')).cancelledBy).toBe(
        'Foresight Snare',
      )
      const { state: next, events } = engine.apply(state, attack('a', 'x'))
      expect(events.map((e) => e.type)).not.toContain('combat')
      expect(find(next, 'a').acted).toBe(true)
      expect(find(next, 'a').negativeStatuses).toEqual(['Isolation'])
      expect(find(next, 'x').hp).toBe(60)
      // the one of the whole team is gone
      expect(find(next, 'y').positiveStatuses).toEqual([])
      const two = engine.apply(next, attack('b', 'y'))
      expect(find(two.state, 'y').hp).toBe(30)
    })

    it('does nothing after a combat, or against Null Foresight Snare', () => {
      const { engine, state } = trapped()
      state.combats = 1
      const other = trapped(['Null Foresight Snare'])
      for (const s of [state, other.state]) {
        expect(engine.preview(s, attack('a', 'x')).cancelledBy).toBeUndefined()
        expect(find(engine.apply(s, attack('a', 'x')).state, 'x').hp).toBe(30)
      }
    })
  })
})

describe('statuses about actions and movement', () => {
  it('Perform gives another action once, for the whole team', () => {
    const { engine, state } = start(
      [unit('a', 0, 0), unit('b', 3, 0)],
      [unit('x', 5, 7)],
      { a: ['Perform'], b: ['Perform'] },
    )
    const next = engine.apply(state, wait('a', 0, 1)).state
    expect(find(next, 'a').acted).toBe(false)
    expect(find(next, 'b').positiveStatuses).toEqual([])
    const two = engine.apply(next, wait('a', 0, 2)).state
    expect(find(two, 'a').acted).toBe(true)
  })

  it('Perform is not for the units with Dance', () => {
    const assist = skill('st dance', { category: 'assist', range: 1 }, [
      {
        effects: [{ type: 'another_action', target: { who: 'target_ally' } }],
      },
      { notes: [{ type: 'sing_or_dance' }] },
    ])
    const passivec = skill('st give perform', { category: 'passivec' }, [
      {
        timing: 'start_of_turn',
        effects: [
          {
            type: 'grant',
            items: [{ status: 'Perform', type: 'status' }],
            target: { who: 'allies', within: 2 },
          },
        ],
      },
    ])
    const { state } = start(
      [
        unit('a', 0, 0, { skills: { passivec } }),
        unit('b', 1, 0),
        unit('c', 0, 1, { skills: { assist } }),
      ],
      [unit('x', 5, 7)],
    )
    expect(find(state, 'b').positiveStatuses).toEqual(['Perform'])
    expect(find(state, 'c').positiveStatuses).toEqual([])
  })

  it('Inevitable Death lets the foes reach the unit', () => {
    const attacks = (weapon: string, y: number) => {
      const { engine, state } = start(
        [unit('a', 2, 0, { skills: { weapon } })],
        [unit('x', 2, y)],
        { x: ['Inevitable Death'] },
      )
      return engine.reach(state, 'a').attacks.flatMap(({ from }) => from)
    }
    expect(attacks(sword, 5)).toEqual([{ x: 2, y: 4 }])
    expect(attacks(sword, 6)).toEqual([])
    expect(attacks(bow, 5)).toContainEqual({ x: 2, y: 3 })
  })

  it('Salvage leaves one more space to Canto Control', () => {
    const canto = (weapon: string, y: number, ...names: string[]) => {
      const { engine, state } = start(
        [unit('a', 2, 3, { skills: { weapon } })],
        [unit('x', 2, y, { stats: { hp: 99 } })],
        { a: ['Canto (2)', 'Canto Control', ...names] },
      )
      const next = engine.apply(state, attack('a', 'x')).state
      return Math.max(
        0,
        ...(next.canto?.to ?? []).map(
          (p) => Math.abs(p.x - 2) + Math.abs(p.y - 3),
        ),
      )
    }
    expect(canto(sword, 4)).toBe(1)
    expect(canto(sword, 4, 'Salvage')).toBe(2)
    expect(canto(bow, 5)).toBe(0)
    expect(canto(bow, 5, 'Salvage')).toBe(1)
  })
})
