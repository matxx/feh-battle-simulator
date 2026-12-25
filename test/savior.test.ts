import { describe, expect, it } from 'vitest'
import type { BattleSetup, UnitSetup } from '../src/index.js'
import { engineWith, skill } from './fixtures.js'

const weapon = { category: 'weapon', might: 10 } as const
const sword = skill('s-sword', { ...weapon, range: 1 })

const keyword = {
  type: 'keyword',
  keyword: 'Savior',
  target: { who: 'unit' },
}
const save = (condition: object) => ({
  if: { type: 'foe_attacks_ally', within: 2, ...condition },
  effects: [keyword],
})
const stat = (stats: string[], value: unknown) => ({
  type: 'grant',
  items: [{ type: 'stat_change', stats, value }],
  target: { who: 'unit' },
})
const near = skill('near-save', { category: 'passivec' }, [
  save({ weapons: ['sword', 'lance'] }),
  {
    if: { type: 'savior', who: 'unit' },
    scope: 'combat',
    effects: [stat(['def'], 4)],
  },
])
const far = skill('far-save', { category: 'passivec' }, [save({ range: 2 })])
const barrier = skill('barrier', { category: 'passivea' }, [
  { effects: [{ type: 'disable_savior', who: 'unit' }] },
])
const breaker = skill('breaker', { category: 'passiveb' }, [
  { effects: [{ type: 'disable_foe_savior' }] },
])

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
  skills: { weapon: sword, ...more.skills },
})
const attack = { type: 'attack', unit: 'a', target: 'ally' } as const

/** `a` attacks `ally`, next to it, on the row 1. */
function fight(
  savers: UnitSetup[],
  {
    attacker = {},
    ally = {},
    map,
  }: {
    attacker?: Partial<UnitSetup>
    ally?: Partial<UnitSetup>
    map?: BattleSetup['map']
  } = {},
) {
  const { engine } = engineWith()
  const { state } = engine.createBattle({
    map,
    player: [unit('a', 2, 0, attacker)],
    enemy: [unit('ally', 2, 1, ally), ...savers],
  })
  const forecast = engine.preview(state, attack)
  return { forecast, ...engine.apply(state, attack) }
}
const armor = (id: string, x: number, y: number, passivec = near, more = {}) =>
  unit(id, x, y, { heroId: 'blue', skills: { passivec, ...more } })
const defender = (result: ReturnType<typeof fight>) =>
  result.forecast.defender.id

