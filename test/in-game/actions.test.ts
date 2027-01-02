/**
 * TESTED IN GAME: what happens around the actions of the units, in forty-five battles.
 *
 * Played on 2027-01-01 on a test of Aether Raids defenses. Everything expected here was seen in the game. When this file
 * fails, the simulator is wrong, not the expectations. The units start each test where they stood on its turn.
 *
 * Skipped where feh-data or feh-data-builder is not checked out.
 */
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  createEngine,
  type BattleMap,
  type Position,
  type Terrain,
  type UnitSetup,
  type UnitState,
} from '../../src/index.js'
import { defaultPaths, loadDatabase } from '../../src/node.js'
import { World } from '../../src/world.js'

const paths = defaultPaths()
const available =
  existsSync(join(paths.fehData, 'units.json')) &&
  existsSync(paths.skillEffects)

const db = available ? loadDatabase(paths) : null!
const engine = available ? createEngine(db) : null!

type Hero = Omit<UnitSetup, 'position'>

const GATEKEEPER: Hero = {
  id: 'Gatekeeper',
  heroId: 'PID_冬祭門番',
  skills: { weapon: 'SID_ロック', passiveb: 'SID_お疲れ様です！' },
}
const BOUCHERON: Hero = {
  id: 'Boucheron',
  heroId: 'PID_ブシュロン',
  skills: { weapon: 'SID_枷の斧＋' },
}
const BYLETH: Hero = {
  id: 'Byleth',
  heroId: 'PID_紋章ベレト',
  build: { merges: 4 },
  skills: { weapon: 'SID_ライト', assist: 'SID_引き戻し・歩法' },
}
// her other skills do nothing here
const PEONY: Hero = {
  id: 'Peony',
  heroId: 'PID_神階ピアニー',
  skills: { assist: 'SID_引き戻し' },
}
const FAYE: Hero = {
  id: 'Faye',
  heroId: 'PID_エフィ',
  build: { boon: 'spd', bane: 'atk' },
  skills: {},
}
const DAGR: Hero = {
  id: 'Dagr',
  heroId: 'PID_ダグ2味方',
  build: { merges: 1, boon: 'spd', bane: 'def' },
  skills: { passivec: 'SID_再移動制限3' },
}

const LENA: Hero = {
  id: 'Lena',
  heroId: 'PID_闇レナ',
  build: { boon: 'hp', bane: 'res' },
  skills: { assist: 'SID_マジックシールド＋' },
}
const DWYER: Hero = {
  id: 'Dwyer',
  heroId: 'PID_ディーア',
  build: { boon: 'res', bane: 'def' },
  skills: { weapon: 'SID_エイド＋' },
}
const EST: Hero = {
  id: 'Est',
  heroId: 'PID_春祭エスト',
  build: { boon: 'def', bane: 'hp' },
  skills: { weapon: 'SID_サンダー', passivea: 'SID_獅子奮迅3' },
}
const FIORA: Hero = {
  id: 'Fiora',
  heroId: 'PID_フィオーラ',
  build: { boon: 'res', bane: 'atk', merges: 1 },
  skills: { weapon: 'SID_鉄の槍', passivea: 'SID_獅子奮迅3' },
}
const CLAIR: Hero = {
  id: 'Clair',
  heroId: 'PID_クレア',
  build: { boon: 'spd', bane: 'atk', merges: 1, resplendent: true },
  skills: { weapon: 'SID_銀の槍＋', passiveb: 'SID_一撃離脱' },
}
const DORCAS: Hero = {
  id: 'Dorcas',
  heroId: 'PID_ドルカス',
  build: { boon: 'def', bane: 'atk' },
  skills: { passivea: 'SID_鬼神の構え3' },
}

const CATRIA: Hero = {
  id: 'Catria',
  heroId: 'PID_春祭カチュア',
  build: { boon: 'hp', bane: 'def' },
  skills: { weapon: 'SID_サンダー', passiveb: 'SID_魔防の封印3' },
}
const BERNADETTA: Hero = {
  id: 'Bernadetta',
  heroId: 'PID_総選挙ベルナデッタ',
  build: { boon: 'spd', bane: 'atk' },
  skills: {
    weapon: 'SID_銀の弓',
    passivec: 'SID_被害妄想',
    sacredseal: 'SSID_第102迷宮の覇者3',
  },
}
const GULLVEIG: Hero = {
  id: 'Gullveig',
  heroId: 'PID_総選挙グルヴェイグ',
  build: { boon: 'hp', bane: 'spd' },
  skills: { weapon: 'SID_ライト', passivea: 'SID_鬼神飛燕の炎撃3' },
}
const LEDA: Hero = {
  id: 'Leda',
  heroId: 'PID_風光レダ',
  skills: { weapon: 'SID_鉄の弓', passivea: 'SID_刃のセッション3' },
}
// the other skills and stats of Sakura do not matter here
const SAKURA: Hero = {
  id: 'Sakura',
  heroId: 'PID_伝承サクラ',
  skills: { weapon: 'SID_七難即滅' },
}
const ROY: Hero = {
  id: 'Roy',
  heroId: 'PID_紋章ロイ',
  skills: { weapon: 'SID_若き獅子の剣', special: 'SID_獅子紅蓮焔舞' },
}
const SNOW_EDELGARD: Hero = {
  id: 'Edelgard',
  heroId: 'PID_冬祭エーデルガルト',
  skills: { weapon: 'SID_黒鷲の聖夜の槍', passiveb: 'SID_真狂嵐' },
}
const DUO_EDELGARD: Hero = {
  id: 'Edelgard',
  heroId: 'PID_双界エーデルガルト',
  skills: { weapon: 'SID_強靭なる女王の大傘', passivec: 'SID_一斉突撃3' },
}
const ALEAR: Hero = {
  id: 'Alear',
  heroId: 'PID_伝承リュール女',
  build: { merges: 2 },
  skills: { weapon: 'SID_神竜の体術' },
}
const RHEA: Hero = {
  id: 'Rhea',
  heroId: 'PID_伝承レア',
  skills: { weapon: 'SID_火のブレス', passiveb: 'SID_長距離ブレス' },
}
const TAKUMI: Hero = {
  id: 'Takumi',
  heroId: 'PID_タクミ',
  build: { boon: 'res', bane: 'atk' },
  skills: { weapon: 'SID_風神弓' },
}
const PLUMERIA: Hero = {
  id: 'Plumeria',
  heroId: 'PID_魔器プルメリア味方',
  build: { merges: 1 },
  skills: { assist: 'SID_あまいみつのゆめ' },
}

const KYLE: Hero = {
  id: 'Kyle',
  heroId: 'PID_カイル',
  build: { boon: 'atk', bane: 'res' },
  skills: { weapon: 'SID_鉄の槍', passiveb: 'SID_攻撃守備の干渉3' },
}

const ROBIN: Hero = {
  id: 'Robin',
  heroId: 'PID_伝承ルフレ男',
  skills: { weapon: 'SID_神軍師の書' },
}
const LUCINA: Hero = {
  id: 'Lucina',
  heroId: 'PID_紋章ルキナ',
  skills: { assist: 'SID_入れ替え' },
}
const ASKR: Hero = {
  id: 'Askr',
  heroId: 'PID_比翼アスク',
  build: { boon: 'res', bane: 'hp' },
  skills: { passivec: 'SID_みんなが繋がる世界' },
}
const SPRING_PLUMERIA: Hero = {
  id: 'Plumeria',
  heroId: 'PID_双界プルメリア',
  build: { dragonflowers: 5 },
  skills: {},
}
const DUO_PEONY: Hero = {
  id: 'Peony',
  heroId: 'PID_比翼ピアニー',
  build: { boon: 'res', bane: 'hp' },
  skills: {},
}

const LIMSTELLA: Hero = {
  id: 'Limstella',
  heroId: 'PID_リムステラ',
  skills: { weapon: 'SID_被造フィンブル' },
}
const SELKIE: Hero = {
  id: 'Selkie',
  heroId: 'PID_キヌ',
  build: { boon: 'def', bane: 'res' },
  skills: { weapon: 'SID_妖狐娘の爪牙' },
}
const KANA: Hero = {
  id: 'Kana',
  heroId: 'PID_カンナ女',
  build: { resplendent: true },
  skills: { weapon: 'SID_白夜の竜石' },
}
const MARIA: Hero = {
  id: 'Maria',
  heroId: 'PID_マリア',
  build: { boon: 'spd', bane: 'res' },
  skills: { weapon: 'SID_パニック＋' },
}
// the stats read in the game: 2 merges and 10 Dragonflowers, among others
const SIGURD: Hero = {
  id: 'Sigurd',
  heroId: 'PID_紋章シグルド',
  stats: { hp: 52, atk: 57, spd: 40, def: 50, res: 24 },
  skills: { weapon: 'SID_鉄の槍', special: 'SID_オーバードライヴ' },
}
const LYN: Hero = {
  id: 'Lyn',
  heroId: 'PID_獣人リン',
  build: { level: 15 },
  skills: { passivea: 'SID_暴虐への怒り' },
}
const MAREETA: Hero = {
  id: 'Mareeta',
  heroId: 'PID_マリータ',
  build: { boon: 'atk', bane: 'spd' },
  skills: {
    passiveb: 'SID_回避・一撃離脱3',
    sacredseal: 'SSID_第101迷宮の覇者3',
  },
}
const RAPHAEL: Hero = {
  id: 'Raphael',
  heroId: 'PID_ラファエル',
  stats: { hp: 66, atk: 60, spd: 38, def: 60, res: 31 },
  skills: {},
}

const OPHELIA: Hero = {
  id: 'Ophelia',
  heroId: 'PID_オフェリア',
  build: { merges: 2, boon: 'spd', bane: 'hp', resplendent: true },
  skills: { weapon: 'SID_魔書ミステルトィン', special: 'SID_砕光' },
}
const NAGA: Hero = {
  id: 'Naga',
  heroId: 'PID_神階ナーガ',
  build: { resplendent: true },
  skills: { weapon: 'SID_神竜王のブレス', passivec: 'SID_神竜王の牙' },
}
const EMBLEM_ROY: Hero = {
  id: 'Roy',
  heroId: 'PID_紋章ロイ',
  skills: { special: 'SID_獅子紅蓮焔舞' },
}
const HANS: Hero = {
  id: 'Hans',
  heroId: 'PID_ガンズ',
  skills: { weapon: 'SID_アウルゲルミル' },
}
const EXALT_ROBIN: Hero = {
  id: 'Robin',
  heroId: 'PID_伝承ルフレ男',
  skills: { passivea: 'SID_これも策のう…・承' },
}
const SEIDR: Hero = {
  id: 'Seiðr',
  heroId: 'PID_冬祭セイズ',
  build: { boon: 'hp', bane: 'atk' },
  skills: { passivec: 'SID_共に未来を導いて' },
}
const GUNNTHRA: Hero = {
  id: 'Gunnthrá',
  heroId: 'PID_水着スリーズ',
  build: { boon: 'res', bane: 'atk' },
  skills: { weapon: 'SID_南国の果実＋' },
}
const ZELGIUS: Hero = {
  id: 'Zelgius',
  heroId: 'PID_ゼルギウス',
  build: { merges: 2, boon: 'spd', bane: 'hp' },
  skills: { passivec: 'SID_恐慌の奇策3' },
}
// the stats read in the game, with the weapon
const NERGAL: Hero = {
  id: 'Nergal',
  heroId: 'PID_闇ネルガル',
  stats: { hp: 41, atk: 64, spd: 16, def: 39, res: 43 },
  skills: { weapon: 'SID_エレシュキガル' },
}
const EIR: Hero = {
  id: 'Eir',
  heroId: 'PID_開花エイル味方',
  stats: { hp: 36, atk: 60, spd: 49, def: 16, res: 35 },
  skills: { weapon: 'SID_永生ユーミル' },
}
const RIEV: Hero = {
  id: 'Riev',
  heroId: 'PID_アーヴ',
  skills: { weapon: 'SID_アルジローレ' },
}
// the stats read in the game: 6 merges and 10 Dragonflowers, among others
const GROA: Hero = {
  id: 'Gróa',
  heroId: 'PID_グロア味方',
  stats: { hp: 45, atk: 55, spd: 58, def: 36, res: 25 },
  skills: { weapon: 'SID_ライト', passiveb: 'SID_光の女神の娘' },
}
const FELIX: Hero = {
  id: 'Felix',
  heroId: 'PID_総選挙フェリクス',
  stats: { hp: 46, atk: 60, spd: 52, def: 35, res: 29 },
  skills: { weapon: 'SID_鉄の剣', passiveb: 'SID_一匹狼' },
}
const BOYD: Hero = {
  id: 'Boyd',
  heroId: 'PID_幼少ボーレ',
  skills: { weapon: 'SID_戦神の大斧' },
}
const QUIETING: Hero = {
  id: 'Quieting',
  heroId: 'PID_エイクスルニル味方',
  build: { merges: 1, boon: 'def', bane: 'spd' },
  skills: { weapon: 'SID_体の葬り手の角' },
}
const BLESSED: Hero = {
  id: 'Blessed',
  heroId: 'PID_冬祭エイクスルニル',
  skills: { weapon: 'SID_冬鍛える体の角' },
}
// her other skills do nothing here
const CELICA: Hero = {
  id: 'Celica',
  heroId: 'PID_双界セリカ',
  skills: {},
}

/** The structures are walls here: nobody goes near them. */
const TERRAIN: Record<string, Terrain> = {
  '.': 'plain',
  T: 'trench',
  F: 'forest',
  W: 'wall',
}
const map = (): BattleMap => ({
  width: 6,
  height: 8,
  terrain: [
    '......',
    '......',
    '...TT.',
    '..WW..',
    '.TFW..',
    '......',
    '......',
    'WWWW.W',
  ].map((row) => [...row].map((c) => TERRAIN[c]!)),
})

const at = (hero: Hero, x: number, y: number): UnitSetup => ({
  ...hero,
  position: { x, y },
})
const keys = (spaces: Position[]) =>
  spaces.map(({ x, y }) => `${x},${y}`).sort()

