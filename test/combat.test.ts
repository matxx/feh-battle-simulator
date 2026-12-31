import { describe, expect, it } from 'vitest'
import { duel, sequence, skill } from './fixtures.js'

const sword = skill('sword', { category: 'weapon', might: 10, range: 1 })
const tome = skill('tome', { category: 'weapon', might: 10, range: 2 })
const special = (id: string, cd: number, body: object[]) =>
  skill(id, { category: 'special', cd }, body)
const passive = (id: string, body: object[], description = '') =>
  skill(id, {}, body, description)
const inCombat = (id: string, effects: object[], condition?: object) =>
  passive(id, [{ if: condition, scope: 'combat', effects }])

// every unit: 40 HP, 30+10 Atk, 30 Spd, 20 Def, 15 Res
const plain = { skills: { weapon: sword } }
const withA = (passivea: string) => ({ skills: { weapon: sword, passivea } })

describe('strikes', () => {
  it('trades one hit at equal speed', () => {
    const { forecast } = duel(plain, plain)
    expect(sequence(forecast)).toBe('a20 d20')
    expect(forecast.attacker.hpAfter).toBe(20)
    expect(forecast.ignored).toEqual([])
  })

  it('gives a follow-up from 5 Spd', () => {
    const fast = (spd: number) => ({ ...plain, stats: { spd } })
    expect(sequence(duel(fast(34), plain).forecast)).toBe('a20 d20')
    expect(sequence(duel(fast(35), plain).forecast)).toBe('a20 d20 a20')
    expect(sequence(duel(plain, fast(35)).forecast)).toBe('a20 d20 d20')
  })

  it('stops at a defeat but keeps the planned strikes', () => {
    const { forecast } = duel(
      { ...plain, stats: { spd: 40 } },
      { ...plain, hp: 15 },
    )
    expect(sequence(forecast)).toBe('a20')
    expect(forecast.defender.hpAfter).toBe(0)
    expect(forecast.attacker.strikes).toBe(2)
  })

  it('does not counterattack out of range, unless a skill allows it', () => {
    const mage = { hero: 'mage', skills: { weapon: tome } }
    const far = duel(mage, plain, 2).forecast
    expect(sequence(far)).toBe('a25')
    expect(far.defender.damage).toBeNull()
    const counter = inCombat('distant', [{ type: 'counter_any_range' }])
    expect(sequence(duel(mage, withA(counter), 2).forecast)).toBe('a25 d20')
  })

  it('applies the weapon triangle', () => {
    const green = { hero: 'green', skills: { weapon: sword } }
    // 40 + 8 - 20 and 40 - 8 - 20
    const { forecast } = duel(plain, green)
    expect(sequence(forecast)).toBe('a28 d12')
    expect(forecast.attacker.triangle).toBe(1)
    expect(forecast.defender.triangle).toBe(-1)
  })

  it('applies effectiveness before the triangle, and its neutralization', () => {
    const slayer = passive('slayer', [
      { effects: [{ type: 'effective', against: ['flying'] }] },
    ])
    const shield = passive('shield', [
      {
        effects: [
          { type: 'neutralize', what: 'effective', against: ['flying'] },
        ],
      },
    ])
    const flier = (passivea?: string) => ({
      hero: 'green',
      skills: { weapon: sword, passivea },
    })
    // 40 × 1.5 = 60, + 20% = 72, - 20
    expect(duel(withA(slayer), flier()).forecast.attacker.damage).toBe(52)
    expect(duel(withA(slayer), flier(shield)).forecast.attacker.damage).toBe(28)
    expect(duel(withA(slayer), plain).forecast.attacker.damage).toBe(20)
  })

  it('halves the damage of a staff', () => {
    const healer = { hero: 'healer', skills: { weapon: tome } }
    expect(duel(healer, plain, 2).forecast.attacker.damage).toBe(12)
  })
})

