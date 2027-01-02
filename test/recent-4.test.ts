/** The effects of one or two skills each, read last in books 10 and 11. */
import { describe, expect, it } from 'vitest'
import type { Action, BattleSetup, UnitSetup } from '../src/index.js'
import { engineWith, skill } from './fixtures.js'

const sword = skill('u sword', { category: 'weapon', might: 10, range: 1 })
const stats = { hp: 40, atk: 40, spd: 30, def: 20, res: 20 }
let count = 0
const register = (body: object[], raw: object = {}) =>
  skill(`u${count++}`, { category: 'passiveb', ...raw }, body)
const combat = (...effects: object[]) =>
  register([{ scope: 'combat', effects }])
const at = (timing: string, clause: object) => register([{ timing, ...clause }])
const gives = (status: string, target: object, type = 'grant') => ({
  type,
  items: [{ type: 'status', status }],
  target,
})
const unit = (
  id: string,
  x: number,
  y: number,
  passiveb?: string,
  more: Partial<UnitSetup> = {},
): UnitSetup => ({
  id,
  heroId: 'red',
  stats,
  position: { x, y },
  ...more,
  skills: { weapon: sword, ...(passiveb && { passiveb }), ...more.skills },
})

/** Plays the actions; `n` also starts that many new phases before the next one. */
function play(setup: BattleSetup, ...actions: (Action | number)[]) {
  const { engine } = engineWith()
  const { state: first } = engine.createBattle(setup)
  let state = first
  const events = []
  for (const action of actions) {
    const list: Action[] =
      typeof action === 'number'
        ? Array.from({ length: action }, () => ({ type: 'end_phase' }))
        : [action]
    for (const one of list) {
      const result = engine.apply(state, one)
      state = result.state
      events.push(...result.events)
    }
  }
  const get = (id: string) => state.units.find((u) => u.id === id)!
  const hits = events.flatMap((e) =>
    e.type === 'combat'
      ? [e.forecast.sequence.map((s) => `${s.by}${s.damage}`).join(' ')]
      : [],
  )
  const reach = (id: string) =>
    engine.reach(state, id).moves.map(({ to }) => `${to.x},${to.y}`)
  return { engine, state, events, get, hits, reach }
}
const attack = (id: string, target: string): Action => ({
  type: 'attack',
  unit: id,
  target,
})

describe('a unit kept at 1 HP', () => {
  const miracle = (who: 'unit' | 'ally', per: string) => ({
    ...(who === 'ally' && { for: { who: 'allies', within: 3 } }),
    if: { at: 'combat', type: 'would_die', who },
    effects: [{ type: 'survive' }],
    also: [
      {
        timing: 'after_combat',
        effects: [{ type: 'heal', value: 9, target: { who } }],
      },
    ],
    uses: 1,
    uses_per: per,
  })
  const weak = { hp: 15 }
  const foes = [unit('d', 1, 2), unit('e', 3, 2)]
  const solid = unit('d', 1, 2, undefined, { stats: { ...stats, hp: 90 } })

  it('once per map for the whole team', () => {
    const giver = unit('g', 2, 0, register([miracle('ally', 'map')]))
    const { get, state } = play(
      {
        player: [
          unit('a', 1, 1, undefined, weak),
          unit('b', 3, 1, undefined, weak),
          giver,
        ],
        enemy: foes,
      },
      attack('a', 'd'),
      attack('b', 'e'),
    )
    expect(get('a').hp).toBe(10)
    expect(get('b').hp).toBe(0)
    expect(state.usedOnMap).toEqual({ player: [giver.skills!.passiveb] })
    expect(state.defeats).toEqual(['player'])
  })

  it('again on the second turn after', () => {
    const passiveb = register([miracle('unit', 'three_turns')])
    const player = [unit('a', 1, 1, passiveb, weak)]
    // it survives with 1 HP, and 9 more
    const start = play({ player, enemy: [solid] }, attack('a', 'd'))
    expect(start.get('a').hp).toBe(10)
    const again = (phases: number) =>
      play(
        { player, enemy: [solid] },
        attack('a', 'd'),
        phases,
        attack('a', 'd'),
      ).get('a').hp
    expect(again(2)).toBe(0)
    expect(again(4)).toBe(10)
  })

  it('and the skill knows when it was used', () => {
    const body = [
      miracle('unit', 'map'),
      {
        if: { type: 'used_on_map' },
        scope: 'combat',
        effects: [{ type: 'damage', value: 5 }],
      },
    ]
    const player = [unit('a', 1, 1, register(body), weak)]
    const { hits } = play(
      { player, enemy: [solid] },
      attack('a', 'd'),
      2,
      attack('a', 'd'),
    )
    expect(hits).toEqual(['a20 d14', 'a25 d20'])
  })
})