describe('Savior', () => {
  it('fights in the place of its ally, then goes back', () => {
    const { forecast, state, events } = fight([armor('s', 3, 2)])
    // 30 + 10 with the triangle of red against blue: −20%, and Def 20 + 4
    expect(forecast.defender).toMatchObject({ id: 's', hpAfter: 40 - 8 })
    expect(forecast.defender.combatStats.def).toBe(24)
    expect(forecast.savior).toEqual({
      protects: 'ally',
      hpBefore: 40,
      hpAfter: 40,
    })
    expect(unitOf(state, 'ally').hp).toBe(40)
    expect(unitOf(state, 's')).toMatchObject({
      hp: 32,
      position: { x: 3, y: 2 },
    })
    expect(events).toContainEqual({
      type: 'savior',
      unit: 's',
      protects: 'ally',
    })
  })

  it('needs its conditions', () => {
    expect(defender(fight([armor('s', 2, 3)]))).toBe('s')
    expect(defender(fight([armor('s', 3, 3)]))).toBe('ally')
    expect(defender(fight([armor('s', 3, 1, far)]))).toBe('ally')
  })

  it('does not trigger with several units, or on impossible terrain', () => {
    expect(defender(fight([armor('s', 3, 1), armor('t', 1, 1)]))).toBe('ally')
    const terrain = Array.from({ length: 4 }, () =>
      Array.from({ length: 4 }, () => 'plain' as 'plain' | 'mountain'),
    )
    terrain[1]![2] = 'mountain'
    const map = { width: 4, height: 4, terrain }
    const ally = { heroId: 'green' }
    expect(defender(fight([armor('s', 3, 1)], { map, ally }))).toBe('ally')
  })

  it('is stopped by the skills of both sides', () => {
    const passivea = { passivea: barrier }
    expect(defender(fight([armor('s', 3, 1, near, passivea)]))).toBe('ally')
    // the other one is then alone
    expect(
      defender(fight([armor('s', 3, 1, near, passivea), armor('t', 1, 1)])),
    ).toBe('t')
    const attacker = { skills: { passiveb: breaker } }
    expect(defender(fight([armor('s', 3, 1)], { attacker }))).toBe('ally')
  })

  it('comes after the Special before combat, which hits the ally', () => {
    const special = skill('s-aoe', { category: 'special', cd: 2 }, [
      { effects: [{ type: 'special_aoe', percent: 100 }] },
    ])
    const attacker = { skills: { special }, cooldown: 0 }
    const { state, events } = fight([armor('s', 3, 1)], { attacker })
    expect(unitOf(state, 'ally').hp).toBe(20)
    expect(unitOf(state, 's').hp).toBe(40 - 8)
    // back to 2, then the attack and the counterattack
    expect(unitOf(state, 'a').cooldown).toBe(0)
    expect(events.map((e) => e.type).slice(0, 5)).toEqual([
      'hp_changed',
      'savior',
      'combat',
    ])
  })

  it('takes the effects after combat, not its ally', () => {
    const passivec = skill('s-smoke', { category: 'passivec' }, [
      {
        timing: 'after_combat',
        scope: 'next_action',
        effects: [
          {
            type: 'inflict',
            items: [{ type: 'penalty', stats: ['atk'], value: -7 }],
            target: { who: 'foes', within: 2, of: 'foe', include: 'foe' },
          },
        ],
      },
    ])
    // in range of the ally, not of the home of the Savior
    const { state } = fight([armor('s', 4, 1), unit('b', 0, 1)], {
      attacker: { skills: { passivec } },
    })
    const atk = (id: string) => unitOf(state, id).penalties.atk
    expect([atk('s'), atk('b'), atk('ally')]).toEqual([7, 7, 0])
  })

  it('works from a status, unless there are two or a skill', () => {
    const decoy = (name: string) => ({ type: 'status', status: name })
    const definition = [save({ range: 'unit' })]
    const giver = (names: string[]) =>
      skill(
        `giver-${names.join('-')}`,
        { category: 'passiveb' },
        [
          {
            timing: 'start_of_phase',
            effects: [
              {
                type: 'grant',
                items: names.map(decoy),
                target: { who: 'unit' },
              },
            ],
          },
        ],
        '',
        Object.fromEntries(names.map((n) => [n, definition])),
      )
    const saver = (names: string[], more = {}) =>
      unit('s', 3, 1, { skills: { passiveb: giver(names), ...more } })
    const after = (saver: UnitSetup) => {
      const { engine } = engineWith()
      const { state } = engine.createBattle({
        player: [unit('ally', 2, 1), saver],
        enemy: [unit('a', 2, 2)],
      })
      const next = engine.apply(state, { type: 'end_phase' }).state
      return engine.preview(next, attack).defender.id
    }
    expect(after(saver(['Decoy A']))).toBe('s')
    expect(after(saver(['Decoy A', 'Decoy B']))).toBe('ally')
    expect(after(saver(['Decoy A'], { passivec: far }))).toBe('ally')
  })

  it('stops the effects which exclude it, and replaces amounts', () => {
    const passivea = skill('s-count', { category: 'passivea' }, [
      {
        scope: 'combat',
        effects: [
          stat(['atk'], {
            formula: 3,
            max: 14,
            treated_as: { if: { type: 'savior', who: 'unit' }, value: 14 },
          }),
        ],
      },
      {
        except: { type: 'savior', who: 'unit' },
        effects: [{ type: 'vantage' }],
      },
    ])
    const { forecast } = fight([armor('s', 3, 1, near, { passivea })])
    expect(forecast.defender.combatStats.atk).toBe(30 + 10 + 14)
    expect(forecast.sequence[0]!.by).toBe('a')
    const ally = { skills: { passivea } }
    const own = fight([], { ally }).forecast
    expect(own.defender.combatStats.atk).toBe(30 + 10 + 3)
    expect(own.sequence[0]!.by).toBe('ally')
  })
})