describe('order of the strikes', () => {
  const twice = inCombat('brave', [{ type: 'attacks_twice', who: 'unit' }])
  const desperation = inCombat('desperation', [{ type: 'desperation' }])
  const vantage = inCombat('vantage', [{ type: 'vantage' }])
  const hardy = inCombat('hardy', [{ type: 'disable_priority_change' }])
  const weak = { atk: 25, spd: 40 }

  it('attacks twice', () => {
    expect(
      sequence(duel({ ...withA(twice), stats: { atk: 25 } }, plain).forecast),
    ).toBe('a5 a5 d20')
  })
  it('follows up before the counterattack', () => {
    const a = { ...withA(desperation), stats: weak }
    expect(sequence(duel(a, plain).forecast)).toBe('a5 a5 d20')
    expect(sequence(duel(a, withA(hardy)).forecast)).toBe('a5 d20 a5')
  })
  it('counterattacks first', () => {
    expect(sequence(duel(plain, withA(vantage)).forecast)).toBe('d20 a20')
  })
  it('counterattacks first, and follows up first', () => {
    const always = { type: 'follow_up', who: 'unit' }
    const a = { ...withA(inCombat('a', [always])), stats: { atk: 25 } }
    const both = inCombat('d', [{ type: 'vantage' }, always])
    const d = { ...withA(both), stats: { atk: 25 } }
    expect(sequence(duel(a, d).forecast)).toBe('d5 a5 d5 a5')
  })
})

describe('follow-up skills', () => {
  const always = inCombat('always', [{ type: 'follow_up', who: 'unit' }])
  const never = inCombat('never', [{ type: 'prevent_follow_up', who: 'foe' }])
  const nullFollowUp = inCombat('nfu', [
    { type: 'neutralize', what: 'follow_up_blockers' },
  ])
  it('cancels a guarantee with a prevention', () => {
    expect(sequence(duel(withA(always), plain).forecast)).toBe('a20 d20 a20')
    expect(sequence(duel(withA(always), withA(never)).forecast)).toBe('a20 d20')
  })
  it('neutralizes both', () => {
    expect(sequence(duel(withA(always), withA(nullFollowUp)).forecast)).toBe(
      'a20 d20',
    )
    const fast = { ...withA(nullFollowUp), stats: { spd: 40 } }
    expect(sequence(duel(fast, withA(never)).forecast)).toBe('a20 d20 a20')
  })
})

describe('stats', () => {
  const grant = (stats: string[], value: number) => ({
    type: 'grant',
    items: [{ stats, value, type: 'stat_change' }],
    target: { who: 'unit' },
  })
  it('adds in-combat stats under their condition', () => {
    const blow = inCombat('blow', [grant(['atk'], 6)], {
      type: 'initiates',
      who: 'unit',
    })
    const { forecast } = duel(withA(blow), withA(blow))
    expect(sequence(forecast)).toBe('a26 d20')
    expect(forecast.attacker.visibleStats.atk).toBe(40)
    expect(forecast.attacker.combatStats.atk).toBe(46)
  })
  it('applies limits, and refuses an effect whose limits are only in a text', () => {
    const boost = (id: string, limits: object, notes: object[] = []) =>
      inCombat(id, [
        {
          type: 'grant',
          items: [
            {
              stats: ['atk'],
              value: {
                formula: {
                  sum: [
                    {
                      percent: 25,
                      term: { stat: 'atk', of: 'foe', at: 'start_of_combat' },
                    },
                    -4,
                  ],
                },
                ...limits,
              },
              type: 'stat_change',
            },
          ],
          target: { who: 'unit' },
          notes,
        },
      ])
    // 25% of 40 - 4 = 6
    const fight = (id: string) => duel(withA(id), plain).forecast
    expect(fight(boost('free', {})).attacker.combatStats.atk).toBe(46)
    expect(fight(boost('capped', { max: 5 })).attacker.combatStats.atk).toBe(45)
    const text = fight(boost('text', {}, [{ type: 'text', text: 'max 5' }]))
    expect(text.attacker.combatStats.atk).toBe(40)
    expect(text.ignored).toHaveLength(1)
  })
  it('compares in-combat stats once they are computed', () => {
    const spd = inCombat('spd', [grant(['spd'], 4)])
    const compare = inCombat('compare', [{ type: 'damage', value: 7 }], {
      type: 'stat_compare',
      who: 'unit',
      stat: 'spd',
      op: '>',
      other: 'foe',
      other_stat: 'spd',
    })
    const a = { skills: { weapon: sword, passivea: spd } }
    const d = plain
    expect(duel(withA(compare), d).forecast.attacker.damage).toBe(20)
    skill('compare-b', { category: 'passiveb' }, [
      {
        if: {
          type: 'stat_compare',
          who: 'unit',
          stat: 'spd',
          op: '>',
          other: 'foe',
          other_stat: 'spd',
        },
        scope: 'combat',
        effects: [{ type: 'damage', value: 7 }],
      },
    ])
    const both = { skills: { ...a.skills, passiveb: 'compare-b' } }
    expect(duel(both, d).forecast.attacker.damage).toBe(27)
  })
})

