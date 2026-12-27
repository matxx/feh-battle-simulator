/**
 * TESTED IN GAME: a whole map played in the game, compared with the simulator number by number.
 *
 * Skill Studies 338 "Of Revelation" (Tactics Drills), played on 2026-12-27 with a screenshot of every forecast of the
 * player and of every unit at the start of each turn: https://feheroes.fandom.com/wiki/Of_Revelation
 *
 * Every number expected here is one read in the game. When this file fails, the simulator is wrong, not the numbers.
 *
 * Not seen in the game: the enemy phases. The wiki tells where each foe goes, not in which order nor from where the
 * ones with Canto attacked. What is played here is one of the orders which give the HP and the cooldowns seen at the
 * start of the next turn.
 *
 * Skipped where feh-data or feh-skill-effects is not checked out.
 */
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  createEngine,
  STATS,
  type Action,
  type BattleState,
  type CombatForecast,
  type SkillSet,
  type UnitSetup,
} from '../src/index.js'
import { defaultPaths, loadDatabase } from '../src/node.js'

const paths = defaultPaths()
const available =
  existsSync(join(paths.fehData, 'units.json')) &&
  existsSync(paths.skillEffects)

/** The forecast stops at 99, whatever the damage. */
const HIGHEST_SHOWN = 99

type SkillSlot = keyof SkillSet

const SLOTS: SkillSlot[] = [
  'weapon',
  'special',
  'passivea',
  'passiveb',
  'passivec',
  'sacredseal',
]

const MAP = {
  width: 6,
  height: 8,
  terrain: [
    // the rows 1 and 2 are not part of the map
    ...Array.from({ length: 2 }, () => Array(6).fill('wall')),
    ['wall', 'plain', 'plain', 'plain', 'mountain', 'mountain'],
    ['wall', 'plain', 'plain', 'plain', 'plain', 'plain'],
    ['wall', 'plain', 'plain', 'plain', 'plain', 'forest'],
    ['wall', 'plain', 'plain', 'forest', 'plain', 'defensive'],
    ['forest', 'plain', 'plain', 'defensive', 'plain', 'plain'],
    Array(6).fill('plain'),
  ],
}

/** id, hero, space, HP/Atk/Spd/Def/Res without skills, skills. The generic foes are heroes of the same class. */
type Row = [string, string, string, number[], (string | null)[]]

const PLAYER: Row[] = [
  // prettier-ignore
  ['Camilla', 'PID_紋章カミラ', 'a8', [40, 48, 49, 47, 21], ['Doting Axe', 'Dark Inferno', 'Trample Drift', 'Decisive Strike 4', 'Null Uplift A/S']],
  // prettier-ignore
  ['Alear', 'PID_伝承リュール男', 'b8', [40, 41, 46, 30, 41], ["Divine One's Arts", "Dragon's Roar", "Emblems' Miracle", 'S/R Bulwark 4', 'Atk/Spd Pledge']],
]

const ENEMY: Row[] = [
  // prettier-ignore
  ['Red Bow', 'PID_花婿スタルーク', 'd7', [75, 55, 49, 35, 30], ['Bow of Love+', "Hunter's Volley", 'Rise Above 4', 'Vantage 3', 'Preempt: Ploy', 'Atk/Spd Prime 3']],
  // prettier-ignore
  ['Axe Knight', 'PID_アメリア', 'e6', [95, 50, 16, 57, 55], ['Ninja Chakrams+', 'Shatter Slash', 'Arms Shield 4', 'Weaving Fighter', 'A/D Briar N Save', 'Deflect Melee 3']],
  // prettier-ignore
  ['Sword Knight', 'PID_アーダン', 'f5', [90, 50, 16, 50, 19], ['Flame Gunbai+', 'Archrival', 'Rise Above 4', 'Patience', 'A/D Briar P Save', 'Slick Fighter 3']],
  // prettier-ignore
  ['Sword Fighter', 'PID_魔器リュール女', 'e5', [80, 50, 49, 49, 22], ['Melee Blade+', 'Archrival', 'Arms Shield 4', 'Emerald Impetus', 'D/R Tenet Imbue', 'Spd/Def Form 3']],
  // prettier-ignore
  ['Bow Flier f8', 'PID_総選挙クロード', 'f8', [70, 35, 49, 40, 29], ['Stall-Game Bow+', 'Waning Shot', 'Sly Sturdy Blow', 'A/D Detect Aerial', 'Air Orders 4']],
  // prettier-ignore
  ['Bow Cavalier', 'PID_ベルナデッタ', 'c5', [70, 35, 45, 49, 23], ['Bow of Love+', 'Deadeye', 'Sly Sturdy Blow', 'A/D Detect Aerial', 'Instruct 4']],
  // prettier-ignore
  ['Bow Flier b4', 'PID_総選挙クロード', 'b4', [70, 35, 49, 17, 29], ['Carrot Bow+', 'Waning Shot', 'Atk/Spd Airspace', 'A/D Detect Aerial', 'Air Orders 4']],
  // prettier-ignore
  ['Lance Knight c3', 'PID_冬祭アルフレッド', 'c3', [95, 50, 16, 50, 19], ['Hexblade Lance+', 'Comet', 'Strat Flame 4', 'Iron Fighter', 'A/D Briar P Save', 'Steady Breath']],
  // prettier-ignore
  ['Red Flier', 'PID_インバース', 'f6', [70, 35, 49, 16, 32], ['Devoted Basket+', 'Wind Edge', 'Atk/Spd Mastery', 'A/D Detect Aerial', 'Deadly Miasma', 'Darting Blow 3']],
  // prettier-ignore
  ['Green Mage', 'PID_アーサー', 'c4', [75, 35, 49, 20, 28], ['Spring-Air Egg+', 'Comet', 'Remote Sparrow', 'Magic Gambit 4', 'Firm Canto Curb']],
]

