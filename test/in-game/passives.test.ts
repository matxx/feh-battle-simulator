/**
 * TESTED IN GAME: questions about passives that the texts do not settle, one fight each.
 *
 * Played on 2026-12-31 and 2027-01-01 on a test of Aether Raids defenses, with as few skills as possible. Every number
 * expected here is one read in the game. When this file fails, the simulator is wrong, not the numbers.
 *
 * Skipped where feh-data or feh-data-builder is not checked out.
 */
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  createEngine,
  type BattleMap,
  type Element,
  type UnitSetup,
} from '../../src/index.js'
import { defaultPaths, loadDatabase } from '../../src/node.js'

const paths = defaultPaths()
const available =
  existsSync(join(paths.fehData, 'units.json')) &&
  existsSync(paths.skillEffects)

const engine = available ? createEngine(loadDatabase(paths)) : null!

type Hero = Omit<UnitSetup, 'id' | 'position'>

const CORRIN: Hero = {
  heroId: 'PID_ハロカムイ女',
  build: { boon: 'res', bane: 'spd' },
  skills: { passiveb: 'SID_竜の魔鱗4' },
}
const RAPHAEL: Hero = {
  heroId: 'PID_ラファエル',
  build: {
    boon: 'atk',
    bane: 'res',
    ascended: 'def',
    merges: 10,
    dragonflowers: 10,
    essence: true,
  },
  skills: {},
}

const WIND_SOREN: Hero = {
  heroId: 'PID_総選挙セネリオ',
  build: { merges: 1 },
  skills: {
    weapon: 'SID_ウインド',
    special: 'SID_夕陽',
    passiveb: 'SID_魔の見切り・追撃',
  },
}

const FAYE: Hero = {
  heroId: 'PID_エフィ',
  build: { boon: 'spd', bane: 'atk' },
  skills: { weapon: 'SID_鋼の弓' },
}

