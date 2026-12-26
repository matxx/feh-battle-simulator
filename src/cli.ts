#!/usr/bin/env node
import { readFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import type { Database, Hero } from './data.js'
import { createEngine } from './engine.js'
import { loadDatabase } from './node.js'
import {
  COMBAT_STATS,
  KIT_NAMES,
  STATS,
  SUPPORT_RANKS,
  type BattleState,
  type Build,
  type CombatForecast,
  type CombatSide,
  type KitName,
} from './types.js'

const USAGE = `feh-battle units <words>
    List the heroes with words starting like these in their name.

feh-battle kit <hero> [--kit weapon|prfs|base] [--build <build>]
    Show the skills of a kit (default: base) and the stats it gives.

feh-battle preview <attacker> <defender> [--kit <kit>] [--foe-kit <kit>] [options]
    Forecast one combat, both units alone on the map. Kits default to base.
    --cooldown <n>, --foe-cooldown <n>   Special cooldown at the start of combat
    --hp <n>, --foe-hp <n>               HP at the start of combat
    --build <build>, --foe-build <build> see below
    --details                            also list the ignored map effects and notes

feh-battle apply <file>
    Read { "state", "action" } or { "setup" } in a JSON file ("-": standard input) and print the
    new state and its events.

A build is a list among rarity=5,level=40,merges=10,dragonflowers=5,boon=atk,bane=res,
ascended=spd,resplendent,support=S,vignettes=1,essence,engage=<Emblem Hero>+<merges>,
chosen=<Chosen Hero>+<merges>.
A hero is a PID_... id or words of its name. --json prints the raw result.`

class UsageError extends Error {}

function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      kit: { type: 'string' },
      'foe-kit': { type: 'string' },
      cooldown: { type: 'string' },
      'foe-cooldown': { type: 'string' },
      hp: { type: 'string' },
      'foe-hp': { type: 'string' },
      build: { type: 'string' },
      'foe-build': { type: 'string' },
      details: { type: 'boolean' },
      json: { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
    },
  })
  const [command, ...args] = positionals
  if (values.help || !command) return console.log(USAGE)
  const json = (value: unknown) => console.log(JSON.stringify(value, null, 2))

  switch (command) {
    case 'units': {
      const found = loadDatabase().search(args.join(' '))
      if (values.json) return json(found)
      for (const hero of found) console.log(`${hero.name}\t${hero.id}`)
      return
    }
    case 'kit': {
      const db = loadDatabase()
      const hero = findHero(db, args[0])
      const skills = db.kit(hero.id, kitName(values.kit))
      const stats = createEngine(db).stats(
        hero.id,
        skills,
        parseBuild(db, values.build),
      )
      if (values.json) return json({ hero, skills, stats })
      console.log(hero.name)
      for (const [slot, id] of Object.entries(skills))
        console.log(`  ${slot}: ${skillName(db, id)}`)
      console.log(
        `  ${Object.entries(stats)
          .map(([k, v]) => `${k.toUpperCase()} ${v}`)
          .join('  ')}`,
      )
      return
    }
    case 'preview': {
      const db = loadDatabase()
      const engine = createEngine(db)
      const heroes = [findHero(db, args[0]), findHero(db, args[1])] as const
      const kits = [
        db.kit(heroes[0].id, kitName(values.kit)),
        db.kit(heroes[1].id, kitName(values['foe-kit'])),
      ] as const
      if (!kits[0].weapon)
        throw new UsageError(
          `${heroes[0].name} has no weapon in this kit: it cannot attack`,
        )
      const range = db.skill(kits[0].weapon).range
      const { state } = engine.createBattle({
        player: [
          {
            id: 'attacker',
            heroId: heroes[0].id,
            skills: kits[0],
            build: parseBuild(db, values.build),
            position: { x: 2, y: 2 },
          },
        ],
        enemy: [
          {
            id: 'defender',
            heroId: heroes[1].id,
            skills: kits[1],
            build: parseBuild(db, values['foe-build']),
            position: { x: 2, y: 2 + range },
          },
        ],
      })
      override(state, 'attacker', values.hp, values.cooldown)
      override(state, 'defender', values['foe-hp'], values['foe-cooldown'])
      const forecast = engine.preview(state, {
        type: 'attack',
        unit: 'attacker',
        target: 'defender',
      })
      if (values.json) return json(forecast)
      return printForecast(state, forecast, !!values.details)
    }
    case 'apply': {
      if (!args[0]) throw new UsageError('missing file')
      const input = JSON.parse(
        readFileSync(args[0] === '-' ? 0 : args[0], 'utf8'),
      )
      const engine = createEngine(loadDatabase())
      return json(
        input.setup
          ? engine.createBattle(input.setup)
          : engine.apply(input.state, input.action),
      )
    }
    default:
      throw new UsageError(`unknown command: ${command}`)
  }
}