describe('movement after combat', () => {
  const after = (id: string, ...effects: object[]) =>
    skill(id, { category: 'passiveb' }, [
      {
        if: { type: 'initiates', who: 'unit' },
        scope: 'after_combat',
        effects,
      },
    ])
  const away = (who: string) => ({ type: 'move_away', who, value: 1 })
  const hitAndRun = after('hit-and-run', away('unit'))
  const dragBack = after('drag-back', away('unit'), {
    type: 'follow',
    who: 'foe',
  })
  const knockBack = after('knock-back', away('foe'))
  const lunge = after('lunge', { type: 'swap_spaces', with: 'foe' })

  /** From (2, 2), against a foe in (2, 3). */
  const move = (
    passiveb: string,
    {
      player = [],
      enemy = [],
      hp,
    }: { player?: UnitSetup[]; enemy?: UnitSetup[]; hp?: number } = {},
  ) => {
    const { engine } = engineWith()
    const { state } = engine.createBattle({
      player: [unit('a', 2, 2, { skills: { passiveb } }), ...player],
      enemy: [unit('d', 2, 3, { hp }), ...enemy],
    })
    const next = engine.apply(state, {
      type: 'attack',
      unit: 'a',
      target: 'd',
    }).state
    return ['a', 'd'].map((id) => {
      const { x, y } = unitOf(next, id).position
      return `${x},${y}`
    })
  }

  it('moves the units', () => {
    expect(move(hitAndRun)).toEqual(['2,1', '2,3'])
    expect(move(dragBack)).toEqual(['2,1', '2,2'])
    expect(move(knockBack)).toEqual(['2,2', '2,4'])
    expect(move(lunge)).toEqual(['2,3', '2,2'])
  })

  it('needs every space free', () => {
    const player = [unit('b', 2, 1)]
    expect(move(hitAndRun, { player })).toEqual(['2,2', '2,3'])
    expect(move(dragBack, { player })).toEqual(['2,2', '2,3'])
    const enemy = [unit('e', 2, 4)]
    expect(move(knockBack, { enemy })).toEqual(['2,2', '2,3'])
  })

  it('does not move a defeated foe', () => {
    expect(move(dragBack, { hp: 1 })).toEqual(['2,1', '2,3'])
  })

  it('does not happen with Savior', () => {
    const enemy = [armor('s', 3, 3)]
    expect(move(hitAndRun, { enemy })).toEqual(['2,2', '2,3'])
  })

  it('comes before Canto, which counts the spaces before the combat', () => {
    const passivec = skill('s-canto', { category: 'passivec' }, [
      { effects: [{ type: 'keyword', keyword: 'Canto (Dist.; Max 3)' }] },
    ])
    const { engine } = engineWith()
    const { state } = engine.createBattle({
      player: [unit('a', 2, 1, { skills: { passiveb: hitAndRun, passivec } })],
      enemy: [unit('d', 2, 4)],
    })
    const next = engine.apply(state, {
      type: 'attack',
      unit: 'a',
      target: 'd',
      to: { x: 2, y: 3 },
    }).state
    expect(unitOf(next, 'a').position).toEqual({ x: 2, y: 2 })
    // 2 spaces, not the single one between the start and where it is now
    expect(next.canto!.to).toContainEqual({ x: 2, y: 0 })
  })
})

function unitOf(
  state: ReturnType<ReturnType<typeof engineWith>['engine']['apply']>['state'],
  id: string,
) {
  return state.units.find((u) => u.id === id)!
}