/** They come at the start of turn 2. */
const REINFORCEMENTS: Row[] = [
  // prettier-ignore
  ['Red Thief', 'PID_デュー', 'b3', [70, 50, 50, 13, 45], ['Winter Trinket+', 'Comet', 'Atk/Spd Waylay', 'A/S Taker Burst', 'Firm Canto Curb']],
  // prettier-ignore
  ['Red Cavalier', 'PID_アルヴィング味方', 'f8', [70, 55, 49, 17, 34], ['Rauðrvulture+', 'Wind Edge', 'Triangle Adept 3', 'A/R Detect Aerial', 'A/S Incite Hone', 'Drive Spd 2']],
  // prettier-ignore
  ['Blue Fáfnir', 'PID_リリス', 'e8', [75, 45, 45, 49, 27], ['Ice Dragonstone+', "Dragon's Briar", 'A/D/R Slam', 'Atk/Res Detect', 'Strat Assault 4', 'Threat. Spd/Res 2']],
  // prettier-ignore
  ['Lance Knight f7', 'PID_冬祭アルフレッド', 'f7', [90, 45, 16, 50, 19], ['Jehanna Lance+', 'Comet', 'Rise Above 4', 'Weaving Fighter', 'A/D Briar P Save', 'Hardy Bearing 3']],
  // prettier-ignore
  ['Lance Dragon', 'PID_アルテナ', 'd3', [75, 58, 49, 45, 19], ['Firesweep L+', 'Wind Edge', 'Atk/Spd Airspace', 'Pass 3', 'Thunder Specter', 'Blue Skies 3']],
  // prettier-ignore
  ['Troubadour', 'PID_春祭ブルーノ', 'f4', [70, 32, 54, 28, 41], ['Sunlight+', 'Deluge Charm', 'Close Def 4', 'S/R Far Resound', 'Breath of Life 4', 'Dazzling Staff 3']],
  // prettier-ignore
  ['Blue Flier', 'PID_水着カミラ', 'c3', [70, 40, 49, 16, 32], ['Blárcrab+', 'Wind Edge', 'Atk/Spd Airspace', 'Demonic Force', 'S/R Crux: Ploy', 'Spd Opening 3']],
]

const space = (name: string) => ({
  x: name.charCodeAt(0) - 97,
  y: Number(name[1]) - 1,
})

