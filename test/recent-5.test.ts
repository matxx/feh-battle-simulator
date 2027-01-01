/** The last four skills of books 10 and 11, and the other actions of the skills like them. */
import { describe, expect, it } from 'vitest'
import type { Action, BattleSetup, UnitSetup } from '../src/index.js'
import { engineWith, skill } from './fixtures.js'

const sword = skill('v sword', { category: 'weapon', might: 10, range: 1 })
const bow = skill('v bow', { category: 'weapon', might: 10, range: 2 })
const stats = { hp: 40, atk: 40, spd: 30, def: 20, res: 20 }
let count = 0
const register = (body: object[], raw: object = {}) =>
  skill(`v${count++}`, { category: 'passiveb', ...raw }, body)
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

const again = { type: 'another_action', target: { who: 'unit' } }
const initiates = { type: 'initiates', who: 'unit' }
const strong = { stats: { ...stats, atk: 90 } }
const weak = { stats: { ...stats, hp: 10 } }
const player = (passiveb?: string, more: Partial<UnitSetup> = {}) =>
  unit('a', 2, 2, passiveb, { ...strong, ...more })

describe('Share Spoils', () => {
  const spoils = (per?: string) => [
    {
      if: {
        all: [
          { type: 'initiates', who: 'foe' },
          { type: 'defeated', who: 'unit' },
        ],
      },
      scope: 'after_combat',
      effects: [{ type: 'another_action', target: { who: 'foe' } }],
      ...(per && { uses: 1, uses_per: per }),
    },
  ]
  const inflict = (...statuses: string[]) =>
    skill(
      `v${count++}`,
      { category: 'passivec' },
      statuses.map((status) => ({
        timing: 'start_of_turn',
        effects: [gives(status, { who: 'foes', within: 9 }, 'inflict')],
      })),
      '',
      { Spoils: spoils(), 'Spoils+': spoils('map_turn') },
    )
  const twice = [{ type: 'status_uses', status: 'Spoils+', times: 2 }]
  const enemy = [
    unit('d', 2, 3, undefined, weak),
    unit('e', 1, 2, undefined, weak),
    unit('f', 3, 2, undefined, weak),
    unit('g', 0, 7),
  ]
  const fight = (passivec: string, passiveb?: string) => {
    const setup = {
      player: [player(passiveb, { skills: { passivec } })],
      enemy,
    }
    return (...targets: string[]) =>
      play(setup, ...targets.map((id) => attack('a', id)))
  }

  it('gives another action to the unit which defeats the foe', () => {
    const { get } = fight(inflict('Spoils'))('d', 'e', 'f')
    expect(get('a').acted).toBe(false)
  })

  it('once per turn for the team with the other status', () => {
    const run = fight(inflict('Spoils+'))
    expect(run('d').get('a').acted).toBe(false)
    expect(run('d', 'e').get('a').acted).toBe(true)
  })

  it('twice with the skill which says so', () => {
    const run = fight(inflict('Spoils+'), register([{ effects: twice }]))
    expect(run('d', 'e').get('a').acted).toBe(false)
    expect(run('d', 'e', 'f').get('a').acted).toBe(true)
  })

  it('comes before the skills of the unit, which are kept', () => {
    const own = register([
      {
        if: initiates,
        scope: 'after_combat',
        effects: [again],
        uses: 1,
        uses_per: 'turn',
      },
    ])
    const run = fight(inflict('Spoils+'), own)
    expect(run('d').get('a').usedThisTurn).toEqual([])
    expect(run('d', 'e').get('a').acted).toBe(false)
    expect(run('d', 'e', 'f').get('a').acted).toBe(true)
  })

  it('counts both statuses as triggered', () => {
    const { state } = fight(inflict('Spoils', 'Spoils+'))('d')
    expect(state.usedByTeam).toEqual({ player: ['Spoils+'] })
  })
})