describe('the damage', () => {
  it('leaves the foe with 1 HP before reductions', () => {
    const first = combat({
      type: 'minimum_damage',
      foe_hp_minus: 1,
      on: 'first',
    })
    const enemy = (passiveb?: string) => [
      unit('d', 1, 2, passiveb, { stats: { ...stats, def: 45 } }),
    ]
    const player = [unit('a', 1, 1, first, { stats: { ...stats, spd: 40 } })]
    expect(play({ player, enemy: enemy() }, attack('a', 'd')).hits).toEqual([
      'a39 d20 a0',
    ])
    const half = combat({
      type: 'damage_reduction',
      percent: 50,
      strikes: 'all',
    })
    expect(
      play({ player, enemy: enemy(half) }, attack('a', 'd')).hits[0],
    ).toMatch(/^a20 /)
  })

  it('is capped twice per turn when both HP are even or odd', () => {
    const cap = register([
      {
        if: {
          all: [{ type: 'initiates', who: 'foe' }, { type: 'same_hp_parity' }],
        },
        scope: 'combat',
        effects: [{ type: 'damage_cap', value: 2 }],
        uses: 2,
        uses_per: 'turn',
      },
    ])
    const big = { stats: { ...stats, hp: 80 } }
    const { hits } = play(
      {
        player: [unit('a', 1, 1), unit('b', 0, 2), unit('c', 2, 2)],
        enemy: [unit('d', 1, 2, cap, big)],
      },
      attack('a', 'd'),
      attack('b', 'd'),
      attack('c', 'd'),
    )
    expect(hits.map((h) => h.split(' ')[0])).toEqual(['a2', 'b2', 'c20'])
    const odd = play(
      {
        player: [unit('a', 1, 1, undefined, { hp: 39 })],
        enemy: [unit('d', 1, 2, cap, big)],
      },
      attack('a', 'd'),
    )
    expect(odd.hits[0]).toMatch(/^a20 /)
  })

  it('is capped in the first combat of the turn against a kind of foe', () => {
    const cap = register([
      {
        if: { type: 'first_combat_against', who: 'unit', kinds: ['axe'] },
        scope: 'combat',
        effects: [{ type: 'damage_cap', value: 1, on: 'first' }],
      },
    ])
    const big = { stats: { ...stats, hp: 90, atk: 20 } }
    const { hits } = play(
      {
        player: [
          unit('a', 1, 1),
          unit('b', 0, 2, undefined, { heroId: 'green' }),
          unit('c', 2, 2, undefined, { heroId: 'green' }),
        ],
        enemy: [unit('d', 1, 2, cap, big)],
      },
      attack('a', 'd'),
      attack('b', 'd'),
      attack('c', 'd'),
    )
    const first = hits.map((h) => h.split(' ')[0])
    expect(first.slice(0, 2)).toEqual(['a20', 'b1'])
    expect(first[2]).not.toBe('c1')
  })

  it('is halved until an ally is defeated', () => {
    const half = register([
      {
        if: { type: 'no_defeat_this_phase' },
        scope: 'combat',
        effects: [{ type: 'damage_scale', who: 'foe', percent: 50 }],
      },
    ])
    const enemy = [unit('d', 1, 2, half), unit('e', 4, 2, undefined, { hp: 5 })]
    const player = [unit('a', 1, 1), unit('b', 4, 1)]
    const alone = play({ player, enemy }, attack('a', 'd'))
    expect(alone.hits).toEqual(['a10 d20'])
    const after = play({ player, enemy }, attack('b', 'e'), attack('a', 'd'))
    expect(after.hits[1]).toBe('a20 d20')
  })
})