function override(
  state: BattleState,
  id: string,
  hp?: string,
  cooldown?: string,
) {
  const unit = state.units.find((u) => u.id === id)!
  if (hp !== undefined) unit.hp = integer(hp, 1, unit.stats.hp)
  if (cooldown !== undefined) {
    if (unit.cooldown === null)
      throw new UsageError(`${unit.name} has no Special`)
    unit.cooldown = integer(cooldown, 0, unit.cooldown)
  }
}

function integer(text: string, min: number, max: number): number {
  const value = Number(text)
  if (!Number.isInteger(value) || value < min || value > max)
    throw new UsageError(`${text} is not an integer from ${min} to ${max}`)
  return value
}

function parseBuild(db: Database, text?: string): Build {
  const build: Record<string, Build[keyof Build]> = {}
  for (const item of text?.split(',') ?? []) {
    const [key = '', value = ''] = item.split('=')
    if (
      ['rarity', 'level', 'merges', 'dragonflowers', 'vignettes'].includes(key)
    )
      build[key] = integer(value, 0, 99)
    else if (key === 'engage' || key === 'chosen') {
      const [name, merges = '0'] = value.split('+')
      build[key === 'chosen' ? 'chosenBy' : key] = {
        hero: findHero(db, name).id,
        merges: integer(merges, 0, 10),
      }
    } else if (['resplendent', 'essence'].includes(item)) build[item] = true
    else if (
      key === 'support' &&
      (SUPPORT_RANKS as readonly string[]).includes(value)
    )
      build[key] = value
    else if (
      ['boon', 'bane', 'ascended'].includes(key) &&
      (STATS as readonly string[]).includes(value)
    )
      build[key] = value
    else throw new UsageError(`unknown part of a build: ${item}`)
  }
  return build
}

function kitName(name = 'base'): KitName {
  if (!(KIT_NAMES as string[]).includes(name))
    throw new UsageError(`unknown kit: ${name} (${KIT_NAMES.join(', ')})`)
  return name as KitName
}

function findHero(db: Database, query: string | undefined): Hero {
  if (!query) throw new UsageError('missing hero')
  const exact = db.heroes.get(query)
  if (exact) return exact
  const found = db.search(query)
  if (found.length === 1) return found[0]!
  if (found.length === 0) throw new UsageError(`no hero matches "${query}"`)
  const names = found.slice(0, 10).map((h) => `  ${h.name}`)
  throw new UsageError(
    `"${query}" matches ${found.length} heroes:\n${names.join('\n')}`,
  )
}

function skillName(db: Database, id: string): string {
  const skill = db.skills.get(id)!
  return skill.refine_kind ? `${skill.name} (refined)` : skill.name
}

function printForecast(
  state: BattleState,
  f: CombatForecast,
  details: boolean,
) {
  const name = (id: string) => state.units.find((u) => u.id === id)!.name
  const line = (side: CombatSide) => {
    const hits =
      side.damage === null
        ? '—'
        : `${side.damage}${side.strikes > 1 ? `×${side.strikes}` : ''}`
    const aoe = side.aoeDamage === null ? '' : `☾${side.aoeDamage}+`
    const marks = [
      side.triangle > 0 && 'triangle ▲',
      side.triangle < 0 && 'triangle ▼',
      side.effective && 'effective',
      side.cooldownBefore !== null &&
        `Special ${side.cooldownBefore}→${side.cooldownAfter}`,
    ].filter(Boolean)
    console.log(name(side.id))
    console.log(
      `  HP ${side.hpBefore} → ${side.hpAfter}   ${aoe}${hits}   ${marks.join(', ')}`,
    )
    const stats = COMBAT_STATS.map((stat) => {
      const [shown, real] = [side.visibleStats[stat], side.combatStats[stat]]
      const arrow = real > shown ? '↑' : real < shown ? '↓' : ''
      return `${stat} ${real}${arrow}`
    })
    console.log(`  in combat: ${stats.join('  ')}`)
  }
  line(f.attacker)
  line(f.defender)
  console.log('\nSequence')
  for (const s of f.sequence) {
    const special = s.special ? ' ☾' : ''
    const shield = s.shield ? ' (reduced by a Special)' : ''
    const heal = s.healed ? `, heals ${s.healed}` : ''
    const foe = s.by === f.attacker.id ? f.defender.id : f.attacker.id
    console.log(
      `  ${name(s.by)}${special} deals ${s.damage}${shield}${heal} — ${name(foe)}: ${s.hpLeft} HP`,
    )
  }
  const shown = f.ignored.filter((i) => details || i.kind === 'combat')
  if (shown.length > 0) {
    console.log(`\n⚠ Not simulated (${shown.length}), the result may be wrong:`)
    for (const i of shown)
      console.log(`  ${name(i.unit)}, ${i.skill}: ${i.text}`)
  }
}

try {
  main()
} catch (error) {
  if (!(error instanceof Error)) throw error
  console.error(error.message)
  process.exitCode = 1
}