describe('another action after combat', () => {
  const enemy = [unit('d', 2, 3, undefined, { stats: { ...stats, hp: 99 } })]
  const after = (per: string) => ({
    if: initiates,
    scope: 'after_combat',
    effects: [again],
    uses: 1,
    uses_per: per,
  })

  it('needs a Special which is ready, and resets it', () => {
    const special = skill('v force', { category: 'special', cd: 3 }, [
      after('turn'),
    ])
    const run = (cooldown: number) =>
      play(
        {
          player: [player(undefined, { stats, cooldown, skills: { special } })],
          enemy,
        },
        attack('a', 'd'),
      ).get('a')
    expect(run(3)).toMatchObject({ acted: true, cooldown: 1 })
    expect(run(2)).toMatchObject({ acted: false, cooldown: 3 })
  })

  it('not again on the next turn', () => {
    const setup = {
      player: [
        player(register([after('three_turns')]), {
          stats: { ...stats, atk: 21 },
        }),
      ],
      enemy: [
        unit('d', 2, 3, undefined, { stats: { ...stats, hp: 99, atk: 1 } }),
      ],
    }
    const hit = attack('a', 'd')
    expect(play(setup, hit).get('a').acted).toBe(false)
    expect(play(setup, hit, 2, hit).get('a').acted).toBe(true)
    expect(play(setup, hit, 4, hit).get('a').acted).toBe(false)
  })
})

describe('no more damage once a skill kept the unit at 1 HP', () => {
  const phase = { uses: 1, uses_per: 'phase' }
  const special = skill('v sister', { category: 'special', cd: 5 }, [
    {
      timing: 'special_triggers',
      if: { type: 'would_die', who: 'unit' },
      effects: [{ type: 'survive' }],
    },
    {
      if: { type: 'special_triggered', who: 'unit' },
      scope: 'combat',
      effects: [{ type: 'no_damage' }],
      ...phase,
    },
    {
      timing: 'after_combat',
      if: { type: 'special_triggered', who: 'unit' },
      effects: [
        { type: 'cooldown_count', value: -5, target: { who: 'unit' } },
        { type: 'heal', value: 40, target: { who: 'unit' } },
      ],
      ...phase,
    },
    {
      timing: 'after_combat',
      if: { all: [{ type: 'special_triggered', who: 'unit' }, initiates] },
      effects: [again],
      ...phase,
    },
  ])
  const sister = unit('a', 2, 2, undefined, {
    stats: { ...stats, atk: 21 },
    cooldown: 0,
    skills: { special },
  })
  const foe = (id: string, x: number, y: number) =>
    unit(id, x, y, undefined, { stats: { ...stats, atk: 90, spd: 40 } })
  const setup = { player: [sister], enemy: [foe('d', 2, 3), foe('e', 3, 2)] }

  it('for the rest of the combat, then acts again', () => {
    const { get, hits } = play(setup, attack('a', 'd'))
    expect(hits).toEqual(['a1 d39 d0'])
    expect(get('a')).toMatchObject({ hp: 40, cooldown: 0, acted: false })
  })

  it('once in each phase', () => {
    const { get, hits } = play(setup, attack('a', 'd'), attack('a', 'e'))
    expect(hits[1]).toBe('a1 e39 e70')
    expect(get('a').hp).toBe(0)
    const later = play(setup, attack('a', 'd'), 1, attack('d', 'a'))
    expect(later.hits[1]).toBe('d39 a0 d0')
    expect(later.get('a').hp).toBe(40)
  })

  it('only with the skill which did it', () => {
    const own = (name: string) =>
      register(
        [
          {
            if: { type: 'would_die', who: 'unit' },
            effects: [{ type: 'survive' }],
            ...phase,
          },
          {
            if: { type: 'survived_by_skill', who: 'unit' },
            scope: 'combat',
            effects: [{ type: 'no_damage' }],
          },
        ].slice(name === 'both' ? 0 : 1),
      )
    const run = (passiveb: string) =>
      play(
        { player: [unit('a', 2, 2, passiveb)], enemy: [foe('d', 2, 3)] },
        attack('a', 'd'),
      ).hits
    expect(run(own('both'))).toEqual(['a20 d39 d0'])
    expect(run(own('second'))).toEqual(['a20 d70'])
  })
})