describe('the combats and the actions of the others', () => {
  it('an ally defeated leaves ice, which protects once', () => {
    const passiveb = register([
      {
        timing: 'ally_defeated',
        effects: [
          {
            type: 'apply_vein',
            vein: 'Ice',
            area: { of: 'unit_and_ally', within: 0 },
            turns: 1,
          },
        ],
      },
      {
        if: { type: 'on_vein', who: 'unit', by: 'unit' },
        scope: 'combat',
        effects: [{ type: 'damage_cap', value: 0 }],
      },
      {
        timing: 'after_combat',
        if: { type: 'on_vein', who: 'unit', by: 'unit' },
        effects: [{ type: 'remove_vein', of: 'unit' }],
      },
    ])
    const setup = {
      player: [unit('a', 1, 1), unit('b', 4, 1), unit('c', 5, 2)],
      enemy: [unit('d', 1, 2, undefined, { hp: 5 }), unit('e', 4, 2, passiveb)],
    }
    const one = play(setup, attack('a', 'd'))
    expect(one.state.veins.map((v) => v.at)).toEqual([
      { x: 1, y: 2 },
      { x: 4, y: 2 },
    ])
    const { hits, state } = play(
      setup,
      attack('a', 'd'),
      attack('b', 'e'),
      attack('c', 'e'),
    )
    expect(hits.slice(1).map((h) => h.split(' ')[0])).toEqual(['b0', 'c20'])
    expect(state.veins.map((v) => v.at)).toEqual([{ x: 1, y: 2 }])
  })

  it('a foe with a status is defeated: all allies are stronger', () => {
    const passiveb = register([
      {
        timing: 'start_of_turn',
        effects: [gives('Exposure', { who: 'foes', within: 9 }, 'inflict')],
      },
      {
        timing: 'foe_defeated',
        if: { type: 'status_active', who: 'foe', status: 'Exposure' },
        effects: [
          {
            type: 'great_talent',
            stats: ['atk'],
            value: 4,
            target: { who: 'allies', include: 'unit', map: true },
            max: 24,
            max_allies: 12,
          },
        ],
      },
    ])
    const { get } = play(
      {
        player: [unit('a', 1, 1), unit('b', 4, 1, passiveb)],
        enemy: [unit('d', 1, 2, undefined, { hp: 5 })],
      },
      attack('a', 'd'),
    )
    expect([get('a').greatTalent.atk, get('b').greatTalent.atk]).toEqual([4, 4])
  })

  it('an ally acts near a unit which has acted: another action, once', () => {
    const passiveb = register([
      {
        timing: 'start_of_turn',
        effects: [gives('Bonded', { who: 'allies', within: 9 })],
      },
      {
        timing: 'ally_acts',
        if: {
          all: [
            { type: 'status_active', who: 'target_ally', status: 'Bonded' },
            { type: 'distance', op: '≤', spaces: 3 },
            { type: 'acted', who: 'unit' },
          ],
        },
        effects: [{ type: 'another_action', target: { who: 'unit' } }],
        uses: 1,
        uses_per: 'turn',
      },
    ])
    const setup = {
      player: [unit('a', 1, 1, passiveb), unit('b', 2, 1), unit('c', 5, 5)],
      enemy: [unit('d', 0, 7)],
    }
    const stay = (id: string, x: number, y: number): Action => ({
      type: 'move',
      unit: id,
      to: { x, y },
    })
    const [a, b, c] = [stay('a', 1, 1), stay('b', 2, 1), stay('c', 5, 5)]
    expect(play(setup, b, a).get('a').acted).toBe(true)
    expect(play(setup, a, c).get('a').acted).toBe(true)
    expect(play(setup, a, b).get('a').acted).toBe(false)
  })
})