describe.skipIf(!available)('TESTED IN GAME: passives', () => {
  const forecast = (
    attacker: Hero,
    defender: Hero,
    distance: number,
    {
      allies = [],
      style,
      seasons,
    }: { allies?: UnitSetup[]; style?: boolean; seasons?: Element[] } = {},
  ) => {
    const { state } = engine.createBattle({
      player: [
        { ...attacker, id: 'attacker', position: { x: 5, y: 2 + distance } },
        ...allies,
      ],
      enemy: [{ ...defender, id: 'defender', position: { x: 5, y: 1 } }],
      ...(seasons && { seasons }),
    })
    const result = engine.preview(state, {
      type: 'attack',
      unit: 'attacker',
      target: 'defender',
      to: { x: 5, y: 1 + distance },
      ...(style && { style }),
    })
    expect(result.ignored).toEqual([])
    const page = (side: typeof result.attacker) => {
      const { atk, spd, def, res } = side.visibleStats
      return [side.hpBefore, atk, spd, def, res]
    }
    return {
      pages: [page(result.attacker), page(result.defender)],
      hp: [result.attacker, result.defender].map((s) => s.hpAfter),
      ...(result.attacker.aoeDamage !== null && {
        area: result.attacker.aoeDamage,
      }),
      damage: result.attacker.damage,
      sequence: result.sequence.map((s) => s.damage),
    }
  }

  // 25% halved: 13%, so 39 becomes 34. An exact 12.5% would make it 35, and leave Corrin with 5 HP.
  it('Soren against Corrin: half of a 25% reduction is 13%', () => {
    const soren: Hero = {
      heroId: 'PID_総選挙セネリオ',
      build: { merges: 1 },
      skills: {
        weapon: 'SID_レクスカリバー',
        passiveb: 'SID_魔の見切り・追撃',
        sacredseal: 'SSID_第51迷宮の覇者1',
      },
    }
    expect(forecast(soren, CORRIN, 2)).toEqual({
      pages: [
        [45, 57, 34, 16, 48],
        [40, 42, 41, 36, 33],
      ],
      hp: [45, 6],
      damage: 39,
      sequence: [34],
    })
  })

  // the game shows "14+11×2": the damage of the two skills add up
  it('Yunaka against Raphael: two "7 damage as combat begins" make 14', () => {
    const yunaka: Hero = {
      heroId: 'PID_冬祭ユナカ',
      skills: {
        weapon: 'SID_鉄の暗器',
        passivea: 'SID_鬼神飛燕の炎撃3',
        passiveb: 'SID_理の蛇毒',
      },
    }
    expect(forecast(yunaka, RAPHAEL, 2)).toEqual({
      pages: [
        [39, 46, 47, 21, 30],
        [66, 60, 38, 60, 31],
      ],
      hp: [39, 30],
      damage: 11,
      sequence: [11, 11],
    })
  })

  // 48 + 7 - 37 Spd, + 5: the maximum of 15. Without the +7 the damage would be 23.
  it('Byleth against Corrin: the difference of Spd counts "as if granted Spd+7"', () => {
    const byleth: Hero = {
      heroId: 'PID_総選挙ベレト',
      skills: { weapon: 'SID_銀の剣', passiveb: 'SID_真回避・見切り反撃' },
    }
    expect(forecast(byleth, CORRIN, 1)).toEqual({
      pages: [
        [41, 58, 48, 38, 30],
        [40, 42, 41, 36, 33],
      ],
      hp: [41, 0],
      damage: 26,
      sequence: [20, 26],
    })
  })

  // 25% → 13% → 7%. Only one of them would leave 6 HP, and 50% + 50% would leave 1 HP.
  it("Soren next to L'Arachel: two halvings come one after the other", () => {
    const larachel: UnitSetup = {
      id: 'ally',
      heroId: 'PID_魔器ラーチェル',
      skills: { passivec: 'SID_攻速鼓舞・強襲' },
      position: { x: 5, y: 5 },
    }
    expect(forecast(WIND_SOREN, CORRIN, 2, { allies: [larachel] })).toEqual({
      pages: [
        [42, 57, 40, 16, 48],
        [40, 42, 41, 36, 33],
      ],
      hp: [42, 3],
      damage: 39,
      sequence: [37],
    })
  })

  // Noontime: Gordin has 1 HP left, 30% of it is 0. 30% of the 42 damage would be 12.
  it('Soren against Gordin: the damage beyond the HP of the foe does not heal', () => {
    const gordin: Hero = {
      heroId: 'PID_ゴードン',
      build: { boon: 'atk', bane: 'res' },
      skills: { weapon: 'SID_鋼の弓' },
    }
    expect(forecast(WIND_SOREN, gordin, 2)).toEqual({
      pages: [
        [42, 51, 34, 16, 48],
        [43, 40, 25, 32, 13],
      ],
      hp: [18, 0],
      damage: 42,
      sequence: [42, 24, 42],
    })
  })

  // Faye has 18 HP left: 30% of it is 5. Nothing would leave 25 HP, 30% of the 24 damage would leave 32.
  it('Soren against Faye: a fatal Noontime heals from the HP the foe had left', () => {
    expect(forecast(WIND_SOREN, FAYE, 2)).toEqual({
      pages: [
        [42, 51, 34, 16, 48],
        [42, 33, 28, 26, 31],
      ],
      hp: [30, 0],
      damage: 24,
      sequence: [24, 17, 24],
    })
  })

  // 60% of 46 is 27.6
  it('Celica against Faye, with her Style: "calculates damage at 60%" is rounded down', () => {
    const celica: Hero = {
      heroId: 'PID_双界セリカ',
      skills: { weapon: 'SID_敬虔なる信徒の供物' },
    }
    expect(forecast(celica, FAYE, 3, { style: true })).toEqual({
      pages: [
        [40, 62, 47, 20, 24],
        [42, 33, 28, 26, 31],
      ],
      hp: [40, 0],
      damage: 46,
      sequence: [27, 27],
    })
  })

  // the game shows "21+21×2": 47 - 26 Def. With the Res of Faye, the Special would deal 16.
  // It was on turn 4, with 35 HP: here she is at full HP, because her weapon heals on turn 1.
  it('Tiki against Faye: Rising Flame uses the lower of Def and Res of Breath of Fog', () => {
    const tiki: Hero = {
      heroId: 'PID_チキ',
      build: { boon: 'spd', bane: 'hp', merges: 1 },
      cooldown: 0,
      skills: { weapon: 'SID_霧のブレス', special: 'SID_砕火' },
    }
    expect(forecast(tiki, FAYE, 1)).toEqual({
      pages: [
        [42, 47, 33, 33, 29],
        [42, 33, 28, 26, 31],
      ],
      hp: [42, 0],
      area: 21,
      damage: 21,
      sequence: [21],
    })
  })

  it('Hardin against Caeda: with Vantage, the follow-up of the foe is first too', () => {
    const hardin: Hero = {
      heroId: 'PID_暗黒ハーディン',
      build: { merges: 1, boon: 'res', bane: 'atk' },
      skills: { weapon: 'SID_鉄の槍', passiveb: 'SID_攻撃隊形3' },
    }
    const caeda: Hero = {
      heroId: 'PID_伝承シーダ',
      skills: { weapon: 'SID_鉄の槍', passiveb: 'SID_信じつづける誓い' },
    }
    expect(forecast(hardin, caeda, 1)).toEqual({
      pages: [
        [46, 40, 28, 37, 35],
        [39, 44, 43, 27, 31],
      ],
      hp: [32, 13],
      damage: 13,
      sequence: [7, 13, 7, 13],
    })
  })

  // 13 + 30% of 15. Both strikes of the Brave Lance would add 8 or 9.
  it('Hinoka against Lumera: "attack damage prior to reductions" is the one of a single strike', () => {
    const hinoka: Hero = {
      heroId: 'PID_ヒノカ',
      build: { boon: 'res', bane: 'spd' },
      skills: { weapon: 'SID_勇者の槍' },
    }
    const lumera: Hero = {
      heroId: 'PID_闇魔器ルミエル',
      build: { merges: 6 },
      skills: { weapon: 'SID_火のブレス', passiveb: 'SID_反撃の咆哮4' },
    }
    expect(forecast(hinoka, lumera, 1)).toEqual({
      pages: [
        [41, 40, 24, 25, 27],
        [40, 49, 49, 28, 48],
      ],
      hp: [11, 18],
      damage: 15,
      sequence: [11, 11, 17, 13],
    })
  })

  // the game shows "11+55×2": 30% of 32 + 6 Atk. Without Fierce Stance it would be 9.
  it("Selena against Dorcas: 30% of foe's Atk as combat begins reads Atk in combat", () => {
    const selena: Hero = {
      heroId: 'PID_愛の祭セライナ',
      build: { boon: 'res', bane: 'atk', blessing: 'Light' },
      skills: { weapon: 'SID_愛の祭の花籠＋' },
    }
    const dorcas: Hero = {
      heroId: 'PID_ドルカス',
      build: { boon: 'def', bane: 'atk' },
      skills: { passivea: 'SID_鬼神の構え3' },
    }
    // she gives HP+5 and Spd+4 to Selena, in a Light season
    const peony: UnitSetup = {
      id: 'Peony',
      heroId: 'PID_神階ピアニー',
      skills: {},
      position: { x: 1, y: 5 },
    }
    expect(
      forecast(selena, dorcas, 2, { allies: [peony], seasons: ['Light'] }),
    ).toEqual({
      pages: [
        [45, 54, 50, 20, 25],
        [45, 32, 23, 38, 24],
      ],
      hp: [45, 0],
      damage: 55,
      sequence: [55],
    })
    // he is defeated at once: with 150 HP, the 11 can be read
    const { state } = engine.createBattle({
      player: [{ ...selena, id: 'selena', position: { x: 5, y: 3 } }],
      enemy: [{ ...dorcas, id: 'dorcas', position: { x: 5, y: 1 } }],
    })
    const target = state.units[1]!
    target.hp = target.stats.hp = 150
    const { attacker, defender } = engine.preview(state, {
      type: 'attack',
      unit: 'selena',
      target: 'dorcas',
    })
    expect(150 - defender.hpAfter - attacker.damage! * attacker.strikes).toBe(
      11,
    )
  })

  // 150% of 56 is 84, 100 with the weapon triangle: 62, and 44 for 80% of Def. Without the triangle it would be 90.
  it('Timerra against Dagr: the weapon triangle boosts the 150% of Def of Sandstorm', () => {
    const { state } = engine.createBattle({
      player: [
        {
          id: 'Timerra',
          heroId: 'PID_響心ミスティラ',
          build: { boon: 'def', bane: 'hp', merges: 10, dragonflowers: 5 },
          skills: { weapon: 'SID_鉄の槍', special: 'SID_砂陣' },
          position: { x: 1, y: 3 },
        },
      ],
      enemy: [
        {
          id: 'Dagr',
          heroId: 'PID_ダグ2味方',
          build: { boon: 'spd', bane: 'def', merges: 1 },
          skills: {},
          position: { x: 1, y: 1 },
        },
      ],
    })
    const preview = () =>
      engine.preview(state, {
        type: 'attack',
        unit: 'Timerra',
        target: 'Dagr',
        to: { x: 1, y: 2 },
      })
    const first = preview()
    expect(Object.values(state.units[0]!.stats)).toEqual([45, 45, 52, 56, 36])
    expect(Object.values(state.units[1]!.stats)).toEqual([42, 47, 52, 38, 31])
    expect(first.sequence.map((s) => s.damage)).toEqual([16, 16])
    state.units[0]!.cooldown = 0
    state.units[1]!.hp = 10
    const { attacker, sequence } = preview()
    expect([attacker.damage, attacker.strikes]).toEqual([16, 2])
    expect(sequence).toHaveLength(1)
    expect(sequence[0]).toMatchObject({ damage: 106, special: true })
  })
})

