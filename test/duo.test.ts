/** Duo and Harmonized Skills; the sources are in docs/rules.md. */
import { describe, expect, it } from 'vitest'
import type { BattleState, UnitSetup } from '../src/types.js'
import { engineWith, skill } from './fixtures.js'

const HECTOR = 'PID_比翼ヘクトル'
const MIA = 'PID_双界ワユ'

const grant = (status: string, target: object) => ({
  scope: 'turn',
  effects: [{ type: 'grant', items: [{ type: 'status', status }], target }],
})
const again = {
  who: 'ally',
  highest: ['hp'],
  only_one: true,
  acted: true,
  within: 2,
  or_unit: true,
}
skill('SID_比翼ヘクトル', { category: 'duo' }, [
  {
    effects: [
      {
        type: 'fixed_damage',
        value: 20,
        target: { who: 'foes', columns: 3 },
      },
      { type: 'another_action', target: again },
    ],
  },
  { rule: 'duo_cooldown' },
  {
    timing: 'start_of_every_third_turn',
    if: { type: 'duo_used' },
    effects: [{ type: 'duo_reset' }],
  },
])
skill('SID_双界・刃', { category: 'duo' }, [
  {
    usable_if: { type: 'entered_combat_this_turn', who: 'unit' },
  },
  grant('Mobility increased', {
    who: 'allies',
    include: 'unit',
    same_title: true,
  }),
])
skill('blade', { category: 'weapon', might: 5, range: 1 })
const canto = skill('d-canto', { category: 'passivec' }, [
  { effects: [{ type: 'keyword', keyword: 'Canto (1)' }] },
])

const { engine } = engineWith()
const at = (
  id: string,
  x: number,
  y: number,
  more: Partial<UnitSetup> = {},
): UnitSetup => ({
  id,
  heroId: 'red',
  skills: { weapon: 'blade' },
  position: { x, y },
  ...more,
})
const unit = (state: BattleState, id: string) =>
  state.units.find((u) => u.id === id)!
const use = (state: BattleState, id: string) =>
  engine.apply(state, { type: 'duo', unit: id })
const skipTurn = (state: BattleState) =>
  [1, 2].reduce((s) => engine.apply(s, { type: 'end_phase' }).state, state)

describe('Duo Skills', () => {
  const { state } = engine.createBattle({
    player: [
      at('duo', 2, 0, { heroId: HECTOR }),
      at('strong', 1, 0, { hp: 20 }),
      at('weak', 3, 0, { hp: 10 }),
      at('far', 5, 5),
    ],
    enemy: [at('in', 3, 7), at('low', 1, 6, { hp: 5 }), at('out', 4, 7)],
  })

  it('act on their area, without ending the action of the unit', () => {
    expect(engine.reach(state, 'duo').duo).toBe(true)
    const after = use(state, 'duo').state
    expect(unit(after, 'in').hp).toBe(unit(state, 'in').hp - 20)
    expect(unit(after, 'low').hp).toBe(1)
    expect(unit(after, 'out').hp).toBe(unit(state, 'out').hp)
    expect(unit(after, 'duo').acted).toBe(false)
  })

  it('are used once, in the phase of the unit', () => {
    const after = use(state, 'duo').state
    expect(engine.reach(after, 'duo').duo).toBe(false)
    expect(() => use(after, 'duo')).toThrow('already used')
    const enemyPhase = engine.apply(state, { type: 'end_phase' }).state
    expect(() => use(enemyPhase, 'duo')).toThrow('not the phase')
    expect(() => use(state, 'far')).toThrow('has no Duo')
  })

  it('are back at the start of turns 4, 7...', () => {
    let after = use(state, 'duo').state
    for (const ready of [false, false, true]) {
      after = skipTurn(after)
      expect(engine.reach(after, 'duo').duo, `turn ${after.turn}`).toBe(ready)
    }
    expect(after.turn).toBe(4)
  })

  const act = (from: BattleState, ...ids: string[]) =>
    ids.reduce(
      (s, id) =>
        engine.apply(s, { type: 'move', unit: id, to: unit(s, id).position })
          .state,
      from,
    )

  it('give another action to the ally with the highest HP which acted', () => {
    const after = use(act(state, 'duo', 'strong', 'weak', 'far'), 'duo').state
    const acted = after.units.filter((u) => u.acted).map((u) => u.id)
    expect(acted).toEqual(['duo', 'weak', 'far'])
  })

  it('or to the unit when no ally around acted', () => {
    const after = use(act(state, 'duo', 'far'), 'duo').state
    expect(unit(after, 'duo').acted).toBe(false)
    expect(unit(after, 'far').acted).toBe(true)
  })

  // seen in game: the button is there after the action, and disappears during Canto
  it('wait for the end of the Canto of the unit', () => {
    const { state: start } = engine.createBattle({
      player: [
        at('duo', 0, 0, {
          heroId: HECTOR,
          skills: { weapon: 'blade', passivec: canto },
        }),
      ],
      enemy: [at('foe', 0, 1), at('far', 5, 7)],
    })
    const during = engine.apply(start, {
      type: 'attack',
      unit: 'duo',
      target: 'foe',
    }).state
    expect(during.canto?.unit).toBe('duo')
    expect(engine.reach(during, 'duo').duo).toBe(false)
    expect(() => use(during, 'duo')).toThrow('end its Canto')
    const after = act(during, 'duo')
    expect(unit(after, 'duo').acted).toBe(true)
    expect(engine.reach(after, 'duo').duo).toBe(true)
  })

  it('to nobody when two allies have the highest HP', () => {
    const tie = structuredClone(state)
    unit(tie, 'weak').hp = 20
    const after = use(act(tie, 'duo', 'strong', 'weak'), 'duo').state
    expect(after.units.filter((u) => u.acted)).toHaveLength(3)
  })
})

describe('Harmonized Skills', () => {
  const { state } = engine.createBattle({
    player: [
      at('mia', 2, 2, { heroId: MIA }),
      at('same', 0, 0, { heroId: 'awakening' }),
      at('other', 1, 0),
    ],
    enemy: [at('foe', 2, 3)],
  })

  it('wait for their condition, then reach the allies of the same titles', () => {
    expect(engine.reach(state, 'mia').duo).toBe(false)
    expect(() => use(state, 'mia')).toThrow('conditions')
    const fought = engine.apply(state, {
      type: 'attack',
      unit: 'mia',
      target: 'foe',
    }).state
    const after = use(fought, 'mia').state
    const with_ = after.units.filter((u) => u.positiveStatuses.length > 0)
    expect(with_.map((u) => u.id)).toEqual(['mia', 'same'])
  })
})