describe('at the start of the enemy phase', () => {
  it('the closest foe in line loses its action', () => {
    const who = {
      who: 'nearest_foes',
      cardinal: true,
      without: 'Bonded',
      filter: { stat: 'res', op: '≤', plus: 5, per_space: -3 },
    }
    const passiveb = at('after_start_of_enemy_phase', {
      scope: 'next_action',
      effects: [{ type: 'end_action', target: who }],
    })
    const acted = (...enemy: UnitSetup[]) => {
      const { state } = play({ player: [unit('a', 1, 1, passiveb)], enemy }, 1)
      return state.units
        .filter((u) => u.team === 'enemy' && u.acted)
        .map((u) => u.id)
    }
    // the nearest one is not in line; 20 ≤ 20 + 5 − 3 × 1
    expect(acted(unit('d', 2, 2), unit('e', 1, 4))).toEqual([])
    expect(acted(unit('d', 2, 2), unit('e', 1, 2))).toEqual(['e'])
    // 14 ≤ 20 + 5 − 3 × 3
    const res = { stats: { ...stats, res: 14 } }
    expect(acted(unit('d', 2, 2), unit('e', 1, 4, undefined, res))).toEqual([
      'e',
    ])
  })

  it('bonuses are kept', () => {
    const strip = at('after_start_of_turn', {
      effects: [
        {
          type: 'neutralize',
          what: 'bonus_effects',
          target: { who: 'foes', within: 9 },
        },
      ],
    })
    const start = at('start_of_phase', {
      effects: [gives('Bonded', { who: 'unit' })],
    })
    const keep = register([
      {
        effects: [
          {
            type: 'protect_bonuses',
            target: { who: 'allies', include: 'unit', within: 3 },
          },
        ],
      },
    ])
    const left = (passivec?: string) =>
      play({
        player: [unit('a', 1, 1, strip)],
        enemy: [unit('d', 1, 4, start), unit('e', 2, 4, passivec)],
      }).get('d').positiveStatuses
    expect(left()).toEqual([])
    expect(left(keep)).toEqual(['Bonded'])
  })

  it('a status cannot be given to a unit', () => {
    const giver = at('start_of_turn', {
      effects: [gives('Bonded', { who: 'allies', within: 9 })],
    })
    const never = register([
      {
        effects: [
          { type: 'immune', target: { who: 'unit' }, statuses: ['Bonded'] },
        ],
      },
    ])
    const { get } = play({
      player: [unit('a', 1, 1, giver), unit('b', 2, 1, never), unit('c', 3, 1)],
      enemy: [unit('d', 0, 7)],
    })
    expect(get('b').positiveStatuses).toEqual([])
    expect(get('c').positiveStatuses).toEqual(['Bonded'])
  })
})

describe('warps', () => {
  const far = [unit('d', 5, 7)]

  it('around terrain near the unit', () => {
    const passiveb = register([
      {
        effects: [
          {
            type: 'warp',
            within: 2,
            of: 'space',
            space_within: 2,
            space_with: ['ally', 'vein', 'defensive', 'difficult'],
          },
        ],
      },
    ])
    const player = [unit('a', 0, 0, passiveb)]
    expect(play({ player, enemy: far }).reach('a')).not.toContain('0,4')
    const ally = [...player, unit('b', 0, 2)]
    expect(play({ player: ally, enemy: far }).reach('a')).toContain('0,4')
  })

  it('to a foe which has fought', () => {
    const passiveb = register([
      { effects: [{ type: 'warp_to_foe', at: 2, only: 'fought' }] },
    ])
    const setup = {
      player: [unit('a', 0, 0, passiveb), unit('b', 5, 6)],
      enemy: far,
    }
    expect(play(setup).reach('a')).not.toContain('3,7')
    expect(play(setup, attack('b', 'd')).reach('a')).toContain('4,6')
  })

  it('to a unit which has acted, whatever stops warps', () => {
    const guide = (free: boolean) =>
      register([
        ...(free ? [{ effects: [{ type: 'warp_unobstructed' }] }] : []),
        {
          if: { type: 'acted_this_turn', who: 'unit' },
          effects: [{ type: 'guidance', within: 1 }],
        },
      ])
    const stop = register([
      { effects: [{ type: 'prevent_warp', who: 'foes', within: 4 }] },
    ])
    const move: Action = { type: 'move', unit: 'b', to: { x: 5, y: 5 } }
    const reach = (free: boolean, ...actions: Action[]) =>
      play(
        {
          player: [unit('a', 0, 0), unit('b', 5, 5, guide(free))],
          enemy: [unit('d', 5, 7, stop)],
        },
        ...actions,
      ).reach('a')
    expect(reach(true)).not.toContain('5,4')
    expect(reach(true, move)).toContain('5,4')
    expect(reach(false, move)).not.toContain('5,4')
  })
})