describe.skipIf(!available)('TESTED IN GAME: damage and Spd checks', () => {
  const fight = (
    attacker: UnitSetup & { id: string },
    defender: Hero,
    ally?: UnitSetup,
  ) => {
    const { state } = engine.createBattle({
      player: [attacker, ...(ally ? [ally] : [])],
      enemy: [{ ...defender, id: 'defender', position: { x: 5, y: 1 } }],
    })
    const result = engine.preview(state, {
      type: 'attack',
      unit: attacker.id,
      target: 'defender',
    })
    expect(result.ignored).toEqual([])
    return {
      stats: state.units.map((u) => Object.values(u.stats)),
      sequence: result.sequence.map((s) => s.damage),
    }
  }

  // Urvan reduces consecutive attacks by 80%: Ike strikes between the two of Lloyd
  it('Lloyd against Ike: two attacks with one of the foe in between are not consecutive', () => {
    const { stats, sequence } = fight(
      {
        id: 'Lloyd',
        heroId: 'PID_ロイド',
        build: { resplendent: true },
        skills: { weapon: 'SID_銀の剣' },
        position: { x: 5, y: 2 },
      },
      { heroId: 'PID_総選挙アイク', skills: { weapon: 'SID_ウルヴァン' } },
    )
    expect(stats).toEqual([
      [43, 45, 37, 22, 32],
      [43, 52, 28, 35, 20],
    ])
    expect(sequence).toEqual([19, 20, 19])
  })

  // 49 Spd against 50 on the map, 54 in combat: with the stats from before combat, the damage would be 38
  it('Inigo against Boucheron: the +5 Spd of Null Blade+ counts for its own Spd check', () => {
    const { stats, sequence } = fight(
      {
        id: 'Inigo',
        heroId: 'PID_アズール',
        build: { boon: 'spd', bane: 'res' },
        skills: { weapon: 'SID_見切り追撃の剣＋' },
        position: { x: 5, y: 2 },
      },
      {
        heroId: 'PID_ブシュロン',
        skills: { sacredseal: 'SSID_第107迷宮の覇者1' },
      },
    )
    expect(stats).toEqual([
      [40, 58, 49, 34, 27],
      [48, 49, 50, 37, 25],
    ])
    expect(sequence).toEqual([43])
  })

  // (47 - 26 + 10) / 2; 20 if the 10 were not halved
  it('Dwyer against Faye: a staff halves "foe suffers +10 damage"', () => {
    const { stats, sequence } = fight(
      {
        id: 'Dwyer',
        heroId: 'PID_ディーア',
        build: { boon: 'res', bane: 'def' },
        skills: { weapon: 'SID_アサルト' },
        position: { x: 5, y: 3 },
      },
      { ...FAYE, skills: {} },
      {
        id: 'Azura',
        heroId: 'PID_総選挙アクア',
        build: { merges: 1, boon: 'res', bane: 'def' },
        skills: { weapon: 'SID_ロック', passiveb: 'SID_速魔の看破・俯瞰' },
        position: { x: 1, y: 6 },
      },
    )
    expect(stats).toEqual([
      [40, 47, 35, 22, 43],
      [38, 51, 49, 13, 53],
      [42, 27, 28, 26, 31],
    ])
    expect(sequence).toEqual([15, 15])
  })
})