describe.skipIf(!available)('TESTED IN GAME: the end of actions', () => {
  it('keeps infantry out of the forest with 1 space of Canto', () => {
    const { state } = engine.createBattle({
      map: map(),
      player: [
        at(GATEKEEPER, 1, 5),
        at(BOUCHERON, 2, 6),
        at(BYLETH, 3, 6),
        at(PEONY, 4, 6),
      ],
      enemy: [at(FAYE, 0, 1), at(DAGR, 5, 1)],
    })
    const after = engine.apply(state, {
      type: 'assist',
      unit: 'Byleth',
      target: 'Gatekeeper',
      to: { x: 2, y: 5 },
    }).state
    expect(after.units[0]!.position).toEqual({ x: 3, y: 5 })
    // the forest is at 2,4
    expect(keys(after.canto!.to)).toEqual(['1,5', '2,5'])
  })

  it('triggers "after unit acts" before the action of Share Spoils+', () => {
    const { state } = engine.createBattle({
      map: map(),
      player: [
        at(GATEKEEPER, 0, 6),
        at(BOUCHERON, 0, 4),
        at(BYLETH, 3, 6),
        at(PEONY, 4, 6),
      ],
      enemy: [at(FAYE, 0, 1), at(DAGR, 5, 1)],
    })
    const [faye, dagr] = state.units.slice(4)
    expect(faye!.negativeStatuses).toHaveLength(3)
    expect(faye!.penalties).toMatchObject({ spd: 7, def: 7 })
    expect(dagr!.negativeStatuses).toEqual([])
    const attack = {
      type: 'attack',
      unit: 'Boucheron',
      target: 'Faye',
      to: { x: 0, y: 2 },
    } as const
    expect(engine.preview(state, attack).attacker).toMatchObject({
      damage: 79,
      strikes: 2,
    })
    const after = engine.apply(state, attack).state
    expect(after.units[1]!.acted).toBe(false)
    expect(after.units[5]!.penalties).toMatchObject({ spd: 7, def: 7 })
    expect(after.units[5]!.negativeStatuses).toHaveLength(2)
  })

  it('ends Canto Control with the action in which Canto triggers', () => {
    const { state } = engine.createBattle({
      map: map(),
      player: [
        at(GATEKEEPER, 0, 6),
        at(BOUCHERON, 0, 2),
        at(BYLETH, 4, 5),
        at(PEONY, 5, 5),
      ],
      enemy: [at(DAGR, 5, 1)],
    })
    const { state: after, events } = engine.apply(state, {
      type: 'assist',
      unit: 'Byleth',
      target: 'Peony',
      to: { x: 5, y: 4 },
    })
    expect(after.canto).toBeNull()
    expect(events).toContainEqual(
      expect.objectContaining({ unit: 'Byleth', status: 'Canto Control' }),
    )
    expect(after.units[2]).toMatchObject({ acted: true, negativeStatuses: [] })
  })

  it('gives the other action of Magic Shield+ on the turns 2 and 4', () => {
    let { state } = engine.createBattle({
      map: map(),
      player: [at(DWYER, 1, 6), at(LENA, 2, 6)],
      enemy: [at(DORCAS, 0, 1), at(FAYE, 5, 1)],
    })
    const turns: number[] = []
    while (state.turn <= 5) {
      const { turn } = state
      state = engine.apply(state, {
        type: 'assist',
        unit: 'Lena',
        target: 'Dwyer',
      }).state
      if (!state.units[1]!.acted) turns.push(turn)
      state = engine.apply(state, { type: 'end_phase' }).state
      state = engine.apply(state, { type: 'end_phase' }).state
    }
    expect(turns).toEqual([2, 4])
  })

  it('moves after a victory, and heals two allies equally damaged', () => {
    let { state } = engine.createBattle({
      map: map(),
      player: [
        at(EST, 0, 4),
        at(FIORA, 5, 4),
        at(CLAIR, 4, 3),
        at(DWYER, 1, 6),
        at(LENA, 2, 6),
      ],
      enemy: [at(DORCAS, 0, 1), at(FAYE, 5, 1)],
    })
    const hp = () => state.units.map((u) => u.hp)
    const fight = (unit: string, target: string, x: number, y: number) => {
      const action = { type: 'attack', unit, target, to: { x, y } } as const
      const { attacker } = engine.preview(state, action)
      state = engine.apply(state, action).state
      return [attacker.damage, attacker.strikes]
    }
    expect(hp()).toEqual([35, 39, 40, 40, 48, 45, 42])
    expect(fight('Est', 'Dorcas', 0, 3)).toEqual([12, 2])
    expect(fight('Fiora', 'Faye', 5, 2)).toEqual([15, 2])
    expect(fight('Clair', 'Faye', 4, 1)).toEqual([17, 2])
    expect(hp()).toEqual([29, 33, 40, 40, 48, 21, 0])
    // Hit and Run
    expect(state.units[2]!.position).toEqual({ x: 3, y: 1 })
    state = engine.apply(state, { type: 'end_phase' }).state
    state = engine.apply(state, { type: 'end_phase' }).state
    expect(hp()).toEqual([35, 39, 40, 40, 48, 21, 0])
  })

  it('lowers the Res of two foes with the same highest Res', () => {
    const { state } = engine.createBattle({
      map: map(),
      player: [at(CATRIA, 1, 6)],
      enemy: [at(DORCAS, 0, 1), at(DAGR, 1, 1), at(FAYE, 5, 1)],
    })
    const res = state.units
      .slice(1)
      .map(({ stats, penalties }) => [stats.res, penalties.res])
    expect(res).toEqual([
      [24, 0],
      [31, 7],
      [31, 7],
    ])
  })

  it('brings the Style of Distant Breath back on the turn 3', () => {
    let { state } = engine.createBattle({
      map: map(),
      player: [at(RHEA, 0, 6)],
      enemy: [at(DORCAS, 0, 1), at(FAYE, 5, 1)],
    })
    state = engine.apply(state, {
      type: 'attack',
      unit: 'Rhea',
      target: 'Dorcas',
      style: true,
    }).state
    const ready = []
    while (state.turn < 3) {
      state = engine.apply(state, { type: 'end_phase' }).state
      state = engine.apply(state, { type: 'end_phase' }).state
      ready.push([state.turn, engine.reach(state, 'Rhea').style!.ready])
    }
    expect(ready).toEqual([
      [2, false],
      [3, true],
    ])
  })

  it('does not let Charge go through a foe, even with Pass', () => {
    let { state } = engine.createBattle({
      map: map(),
      player: [at(TAKUMI, 5, 3), at(PLUMERIA, 4, 3)],
      enemy: [at(DORCAS, 0, 1), at(DAGR, 1, 1), at(FAYE, 5, 1)],
    })
    state = engine.apply(state, {
      type: 'move',
      unit: 'Takumi',
      to: { x: 5, y: 3 },
    }).state
    state = engine.apply(state, {
      type: 'assist',
      unit: 'Plumeria',
      target: 'Takumi',
    }).state
    const { moves } = engine.reach(state, 'Takumi')
    // 5,6 is the one of Charge; 5,0 is behind Faye
    expect(keys(moves.map(({ to }) => to))).toEqual([
      '4,2',
      '4,4',
      '5,2',
      '5,3',
      '5,4',
      '5,5',
      '5,6',
    ])
  })

  it('gives the penalties of Snag to a foe close to only one of the two units', () => {
    const { state } = engine.createBattle({
      map: map(),
      player: [at(KYLE, 3, 5), at(PEONY, 4, 5)],
      enemy: [at(FAYE, 5, 1)],
    })
    const after = engine.apply(state, {
      type: 'assist',
      unit: 'Peony',
      target: 'Kyle',
      to: { x: 4, y: 5 },
    }).state
    // 4 spaces from Kyle, 5 from Peony
    expect(after.units.map((u) => u.position)).toEqual([
      { x: 5, y: 5 },
      { x: 4, y: 5 },
      { x: 5, y: 1 },
    ])
    expect(after.units[2]!.penalties).toMatchObject({ atk: 6, def: 6 })
  })
})

