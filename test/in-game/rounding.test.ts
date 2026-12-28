/**
 * TESTED IN GAME: how the fractions of several "deals damage = X% of unit's Spd", then of several "reduces damage by X%
 * of unit's Spd", are rounded.
 *
 * Played on 2026-12-27 on a test of Aether Raids defenses, with as few skills as possible. Every number expected here is
 * one read in the game. When this file fails, the simulator is wrong, not the numbers.
 *
 * Skipped where feh-data or feh-data-builder is not checked out.
 */
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { createEngine, type SkillSet } from '../../src/index.js'
import { defaultPaths, loadDatabase } from '../../src/node.js'

const paths = defaultPaths()
const available =
  existsSync(join(paths.fehData, 'units.json')) &&
  existsSync(paths.skillEffects)

const engine = available ? createEngine(loadDatabase(paths)) : null!

const ARENA_AXE = 'SID_闘技の斧＋'
const LOYALIST_AXE = 'SID_護国の堅斧'
const SPIKED_WALL = 'SID_攻撃速さの刃壁'

describe.skipIf(!available)('TESTED IN GAME: Chulainn against Gustav', () => {
  const forecast = (passiveb?: string) => {
    const { state } = engine.createBattle({
      player: [
        {
          id: 'Chulainn',
          heroId: 'PID_フェリアホリン',
          build: { boon: 'res', bane: 'atk' },
          skills: { weapon: ARENA_AXE, ...(passiveb && { passiveb }) },
          position: { x: 4, y: 3 },
        },
      ],
      enemy: [
        {
          id: 'Gustav',
          heroId: 'PID_愛の祭グスタフ',
          build: { boon: 'spd', bane: 'atk' },
          skills: { weapon: LOYALIST_AXE },
          position: { x: 4, y: 0 },
        },
      ],
    })
    const { attacker, defender, sequence, ignored } = engine.preview(state, {
      type: 'attack',
      unit: 'Chulainn',
      target: 'Gustav',
      to: { x: 4, y: 1 },
    })
    expect(ignored).toEqual([])
    const side = (s: typeof attacker) => ({
      hp: [s.hpBefore, s.hpAfter],
      damage: s.damage,
      page: s.visibleStats,
      combat: s.combatStats,
    })
    return {
      chulainn: side(attacker),
      gustav: side(defender),
      sequence: sequence.map((s) => s.damage),
    }
  }
  const chulainn = {
    page: { atk: 57, spd: 48, def: 39, res: 31 },
    combat: { atk: 56, spd: 53, def: 38, res: 36 },
  }
  const page = { atk: 54, spd: 14, def: 39, res: 31 }

  it('one effect: 20% of 53 Spd', () => {
    expect(forecast()).toEqual({
      chulainn: { ...chulainn, hp: [43, 37], damage: 33 },
      gustav: {
        page,
        combat: { atk: 54, spd: 8, def: 33, res: 31 },
        hp: [49, 7],
        damage: 16,
      },
      sequence: [9, 6, 33],
    })
  })

  // 10.6 + 7.95: 17 when each effect is rounded down, 18 if they were added first
  it('two effects, each rounded down: 20% and 15% of 53 Spd', () => {
    expect(forecast(SPIKED_WALL)).toEqual({
      chulainn: { ...chulainn, hp: [43, 43], damage: 40 },
      gustav: {
        page,
        combat: { atk: 50, spd: 4, def: 33, res: 31 },
        hp: [49, 0],
        damage: 12,
      },
      sequence: [10, 0, 40],
    })
  })
})

describe.skipIf(!available)('TESTED IN GAME: Vaida against Stefan', () => {
  const forecast = (skills: SkillSet) => {
    const { state } = engine.createBattle({
      player: [
        {
          id: 'Vaida',
          heroId: 'PID_ヴァイダ',
          skills: { weapon: 'SID_スレンドスピア' },
          position: { x: 4, y: 2 },
        },
        {
          id: 'Alfonse',
          heroId: 'PID_アルフォンス',
          skills: {},
          position: { x: 4, y: 3 },
        },
      ],
      enemy: [
        {
          id: 'Stefan',
          heroId: 'PID_ソーンバルケ',
          build: { boon: 'spd', bane: 'hp', merges: 1 },
          skills: { weapon: 'SID_ヴァーグ・カティ', ...skills },
          position: { x: 4, y: 0 },
        },
      ],
    })
    const { attacker, defender, sequence, ignored } = engine.preview(state, {
      type: 'attack',
      unit: 'Vaida',
      target: 'Stefan',
      to: { x: 4, y: 1 },
    })
    expect(ignored).toEqual([])
    expect(attacker.visibleStats).toEqual({
      atk: 72,
      spd: 37,
      def: 53,
      res: 23,
    })
    return {
      spd: defender.visibleStats.spd,
      hp: [attacker, defender].map((s) => `${s.hpBefore}→${s.hpAfter}`),
      damage: [attacker.damage, defender.damage],
      sequence: sequence.map((s) => s.damage),
    }
  }

  it('one reduction: 20% of 64 Spd', () => {
    expect(forecast({})).toEqual({
      spd: 53,
      hp: ['40→1', '42→7'],
      damage: [47, 20],
      sequence: [35, 13, 13, 13],
    })
  })

  it('one reduction: 20% of 66 Spd, with Squad Ace DA 1', () => {
    expect(forecast({ sacredseal: 'SSID_第105迷宮の覇者1' })).toEqual({
      spd: 55,
      hp: ['40→1', '46→12'],
      damage: [47, 20],
      sequence: [34, 13, 13, 13],
    })
  })

  // 12.8 + 12.8: 24 when each reduction is rounded down, 25 if they were added first
  it('two reductions, each rounded down, with Harrowing Call', () => {
    expect(forecast({ passiveb: 'SID_真回避・一撃離脱' })).toEqual({
      spd: 53,
      hp: ['40→0', '42→23'],
      damage: [43, 35],
      sequence: [19, 28, 28],
    })
  })
})
