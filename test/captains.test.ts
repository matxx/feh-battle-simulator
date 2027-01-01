import { describe, expect, it } from 'vitest'
import type { BattleSetup, UnitSetup } from '../src/index.js'
import { engineWith, skill } from './fixtures.js'

const sword = skill('c-sword', { category: 'weapon', might: 10, range: 1 })
const captain = { category: 'captain' } as const
const around = { who: 'allies', include: 'unit', within: 2 }
const stat = (stats: string[], value: number, who = 'unit') => ({
  type: value < 0 ? 'inflict' : 'grant',
  items: [{ type: 'stat_change', stats, value }],
  target: { who },
})
const turns2to5 = {
  all: [
    { type: 'turn', op: '≥', value: 2 },
    { type: 'turn', op: '≤', value: 5 },
  ],
}

// Tandem Form, its first sentence
const tandem = skill('c-tandem', captain, [
  { scope: 'combat', effects: [stat(['atk', 'spd'], 4)] },
])
// Perfect Order
const order = skill('c-order', captain, [
  {
    gain: around,
    skill: [{ scope: 'combat', effects: [stat(['atk', 'def'], 5)] }],
  },
])
// Rallying Cry
const cry = skill('c-cry', captain, [
  {
    timing: 'start_of_turn',
    if: turns2to5,
    scope: 'turn',
    effects: [
      {
        type: 'grant',
        items: [
          { type: 'bonus', stats: ['atk', 'spd', 'def', 'res'], value: 6 },
        ],
        target: around,
      },
    ],
  },
])
// Erosion
const erosion = skill('c-erosion', captain, [
  {
    gain: { who: 'unit_and_allies' },
    skill: [
      {
        if: { type: 'savior', who: 'foe' },
        scope: 'combat',
        effects: [
          stat(['def', 'res'], -4, 'foe'),
          { type: 'prevent_counter', who: 'foe' },
        ],
      },
    ],
  },
])
const save = skill('c-save', { category: 'passivec' }, [
  {
    if: { type: 'foe_attacks_ally', within: 2 },
    effects: [{ type: 'keyword', keyword: 'Savior', target: { who: 'unit' } }],
  },
])

const unit = (
  id: string,
  x: number,
  y: number,
  skills: UnitSetup['skills'] = {},
): UnitSetup => ({
  id,
  heroId: 'red',
  position: { x, y },
  skills: { weapon: sword, ...skills },
})

/** `lead` and `near` are next to each other, `far` is not within 2 spaces of them. */
function battle(
  captains: BattleSetup['captains'],
  enemy = [unit('foe', 1, 1)],
) {
  const { engine } = engineWith()
  const { state } = engine.createBattle({
    player: [unit('lead', 0, 0), unit('near', 1, 0), unit('far', 5, 0)],
    enemy,
    ...(captains && { captains }),
  })
  const stats = (id: string, target = 'foe', to?: { x: number; y: number }) =>
    engine.preview(state, {
      type: 'attack',
      unit: id,
      target,
      ...(to && { to }),
    }).attacker.combatStats
  return { engine, state, stats }
}
const lead = (id: string) => ({ player: { unit: 'lead', skill: id } })

describe('captain skills', () => {
  it('is a skill of the captain only', () => {
    const plain = battle(undefined)
    const { stats } = battle({ player: { unit: 'near', skill: tandem } })
    expect(stats('near').atk).toBe(plain.stats('near').atk + 4)
    const other = battle(lead(tandem))
    expect(other.stats('near')).toEqual(plain.stats('near'))
  })

  it('gives its effects to the captain and to the allies around it', () => {
    const plain = battle(undefined)
    const { stats } = battle(lead(order))
    const from = { x: 0, y: 1 }
    for (const [id, to] of [
      ['near', undefined],
      ['lead', from],
    ] as const)
      expect(stats(id, 'foe', to).def).toBe(plain.stats(id, 'foe', to).def + 5)
  })

  it('does not reach the other allies', () => {
    const foes = [unit('foe', 5, 1)]
    const plain = battle(undefined, foes)
    expect(battle(lead(order), foes).stats('far')).toEqual(plain.stats('far'))
  })

  it('ignores them under a condition on the whole, rather than forget it', () => {
    const conditional = skill('c-conditional', captain, [
      {
        if: { type: 'turn', op: '≥', value: 2 },
        gain: around,
        skill: [{ scope: 'combat', effects: [stat(['atk', 'def'], 5)] }],
      },
    ])
    const { engine, state, stats } = battle(lead(conditional))
    expect(stats('near')).toEqual(battle(undefined).stats('near'))
    const { ignored } = engine.preview(state, {
      type: 'attack',
      unit: 'near',
      target: 'foe',
    })
    expect(ignored.map(({ skillId }) => skillId)).toEqual([conditional])
  })

  it('acts at the start of its turns', () => {
    const { engine, state } = battle(lead(cry), [unit('foe', 5, 7)])
    const atk = (s: typeof state) => s.units.map((u) => u.bonuses.atk)
    expect(atk(state)).toEqual([0, 0, 0, 0])
    const enemyPhase = engine.apply(state, { type: 'end_phase' }).state
    const turn2 = engine.apply(enemyPhase, { type: 'end_phase' }).state
    expect(turn2.turn).toBe(2)
    expect(atk(turn2)).toEqual([6, 6, 0, 0])
  })

  it('stops when the captain is defeated', () => {
    const { engine, state } = battle(lead(cry), [unit('foe', 5, 7)])
    state.units.find((u) => u.id === 'lead')!.hp = 0
    const enemyPhase = engine.apply(state, { type: 'end_phase' }).state
    const turn2 = engine.apply(enemyPhase, { type: 'end_phase' }).state
    expect(turn2.units.map((u) => u.bonuses.atk)).toEqual([0, 0, 0, 0])
  })

  it('helps the whole team against a Savior', () => {
    const foes = [unit('foe', 5, 1), unit('saver', 5, 2, { passivec: save })]
    const attack = { type: 'attack', unit: 'far', target: 'foe' } as const
    const forecast = (captains: BattleSetup['captains']) => {
      const { engine, state } = battle(captains, foes)
      return engine.preview(state, attack)
    }
    const plain = forecast(undefined)
    const eroded = forecast(lead(erosion))
    expect(plain.sequence.some((s) => s.by === 'saver')).toBe(true)
    expect(eroded.sequence.some((s) => s.by === 'saver')).toBe(false)
    expect(eroded.defender.combatStats.def).toBe(
      plain.defender.combatStats.def - 4,
    )
  })

  it('refuses a captain of the other team, and another kind of skill', () => {
    expect(() => battle({ enemy: { unit: 'lead', skill: cry } })).toThrow(
      'the captain lead is not in the team enemy',
    )
    expect(() => battle(lead(save))).toThrow('not a captain skill')
  })
})