describe.skipIf(!available)('TESTED IN GAME: Gravity', () => {
  it("lets Soren enter the forest next to him after the attack of Elise's Staff", () => {
    const plain = 'plain' as const
    const map: BattleMap = {
      width: 6,
      height: 8,
      terrain: Array.from({ length: 8 }, (_, y) =>
        Array.from({ length: 6 }, (_, x) =>
          x === 2 && y === 4 ? ('forest' as const) : plain,
        ),
      ),
    }
    let { state } = engine.createBattle({
      map,
      player: [{ ...WIND_SOREN, id: 'Soren', position: { x: 1, y: 4 } }],
      enemy: [
        {
          id: 'Elise',
          heroId: 'PID_エリーゼ',
          build: { boon: 'res', bane: 'hp' },
          skills: { weapon: 'SID_エリーゼの幼杖' },
          position: { x: 0, y: 1 },
        },
      ],
    })
    state = engine.apply(state, { type: 'end_phase' }).state
    state = engine.apply(state, {
      type: 'attack',
      unit: 'Elise',
      target: 'Soren',
      to: { x: 0, y: 3 },
    }).state
    state = engine.apply(state, { type: 'end_phase' }).state
    const [soren, elise] = state.units
    expect([soren!.hp, elise!.hp]).toEqual([42, 7])
    const spaces = engine
      .reach(state, 'Soren')
      .moves.map(({ to }) => `${to.x},${to.y}`)
    expect(spaces.sort()).toEqual(['0,4', '1,3', '1,4', '1,5', '2,4'])
  })
})