describe('Specials', () => {
  const luna = special('luna', 3, [
    {
      scope: 'combat',
      effects: [{ type: 'special_defense_percent', percent: 50 }],
    },
  ])
  const bonfire = special('bonfire', 3, [
    {
      timing: 'special_triggers',
      effects: [
        {
          type: 'damage',
          value: {
            formula: { percent: 50, term: { stat: 'def', of: 'unit' } },
          },
        },
      ],
    },
  ])
  const sol = special('sol', 3, [
    { effects: [{ type: 'special_drain', percent: 50 }] },
  ])
  const buckler = special('buckler', 3, [
    {
      effects: [
        {
          type: 'damage_reduction',
          percent: 30,
          strikes: 'adjacent',
        },
      ],
    },
  ])
  const miracle = special('miracle', 5, [
    { if: { type: 'would_die', who: 'unit' }, effects: [{ type: 'survive' }] },
  ])
  const blaze = special('blaze', 4, [
    {
      effects: [{ type: 'special_aoe', percent: 150 }],
    },
  ])
  const ready = (id: string, rest = {}) => ({
    skills: { weapon: sword, special: id },
    cooldown: 0,
    ...rest,
  })

  it('triggers when ready, then resets', () => {
    const { forecast } = duel(ready(luna), plain)
    expect(sequence(forecast)).toBe('a30* d20')
    // reset to 3, then one charge from the counterattack
    expect(forecast.attacker.cooldownAfter).toBe(2)
  })
  it('charges by one per attack made and received', () => {
    const a = { ...ready(bonfire, { cooldown: 2 }), stats: { spd: 40 } }
    expect(sequence(duel(a, plain).forecast)).toBe('a20 d20 a30*')
  })
  it('heals from the damage', () => {
    const { forecast } = duel(ready(sol, { hp: 10 }), {
      ...plain,
      stats: { atk: 21 },
    })
    expect(forecast.sequence[0]!.healed).toBe(10)
    expect(forecast.attacker.hpAfter).toBe(19)
  })
  it('does not heal from the damage beyond the HP of the foe', () => {
    const { forecast } = duel(ready(sol, { hp: 10 }), { ...plain, hp: 6 })
    expect(forecast.sequence[0]).toMatchObject({ damage: 20, healed: 3 })
  })
  it('reduces the damage of an adjacent foe', () => {
    const { forecast } = duel(plain, ready(buckler))
    expect(forecast.sequence[0]).toMatchObject({ damage: 14, shield: true })
    expect(duel(plain, ready(buckler)).forecast.defender.cooldownAfter).toBe(2)
  })
  it('survives with Miracle, once', () => {
    const { forecast } = duel(
      { ...plain, stats: { spd: 40 } },
      ready(miracle, { hp: 15 }),
    )
    expect(forecast.sequence.map((s) => s.hpLeft)).toEqual([1, 20, 0])
  })
  it('deals area damage before combat without defeating', () => {
    const { forecast } = duel(ready(blaze), { ...plain, hp: 25 })
    expect(forecast.attacker.aoeDamage).toBe(30)
    expect(sequence(forecast)).toBe('a20')
    expect(forecast.sequence[0]!.hpLeft).toBe(0)
  })
  it('charges faster on own attacks only', () => {
    const blade = passive('heavy-blade', [
      {
        scope: 'combat',
        effects: [
          {
            type: 'special_charge',
            value: 1,
            per: 'unit_attack',
            target: { who: 'unit' },
          },
        ],
      },
    ])
    const a = { ...withA(blade), cooldown: 3 }
    a.skills = { ...a.skills, special: bonfire } as typeof a.skills
    // 2 for its own attack, 1 for the counterattack
    expect(duel(a, plain).forecast.attacker.cooldownAfter).toBe(0)
    expect(duel(plain, a).forecast.defender.cooldownAfter).toBe(0)
    const guard = inCombat('guard', [
      {
        type: 'special_charge',
        value: -1,
        per: 'attack',
        target: { who: 'foe' },
      },
    ])
    expect(duel(a, withA(guard)).forecast.attacker.cooldownAfter).toBe(2)
  })
})