describe('Canto', () => {
  const canto = { effects: [{ type: 'keyword', keyword: 'Canto (2)' }] }
  const far = [unit('d', 0, 7), unit('e', 5, 0)]

  it('gives another action twice per turn, uses of its Style included', () => {
    const twice = { type: 'uses_left', timing: 'after_canto', uses: 2 }
    const passiveb = register([
      canto,
      {
        timing: 'after_canto',
        effects: [again, { type: 're_enable_canto' }],
        uses: 2,
        uses_per: 'turn',
      },
      {
        style: 'Eternal',
        kind: 'Style',
        if: twice,
        body: [
          { scope: 'combat', effects: [{ type: 'damage', value: 5 }] },
          { rule: 'style_uses_effect', rules: ['style_uses_effect'] },
        ],
      },
    ])
    const setup = {
      player: [player(passiveb, { stats: { ...stats, atk: 21 } })],
      enemy: [
        unit('d', 2, 3, undefined, { stats: { ...stats, hp: 99, atk: 1 } }),
      ],
    }
    const hit = attack('a', 'd')
    const styled = { ...hit, style: true } as Action
    const stay: Action = { type: 'move', unit: 'a', to: { x: 2, y: 2 } }
    expect(play(setup, hit, stay, hit, stay).get('a').acted).toBe(false)
    expect(play(setup, hit, stay, hit, stay, hit, stay).get('a').acted).toBe(
      true,
    )
    const used = play(setup, styled, stay)
    expect(used.get('a').acted).toBe(false)
    expect(used.engine.reach(used.state, 'a').style?.ready).toBe(false)
    expect(play(setup, styled, stay, hit, stay).get('a').acted).toBe(true)
  })

  it('is over at once with Canto Control, but still gives another action', () => {
    const passiveb = register([
      canto,
      { timing: 'after_canto', effects: [again], uses: 1, uses_per: 'turn' },
    ])
    const control = register([
      {
        timing: 'start_of_phase',
        effects: [
          gives('Canto Control', { who: 'foes', within: 9 }, 'inflict'),
        ],
      },
    ])
    const setup = {
      player: [player(passiveb, { heroId: 'archer', skills: { weapon: bow } })],
      enemy: [unit('d', 2, 4, control)],
    }
    const { state, get } = play(setup, attack('a', 'd'))
    expect(state.canto).toBeNull()
    expect(get('a').acted).toBe(false)
  })

  it('goes near an ally, further than its distance', () => {
    const guide = register([
      {
        effects: [
          { type: 'canto_guidance', within: 1, ally_within: 6, status: 'Flag' },
        ],
      },
    ])
    const flag = skill('v flag', { category: 'passivec' }, [
      { timing: 'start_of_turn', effects: [gives('Flag', { who: 'unit' })] },
    ])
    const spaces = (passivec: string | undefined, y: number) =>
      play(
        {
          player: [
            unit('a', 0, 1, register([canto]), {
              skills: { ...(passivec && { passivec }) },
            }),
            unit('b', 0, y, guide),
          ],
          enemy: [
            unit('d', 0, 0, undefined, { stats: { ...stats, atk: 1 } }),
            far[1]!,
          ],
        },
        attack('a', 'd'),
      ).state.canto!.to.map(({ x, y }) => `${x},${y}`)
    expect(spaces(undefined, 7)).not.toContain('0,6')
    expect(spaces(flag, 7)).toContain('0,6')
    expect(spaces(flag, 7)).toContain('1,7')
  })

  it('goes near an ally under Canto Control too', () => {
    const guide = register([
      { effects: [{ type: 'canto_guidance', within: 1, ally_within: 6 }] },
    ])
    const control = register([
      {
        timing: 'start_of_phase',
        effects: [
          gives('Canto Control', { who: 'foes', within: 9 }, 'inflict'),
        ],
      },
    ])
    const { state } = play(
      {
        player: [unit('a', 0, 1, register([canto])), unit('b', 0, 7, guide)],
        enemy: [
          unit('d', 0, 0, control, { stats: { ...stats, atk: 1 } }),
          far[1]!,
        ],
      },
      attack('a', 'd'),
    )
    const spaces = state.canto!.to.map(({ x, y }) => `${x},${y}`)
    expect(spaces).toContain('0,6')
    expect(spaces).toContain('0,2')
    expect(spaces).not.toContain('0,3')
  })
})
