/**
 * TESTED IN GAME: questions about passives that the texts do not settle, one fight each.
 *
 * Played on 2026-12-31 on a test of Aether Raids defenses, with as few skills as possible. Every number expected here is
 * one read in the game. When this file fails, the simulator is wrong, not the numbers.
 *
 * Skipped where feh-data or feh-data-builder is not checked out.
 */
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { createEngine, type UnitSetup } from '../../src/index.js'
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

describe.skipIf(!available)('TESTED IN GAME: passives', () => {
  const forecast = (attacker: Hero, defender: Hero, distance: number) => {
    const { state } = engine.createBattle({
      player: [{ ...attacker, id: 'attacker', position: { x: 5, y: 4 } }],
      enemy: [{ ...defender, id: 'defender', position: { x: 5, y: 1 } }],
    })
    const result = engine.preview(state, {
      type: 'attack',
      unit: 'attacker',
      target: 'defender',
      to: { x: 5, y: 1 + distance },
    })
    expect(result.ignored).toEqual([])
    const page = (side: typeof result.attacker) => {
      const { atk, spd, def, res } = side.visibleStats
      return [side.hpBefore, atk, spd, def, res]
    }
    return {
      pages: [page(result.attacker), page(result.defender)],
      hp: [result.attacker, result.defender].map((s) => s.hpAfter),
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
})