describe.skipIf(!available)('TESTED IN GAME: Skill Studies 338', () => {
  const db = available ? loadDatabase(paths) : (null as never)
  const engine = available ? createEngine(db) : (null as never)

  const unit = ([id, heroId, at, base, names]: Row): UnitSetup => {
    const skills: SkillSet = {}
    names.forEach((name, i) => {
      const slot = SLOTS[i]!
      const found = [...db.skills.values()].find(
        (s) => s.name === name && db.skill(s.id).slot === slot,
      )
      if (!found) throw new Error(`no ${slot} named ${name}`)
      skills[slot] = found.id
    })
    // the skills add to the stats of the page
    const own = engine.stats(heroId, {})
    const stats = engine.stats(heroId, skills)
    STATS.forEach((stat, i) => (stats[stat] += base[i]! - own[stat]))
    return { id, heroId, skills, stats, position: space(at) }
  }

  let state: BattleState
  const act = (action: Action): CombatForecast | undefined => {
    const result = engine.apply(state, action)
    state = result.state
    return result.events.flatMap((e) =>
      e.type === 'combat' ? [e.forecast] : [],
    )[0]
  }
  const attack = (id: string, target: string, to?: string, style = false) =>
    act({
      type: 'attack',
      unit: id,
      target,
      ...(to && { to: space(to) }),
      ...(style && { style }),
    })!
  const move = (id: string, to: string) =>
    act({ type: 'move', unit: id, to: space(to) })
  const endPhase = () => act({ type: 'end_phase' })

  /** `space HP Atk/Spd/Def/Res cooldown` of the units on the map, as on their pages in the game. */
  const units = () =>
    Object.fromEntries(
      state.units
        .filter((u) => u.hp > 0)
        .map((u) => {
          const panic = u.negativeStatuses.includes('Panic') ? -1 : 1
          const stats = (['atk', 'spd', 'def', 'res'] as const).map(
            (stat) =>
              u.stats[stat] + panic * u.bonuses[stat] - u.penalties[stat],
          )
          const at = `${String.fromCharCode(97 + u.position.x)}${u.position.y + 1}`
          return [u.id, `${at} ${u.hp} ${stats.join('/')} ${u.cooldown}`]
        }),
    )

  /**
   * What the forecast of the game shows. `*`: with the Special. The game counts the strike of Potent Follow, and
   * shows neither the damage nor the strikes of a foe which cannot counterattack.
   */
  const shown = ({ attacker, defender, sequence, savior }: CombatForecast) => {
    const damage = (side: typeof attacker) => {
      if (side.damage === null) return '–'
      const strikes = side.strikes + (side.potent === null ? 0 : 1)
      const value = Math.min(HIGHEST_SHOWN, side.damage)
      const area = side.aoeDamage === null ? '' : `${side.aoeDamage}+`
      return `${area}${value}${strikes > 1 ? `×${strikes}` : ''}`
    }
    return {
      against: defender.id,
      ...(savior && { insteadOf: savior.protects }),
      hp: [attacker, defender].map((s) => `${s.hpBefore}→${s.hpAfter}`),
      damage: [attacker, defender].map(damage),
      cooldowns: [attacker, defender].map((s) => s.cooldownBefore),
      sequence: sequence
        .map((s) => `${s.damage}${s.special ? '*' : ''}`)
        .join(' '),
    }
  }

  // each step goes on from the one before
  it('turn 1: the 12 units', () => {
    state = engine.createBattle({
      map: MAP as never,
      player: PLAYER.map(unit),
      enemy: ENEMY.map(unit),
      reinforcements: REINFORCEMENTS.map((row) => ({ ...unit(row), turn: 2 })),
    }).state
    expect(units()).toEqual({
      Camilla: 'a8 40 64/49/47/21 1',
      Alear: 'b8 40 58/52/30/41 1',
      'Red Bow': 'd7 82 73/61/41/42 5',
      'Axe Knight': 'e6 95 52/16/51/49 4',
      'Sword Knight': 'f5 97 76/28/68/37 5',
      'Sword Fighter': 'e5 80 70/49/55/28 5',
      'Bow Flier f8': 'f8 70 47/49/40/29 4',
      'Bow Cavalier': 'c5 70 53/45/55/29 3',
      'Bow Flier b4': 'b4 70 53/49/23/29 4',
      'Lance Knight c3': 'c3 95 70/16/56/19 5',
      'Red Flier': 'f6 70 47/49/22/38 5',
      'Green Mage': 'c4 75 53/49/26/28 5',
    })
  })

  it('turn 1: Camilla attacks with her Style, a Savior comes', () => {
    const forecast = attack('Camilla', 'Axe Knight', 'e8', true)
    // the game shows 97 → 0 with the area-of-effect Special in the sequence: 52, then the strikes
    expect(97 - forecast.defender.hpBefore).toBe(52)
    expect(shown(forecast)).toMatchObject({
      against: 'Sword Knight',
      insteadOf: 'Axe Knight',
      hp: ['40→40', '45→0'],
      cooldowns: [0, 5],
      sequence: '35 135',
    })
    expect(shown(forecast).damage[0]).toMatch(/\+97×3$/)
    expect(shown(forecast).damage[1]).toBe('99')
    const left = Object.entries(units()).map(([id, u]) => [
      id,
      Number(u.split(' ')[1]),
    ])
    expect(Object.fromEntries(left)).toMatchObject({
      'Red Bow': 14,
      'Red Flier': 1,
      'Sword Fighter': 15,
      'Axe Knight': 24,
    })
  })

  it('turn 1: Cadenza', () => {
    expect(shown(attack('Camilla', 'Axe Knight'))).toEqual({
      against: 'Axe Knight',
      hp: ['40→40', '24→0'],
      damage: ['99×3', '91×2'],
      cooldowns: [1, 4],
      sequence: '15 57',
    })
    move('Camilla', 'a8')
    expect(units().Camilla).toBe('a8 40 64/49/47/21 1')
  })

  it('turn 1: Alear', () => {
    expect(shown(attack('Alear', 'Red Bow', 'c7'))).toEqual({
      against: 'Red Bow',
      hp: ['40→40', '14→0'],
      damage: ['38×4', '–'],
      cooldowns: [1, 5],
      sequence: '6 19*',
    })
  })

  it('turn 2: the 11 units, after an enemy phase and the reinforcements', () => {
    endPhase()
    attack('Bow Flier f8', 'Alear', 'd8')
    attack('Bow Cavalier', 'Alear', 'c5')
    attack('Bow Flier b4', 'Alear', 'c5')
    move('Sword Fighter', 'e7')
    attack('Red Flier', 'Alear', 'd6')
    attack('Green Mage', 'Alear', 'c5')
    move('Lance Knight c3', 'c4')
    endPhase()
    expect(units()).toEqual({
      Camilla: 'a8 40 64/49/47/21 0',
      Alear: 'c7 12 52/46/30/41 0',
      'Blue Fáfnir': 'e8 75 53/39/43/21 5',
      'Red Cavalier': 'f8 70 61/43/11/28 5',
      'Sword Fighter': 'e7 15 58/46/46/19 5',
      'Lance Knight f7': 'f7 97 65/22/56/25 5',
      'Lance Knight c3': 'c4 95 70/19/59/22 4',
      Troubadour: 'f4 70 44/54/28/41 5',
      'Red Thief': 'b3 70 62/50/13/45 5',
      'Blue Flier': 'c3 70 52/49/16/32 5',
      'Lance Dragon': 'd3 75 73/49/45/19 5',
    })
  })

  let counterattack = ''
  it('turn 2: Camilla attacks with her Style', () => {
    const forecast = attack('Camilla', 'Lance Knight c3', 'b5', true)
    const { damage, ...rest } = shown(forecast)
    expect(rest).toEqual({
      against: 'Lance Knight c3',
      hp: ['40→40', '95→0'],
      cooldowns: [0, 4],
      sequence: '35 1',
    })
    expect(damage[0]).toBe('59+99×3')
    counterattack = damage[1]!
  })

  // KNOWN DIFFERENCE: 90 here. `fails` tells when it is fixed: then make it an `it`.
  it.fails('turn 2: the damage of the foe, 89 in the game', () => {
    expect(counterattack).toBe('89')
  })

  it('turn 2: Cadenza', () => {
    expect(shown(attack('Camilla', 'Red Thief'))).toEqual({
      against: 'Red Thief',
      hp: ['40→40', '1→0'],
      damage: ['99×3', '62'],
      cooldowns: [0, 5],
      sequence: '66',
    })
    move('Camilla', 'd5')
  })

  it('turn 2: Alear', () => {
    expect(shown(attack('Alear', 'Sword Fighter', 'd7'))).toEqual({
      against: 'Sword Fighter',
      hp: ['12→3', '15→0'],
      damage: ['63×4', '39'],
      cooldowns: [0, 5],
      sequence: '22* 13 9 43',
    })
  })

  it('turn 3: the 5 units, after an enemy phase', () => {
    endPhase()
    attack('Troubadour', 'Alear', 'e6')
    move('Troubadour', 'f6')
    attack('Blue Flier', 'Camilla', 'c4')
    move('Blue Flier', 'b5')
    attack('Lance Dragon', 'Camilla', 'e5')
    move('Lance Dragon', 'c3')
    attack('Red Cavalier', 'Alear', 'c8')
    attack('Blue Fáfnir', 'Alear', 'e7')
    attack('Lance Knight f7', 'Alear', 'e7')
    endPhase()
    expect(units()).toEqual({
      Alear: 'd7 19 58/48/30/37 0',
      Camilla: 'd5 11 64/49/47/21 0',
      Troubadour: 'f6 70 44/60/28/41 4',
      'Blue Flier': 'b5 8 52/49/16/32 3',
      'Lance Dragon': 'c3 23 73/49/45/19 4',
    })
  })

  it('turn 3: Camilla, then Cadenza', () => {
    expect(shown(attack('Camilla', 'Lance Dragon', 'c4'))).toEqual({
      against: 'Lance Dragon',
      hp: ['11→11', '23→0'],
      damage: ['80+99×3', '–'],
      cooldowns: [0, 4],
      sequence: '81',
    })
    expect(shown(attack('Camilla', 'Blue Flier'))).toEqual({
      against: 'Blue Flier',
      hp: ['31→31', '8→0'],
      damage: ['99×3', '29'],
      cooldowns: [0, 3],
      sequence: '95',
    })
    move('Camilla', 'e5')
    expect(units().Camilla).toBe('e5 40 64/49/47/21 0')
  })

  it('turn 3: Alear', () => {
    expect(shown(attack('Alear', 'Troubadour', 'e6'))).toEqual({
      against: 'Troubadour',
      hp: ['19→19', '70→0'],
      damage: ['50×4', '–'],
      cooldowns: [0, 4],
      sequence: '39* 30 65*',
    })
  })
})