describe.skipIf(!available)('TESTED IN GAME: who is concerned', () => {
  const penalties = (units: UnitState[]) =>
    Object.fromEntries(
      units.map(({ id, penalties: { atk, spd, def, res } }) => [
        id,
        [atk, spd, def, res],
      ]),
    )

  it("lowers the two equal second highest stats with Master's Tactics, then gives Snag to the foes nearest to each unit", () => {
    let { state } = engine.createBattle({
      map: map(),
      player: [
        at(ROBIN, 1, 6),
        // 38 Atk - 15 = 23 Res
        at({ ...CATRIA, skills: { weapon: 'SID_エルサンダー' } }, 2, 6),
        at(KYLE, 4, 6),
        at(LUCINA, 5, 6),
      ],
      enemy: [at(FAYE, 5, 1), at(DAGR, 3, 1)],
    })
    expect(Object.values(state.units[1]!.stats)).toEqual([40, 38, 35, 14, 23])
    expect(penalties(state.units)).toEqual({
      Robin: [4, 4, 4, 4],
      Catria: [6, 6, 0, 6],
      Kyle: [0, 0, 0, 0],
      Lucina: [0, 0, 0, 0],
      Faye: [3, 3, 3, 3],
      Dagr: [3, 3, 3, 3],
    })
    state = engine.apply(state, {
      type: 'move',
      unit: 'Kyle',
      to: { x: 4, y: 4 },
    }).state
    state = engine.apply(state, {
      type: 'assist',
      unit: 'Lucina',
      target: 'Kyle',
      to: { x: 5, y: 4 },
    }).state
    // Faye is 3 spaces from Kyle and 4 from Lucina, Dagr 4 from Lucina
    expect(penalties(state.units.slice(4))).toEqual({
      Faye: [6, 3, 6, 3],
      Dagr: [6, 3, 6, 3],
    })
  })

  it('counts an ally from two games, one of them the game of the unit, as from a different title', () => {
    const { state } = engine.createBattle({
      map: map(),
      player: [at(ASKR, 1, 6), at(SPRING_PLUMERIA, 2, 6), at(EST, 5, 6)],
      enemy: [at(FAYE, 5, 1), at(DAGR, 3, 1)],
    })
    const both = ['Resonance: Blades', 'Resonance: Shields']
    expect(
      state.units.slice(0, 3).map((u) => [...u.positiveStatuses].sort()),
    ).toEqual([both, both, []])
  })

  it("inflicts the penalties of Huginn's Egg on the two foes with the lowest Res", () => {
    const { state } = engine.createBattle({
      map: map(),
      player: [at({ ...CATRIA, skills: { weapon: 'SID_フギンの魔卵' } }, 5, 6)],
      enemy: [at(FAYE, 5, 1), at(DAGR, 3, 1)],
    })
    expect(state.units.slice(1).map((u) => u.stats.res)).toEqual([31, 31])
    expect(penalties(state.units.slice(1))).toEqual({
      Faye: [5, 0, 5, 0],
      Dagr: [5, 0, 5, 0],
    })
  })

  it('gives the Duo Skill of Peony to the ally who has acted, not to the one with more HP who has not', () => {
    let { state } = engine.createBattle({
      map: map(),
      player: [
        at(DUO_PEONY, 5, 4),
        at({ ...CATRIA, skills: { weapon: 'SID_フギンの魔卵' } }, 5, 3),
        at({ ...EST, skills: {} }, 5, 6),
      ],
      enemy: [at(FAYE, 5, 1), at(DAGR, 3, 1)],
    })
    state = engine.apply(state, {
      type: 'move',
      unit: 'Est',
      to: { x: 5, y: 5 },
    }).state
    state = engine.apply(state, {
      type: 'move',
      unit: 'Peony',
      to: { x: 5, y: 4 },
    }).state
    state = engine.apply(state, { type: 'duo', unit: 'Peony' }).state
    const [peony, catria, est] = state.units
    expect([peony!.hp, catria!.hp, est!.hp]).toEqual([34, 40, 35])
    expect([catria!.bonuses.atk, est!.bonuses.atk]).toEqual([0, 3])
    expect([peony!.acted, est!.acted]).toEqual([true, false])
  })

  it('compares the current HP of the allies who have acted for the Duo Skill of Peony', () => {
    let { state } = engine.createBattle({
      map: map(),
      player: [
        at(DUO_PEONY, 4, 5),
        at({ ...EST, skills: {} }, 4, 6),
        at({ ...CATRIA, skills: { weapon: 'SID_フギンの魔卵' } }, 5, 6),
      ],
      enemy: [
        at({ ...FAYE, skills: { weapon: 'SID_鋼の弓' } }, 5, 1),
        at({ ...DAGR, skills: {} }, 3, 1),
      ],
    })
    state = engine.apply(state, {
      type: 'attack',
      unit: 'Catria',
      target: 'Faye',
      to: { x: 5, y: 3 },
    }).state
    state = engine.apply(state, {
      type: 'move',
      unit: 'Est',
      to: { x: 5, y: 5 },
    }).state
    state = engine.apply(state, {
      type: 'move',
      unit: 'Peony',
      to: { x: 5, y: 4 },
    }).state
    state = engine.apply(state, { type: 'duo', unit: 'Peony' }).state
    const [, est, catria, faye] = state.units
    // Catria has more max HP, Est more HP
    expect([est!.hp, catria!.hp, faye!.hp]).toEqual([35, 26, 12])
    expect(Object.values(est!.bonuses)).toEqual([3, 3, 3, 3])
    expect(Object.values(catria!.bonuses)).toEqual([0, 0, 0, 0])
  })

  it('copies the stat penalties with Paranoia, does not count an ally granted another action as having acted, and burns the other diagonal with Flared Sparrow', () => {
    let { state } = engine.createBattle({
      map: map(),
      player: [
        at(DUO_PEONY, 1, 6),
        at({ ...EST, skills: {} }, 2, 6),
        at(BERNADETTA, 3, 6),
        at(GULLVEIG, 4, 6),
        at(LEDA, 5, 6),
      ],
      enemy: [
        at(FAYE, 5, 1),
        at({ ...DAGR, skills: { sacredseal: 'SSID_攻撃の封印3' } }, 3, 1),
      ],
    })
    const move = (unit: string, x: number, y: number) => {
      state = engine.apply(state, { type: 'move', unit, to: { x, y } }).state
    }
    move('Gullveig', 4, 4)
    move('Leda', 5, 5)
    state = engine.apply(state, { type: 'end_phase' }).state
    state = engine.apply(state, { type: 'end_phase' }).state
    expect(penalties(state.units)).toEqual({
      Peony: [0, 0, 0, 0],
      Est: [0, 0, 0, 0],
      Bernadetta: [0, 0, 0, 0],
      Gullveig: [0, 0, 0, 0],
      Leda: [0, 0, 0, 0],
      Faye: [7, 0, 0, 0],
      Dagr: [7, 0, 0, 0],
    })

    move('Est', 2, 6)
    move('Peony', 1, 6)
    state = engine.apply(state, { type: 'duo', unit: 'Peony' }).state
    // Blade Session 3 with one ally who has acted: Peony. 9 more damage with Est.
    const forecast = engine.preview(state, {
      type: 'attack',
      unit: 'Leda',
      target: 'Faye',
      to: { x: 5, y: 3 },
    })
    expect(forecast.sequence.map(({ by, damage }) => [by, damage])).toEqual([
      ['Leda', 31],
      ['Leda', 31],
    ])

    state = engine.apply(state, {
      type: 'attack',
      unit: 'Gullveig',
      target: 'Faye',
      to: { x: 4, y: 2 },
    }).state
    expect(state.veins.map((v) => v.at)).toEqual([
      { x: 4, y: 0 },
      { x: 5, y: 1 },
    ])
  })

  it('burns two lines of spaces, straight or diagonal, and keeps the warps of Salvage under Canto Control', () => {
    let { state } = engine.createBattle({
      map: map(),
      player: [at(ROY, 1, 6), at(SAKURA, 2, 6), at(SNOW_EDELGARD, 5, 6)],
      enemy: [at(FAYE, 2, 1), at(DAGR, 4, 1)],
    })
    const move = (unit: string, x: number, y: number) => {
      state = engine.apply(state, { type: 'move', unit, to: { x, y } }).state
    }
    const spaces = (list: Position[]) =>
      list.map(({ x, y }) => `${x},${y}`).sort()
    move('Roy', 1, 4)
    move('Sakura', 2, 4)
    move('Edelgard', 5, 4)
    state = engine.apply(state, { type: 'end_phase' }).state
    state = engine.apply(state, { type: 'end_phase' }).state

    state = engine.apply(state, {
      type: 'attack',
      unit: 'Roy',
      target: 'Faye',
      to: { x: 1, y: 2 },
      style: true,
    }).state
    expect(spaces(state.veins.map((v) => v.at))).toEqual(
      // the line of Faye, then the one behind
      ['1,0', '2,1', '3,2', '4,3', '3,0', '4,1', '5,2'].sort(),
    )
    expect(state.units[0]!.negativeStatuses).toContain('Canto Control')
    expect(
      spaces(engine.reach(state, 'Roy').moves.map(({ to }) => to)),
    ).toEqual(
      [
        // 2 spaces with Salvage
        ...['1,2', '1,0', '0,1', '1,1', '2,1', '0,2', '2,2', '3,2'],
        ...['0,3', '1,3', '1,4'],
        // within 2 spaces of Sakura
        ...['0,4', '4,4', '1,5', '2,5', '3,5', '2,6'],
      ].sort(),
    )

    move('Roy', 1, 2)
    state = engine.apply(state, {
      type: 'attack',
      unit: 'Edelgard',
      target: 'Dagr',
      to: { x: 5, y: 1 },
    }).state
    expect(spaces(state.veins.map((v) => v.at))).toEqual(
      [
        ...['4,0', '4,1', '4,2', '4,3', '3,0', '3,1', '3,2'],
        // left from Roy
        ...['1,0', '2,1', '5,2'],
      ].sort(),
    )
  })

  it('does not count a defeated foe "on the enemy team", and counts both games of an ally', () => {
    let { state } = engine.createBattle({
      map: map(),
      player: [at(ALEAR, 0, 6), at(DUO_EDELGARD, 1, 6), at(GULLVEIG, 5, 6)],
      enemy: [
        at({ ...DAGR, skills: {} }, 1, 1),
        at(FAYE, 5, 0),
        at({ ...EST, skills: {} }, 3, 0),
      ],
    })
    const move = (unit: string, x: number, y: number) => {
      state = engine.apply(state, { type: 'move', unit, to: { x, y } }).state
    }
    const nextTurn = () => {
      state = engine.apply(state, { type: 'end_phase' }).state
      state = engine.apply(state, { type: 'end_phase' }).state
    }
    const damage = (unit: string) =>
      engine
        .preview(state, {
          type: 'attack',
          unit,
          target: 'Dagr',
          to: { x: 1, y: 2 },
        })
        .sequence.map((strike) => strike.damage)
    move('Edelgard', 1, 3)
    move('Alear', 0, 4)
    move('Gullveig', 5, 4)
    nextTurn()

    // Regal Sunshade: one foe in the area, which is enough with 2 foes on the team
    expect(damage('Edelgard')).toEqual([29])
    state = engine.apply(state, {
      type: 'attack',
      unit: 'Gullveig',
      target: 'Faye',
      to: { x: 5, y: 2 },
    }).state
    expect(damage('Edelgard')).toEqual([29, 29])

    move('Alear', 0, 3)
    nextTurn()
    // Dragon's Fist near Edelgard: -10, it would be -7 with one game
    expect(damage('Alear')).toEqual([27, 27])
  })

  it('reads the Res of Foxkit Fang at the start of combat, ignores a bonus under Panic, and hurts both nearest allies', () => {
    let { state } = engine.createBattle({
      map: map(),
      player: [
        at(LIMSTELLA, 1, 2),
        at(SELKIE, 5, 3),
        at(KANA, 4, 4),
        at(MARIA, 4, 3),
        at(
          {
            ...PEONY,
            build: { merges: 10, dragonflowers: 35, boon: 'spd', bane: 'hp' },
            skills: { passivec: 'SID_魔防の紋章3' },
          },
          5,
          2,
        ),
      ],
      enemy: [
        at({ ...EST, skills: { passivec: 'SID_攻撃の鼓舞2' } }, 3, 1),
        at({ ...DAGR, skills: {} }, 4, 1),
      ],
    })
    state = engine.apply(state, { type: 'end_phase' }).state
    state = engine.apply(state, { type: 'end_phase' }).state
    const attack = (unit: string, target: string, x: number, y: number) =>
      ({ type: 'attack', unit, target, to: { x, y } }) as const
    const forecast = (...args: Parameters<typeof attack>) => {
      const { sequence, defender } = engine.preview(state, attack(...args))
      return [sequence.map(({ damage }) => damage), defender.hpAfter]
    }
    expect(state.units[6]!.bonuses.atk).toBe(3)

    // Res 35 against 31: +2. With the Spur Res 3 of Peony: +4, and 19 damage
    expect(forecast('Selkie', 'Dagr', 5, 1)).toEqual([[16], 26])

    expect(forecast('Kana', 'Dagr', 4, 2)).toEqual([[8], 34])
    state = engine.apply(state, attack('Maria', 'Dagr', 4, 3)).state
    expect(state.units[6]).toMatchObject({ hp: 39 })
    expect(state.units[6]!.negativeStatuses).toContain('Panic')
    expect(forecast('Kana', 'Dagr', 4, 2)).toEqual([[11], 28])

    // Maria and Peony are both 3 spaces away
    expect(forecast('Limstella', 'Est', 2, 2)).toEqual([[49], 0])
    state = engine.apply(state, attack('Limstella', 'Est', 2, 2)).state
    expect(state.units.slice(0, 5).map(({ id, hp }) => [id, hp])).toEqual([
      ['Limstella', 41],
      ['Selkie', 35],
      ['Kana', 42],
      ['Maria', 21],
      ['Peony', 34],
    ])
  })

  it('turns the area of Override when the foe is diagonal', () => {
    let { state } = engine.createBattle({
      map: map(),
      player: [at({ ...SIGURD, cooldown: 0 }, 1, 3), at(LYN, 1, 4)],
      enemy: [
        at(FAYE, 0, 0),
        at(MAREETA, 0, 1),
        at(RAPHAEL, 3, 0),
        at({ ...DAGR, skills: {} }, 4, 0),
      ],
    })
    const attack = (target: string, x: number, y: number) =>
      ({
        type: 'attack',
        unit: 'Sigurd',
        target,
        to: { x, y },
        style: true,
      }) as const

    // 3 spaces: the extra one which Emblem Sigurd gives needs to be engaged
    const moves = keys(engine.reach(state, 'Sigurd').moves.map(({ to }) => to))
    expect(moves).toContain('1,0')
    expect(moves).not.toContain('2,0')

    // up and to the left: Faye is right behind Mareeta
    const mareeta = engine.preview(state, attack('Mareeta', 1, 2))
    expect(mareeta.attacker.aoeDamage).toBe(35)
    expect(mareeta.sequence.map(({ damage }) => damage)).toEqual([35])
    expect(mareeta.defender.hpAfter).toBe(0)
    expect(mareeta.splash.map(({ unit }) => unit)).toEqual(['Faye'])

    // up and to the right: Dagr is next to Raphael
    const raphael = attack('Raphael', 2, 1)
    expect(engine.preview(state, raphael).attacker.aoeDamage).toBe(0)
    state = engine.apply(state, raphael).state
    expect(state.units.map(({ id, hp }) => [id, hp])).toEqual([
      ['Sigurd', 52],
      ['Lyn', 24],
      ['Faye', 42],
      ['Mareeta', 47],
      ['Raphael', 66],
      ['Dagr', 14],
    ])
    // another action: two foes were hit, even though one of them took 0 damage
    expect(state.units[0]).toMatchObject({ acted: false, cooldown: 2 })
  })
  it('reduces an area Special on the other foes, and counts a status "effective against dragons"', () => {
    let { state } = engine.createBattle({
      map: map(),
      player: [
        at(OPHELIA, 0, 6),
        at(NAGA, 1, 6),
        at({ ...LIMSTELLA, skills: {} }, 3, 6),
        at(CELICA, 4, 6),
      ],
      enemy: [at(RAPHAEL, 1, 1), at(MAREETA, 2, 0)],
    })
    // 4, 1 less with Missiletainn, 3 less with three units with a tome
    expect(state.units[0]!.cooldown).toBe(0)
    const move = (unit: string, x: number, y: number) => {
      state = engine.apply(state, { type: 'move', unit, to: { x, y } }).state
    }
    move('Ophelia', 0, 4)
    move('Naga', 1, 4)
    move('Celica', 4, 4)
    state = engine.apply(state, { type: 'end_phase' }).state
    state = engine.apply(state, { type: 'end_phase' }).state

    const area = {
      type: 'attack',
      unit: 'Ophelia',
      target: 'Raphael',
      to: { x: 1, y: 3 },
    } as const
    const { attacker, sequence } = engine.preview(state, area)
    expect(attacker.aoeDamage).toBe(23)
    expect(sequence.map(({ damage }) => damage)).toEqual([13])
    state = engine.apply(state, area).state
    expect(state.units[0]!.cooldown).toBe(2)
    expect(state.units[4]!.hp).toBe(30)
    // 31 - 16% with Close Call 3, although Mareeta is not the target
    expect(state.units[5]!.hp).toBe(20)

    // Ophelia only has the status of Divine Fang: +3 to each stat
    const naga = engine.preview(state, {
      type: 'attack',
      unit: 'Naga',
      target: 'Raphael',
      to: { x: 1, y: 2 },
    })
    expect(naga.attacker).toMatchObject({
      damage: 13,
      strikes: 1,
      visibleStats: { atk: 51, spd: 38, def: 35, res: 28 },
      combatStats: { atk: 54, spd: 41, def: 38, res: 31 },
    })
    expect(naga.defender.hpAfter).toBe(17)
  })

  it('adds up two skills which deal the damage reduced, and speeds up an area Special with Rally Spectrum', () => {
    let { state } = engine.createBattle({
      map: map(),
      player: [
        at(EMBLEM_ROY, 0, 6),
        at(HANS, 1, 6),
        at(
          { ...OPHELIA, skills: { weapon: 'SID_ライト', special: 'SID_砕光' } },
          4,
          6,
        ),
        at(EXALT_ROBIN, 5, 6),
      ],
      enemy: [
        at(
          {
            ...RAPHAEL,
            stats: { ...RAPHAEL.stats!, atk: 66 },
            skills: { weapon: 'SID_鉄の斧' },
          },
          1,
          1,
        ),
        at({ ...DAGR, skills: {} }, 4, 1),
      ],
    })
    const move = (unit: string, x: number, y: number) => {
      state = engine.apply(state, { type: 'move', unit, to: { x, y } }).state
    }
    move('Hans', 1, 4)
    move('Roy', 0, 5)
    move('Ophelia', 4, 4)
    move('Robin', 5, 5)
    state = engine.apply(state, { type: 'end_phase' }).state
    state = engine.apply(state, { type: 'end_phase' }).state

    // the Atk-9 "on foes" of Robin is for their own combats: 31 - 19 = 12, then 10 + 19 + 19
    const hans = engine.preview(state, {
      type: 'attack',
      unit: 'Hans',
      target: 'Raphael',
      to: { x: 1, y: 2 },
    })
    expect(hans.sequence.map(({ damage }) => damage)).toEqual([10, 12, 48])
    expect(hans.attacker.hpAfter).toBe(34)
    expect(hans.defender.hpAfter).toBe(8)

    // the count of Rising Light goes from 4 to 2, then to 1 with the attack
    state = engine.apply(state, {
      type: 'attack',
      unit: 'Ophelia',
      target: 'Dagr',
      to: { x: 4, y: 3 },
    }).state
    const ophelia = state.units.find(({ id }) => id === 'Ophelia')!
    expect(ophelia.cooldown).toBe(1)
    expect(state.units.find(({ id }) => id === 'Dagr')!.hp).toBe(15)
  })

  it('ignores the own bonus of a unit under Panic, and finds the closest foe among those in line', () => {
    let { state } = engine.createBattle({
      map: map(),
      player: [
        at(SEIDR, 0, 6),
        at({ ...CELICA, skills: { passivec: 'SID_攻撃の鼓舞3' } }, 4, 6),
        at(GUNNTHRA, 5, 6),
      ],
      enemy: [at(ZELGIUS, 5, 1), at({ ...FAYE, skills: {} }, 1, 0)],
    })
    const move = (unit: string, x: number, y: number) => {
      state = engine.apply(state, { type: 'move', unit, to: { x, y } }).state
    }
    move('Gunnthrá', 5, 4)
    move('Celica', 5, 5)
    move('Seiðr', 0, 4)
    state = engine.apply(state, { type: 'end_phase' }).state
    state = engine.apply(state, { type: 'end_phase' }).state

    move('Seiðr', 0, 1)
    const gunnthra = engine.preview(state, {
      type: 'attack',
      unit: 'Gunnthrá',
      target: 'Zelgius',
      to: { x: 5, y: 3 },
    })
    // Atk 42, 4 less with Hone Atk 3 under Panic
    expect(gunnthra.attacker.visibleStats.atk).toBe(38)
    expect(gunnthra.attacker.combatStats.atk).toBe(38)
    expect(gunnthra.defender.hpAfter).toBe(47)

    // Faye is nearer to Seiðr, but not in line
    state = engine.apply(state, { type: 'end_phase' }).state
    const negative = (id: string) =>
      state.units.find((unit) => unit.id === id)!.negativeStatuses
    expect(negative('Zelgius')).toEqual(
      expect.arrayContaining(["Time's Grip", 'Gravity']),
    )
    expect(negative('Faye')).toEqual([])
  })

  it('lowers both foes with the lowest Spd, steals the bonuses of a defeated foe, and keeps Rally Spectrum after an area Special', () => {
    let { state } = engine.createBattle({
      map: map(),
      player: [
        at(NERGAL, 0, 6),
        at(OPHELIA, 1, 6),
        at(EXALT_ROBIN, 2, 6),
        at(RIEV, 4, 6),
      ],
      enemy: [
        at({ ...MARIA, skills: { passivec: 'SID_魔防の鼓舞3' } }, 0, 0),
        at(CELICA, 0, 1),
        at({ ...DAGR, skills: {} }, 2, 1),
        at({ ...ZELGIUS, skills: {} }, 5, 1),
      ],
    })
    const unit = (id: string) => state.units.find((u) => u.id === id)!
    const five = { atk: 5, spd: 5, def: 5, res: 5 }
    const none = { atk: 0, spd: 0, def: 0, res: 0 }

    // Spd 37 both; Celica is next to Maria
    expect(unit('Maria').stats.spd).toBe(37)
    expect(unit('Zelgius').stats.spd).toBe(37)
    for (const id of ['Maria', 'Celica', 'Zelgius']) {
      expect(unit(id).penalties).toEqual(five)
      expect(unit(id).negativeStatuses).toEqual(['Stall'])
    }
    expect(unit('Dagr').penalties).toEqual(none)

    const move = (id: string, x: number, y: number) => {
      state = engine.apply(state, {
        type: 'move',
        unit: id,
        to: { x, y },
      }).state
    }
    move('Nergal', 0, 4)
    move('Ophelia', 1, 4)
    move('Robin', 2, 5)
    state = engine.apply(state, { type: 'end_phase' }).state
    state = engine.apply(state, { type: 'end_phase' }).state

    expect(unit('Celica').bonuses).toEqual({ ...none, res: 4 })
    const drain = {
      type: 'attack',
      unit: 'Nergal',
      target: 'Celica',
      to: { x: 0, y: 3 },
    } as const
    expect(
      engine.preview(state, drain).sequence.map(({ damage }) => damage),
    ).toEqual([66])
    state = engine.apply(state, drain).state
    expect(unit('Celica').hp).toBe(0)
    // the Res+4 of Celica, for both units with Essence Drain
    expect(unit('Nergal').bonuses).toEqual({ ...none, atk: 6, res: 4 })
    expect(unit('Ophelia').bonuses).toEqual({ ...none, atk: 6, res: 4 })

    const area = {
      type: 'attack',
      unit: 'Ophelia',
      target: 'Dagr',
      to: { x: 1, y: 2 },
    } as const
    const { attacker, sequence } = engine.preview(state, area)
    expect(attacker.aoeDamage).toBe(29)
    expect(sequence.map(({ damage }) => damage)).toEqual([47])
    state = engine.apply(state, area).state
    // back to 3, then 1 less with Rally Spectrum and 1 less with the attack
    expect(unit('Ophelia').cooldown).toBe(1)
  })

  it('takes the HP of two allies who are equally the lowest as the second-lowest', () => {
    let { state } = engine.createBattle({
      map: map(),
      player: [
        at({ ...EMBLEM_ROY, skills: {} }, 0, 6),
        at({ ...EXALT_ROBIN, skills: {} }, 1, 6),
        at({ ...HANS, skills: {} }, 2, 6),
        at(EIR, 5, 6),
      ],
      enemy: [
        at({ ...FAYE, skills: {} }, 1, 1),
        at({ ...DAGR, skills: {} }, 5, 1),
      ],
    })
    state = engine.apply(state, {
      type: 'move',
      unit: 'Eir',
      to: { x: 5, y: 4 },
    }).state
    state = engine.apply(state, { type: 'end_phase' }).state
    state = engine.apply(state, { type: 'end_phase' }).state
    expect(state.units.slice(0, 3).map(({ hp }) => hp)).toEqual([40, 40, 46])

    const { attacker, defender } = engine.preview(state, {
      type: 'attack',
      unit: 'Eir',
      target: 'Dagr',
      to: { x: 5, y: 3 },
    })
    // 5, and 40% of 40
    expect(attacker.combatStats.atk - attacker.visibleStats.atk).toBe(21)
    expect(attacker.damage).toBe(27)
    expect(defender.hpAfter).toBe(15)
  })

  it('shows the Atk+2 of transformed beasts, and lets a unit act again after breaking a structure with Lone Wolf', () => {
    const pots = map()
    pots.terrain[3]![2] = 'breakable'
    let { state } = engine.createBattle({
      map: pots,
      player: [
        at(BOYD, 0, 6),
        at(GROA, 1, 6),
        at(FELIX, 2, 6),
        at(QUIETING, 4, 6),
        at(BLESSED, 5, 6),
      ],
      enemy: [at(RAPHAEL, 0, 1), at({ ...FAYE, skills: {} }, 1, 0)],
    })
    const unit = (id: string) => state.units.find((u) => u.id === id)!
    const shown = (id: string) =>
      new World(db, state.units, state.turn).visibleStats(unit(id))

    // 6, and 3 more: each of them does not see the 3 of the other
    const nine = { atk: 9, spd: 0, def: 9, res: 0 }
    for (const id of ['Felix', 'Quieting', 'Blessed'])
      expect(unit(id).bonuses).toEqual(nine)
    expect(shown('Felix')).toEqual({ atk: 69, spd: 52, def: 44, res: 29 })
    expect(shown('Quieting')).toEqual({ atk: 73, spd: 16, def: 60, res: 30 })
    expect(shown('Blessed')).toEqual({ atk: 73, spd: 20, def: 60, res: 28 })

    const move = (id: string, x: number, y: number) => {
      state = engine.apply(state, {
        type: 'move',
        unit: id,
        to: { x, y },
      }).state
    }
    const nextTurn = () => {
      state = engine.apply(state, { type: 'end_phase' }).state
      state = engine.apply(state, { type: 'end_phase' }).state
    }
    move('Boyd', 0, 4)
    move('Gróa', 1, 4)
    move('Felix', 2, 5)
    nextTurn()

    // Gróa does not have Coax: 55 - 26 + 10, twice per attack
    const groa = engine.preview(state, {
      type: 'attack',
      unit: 'Gróa',
      target: 'Faye',
      to: { x: 1, y: 2 },
    })
    expect(groa.attacker).toMatchObject({ damage: 39, strikes: 4 })
    expect(groa.sequence.map(({ damage }) => damage)).toEqual([39, 39])

    state = engine.apply(state, {
      type: 'break',
      unit: 'Felix',
      at: { x: 2, y: 3 },
      to: { x: 2, y: 4 },
    }).state
    expect(unit('Felix').acted).toBe(false)
    expect(unit('Felix').negativeStatuses).toEqual(['Isolation'])
    nextTurn()

    // turn 3: the forecast leaves out what only the first attack deals
    const boyd = engine.preview(state, {
      type: 'attack',
      unit: 'Boyd',
      target: 'Raphael',
      to: { x: 0, y: 2 },
    })
    expect(boyd.attacker).toMatchObject({ damage: 12, strikes: 2 })
    expect(boyd.sequence.map(({ damage }) => damage)).toEqual([22, 12])
    expect(boyd.defender.hpAfter).toBe(32)
  })

  it('only counts the structures which the foes can destroy', () => {
    const pots = map()
    pots.terrain[3]![2] = 'plain'
    const hero = (
      id: string,
      heroId: string,
      skills: UnitSetup['skills'],
      stats: UnitSetup['stats'],
    ) => ({ id, heroId, skills, stats })
    let { state } = engine.createBattle({
      map: pots,
      aetherRaids: {
        structures: [
          {
            name: 'Pots',
            side: 'defense',
            kind: 'ornament',
            at: { x: 2, y: 3 },
          },
        ],
      },
      player: [
        at(
          hero(
            'Gatekeeper',
            'PID_総選挙門番',
            { weapon: 'SID_突撃の角笛' },
            { hp: 43, atk: 53, spd: 19, def: 45, res: 38 },
          ),
          0,
          6,
        ),
        at(
          hero(
            'Tiki',
            'PID_響心若年チキ',
            { weapon: 'SID_古の神竜姫のブレス', special: 'SID_蛍火' },
            { hp: 37, atk: 47, spd: 49, def: 53, res: 41 },
          ),
          4,
          6,
        ),
        at(
          hero(
            'Camilla',
            'PID_紋章カミラ',
            { weapon: 'SID_暗き妖艶の斧' },
            { hp: 18, atk: 28, spd: 9, def: 12, res: 6 },
          ),
          5,
          6,
        ),
        at(
          hero(
            'Boyd',
            'PID_幼少ボーレ',
            { passivec: 'SID_歩行の鼓動3' },
            { hp: 50, atk: 43, spd: 36, def: 31, res: 21 },
          ),
          3,
          6,
        ),
      ],
      enemy: [at(FAYE, 0, 1), at(NAGA, 4, 1)],
    })
    const moves = [
      ['Gatekeeper', 0, 4],
      ['Tiki', 4, 4],
      ['Camilla', 5, 4],
      ['Boyd', 2, 5],
    ] as const
    for (const [unit, x, y] of moves)
      state = engine.apply(state, { type: 'move', unit, to: { x, y } }).state
    state = engine.apply(state, { type: 'end_phase' }).state
    state = engine.apply(state, { type: 'end_phase' }).state

    // two allies in the area: the pots of the defenders do not make them 3
    const horn = engine.preview(state, {
      type: 'attack',
      unit: 'Gatekeeper',
      target: 'Faye',
      to: { x: 0, y: 3 },
    })
    expect(horn.defender.combatStats).toMatchObject({ atk: 23, res: 27 })
    expect(horn.attacker.damage).toBe(26)
    expect(horn.defender.hpAfter).toBe(16)

    // 150% of Def, then effective against dragons, then the weapon triangle
    const tiki = engine.preview(state, {
      type: 'attack',
      unit: 'Tiki',
      target: 'Naga',
      to: { x: 4, y: 2 },
    })
    expect(tiki.attacker).toMatchObject({ damage: 91, strikes: 2 })
    expect(tiki.sequence.map(({ damage }) => damage)).toEqual([211])
  })

  it('inflicts Petrify on two equal foes, and keeps the highest damage as combat begins', () => {
    let { state } = engine.createBattle({
      map: map(),
      player: [
        {
          id: 'Veld',
          heroId: 'PID_ベルド',
          skills: { weapon: 'SID_ストーン' },
          stats: { hp: 43, atk: 52, spd: 26, def: 22, res: 39 },
          position: { x: 0, y: 6 },
        },
        {
          id: 'Triandra',
          heroId: 'PID_スカビオサ2',
          skills: { weapon: 'SID_犠牲の花', assist: 'SID_踊る' },
          stats: { hp: 41, atk: 62, spd: 48, def: 28, res: 22 },
          position: { x: 4, y: 6 },
        },
        {
          id: 'Níðhöggr',
          heroId: 'PID_年明ニーズヘッグ',
          skills: { weapon: 'SID_巳年の毒の牙' },
          stats: { hp: 53, atk: 68, spd: 18, def: 51, res: 46 },
          position: { x: 5, y: 6 },
        },
      ],
      enemy: [at(FAYE, 0, 0), at(DAGR, 2, 0), at(RAPHAEL, 5, 1)],
    })
    const unit = (id: string) => state.units.find((u) => u.id === id)!
    for (const id of ['Faye', 'Dagr']) {
      expect(unit(id).penalties).toMatchObject({ atk: 7, spd: 7 })
      expect(unit(id).negativeStatuses).toEqual(['Gravity'])
    }
    expect(unit('Raphael').negativeStatuses).toEqual([])

    const move = (x: number, y: number) => {
      state = engine.apply(state, {
        type: 'move',
        unit: 'Níðhöggr',
        to: { x, y },
      }).state
    }
    const dance = (x: number, y: number) => {
      state = engine.apply(state, {
        type: 'assist',
        unit: 'Triandra',
        target: 'Níðhöggr',
        to: { x, y },
      }).state
    }
    move(5, 5)
    dance(4, 5)
    move(5, 4)
    state = engine.apply(state, { type: 'end_phase' }).state
    state = engine.apply(state, { type: 'end_phase' }).state
    move(5, 3)
    dance(4, 3)

    // 16 as combat begins, without the 5 of Flower of Tribute, then 44
    const fang = engine.preview(state, {
      type: 'attack',
      unit: 'Níðhöggr',
      target: 'Raphael',
      to: { x: 5, y: 2 },
    })
    expect(fang.sequence.map(({ damage }) => damage)).toEqual([44])
    expect(fang.defender.hpAfter).toBe(6)
  })

  it('reads the Spd of Vital Astra in combat', () => {
    let { state } = engine.createBattle({
      map: map(),
      player: [
        {
          id: 'Mareeta',
          heroId: 'PID_開花マリータ',
          skills: { weapon: 'SID_花開く心技の剣', special: 'SID_心流星' },
          stats: { hp: 40, atk: 53, spd: 43, def: 37, res: 25 },
          position: { x: 0, y: 6 },
        },
      ],
      enemy: [
        {
          ...at(RAPHAEL, 0, 1),
          skills: { weapon: 'SID_鋼の斧' },
          stats: { hp: 66, atk: 68, spd: 38, def: 60, res: 31 },
        },
      ],
    })
    state = engine.apply(state, {
      type: 'move',
      unit: 'Mareeta',
      to: { x: 0, y: 4 },
    }).state
    state = engine.apply(state, { type: 'end_phase' }).state
    state = engine.apply(state, { type: 'end_phase' }).state
    const forecast = engine.preview(state, {
      type: 'attack',
      unit: 'Mareeta',
      target: 'Raphael',
      to: { x: 0, y: 2 },
    })
    expect(forecast.attacker).toMatchObject({ damage: 9, strikes: 2 })
    // 13, reduced by 10 × 3%: 5 of Spd at the start of combat, 10 in combat
    expect(forecast.sequence.map(({ damage }) => damage)).toEqual([23, 10, 23])
    expect(forecast.attacker.hpAfter).toBe(30)
    expect(forecast.defender.hpAfter).toBe(20)
  })

  it('keeps the same Divine Vein of two units, and engages without a Special', () => {
    const special = 'SID_真王器'
    const { state } = engine.createBattle({
      map: map(),
      player: [
        {
          id: 'Boyd',
          heroId: 'PID_幼少ボーレ',
          skills: {},
          build: { engage: { hero: 'PID_紋章シグルド', merges: 2 } },
          position: { x: 0, y: 6 },
        },
      ],
      enemy: [
        {
          id: 'Opening',
          heroId: 'PID_救世アルフォンス',
          skills: { special },
          position: { x: 1, y: 1 },
        },
        {
          id: 'Sunlit',
          heroId: 'PID_水着アルフォンス',
          skills: { special },
          position: { x: 4, y: 1 },
        },
      ],
    })
    // the two areas share (2,1) and (3,1)
    const row = (y: number) => [0, 1, 2, 3, 4, 5].map((x) => `${x},${y}`)
    expect(state.veins.every(({ vein }) => vein === 'Stone')).toBe(true)
    expect(keys(state.veins.map((v) => v.at))).toEqual(
      [...row(0), ...row(1), ...row(2), '1,3', '4,3'].sort(),
    )

    expect(state.units.find((u) => u.id === 'Boyd')!.stats).toEqual({
      hp: 51,
      atk: 44,
      spd: 36,
      def: 31,
      res: 21,
    })
    expect(keys(engine.reach(state, 'Boyd').moves.map((m) => m.to))).toEqual(
      [
        '0,3',
        '0,4',
        '1,4',
        '0,5',
        '1,5',
        '2,5',
        '0,6',
        '1,6',
        '2,6',
        '3,6',
      ].sort(),
    )
  })

  it('adds the damage reduced once, and resets the Special last', () => {
    let { state } = engine.createBattle({
      map: map(),
      player: [
        at(NERGAL, 0, 6),
        {
          id: 'Silque',
          heroId: 'PID_シルク',
          skills: { weapon: 'SID_白百合の杖' },
          stats: { hp: 39, atk: 44, spd: 23, def: 39, res: 31 },
          position: { x: 4, y: 6 },
        },
      ],
      enemy: [
        {
          id: 'Fjorm',
          heroId: 'PID_比翼フィヨルム',
          skills: {
            weapon: 'SID_鋼の槍',
            special: 'SID_双氷の聖鏡',
            passiveb: 'SID_盾壁隊形3',
          },
          stats: { hp: 43, atk: 50, spd: 47, def: 35, res: 40 },
          position: { x: 0, y: 1 },
        },
        {
          id: 'Mareeta',
          heroId: 'PID_開花マリータ',
          skills: { weapon: 'SID_花開く心技の剣', special: 'SID_心流星' },
          stats: { hp: 40, atk: 53, spd: 43, def: 37, res: 25 },
          position: { x: 4, y: 0 },
        },
      ],
    })
    const cooldown = (id: string) =>
      state.units.find((u) => u.id === id)!.cooldown
    expect([cooldown('Fjorm'), cooldown('Mareeta')]).toEqual([2, 1])
    const moves = [
      ['Nergal', 0, 4],
      ['Silque', 4, 4],
    ] as const
    for (const [unit, x, y] of moves)
      state = engine.apply(state, { type: 'move', unit, to: { x, y } }).state
    state = engine.apply(state, { type: 'end_phase' }).state
    state = engine.apply(state, { type: 'end_phase' }).state
    expect([cooldown('Fjorm'), cooldown('Mareeta')]).toEqual([0, 0])

    // 63 reduced by 45 with the two triggers, and these 45 are added once
    const mirrors = engine.preview(state, {
      type: 'attack',
      unit: 'Nergal',
      target: 'Fjorm',
      to: { x: 0, y: 3 },
    })
    expect(mirrors.attacker.damage).toBe(63)
    expect(mirrors.sequence.map(({ damage }) => damage)).toEqual([18, 42])

    // the reset of Staff of Lilies, not the count-1 of Ascending Blade
    state = engine.apply(state, {
      type: 'attack',
      unit: 'Silque',
      target: 'Mareeta',
      to: { x: 4, y: 2 },
    }).state
    expect(state.units.find((u) => u.id === 'Mareeta')!.hp).toBe(27)
    expect(cooldown('Mareeta')).toBe(1)
  })

  it('has no other action from its weapon nor its Special with Emblem Edelgard', () => {
    let { state } = engine.createBattle({
      map: map(),
      player: [
        {
          id: 'Gullveig',
          heroId: 'PID_グルヴェイグ味方',
          skills: { weapon: 'SID_終端グルヴェイグ', special: 'SID_時は光' },
          stats: { hp: 39, atk: 60, spd: 50, def: 27, res: 18 },
          build: { engage: { hero: 'PID_紋章エーデル', merges: 1 } },
          position: { x: 0, y: 6 },
        },
      ],
      // played without Faye, then with this third foe: the battle does not end on turn 3
      enemy: [at(RAPHAEL, 0, 1), at(DAGR, 2, 1), at(FAYE, 5, 0)],
    })
    const nextTurn = () => {
      state = engine.apply(state, { type: 'end_phase' }).state
      state = engine.apply(state, { type: 'end_phase' }).state
    }
    state = engine.apply(state, {
      type: 'move',
      unit: 'Gullveig',
      to: { x: 0, y: 4 },
    }).state
    nextTurn()
    state = engine.apply(state, {
      type: 'attack',
      unit: 'Gullveig',
      target: 'Raphael',
      to: { x: 0, y: 3 },
    }).state
    const gullveig = () => state.units.find((u) => u.id === 'Gullveig')!
    expect(gullveig().acted).toBe(true)
    nextTurn()
    expect(gullveig().cooldown).toBe(0)

    const attack = {
      type: 'attack',
      unit: 'Gullveig',
      target: 'Dagr',
      to: { x: 1, y: 2 },
    } as const
    const light = engine.preview(state, attack)
    expect(light.attacker).toMatchObject({ damage: 41, strikes: 2 })
    expect(light.sequence.map(({ damage }) => damage)).toEqual([76])
    state = engine.apply(state, attack).state
    expect(gullveig().acted).toBe(true)
  })

  it('uses Divine Pulse on the next attacks, and lowers only what a Special adds', () => {
    let { state } = engine.createBattle({
      map: map(),
      player: [
        {
          id: 'Byleth',
          heroId: 'PID_闇ベレス',
          skills: { weapon: 'SID_白銀の剣', special: 'SID_天刻の拍動' },
          stats: { hp: 40, atk: 60, spd: 51, def: 32, res: 22 },
          position: { x: 0, y: 6 },
        },
        {
          ...at(BOYD, 2, 6),
          skills: { passivec: 'SID_歩行の鼓動3' },
        },
        {
          id: 'Ogma',
          heroId: 'PID_オグマ',
          skills: { weapon: 'SID_勇者の剣＋', special: 'SID_夕陽' },
          stats: { hp: 48, atk: 43, spd: 32, def: 28, res: 10 },
          build: { engage: { hero: 'PID_紋章マルス', merges: 1 } },
          position: { x: 5, y: 6 },
        },
      ],
      enemy: [
        {
          ...at(RAPHAEL, 0, 1),
          skills: { weapon: 'SID_鋼の斧' },
          stats: { hp: 66, atk: 68, spd: 38, def: 60, res: 31 },
        },
        {
          id: 'Mareeta',
          heroId: 'PID_マリータ',
          skills: { passiveb: 'SID_回避・一撃離脱3' },
          stats: { hp: 41, atk: 38, spd: 39, def: 31, res: 23 },
          position: { x: 5, y: 1 },
        },
      ],
    })
    const moves = [
      ['Byleth', 0, 4],
      ['Ogma', 5, 4],
    ] as const
    for (const [unit, x, y] of moves)
      state = engine.apply(state, { type: 'move', unit, to: { x, y } }).state
    state = engine.apply(state, { type: 'end_phase' }).state
    state = engine.apply(state, { type: 'end_phase' }).state

    // after the Special: 18 reduced by 75%, then 20% of 56 more
    const pulse = engine.preview(state, {
      type: 'attack',
      unit: 'Byleth',
      target: 'Raphael',
      to: { x: 0, y: 2 },
    })
    expect(pulse.sequence.map(({ damage }) => damage)).toEqual([32, 5, 43])

    // Noontime adds no damage: nothing for the -8 of Emblem Marth
    const noontime = engine.preview(state, {
      type: 'attack',
      unit: 'Ogma',
      target: 'Mareeta',
      to: { x: 5, y: 2 },
    })
    expect(noontime.sequence.map(({ damage }) => damage)).toEqual([9, 9])
    expect(noontime.sequence.map(({ special }) => !!special)).toEqual([
      true,
      false,
    ])
  })

  it("counts the Spur of an ally for Guardian's Bow, and -8 before the reductions", () => {
    let { state } = engine.createBattle({
      map: map(),
      player: [
        {
          id: 'Igrene',
          heroId: 'PID_イグレーヌ',
          skills: { weapon: 'SID_守護者の烈弓' },
          stats: { hp: 42, atk: 55, spd: 37, def: 26, res: 21 },
          position: { x: 0, y: 6 },
        },
        {
          id: 'Peony',
          heroId: 'PID_ピアニー2味方',
          skills: { passivec: 'SID_速さの紋章3' },
          stats: { hp: 42, atk: 41, spd: 46, def: 29, res: 30 },
          position: { x: 1, y: 6 },
        },
        {
          id: 'Luke',
          heroId: 'PID_ルーク',
          skills: { weapon: 'SID_勇者の剣＋', special: 'SID_緋炎' },
          stats: { hp: 47, atk: 42, spd: 19, def: 30, res: 20 },
          build: { engage: { hero: 'PID_紋章マルス', merges: 1 } },
          position: { x: 5, y: 6 },
        },
      ],
      enemy: [
        {
          ...at(RAPHAEL, 0, 1),
          skills: { weapon: 'SID_鋼の斧' },
          stats: { hp: 66, atk: 68, spd: 38, def: 60, res: 31 },
        },
        {
          id: 'Mareeta',
          heroId: 'PID_マリータ',
          skills: { passiveb: 'SID_回避・一撃離脱3' },
          stats: { hp: 41, atk: 38, spd: 39, def: 31, res: 23 },
          position: { x: 5, y: 1 },
        },
      ],
    })
    const move = (unit: string, x: number, y: number) => {
      state = engine.apply(state, { type: 'move', unit, to: { x, y } }).state
    }
    const nextTurn = () => {
      state = engine.apply(state, { type: 'end_phase' }).state
      state = engine.apply(state, { type: 'end_phase' }).state
    }
    move('Igrene', 0, 4)
    move('Peony', 1, 4)
    move('Luke', 5, 4)
    nextTurn()

    // 37 Spd against 38: only the Spd+4 of Spur makes the condition true
    move('Peony', 1, 3)
    const bow = engine.preview(state, {
      type: 'attack',
      unit: 'Igrene',
      target: 'Raphael',
      to: { x: 0, y: 3 },
    })
    expect(bow.sequence.map(({ damage }) => damage)).toEqual([11, 11])
    expect(bow.attacker.combatStats).toMatchObject({ atk: 55, spd: 41 })
    expect(bow.defender.combatStats).toMatchObject({
      atk: 63,
      spd: 33,
      def: 55,
    })

    const attack = {
      type: 'attack',
      unit: 'Luke',
      target: 'Mareeta',
      to: { x: 5, y: 2 },
    } as const
    state = engine.apply(state, attack).state
    nextTurn()
    expect(state.units.find((u) => u.id === 'Mareeta')!.hp).toBe(27)
    // 11 + 15 from Bonfire - 8, then reduced by Close Call: 8 the other way round
    const bonfire = engine.preview(state, attack)
    expect(bonfire.sequence.map(({ damage }) => damage)).toEqual([11, 7])
    expect(bonfire.sequence.map(({ special }) => !!special)).toEqual([
      true,
      false,
    ])
    expect(bonfire.defender.hpAfter).toBe(9)
  })

  it('leaves the ice in the area of a Special before combat', () => {
    let { state } = engine.createBattle({
      map: map(),
      player: [
        at(OPHELIA, 4, 6),
        { ...at(NERGAL, 3, 6), skills: {} },
        {
          id: 'Gullveig',
          heroId: 'PID_グルヴェイグ味方',
          skills: {},
          stats: { hp: 38, atk: 46, spd: 50, def: 27, res: 18 },
          position: { x: 1, y: 6 },
        },
      ],
      enemy: [
        {
          id: 'Fjorm',
          heroId: 'PID_救世フィヨルム',
          skills: { special: 'SID_真氷の聖鏡' },
          stats: { hp: 40, atk: 46, spd: 52, def: 34, res: 38 },
          position: { x: 1, y: 1 },
        },
        at(FAYE, 4, 0),
      ],
    })
    const ice = () =>
      state.veins
        .filter(({ vein }) => vein === 'Icicle')
        .map(({ at }) => `${at.x},${at.y}`)
        .sort()
    const seen = ['0,0', '0,2', '1,3', '2,0', '2,2', '3,1']
    expect(ice()).toEqual(seen)
    state = engine.apply(state, {
      type: 'move',
      unit: 'Ophelia',
      to: { x: 4, y: 4 },
    }).state
    state = engine.apply(state, { type: 'end_phase' }).state
    state = engine.apply(state, { type: 'end_phase' }).state
    expect(ice()).toEqual(seen)

    // (3, 1) is in the area of Rising Light
    const attack = {
      type: 'attack',
      unit: 'Ophelia',
      target: 'Faye',
      to: { x: 4, y: 2 },
    } as const
    expect(engine.preview(state, attack).attacker.aoeDamage).toBeGreaterThan(0)
    state = engine.apply(state, attack).state
    expect(state.units.find((u) => u.id === 'Ophelia')!.cooldown).toBe(2)
    expect(ice()).toEqual(seen)
  })

  it('leaves nothing of an attack cancelled by Foresight Snare', () => {
    // for the engine, the bottom of the map is the row 0: this battle is upside down
    const up = (x: number, y: number) => ({ x, y: 7 - y })
    const field = map()
    field.terrain.reverse()
    const hero = (
      id: string,
      heroId: string,
      skills: UnitSetup['skills'],
      [hp, atk, spd, def, res]: [number, number, number, number, number],
      x: number,
      y: number,
    ): UnitSetup => ({
      id,
      heroId,
      skills,
      stats: { hp, atk, spd, def, res },
      position: up(x, y),
    })
    let { state } = engine.createBattle({
      map: field,
      aetherRaids: { structures: [] },
      player: [
        {
          ...hero(
            'Ophelia',
            'PID_オフェリア',
            { weapon: 'SID_魔書ミステルトィン', special: 'SID_砕光' },
            [42, 54, 40, 22, 26],
            4,
            6,
          ),
          build: { engage: { hero: 'PID_紋章シグルド', merges: 2 } },
        },
        hero('Nergal', 'PID_闇ネルガル', {}, [46, 53, 16, 39, 43], 3, 6),
        hero(
          'Est',
          'PID_春祭エスト',
          { weapon: 'SID_サンダー', passivea: 'SID_獅子奮迅3' },
          [35, 45, 38, 23, 29],
          0,
          6,
        ),
        hero(
          'Medeus',
          'PID_神階メディウス',
          { weapon: 'SID_暗黒地竜のブレス' },
          [40, 63, 18, 38, 43],
          1,
          6,
        ),
      ],
      enemy: [
        hero(
          'Heimdallr',
          'PID_年明ヘイムダル',
          { weapon: 'SID_一年の計の扇子' },
          [41, 63, 16, 30, 49],
          4,
          0,
        ),
        { ...FAYE, position: up(4, 1) },
        { ...RAPHAEL, skills: {}, position: up(0, 1) },
      ],
    })
    const find = (id: string) => state.units.find((u) => u.id === id)!
    // Raphael is as low, outside the 3 columns
    expect(find('Faye').positiveStatuses).toEqual(['Foresight Snare'])
    expect(find('Raphael').positiveStatuses).toEqual([])

    for (const [unit, x, y] of [
      ['Est', 0, 4],
      ['Medeus', 0, 5],
    ] as const)
      state = engine.apply(state, { type: 'move', unit, to: up(x, y) }).state
    state = engine.apply(state, { type: 'end_phase' }).state
    state = engine.apply(state, { type: 'end_phase' }).state

    const light = {
      type: 'attack',
      unit: 'Ophelia',
      target: 'Faye',
      to: up(4, 3),
    } as const
    // 23, and 3 spaces × 2 from Emblem Sigurd
    const forecast = engine.preview(state, light)
    expect(forecast.attacker.aoeDamage).toBe(29)
    expect(forecast.sequence.map(({ damage }) => damage)).toEqual([18])
    state = engine.apply(state, light).state
    expect(find('Faye')).toMatchObject({ hp: 42, positiveStatuses: [] })
    expect(find('Ophelia')).toMatchObject({ cooldown: 0, acted: true })
    expect(find('Ophelia').negativeStatuses).toEqual([
      'Isolation',
      'Unit cannot counterattack',
    ])
    expect(state.canto).toBeNull()

    // En Garde stops the damage of her own Fury
    state = engine.apply(state, {
      type: 'attack',
      unit: 'Est',
      target: 'Raphael',
      to: up(0, 3),
    }).state
    expect(find('Raphael').hp).toBe(56)
    expect(find('Est').hp).toBe(35)
  })

  it('keeps the savior in the space of its ally for the effects after combat', () => {
    let { state } = engine.createBattle({
      map: map(),
      player: [
        {
          id: 'Luke',
          heroId: 'PID_ルーク',
          skills: { weapon: 'SID_勇者の剣＋', special: 'SID_緋炎' },
          stats: { hp: 46, atk: 42, spd: 19, def: 30, res: 20 },
          position: { x: 0, y: 6 },
        },
        {
          id: 'Camilla of Revelation',
          heroId: 'PID_紋章カミラ',
          skills: { weapon: 'SID_暗き妖艶の斧' },
          stats: { hp: 18, atk: 28, spd: 9, def: 12, res: 6 },
          position: { x: 1, y: 6 },
        },
        {
          id: 'Camilla',
          heroId: 'PID_伝承カミラ',
          skills: { weapon: 'SID_レクスカリバー', passivec: 'SID_死の吐息3' },
          stats: { hp: 43, atk: 51, spd: 46, def: 22, res: 25 },
          position: { x: 5, y: 6 },
        },
      ],
      enemy: [
        {
          id: 'Corrin',
          heroId: 'PID_総選挙カムイ女',
          skills: { weapon: 'SID_火炎のブレス', passiveb: 'SID_反撃の咆哮3' },
          stats: { hp: 42, atk: 48, spd: 43, def: 37, res: 44 },
          position: { x: 0, y: 1 },
        },
        {
          id: 'Fjorm',
          heroId: 'PID_比翼フィヨルム',
          skills: { passivec: 'SID_刃の護り手・遠間3' },
          stats: { hp: 43, atk: 42, spd: 47, def: 35, res: 40 },
          position: { x: 3, y: 1 },
        },
        at(FAYE, 5, 1),
        { ...at(RAPHAEL, 5, 0), skills: {} },
      ],
    })
    const nextTurn = () => {
      state = engine.apply(state, { type: 'end_phase' }).state
      state = engine.apply(state, { type: 'end_phase' }).state
    }
    for (const [unit, x, y] of [
      ['Luke', 0, 5],
      ['Camilla', 5, 4],
    ] as const)
      state = engine.apply(state, { type: 'move', unit, to: { x, y } }).state
    nextTurn()
    state = engine.apply(state, {
      type: 'attack',
      unit: 'Camilla',
      target: 'Faye',
      to: { x: 5, y: 3 },
    }).state
    // Savage Blow: Raphael is near the space of Faye, and far from the one of Fjorm
    expect(
      Object.fromEntries(state.units.map(({ id, hp }) => [id, hp])),
    ).toMatchObject({ Corrin: 42, Fjorm: 22, Faye: 42, Raphael: 59 })
    nextTurn()

    // Counter Roar 3 reduces the first strike only, and gives back 30% of it
    const roar = engine.preview(state, {
      type: 'attack',
      unit: 'Luke',
      target: 'Corrin',
      to: { x: 0, y: 2 },
    })
    expect(roar.sequence.map(({ damage }) => damage)).toEqual([25, 11, 30, 22])
    expect(roar.attacker).toMatchObject({ hpAfter: 0, damage: 11, strikes: 2 })
    expect(roar.defender).toMatchObject({ hpAfter: 6, damage: 22, strikes: 2 })
  })

  it('steals the bonuses of the three foes with the most statuses, stats included', () => {
    const hero = (
      id: string,
      heroId: string,
      skills: UnitSetup['skills'],
      [hp, atk, spd, def, res]: [number, number, number, number, number],
      x: number,
      y: number,
    ): UnitSetup => ({
      id,
      heroId,
      skills,
      stats: { hp, atk, spd, def, res },
      position: { x, y },
    })
    let { state } = engine.createBattle({
      map: map(),
      player: [
        hero(
          'Luke',
          'PID_ルーク',
          { weapon: 'SID_勇者の剣＋', special: 'SID_緋炎' },
          [46, 42, 19, 30, 20],
          2,
          6,
        ),
        hero(
          'Camilla',
          'PID_紋章カミラ',
          { weapon: 'SID_暗き妖艶の斧' },
          [18, 28, 9, 12, 6],
          1,
          6,
        ),
        hero(
          'Mareeta',
          'PID_開花マリータ',
          { weapon: 'SID_花開く心技の剣', special: 'SID_心流星' },
          [40, 53, 43, 37, 25],
          0,
          6,
        ),
        hero(
          'Tina',
          'PID_ティナ',
          { weapon: 'SID_シーフ' },
          [45, 58, 50, 19, 31],
          4,
          6,
        ),
      ],
      enemy: [
        hero(
          'Corrin',
          'PID_総選挙カムイ女',
          { weapon: 'SID_火炎のブレス', passiveb: 'SID_反撃の咆哮3' },
          [42, 48, 43, 37, 44],
          0,
          1,
        ),
        hero(
          'Medeus',
          'PID_神階メディウス',
          { weapon: 'SID_暗黒地竜のブレス' },
          [40, 63, 18, 38, 43],
          4,
          0,
        ),
        at(FAYE, 5, 1),
        { ...at(RAPHAEL, 5, 0), skills: {} },
      ],
    })
    for (const [unit, x, y] of [
      ['Luke', 0, 5],
      ['Mareeta', 0, 4],
    ] as const)
      state = engine.apply(state, { type: 'move', unit, to: { x, y } }).state
    state = engine.apply(state, { type: 'end_phase' }).state
    state = engine.apply(state, { type: 'end_phase' }).state

    const none = { atk: 0, spd: 0, def: 0, res: 0 }
    const find = (id: string) => state.units.find((u) => u.id === id)!
    for (const id of ['Medeus', 'Faye', 'Raphael'])
      expect(find(id)).toMatchObject({ positiveStatuses: [], bonuses: none })
    expect(find('Tina')).toMatchObject({
      positiveStatuses: ['En Garde'],
      bonuses: { ...none, atk: 6, res: 6 },
    })

    const attack = (unit: string) =>
      engine.preview(state, {
        type: 'attack',
        unit,
        target: 'Corrin',
        to: { x: 0, y: 2 },
      })
    // Vital Astra: as much Spd at the start of combat, 5 more during combat
    const astra = attack('Mareeta')
    expect(astra.sequence.map(({ damage }) => damage)).toEqual([25, 24, 35])
    expect(astra.attacker).toMatchObject({ hpAfter: 16, damage: 21 })
    // Counter Roar 3: 30% of the first strike, not of the Special which follows
    const brave = attack('Luke')
    expect(brave.sequence.map(({ damage }) => damage)).toEqual([10, 29, 25, 22])
    expect(brave.defender.hpAfter).toBe(3)
  })

  it('triggers the effects "after unit acts" of an attack cancelled by Foresight Snare', () => {
    // upside down: for the engine, the bottom of the map is the row 0
    const up = (x: number, y: number) => ({ x, y: 7 - y })
    const field = map()
    field.terrain.reverse()
    let { state } = engine.createBattle({
      map: field,
      aetherRaids: { structures: [] },
      player: [
        {
          id: 'Gróa',
          heroId: 'PID_グロア味方',
          skills: { weapon: 'SID_グロア' },
          stats: { hp: 45, atk: 65, spd: 58, def: 36, res: 25 },
          position: up(4, 6),
        },
        {
          id: 'Mareeta',
          heroId: 'PID_開花マリータ',
          skills: {},
          stats: { hp: 40, atk: 37, spd: 43, def: 37, res: 25 },
          position: up(1, 6),
        },
      ],
      enemy: [
        {
          id: 'Heimdallr',
          heroId: 'PID_年明ヘイムダル',
          skills: { weapon: 'SID_一年の計の扇子' },
          stats: { hp: 41, atk: 63, spd: 16, def: 30, res: 49 },
          position: up(4, 0),
        },
        { ...FAYE, position: up(4, 1) },
        { ...RAPHAEL, skills: {}, position: up(0, 1) },
      ],
    })
    state = engine.apply(state, {
      type: 'move',
      unit: 'Gróa',
      to: up(4, 5),
    }).state
    state = engine.apply(state, { type: 'end_phase' }).state
    state = engine.apply(state, { type: 'end_phase' }).state
    state = engine.apply(state, {
      type: 'attack',
      unit: 'Gróa',
      target: 'Faye',
      to: up(4, 3),
    }).state
    const find = (id: string) => state.units.find((u) => u.id === id)!
    expect(find('Faye')).toMatchObject({
      hp: 42,
      positiveStatuses: [],
      penalties: { atk: 0, spd: 7, def: 0, res: 7 },
    })
    expect([...find('Faye').negativeStatuses].sort()).toEqual([
      'Exposure',
      'Sabotage',
      "Time's Grip",
    ])
    // within 2 spaces of Faye, who is the closest foe
    expect([...find('Heimdallr').negativeStatuses].sort()).toEqual([
      'Exposure',
      'Sabotage',
    ])
    expect(find('Raphael').negativeStatuses).toEqual([])
    expect(find('Gróa').acted).toBe(true)
    expect(state.canto).toBeNull()
  })

  it('rounds two "calculates damage at X%" once, and performs after the other action of a weapon', () => {
    let { state } = engine.createBattle({
      map: map(),
      aetherRaids: { structures: [] },
      player: [
        {
          id: 'Celica',
          heroId: 'PID_双界セリカ',
          skills: { weapon: 'SID_敬虔なる信徒の供物' },
          stats: { hp: 40, atk: 63, spd: 47, def: 20, res: 24 },
          position: { x: 0, y: 6 },
        },
        {
          id: 'Leda',
          heroId: 'PID_風光レダ',
          skills: { assist: 'SID_即興' },
          stats: { hp: 42, atk: 47, spd: 52, def: 39, res: 34 },
          position: { x: 4, y: 6 },
        },
        {
          id: 'Gullveig',
          heroId: 'PID_グルヴェイグ味方',
          skills: { weapon: 'SID_終端グルヴェイグ' },
          stats: { hp: 38, atk: 60, spd: 50, def: 27, res: 18 },
          position: { x: 5, y: 6 },
        },
      ],
      enemy: [
        {
          id: 'Buccar',
          heroId: 'PID_バッカニア',
          skills: { weapon: 'SID_歴戦の武の斧' },
          stats: { hp: 55, atk: 66, spd: 30, def: 49, res: 25 },
          position: { x: 0, y: 1 },
        },
        { ...at(RAPHAEL, 5, 1), skills: {} },
        at(FAYE, 4, 0),
        { ...at(DAGR, 5, 0), skills: {} },
      ],
    })
    for (const [unit, x, y] of [
      ['Leda', 4, 5],
      ['Gullveig', 5, 5],
    ] as const)
      state = engine.apply(state, { type: 'move', unit, to: { x, y } }).state
    state = engine.apply(state, { type: 'end_phase' }).state
    state = engine.apply(state, { type: 'end_phase' }).state

    // 38 - 15 = 23, at 60% and 80%
    const echo = engine.preview(state, {
      type: 'attack',
      unit: 'Celica',
      target: 'Buccar',
      to: { x: 0, y: 4 },
      style: true,
    })
    expect(echo.sequence.map(({ damage }) => damage)).toEqual([11, 11, 11, 11])
    expect(echo.attacker).toMatchObject({ hpAfter: 40, damage: 38, strikes: 4 })
    expect(echo.defender.hpAfter).toBe(11)

    const gullveig = () => state.units.find(({ id }) => id === 'Gullveig')!
    state = engine.apply(state, {
      type: 'assist',
      unit: 'Leda',
      target: 'Gullveig',
      to: { x: 4, y: 5 },
    }).state
    const statuses = ['Anathema', 'Creation Pulse']
    const granted = () => [...gullveig().positiveStatuses].sort()
    expect(granted()).toEqual([...statuses, 'Perform'])
    // the weapon gives the second action, and Perform waits
    state = engine.apply(state, {
      type: 'attack',
      unit: 'Gullveig',
      target: 'Raphael',
      to: { x: 5, y: 3 },
    }).state
    expect(gullveig()).toMatchObject({
      acted: false,
      negativeStatuses: ['Gravity'],
    })
    expect(granted()).toEqual([...statuses, 'Perform'])
    // Perform gives the third one
    state = engine.apply(state, {
      type: 'attack',
      unit: 'Gullveig',
      target: 'Dagr',
      to: { x: 5, y: 2 },
    }).state
    expect(gullveig()).toMatchObject({ acted: false, negativeStatuses: [] })
    expect(granted()).toEqual(statuses)
    state = engine.apply(state, {
      type: 'move',
      unit: 'Gullveig',
      to: { x: 5, y: 1 },
    }).state
    expect(gullveig().acted).toBe(true)
  })

  it('ends the extra movement of Emblem Sigurd with the one of a skill under Stall', () => {
    const field = map()
    // the structure at the bottom of this column can be crossed
    field.terrain[7]![3] = 'plain'
    let { state } = engine.createBattle({
      map: field,
      player: [
        {
          id: 'Eliwood',
          heroId: 'PID_響心エリウッド',
          skills: { weapon: 'SID_戦友との絆の斧' },
          stats: { hp: 41, atk: 67, spd: 45, def: 42, res: 18 },
          build: { engage: { hero: 'PID_紋章シグルド', merges: 2 } },
          position: { x: 1, y: 6 },
        },
      ],
      enemy: [
        {
          id: 'Riev',
          heroId: 'PID_アーヴ',
          skills: { weapon: 'SID_アルジローレ' },
          stats: { hp: 43, atk: 53, spd: 25, def: 23, res: 40 },
          position: { x: 4, y: 0 },
        },
      ],
    })
    state = engine.apply(state, { type: 'end_phase' }).state
    state = engine.apply(state, { type: 'end_phase' }).state
    expect(state.units[0]!.negativeStatuses).toEqual(['Stall'])
    // 3 spaces
    const spaces = engine.reach(state, 'Eliwood').moves.map(({ to }) => to)
    expect(keys(spaces)).toEqual(
      keys([
        { x: 0, y: 4 },
        { x: 0, y: 5 },
        { x: 1, y: 5 },
        { x: 2, y: 5 },
        { x: 3, y: 5 },
        { x: 0, y: 6 },
        { x: 1, y: 6 },
        { x: 2, y: 6 },
        { x: 3, y: 6 },
        { x: 4, y: 6 },
        { x: 3, y: 7 },
      ]),
    )
  })

  it('gives another action to an ally before its Canto', () => {
    let { state } = engine.createBattle({
      map: map(),
      player: [
        {
          id: 'Sharena',
          heroId: 'PID_総選挙シャロン',
          skills: { weapon: 'SID_王書グラズヘイム' },
          stats: { hp: 42, atk: 62, spd: 55, def: 30, res: 23 },
          position: { x: 4, y: 6 },
        },
        {
          id: 'Eliwood',
          heroId: 'PID_響心エリウッド',
          skills: { weapon: 'SID_戦友との絆の斧' },
          stats: { hp: 41, atk: 67, spd: 45, def: 42, res: 18 },
          build: { engage: { hero: 'PID_紋章シグルド', merges: 2 } },
          position: { x: 5, y: 6 },
        },
      ],
      enemy: [
        { ...at(RAPHAEL, 5, 1), skills: {} },
        { ...at(DAGR, 5, 0), skills: {} },
        at(FAYE, 4, 0),
      ],
    })
    state = engine.apply(state, {
      type: 'move',
      unit: 'Sharena',
      to: { x: 4, y: 4 },
    }).state
    state = engine.apply(state, { type: 'end_phase' }).state
    state = engine.apply(state, { type: 'end_phase' }).state

    const eliwood = () => state.units.find(({ id }) => id === 'Eliwood')!
    state = engine.apply(state, {
      type: 'attack',
      unit: 'Eliwood',
      target: 'Raphael',
      to: { x: 5, y: 2 },
    }).state
    expect(state.canto).toBeNull()
    expect(eliwood().acted).toBe(false)
    state = engine.apply(state, {
      type: 'attack',
      unit: 'Eliwood',
      target: 'Dagr',
      to: { x: 5, y: 1 },
    }).state
    expect(keys(state.canto!.to)).toEqual(
      keys([
        { x: 3, y: 0 },
        { x: 5, y: 0 },
        { x: 2, y: 1 },
        { x: 3, y: 1 },
        { x: 4, y: 1 },
        { x: 5, y: 1 },
        { x: 5, y: 2 },
        { x: 4, y: 3 },
        { x: 5, y: 3 },
        { x: 5, y: 4 },
      ]),
    )
  })

  it('leaves the other action of a weapon, and its Gravity, for after the one of Share Spoils+', () => {
    let { state } = engine.createBattle({
      map: map(),
      player: [
        {
          id: 'Lapis',
          heroId: 'PID_水着ラピス',
          skills: { weapon: 'SID_大漁呼ぶ魚獲りの銛' },
          stats: { hp: 41, atk: 61, spd: 48, def: 35, res: 30 },
          position: { x: 5, y: 6 },
        },
        {
          id: 'Gullveig',
          heroId: 'PID_グルヴェイグ味方',
          skills: { weapon: 'SID_終端グルヴェイグ' },
          stats: { hp: 38, atk: 60, spd: 50, def: 27, res: 18 },
          position: { x: 4, y: 6 },
        },
      ],
      enemy: [
        { ...at(RAPHAEL, 5, 1), skills: {} },
        { ...at(DAGR, 5, 0), skills: {} },
        at(FAYE, 4, 0),
      ],
    })
    for (const [unit, x, y] of [
      ['Lapis', 5, 4],
      ['Gullveig', 5, 5],
    ] as const)
      state = engine.apply(state, { type: 'move', unit, to: { x, y } }).state
    state = engine.apply(state, { type: 'end_phase' }).state
    state = engine.apply(state, { type: 'end_phase' }).state

    const find = (id: string) => state.units.find((u) => u.id === id)!
    const spaces = () =>
      keys(engine.reach(state, 'Gullveig').moves.map(({ to }) => to))
    const attack = (unit: string, target: string, x: number, y: number) => {
      const action = { type: 'attack', unit, target, to: { x, y } } as const
      state = engine.apply(state, action).state
    }
    attack('Lapis', 'Raphael', 5, 2)
    state = engine.apply(state, {
      type: 'move',
      unit: 'Lapis',
      to: { x: 5, y: 4 },
    }).state
    for (const [id, hp] of [
      ['Raphael', 8],
      ['Dagr', 32],
      ['Faye', 32],
    ] as const)
      expect(find(id)).toMatchObject({
        hp,
        negativeStatuses: ['Share Spoils+'],
      })

    // the action of Share Spoils+
    attack('Gullveig', 'Dagr', 5, 2)
    expect(find('Dagr').hp).toBe(0)
    expect(find('Gullveig')).toMatchObject({
      acted: false,
      negativeStatuses: [],
    })
    expect(spaces()).toEqual(
      keys([
        { x: 4, y: 2 },
        { x: 5, y: 2 },
        { x: 4, y: 3 },
        { x: 5, y: 3 },
        { x: 4, y: 4 },
        { x: 5, y: 5 },
      ]),
    )
    // the one of the weapon
    attack('Gullveig', 'Faye', 4, 2)
    expect(find('Faye').hp).toBe(0)
    expect(find('Gullveig')).toMatchObject({
      acted: false,
      negativeStatuses: ['Gravity'],
    })
    expect(spaces()).toEqual(
      keys([
        { x: 4, y: 1 },
        { x: 3, y: 2 },
        { x: 4, y: 2 },
        { x: 5, y: 2 },
        { x: 4, y: 3 },
      ]),
    )
  })

  it('grants Foresight Snare to all the allies as close to the bottom of the map', () => {
    // upside down: for the engine, the bottom of the map is the row 0
    const up = (x: number, y: number) => ({ x, y: 7 - y })
    const field = map()
    field.terrain.reverse()
    let { state } = engine.createBattle({
      map: field,
      aetherRaids: { structures: [] },
      player: [
        {
          id: 'Gullveig',
          heroId: 'PID_グルヴェイグ味方',
          skills: { weapon: 'SID_終端グルヴェイグ' },
          stats: { hp: 38, atk: 60, spd: 50, def: 27, res: 18 },
          position: up(0, 6),
        },
      ],
      enemy: [
        {
          id: 'Heimdallr',
          heroId: 'PID_ヘイムダル味方',
          skills: { weapon: 'SID_魔笛ギャラルホルン' },
          stats: { hp: 45, atk: 63, spd: 16, def: 29, res: 46 },
          position: up(4, 0),
        },
        { ...DAGR, skills: {}, position: up(5, 0) },
        { ...FAYE, position: up(3, 1) },
        { ...RAPHAEL, skills: {}, position: up(5, 1) },
      ],
    })
    const snares = () =>
      state.units
        .filter((u) => u.positiveStatuses.includes('Foresight Snare'))
        .map((u) => u.id)
        .sort()
    expect(snares()).toEqual(['Faye', 'Raphael'])
    state = engine.apply(state, { type: 'end_phase' }).state
    state = engine.apply(state, { type: 'end_phase' }).state
    expect(snares()).toEqual(['Faye', 'Raphael'])
  })

  it('saves a unit with Circlet of Balance without using its Special', () => {
    const field = map()
    field.terrain[3]![2] = 'plain' // under the pots
    let { state } = engine.createBattle({
      map: field,
      aetherRaids: {
        structures: [
          {
            name: 'Pots',
            side: 'defense',
            kind: 'ornament',
            at: { x: 2, y: 3 },
          },
        ],
      },
      player: [
        {
          id: 'Gullveig',
          heroId: 'PID_グルヴェイグ味方',
          skills: { weapon: 'SID_終端グルヴェイグ' },
          stats: { hp: 38, atk: 60, spd: 50, def: 27, res: 18 },
          position: { x: 0, y: 4 },
        },
        {
          id: 'Chrom',
          heroId: 'PID_比翼クロム',
          skills: { weapon: 'SID_運命変える絆弓', special: 'SID_凶星' },
          stats: { hp: 40, atk: 58, spd: 27, def: 40, res: 26 },
          position: { x: 5, y: 5 },
        },
      ],
      enemy: [
        {
          id: 'Gatekeeper',
          heroId: 'PID_総選挙門番',
          skills: { weapon: 'SID_突撃の角笛' },
          stats: { hp: 43, atk: 53, spd: 19, def: 45, res: 38 },
          position: { x: 2, y: 1 },
        },
        {
          id: 'Deirdre',
          heroId: 'PID_伝承ディアドラ',
          skills: { special: 'SID_聖神と暗黒神の冠' },
          stats: { hp: 40, atk: 43, spd: 32, def: 19, res: 43 },
          position: { x: 5, y: 1 },
        },
      ],
    })

    // Gullveig can destroy the pots, so they count for Charging Horn: Atk/Res-6
    const horn = engine.preview(state, {
      type: 'attack',
      unit: 'Gullveig',
      target: 'Gatekeeper',
      to: { x: 1, y: 2 },
    })
    expect(horn.attacker.combatStats).toEqual({
      atk: 60 + 6,
      spd: 50 + 12,
      def: 27 + 5,
      res: 18 - 1,
    })
    expect(horn.sequence.map(({ damage }) => damage)).toEqual([28, 11, 28])
    expect(horn.attacker.hpAfter).toBe(27)
    expect(horn.defender.hpAfter).toBe(0)

    const attack = {
      type: 'attack',
      unit: 'Chrom',
      target: 'Deirdre',
      to: { x: 5, y: 3 },
    } as const
    const { attacker, defender, sequence } = engine.preview(state, attack)
    expect(attacker).toMatchObject({ cooldownBefore: 1, hpAfter: 40 })
    expect(defender).toMatchObject({ cooldownBefore: 2, hpAfter: 1 })
    // the second strike would deal 48
    expect(sequence.map(({ damage }) => damage)).toEqual([32, 7])
    state = engine.apply(state, attack).state
    expect(state.units.find((u) => u.id === 'Deirdre')).toMatchObject({
      hp: 1,
      cooldown: 0,
    })
    expect(state.units.find((u) => u.id === 'Chrom')!.cooldown).toBe(1)
  })

  it('lets a raider act after an ally moved it onto a trap, and uses up a Hex Trap', () => {
    const hero = (
      id: string,
      heroId: string,
      stats: UnitSetup['stats'],
      skills: UnitSetup['skills'] = {},
    ) => ({ id, heroId, skills, stats })
    let { state } = engine.createBattle({
      map: map(),
      aetherRaids: {
        traps: [
          { kind: 'Heavy', level: 5, at: { x: 4, y: 4 } },
          { kind: 'Hex', level: 6, at: { x: 0, y: 4 } },
        ],
      },
      player: [
        at(
          hero('Gullveig', 'PID_グルヴェイグ味方', {
            hp: 38,
            atk: 46,
            spd: 50,
            def: 27,
            res: 18,
          }),
          4,
          6,
        ),
        at(
          hero(
            'Peony',
            'PID_神階ピアニー',
            { hp: 49, atk: 42, spd: 50, def: 27, res: 35 },
            { assist: 'SID_引き戻し' },
          ),
          5,
          6,
        ),
        at(
          hero('Raphael', 'PID_ラファエル', {
            hp: 73,
            atk: 62,
            spd: 40,
            def: 62,
            res: 33,
          }),
          0,
          6,
        ),
        at(
          hero('Mareeta', 'PID_開花マリータ', {
            hp: 40,
            atk: 37,
            spd: 43,
            def: 37,
            res: 25,
          }),
          1,
          6,
        ),
      ],
      enemy: [at(FAYE, 3, 1), at({ ...DAGR, skills: {} }, 5, 1)],
    })
    const find = (id: string) => state.units.find((u) => u.id === id)!
    const spaces = (id: string) =>
      keys(engine.reach(state, id).moves.map(({ to }) => to))
    const move = (unit: string, x: number, y: number) => {
      const result = engine.apply(state, { type: 'move', unit, to: { x, y } })
      state = result.state
      return result.events.flatMap((e) => (e.type === 'trap' ? [e.result] : []))
    }
    const nextTurn = () => {
      state = engine.apply(state, { type: 'end_phase' }).state
      state = engine.apply(state, { type: 'end_phase' }).state
    }

    move('Raphael', 0, 5)
    state = engine.apply(state, {
      type: 'assist',
      unit: 'Peony',
      target: 'Gullveig',
      to: { x: 4, y: 5 },
    }).state
    expect(find('Gullveig')).toMatchObject({
      position: { x: 4, y: 4 },
      acted: false,
      negativeStatuses: ['Gravity'],
    })
    expect(find('Peony')).toMatchObject({
      acted: true,
      negativeStatuses: ['Gravity'],
    })
    expect(spaces('Gullveig')).toEqual(['4,3', '4,4', '5,4'])

    nextTurn()
    expect(find('Gullveig').negativeStatuses).toEqual([])
    expect(spaces('Gullveig')).toEqual([
      '2,5',
      '3,5',
      '3,6',
      '4,3',
      '4,4',
      '4,6',
      '4,7',
      '5,2',
      '5,3',
      '5,4',
      '5,5',
      '5,6',
    ])
    expect(find('Peony').negativeStatuses).toEqual(['Gravity'])
    expect(spaces('Peony')).toEqual(['3,5', '4,5', '4,6', '5,5'])
    expect(move('Raphael', 0, 4)).toEqual(['resisted'])
    move('Mareeta', 1, 5)

    nextTurn()
    expect(find('Peony').negativeStatuses).toEqual([])
    move('Raphael', 0, 3)
    // the trap is not there anymore
    expect(move('Mareeta', 0, 4)).toEqual([])
  })

  describe('a hero called by a Calling Circle', () => {
    // Gullveig walks onto the Heavy Trap, or waits; Rune stands on the circle
    const thirdTurn = (trapped: boolean) => {
      const field = map()
      field.terrain[4]![3] = 'plain' // under the fountain
      field.terrain[7]![3] = 'plain' // under the circle
      let { state } = engine.createBattle({
        map: field,
        seasons: ['Light'],
        aetherRaids: {
          structures: [
            {
              name: 'Fountain',
              side: 'defense',
              kind: 'ornament',
              at: { x: 3, y: 4 },
            },
            {
              name: 'Calling Circle (O)',
              side: 'offense',
              at: { x: 3, y: 7 },
            },
          ],
          traps: [
            { kind: 'Heavy', level: 5, at: { x: 4, y: 4 } },
            { kind: 'Hex', level: 6, at: { x: 4, y: 5 } },
          ],
          reinforcements: {
            offense: {
              id: 'Gróa',
              heroId: 'PID_グロア味方',
              skills: { weapon: 'SID_グロア' },
            },
          },
        },
        player: [
          {
            id: 'Gullveig',
            heroId: 'PID_グルヴェイグ味方',
            skills: {},
            stats: { hp: 38, atk: 46, spd: 50, def: 27, res: 18 },
            position: { x: 4, y: 6 },
          },
          {
            id: 'Rune',
            heroId: 'PID_ルーン',
            skills: {},
            stats: { hp: 48, atk: 52, spd: 39, def: 25, res: 56 },
            position: { x: 3, y: 6 },
          },
        ],
        enemy: [at(FAYE, 3, 1), at({ ...DAGR, skills: {} }, 5, 1)],
      })
      const nextTurn = () => {
        state = engine.apply(state, { type: 'end_phase' }).state
        state = engine.apply(state, { type: 'end_phase' }).state
      }
      const move = (unit: string, x: number, y: number) => {
        const action = { type: 'move', unit, to: { x, y } } as const
        state = engine.apply(state, action).state
      }
      if (trapped) move('Gullveig', 4, 4)
      move('Rune', 3, 7)
      nextTurn()
      const second = state
      nextTurn()
      return { second, third: state }
    }
    const find = (state: { units: UnitState[] }, id: string) =>
      state.units.find((u) => u.id === id)!
    const weakened = {
      penalties: { atk: 0, spd: 7, def: 0, res: 7 },
      negativeStatuses: expect.arrayContaining(['Exposure']),
    }

    it('comes next to a taken circle, and Heavy Trap lasts one more turn', () => {
      const { second, third } = thirdTurn(true)
      expect(find(second, 'Gullveig').negativeStatuses).toEqual(['Gravity'])
      expect(
        keys(engine.reach(second, 'Gullveig').moves.map(({ to }) => to)),
      ).toEqual(['4,3', '4,4', '4,5', '5,4'])
      expect(find(third, 'Gullveig').negativeStatuses).toEqual([])
      expect(find(third, 'Gróa').position).toEqual({ x: 3, y: 6 })
    })

    it.each([
      [true, { x: 3, y: 6 }],
      [false, { x: 2, y: 5 }],
    ])('has its other action before Canto', (trapped, to) => {
      const { state } = engine.apply(thirdTurn(trapped).third, {
        type: 'break',
        unit: 'Gróa',
        at: { x: 3, y: 4 },
        to,
      })
      expect(state.canto).toBeNull()
      expect(find(state, 'Gróa')).toMatchObject({ acted: false, position: to })
      for (const foe of ['Faye', 'Dagr'])
        expect(find(state, foe)).toMatchObject(weakened)
    })

    it('keeps its other action on a trap, which triggers the effects "after unit acts"', () => {
      const to = { x: 4, y: 5 }
      const { state, events } = engine.apply(thirdTurn(true).third, {
        type: 'move',
        unit: 'Gróa',
        to,
      })
      expect(events).toContainEqual({
        type: 'trap',
        unit: 'Gróa',
        at: to,
        kind: 'Hex',
        result: 'triggered',
      })
      expect(find(state, 'Gróa').acted).toBe(false)
      for (const foe of ['Faye', 'Dagr'])
        expect(find(state, foe)).toMatchObject(weakened)
    })
  })

  it('rounds Potent Follow at 80% down once, and triggers "after unit acts" on a trap reached with Canto', () => {
    const field = map()
    field.terrain[4]![3] = 'plain' // under the fountain
    const { state: start } = engine.createBattle({
      map: field,
      seasons: ['Light'],
      aetherRaids: {
        structures: [
          {
            name: 'Fountain',
            side: 'defense',
            kind: 'ornament',
            at: { x: 3, y: 4 },
          },
        ],
        traps: [
          { kind: 'Heavy', at: { x: 4, y: 4 } },
          { kind: 'Hex', at: { x: 4, y: 5 } },
        ],
      },
      player: [
        {
          id: 'Marth',
          heroId: 'PID_比翼マルス2',
          skills: { weapon: 'SID_平和の願いの剣' },
          stats: { hp: 44, atk: 68, spd: 55, def: 39, res: 28 },
          position: { x: 1, y: 6 },
        },
        {
          id: 'Gullveig',
          heroId: 'PID_グルヴェイグ味方',
          skills: { weapon: 'SID_終端グルヴェイグ' },
          stats: { hp: 38, atk: 60, spd: 50, def: 27, res: 18 },
          position: { x: 2, y: 6 },
        },
        {
          id: 'Gróa',
          heroId: 'PID_グロア味方',
          skills: { weapon: 'SID_グロア' },
          stats: { hp: 45, atk: 65, spd: 58, def: 36, res: 25 },
          position: { x: 3, y: 6 },
        },
      ],
      enemy: [
        {
          id: 'Buccar',
          heroId: 'PID_バッカニア',
          skills: { weapon: 'SID_歴戦の武の斧' },
          stats: { hp: 55, atk: 66, spd: 30, def: 49, res: 25 },
          position: { x: 0, y: 1 },
        },
        at(FAYE, 3, 0),
        at({ ...DAGR, skills: {} }, 5, 0),
      ],
    })
    let state = start
    const play = (action: Parameters<typeof engine.apply>[1]) => {
      state = engine.apply(state, action).state
    }
    const find = (id: string) => state.units.find((u) => u.id === id)!
    play({ type: 'move', unit: 'Gullveig', to: { x: 0, y: 5 } })
    play({ type: 'move', unit: 'Marth', to: { x: 1, y: 5 } })
    play({ type: 'end_phase' })
    play({ type: 'end_phase' })
    play({ type: 'move', unit: 'Gullveig', to: { x: 0, y: 4 } })
    play({ type: 'duo', unit: 'Marth' })
    expect(find('Gullveig')).toMatchObject({
      acted: false,
      positiveStatuses: expect.arrayContaining(['Potent Follow']),
    })

    // 22 at 80% is 17, and 22 at 80% and 40% is 7: 40% of 17 would be 6
    const attack = {
      type: 'attack',
      unit: 'Gullveig',
      target: 'Buccar',
      to: { x: 0, y: 3 },
    } as const
    const forecast = engine.preview(state, attack)
    expect(forecast.sequence.map(({ damage }) => damage)).toEqual([17, 17, 7])
    expect(forecast.attacker).toMatchObject({
      damage: 37,
      hpAfter: 38,
      combatStats: { atk: 77, spd: 67, def: 32, res: 23 },
    })
    expect(forecast.defender).toMatchObject({
      hpAfter: 14,
      combatStats: { atk: 81, spd: 45, def: 64, res: 40 },
    })
    play(attack)
    expect(find('Gullveig').acted).toBe(false)

    play({
      type: 'break',
      unit: 'Gróa',
      at: { x: 3, y: 4 },
      to: { x: 2, y: 5 },
    })
    expect(keys(state.canto!.to)).toEqual(
      keys([
        { x: 1, y: 4 },
        { x: 2, y: 4 },
        { x: 3, y: 4 },
        { x: 0, y: 5 },
        { x: 2, y: 5 },
        { x: 3, y: 5 },
        { x: 4, y: 5 },
        { x: 1, y: 6 },
        { x: 2, y: 6 },
        { x: 3, y: 6 },
      ]),
    )
    for (const foe of ['Faye', 'Dagr'])
      expect(find(foe).negativeStatuses).toEqual([])
    play({ type: 'move', unit: 'Gróa', to: { x: 4, y: 5 } })
    expect(find('Gróa').acted).toBe(true)
    for (const foe of ['Faye', 'Dagr']) {
      expect(find(foe).penalties).toEqual({ atk: 0, spd: 7, def: 0, res: 7 })
      expect([...find(foe).negativeStatuses].sort()).toEqual([
        'Exposure',
        'Sabotage',
        "Time's Grip",
      ])
    }
  })

  it('saves one ally per turn with Devoted Breath, and triggers "after unit acts" on a trap reached with Pivot', () => {
    const field = map()
    field.terrain[4]![3] = 'plain' // under the fountain
    const { state: start } = engine.createBattle({
      map: field,
      seasons: ['Light'],
      aetherRaids: {
        structures: [
          {
            name: 'Fountain',
            side: 'defense',
            kind: 'ornament',
            at: { x: 3, y: 4 },
          },
        ],
        traps: [
          { kind: 'Heavy', at: { x: 4, y: 4 } },
          { kind: 'Hex', at: { x: 4, y: 5 } },
        ],
      },
      player: [
        {
          id: 'Gullveig',
          heroId: 'PID_グルヴェイグ味方',
          skills: { weapon: 'SID_終端グルヴェイグ' },
          stats: { hp: 38, atk: 60, spd: 50, def: 27, res: 18 },
          position: { x: 0, y: 6 },
        },
        {
          id: 'Gróa',
          heroId: 'PID_グロア味方',
          skills: { weapon: 'SID_グロア', assist: 'SID_回り込み' },
          stats: { hp: 45, atk: 65, spd: 58, def: 36, res: 25 },
          position: { x: 2, y: 6 },
        },
        {
          id: 'Rune',
          heroId: 'PID_ルーン',
          skills: {},
          stats: { hp: 48, atk: 52, spd: 39, def: 25, res: 56 },
          position: { x: 3, y: 6 },
        },
        {
          id: 'Marth',
          heroId: 'PID_比翼マルス2',
          skills: { weapon: 'SID_平和の願いの剣' },
          stats: { hp: 44, atk: 68, spd: 55, def: 39, res: 28 },
          position: { x: 5, y: 6 },
        },
      ],
      enemy: [
        at(FAYE, 1, 1),
        {
          id: 'Rhea',
          heroId: 'PID_比翼レア',
          skills: { weapon: 'SID_永き愛のブレス' },
          stats: { hp: 50, atk: 68, spd: 19, def: 49, res: 52 },
          position: { x: 3, y: 0 },
        },
        at({ ...DAGR, skills: {} }, 5, 1),
      ],
    })
    let state = start
    const play = (action: Parameters<typeof engine.apply>[1]) => {
      state = engine.apply(state, action).state
    }
    const find = (id: string) => state.units.find((u) => u.id === id)!
    play({ type: 'move', unit: 'Rune', to: { x: 3, y: 5 } })
    play({ type: 'assist', unit: 'Gróa', target: 'Rune', to: { x: 2, y: 5 } })
    expect(find('Gróa')).toMatchObject({
      position: { x: 4, y: 5 },
      acted: true,
    })
    expect(find('Dagr').penalties).toEqual({ atk: 0, spd: 7, def: 0, res: 7 })
    expect([...find('Dagr').negativeStatuses].sort()).toEqual([
      'Exposure',
      'Sabotage',
      "Time's Grip",
    ])
    play({ type: 'move', unit: 'Gullveig', to: { x: 0, y: 3 } })
    play({ type: 'move', unit: 'Marth', to: { x: 5, y: 4 } })
    play({ type: 'end_phase' })
    play({ type: 'end_phase' })
    play({ type: 'move', unit: 'Gróa', to: { x: 4, y: 5 } })

    const onFaye = {
      type: 'attack',
      unit: 'Gullveig',
      target: 'Faye',
      to: { x: 0, y: 2 },
    } as const
    const onDagr = {
      type: 'attack',
      unit: 'Marth',
      target: 'Dagr',
      to: { x: 5, y: 2 },
    } as const
    const hits = (action: typeof onFaye | typeof onDagr) => {
      const { sequence, defender } = engine.preview(state, action)
      return [sequence.map(({ damage }) => damage), defender.hpAfter]
    }
    expect(hits(onFaye)).toEqual([[29, 12], 1])
    expect(engine.preview(state, onDagr).defender.combatStats).toEqual({
      atk: 43,
      spd: 34,
      def: 39,
      res: 18,
    })
    play(onFaye)
    expect(find('Faye').hp).toBe(1)
    // the one who is saved uses the effect for all the allies of Rhea
    expect(hits(onDagr)).toEqual([[32, 39], 0])
    play(onDagr)
    expect(state.units.find((u) => u.id === 'Dagr')?.hp ?? 0).toBe(0)
  })

  it('reduces the damage of one ally per turn with All for One, and ends Isolation before Canto', () => {
    const field = map()
    field.terrain[4]![3] = 'plain' // under the fountain
    const { state: start } = engine.createBattle({
      map: field,
      seasons: ['Light'],
      aetherRaids: {
        structures: [
          {
            name: 'Fountain',
            side: 'defense',
            kind: 'ornament',
            at: { x: 3, y: 4 },
          },
        ],
        traps: [
          { kind: 'Heavy', at: { x: 4, y: 4 } },
          { kind: 'Hex', at: { x: 4, y: 5 } },
        ],
      },
      player: [
        {
          id: 'Gullveig',
          heroId: 'PID_グルヴェイグ味方',
          skills: { weapon: 'SID_終端グルヴェイグ' },
          stats: { hp: 38, atk: 60, spd: 50, def: 27, res: 18 },
          position: { x: 0, y: 6 },
        },
        {
          id: 'Rune',
          heroId: 'PID_ルーン',
          skills: {},
          stats: { hp: 48, atk: 52, spd: 39, def: 25, res: 56 },
          position: { x: 3, y: 6 },
        },
        {
          id: 'Lapis',
          heroId: 'PID_水着ラピス',
          skills: { weapon: 'SID_大漁呼ぶ魚獲りの銛' },
          stats: { hp: 41, atk: 61, spd: 48, def: 35, res: 30 },
          position: { x: 5, y: 6 },
        },
      ],
      enemy: [
        at(FAYE, 1, 1),
        {
          id: 'Lucina',
          heroId: 'PID_紋章ルキナ',
          skills: { special: 'SID_オールフォーワン' },
          stats: { hp: 40, atk: 46, spd: 49, def: 34, res: 30 },
          position: { x: 3, y: 0 },
        },
        {
          id: 'Mila',
          heroId: 'PID_神階ミラ',
          skills: { passivec: 'SID_ミラの歯車' },
          stats: { hp: 44, atk: 37, spd: 13, def: 40, res: 37 },
          position: { x: 5, y: 0 },
        },
        at({ ...DAGR, skills: {} }, 5, 1),
      ],
    })
    let state = start
    const play = (action: Parameters<typeof engine.apply>[1]) => {
      state = engine.apply(state, action).state
    }
    const find = (id: string) => state.units.find((u) => u.id === id)!
    play({ type: 'move', unit: 'Gullveig', to: { x: 0, y: 3 } })
    play({ type: 'move', unit: 'Rune', to: { x: 3, y: 5 } })
    play({ type: 'move', unit: 'Lapis', to: { x: 5, y: 4 } })
    play({ type: 'end_phase' })
    play({ type: 'end_phase' })
    expect(find('Lapis').negativeStatuses).toEqual(['Isolation'])
    expect(find('Rune').negativeStatuses).toEqual([])

    const onFaye = {
      type: 'attack',
      unit: 'Gullveig',
      target: 'Faye',
      to: { x: 0, y: 2 },
    } as const
    const onDagr = {
      type: 'attack',
      unit: 'Lapis',
      target: 'Dagr',
      to: { x: 5, y: 2 },
    } as const
    const hits = (action: typeof onFaye | typeof onDagr) =>
      engine.preview(state, action).sequence.map(({ damage }) => damage)
    expect(hits(onDagr)).toEqual([41])
    expect(hits(onFaye)).toEqual([25, 25])
    play(onFaye)
    expect(hits(onDagr)).toEqual([68])
    play(onDagr)
    expect(find('Mila').hp).toBe(34)

    expect(find('Lapis').negativeStatuses).toEqual([])
    expect(keys(state.canto!.to)).toEqual(
      keys([
        { x: 4, y: 0 },
        { x: 3, y: 1 },
        { x: 4, y: 1 },
        { x: 5, y: 1 },
        { x: 2, y: 2 },
        { x: 3, y: 2 },
        { x: 4, y: 2 },
        { x: 5, y: 2 },
        { x: 4, y: 3 },
        { x: 5, y: 3 },
        { x: 4, y: 4 },
        { x: 5, y: 4 },
        { x: 5, y: 5 },
      ]),
    )
    play({ type: 'assist', unit: 'Lapis', target: 'Rune', to: { x: 5, y: 5 } })
    expect(find('Lapis')).toMatchObject({
      position: { x: 3, y: 5 },
      acted: true,
    })
    expect(find('Rune').position).toEqual({ x: 5, y: 5 })
  })
})