describe('damage reduction', () => {
  const reduce = (id: string, extra: object) =>
    inCombat(id, [{ type: 'damage_reduction', strikes: 'first', ...extra }])
  const first = reduce('first30', { percent: 30 })
  it('reduces the first attack only', () => {
    const a = { ...plain, stats: { spd: 40, atk: 30 } }
    expect(sequence(duel(a, withA(first)).forecast)).toBe('a7 d20 a10')
  })
  it('subtracts flat amounts after percentages', () => {
    const both = inCombat('both', [
      { type: 'damage_reduction', strikes: 'all', value: 5 },
      { type: 'damage_reduction', strikes: 'all', percent: 50 },
    ])
    expect(sequence(duel(plain, withA(both)).forecast)).toBe('a5 d20')
  })
  it('is pierced', () => {
    const pierce = inCombat('pierce', [
      { type: 'pierce_damage_reduction', percent: 50 },
    ])
    expect(sequence(duel(withA(pierce), withA(first)).forecast)).toBe('a17 d20')
  })
  // the examples of the descriptions; exact percentages would leave 25 and 32
  it.each([
    { pierced: 50, left: 23, atk: 51, damage: 24 },
    { pierced: 64, left: 17, atk: 57, damage: 31 },
  ])('45% pierced by $pierced% is $left%', ({ pierced, atk, damage }) => {
    const pierce = inCombat('pierce', [
      { type: 'pierce_damage_reduction', percent: pierced },
    ])
    const guard = reduce('first45', { percent: 45 })
    const a = { ...withA(pierce), stats: { atk } }
    expect(sequence(duel(a, withA(guard)).forecast)).toBe(`a${damage} d20`)
  })
})

describe('unknown effects', () => {
  it('reports a skill given to units it does not know', () => {
    const gift = passive('gift', [
      { gain: { who: 'text', text: 'some allies' }, skill: [{ effects: [] }] },
    ])
    expect(duel(withA(gift), plain).forecast.ignored).toHaveLength(1)
  })

  it('reports them and runs the rest', () => {
    const partly = passive('partly', [
      { effects: [{ type: 'text', text: 'does something new' }] },
      { scope: 'combat', effects: [{ type: 'damage', value: 5 }] },
      {
        if: { type: 'text', text: 'the moon is full' },
        effects: [{ type: 'damage', value: 50 }],
      },
    ])
    const { forecast } = duel(withA(partly), plain)
    expect(forecast.attacker.damage).toBe(25)
    expect(forecast.ignored).toHaveLength(2)
    expect(forecast.ignored[0]).toMatchObject({
      unit: 'a',
      skillId: 'partly',
      text: 'Does something new',
      kind: 'combat',
    })
  })
})
