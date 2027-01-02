/** The battle as a reducer: `apply(state, action)` returns a new state and what happened. */
import { inSpecialArea } from './area.js'
import {
  clamp,
  isUsedUp,
  PER_PHASE,
  PER_TEAM,
  onceKey,
  resolveAreaOfEffect,
  resolveCombat,
  type AreaUse,
} from './combat.js'
import type {
  AssistUsage,
  CompiledStyle,
  Effect,
  Rule,
  When,
  MapEffect,
} from './compile.js'
import type { Database } from './data.js'
import {
  add,
  allyBoost,
  blessingsOf,
  buildError,
  entwinedOf,
  hasChosenPower,
  ownBoosts,
  supportError,
} from './boosts.js'
import { grow } from './growth.js'
import {
  COMBAT_STATS,
  SLOTS,
  STATS,
  type Action,
  type AllySupport,
  type ActionResult,
  type BattleEvent,
  type BattleSetup,
  type BattleState,
  type Build,
  type CadenzaArea,
  type CadenzaState,
  type CantoState,
  type CombatStat,
  type Element,
  type CombatForecast,
  type CombatStats,
  type Options,
  type Position,
  type RaidStructure,
  type Reach,
  type BattleMap,
  type SkillSet,
  type Stats,
  type Team,
  type TrapKind,
  type UnitSetup,
  type UnitState,
  type VeinSpace,
} from './types.js'
import { percentOf } from './values.js'
import { Movement, type MoveMade } from './movement.js'
import {
  canBeDestroyed,
  createRaid,
  razed,
  TRAP_REACH,
  trapLevel,
  trapPower,
} from './raid.js'
import {
  baseMoments,
  createDomains,
  deploySpaces,
  foeBase,
  hitBase,
  isWarpSpace,
} from './domains.js'
import { findSavior, type SaviorUse } from './savior.js'
import {
  arrival,
  called,
  CALL_TURN,
  catapultTargets,
  closedFence,
  fortressStats,
  isHindered,
  isIndulged,
  recordDuo,
  structureMoments,
  type Moment,
} from './structures.js'
import { isOnMap, spacesOf, TERRAINS, terrainAt } from './terrain.js'
import { distance, World, type AssistUse, type CombatView } from './world.js'

/** Damage outside combat which does not come from a skill of the moment. */
interface Hurt {
  unit: UnitState
  value: number
  by: string
  skillId: string
}

interface MomentOptions {
  /** These effects only. */
  only?: Rule['effect']['type'][]
  combat?: CombatView
  hurt?: Hurt[]
  assist?: AssistUse
  /** The ally Savior protects: the effects after this combat do not concern it. */
  spared?: UnitState
  /** Runs once everything is decided, before it applies. */
  before?: () => void
  /** The second part of the effects after a combat: those judged once the units have moved. */
  afterMoves?: { used: Map<UnitState, string[]> }
  /** This unit already got another action, which comes before those of its own skills. */
  rewarded?: UnitState | null
}

export class IllegalActionError extends Error {}

export interface Engine {
  /** The state at the start of turn 1, after the start-of-turn effects. */
  createBattle(setup: BattleSetup): ActionResult
  /** The forecast of an attack; changes nothing. */
  preview(
    state: BattleState,
    action: Extract<Action, { type: 'attack' }>,
  ): CombatForecast
  /** Where a unit can go and what it can attack from there, even when it is not its phase. */
  reach(state: BattleState, unit: string): Reach
  /** Never changes the given state. */
  apply(state: BattleState, action: Action): ActionResult
  /** The stats of a hero with these skills, as on its status page; throws on a build the game does not allow. */
  stats(
    heroId: string,
    skills: SkillSet,
    build?: Build,
    /** Those of a unit of a map, instead of the ones which come from its build. */
    baseStats?: Stats,
  ): Stats
  /** What a hero gets besides from the Legendary and Mythic Heroes of its team; `allies`: without itself. */
  allyBoosts(
    unit: Pick<UnitSetup, 'heroId' | 'build'>,
    allies: Pick<UnitSetup, 'heroId'>[],
    seasons: Element[],
    arena?: boolean,
  ): Stats
}

/** What False Start stops: not the start of a player or enemy phase. */
const TURN_STARTS = new Set<When>(['turn_start', 'turn_start_late'])

/** "After start-of-turn skills trigger", or a Duo Skill. */
const PROTECTED_MOMENTS: When[] = [
  'turn_start_late',
  'phase_start_late',
  'foe_phase_start_late',
  'duo',
]

export function createEngine(db: Database): Engine {
  const other = (team: Team): Team => (team === 'player' ? 'enemy' : 'player')
  const zero = (): CombatStats => ({ atk: 0, spd: 0, def: 0, res: 0 })
  const world = (state: BattleState) =>
    new World(db, state.units, state.turn, state.map, state.veins, state)
  const movement = (state: BattleState) => new Movement(world(state), state.map)

  /** Even without a Special to enhance. */
  const emblemSkill = ({ engage }: Build): string | null =>
    (engage && db.hero(engage.hero).emblemSkill) ?? null

  function stats(
    heroId: string,
    skills: SkillSet,
    build: Build = {},
    baseStats?: Stats,
  ): Stats {
    const hero = db.hero(heroId)
    const error = buildError(hero, build, db.heroes)
    if (error) throw new IllegalActionError(error)
    if (hero.isEnemy && !baseStats)
      throw new IllegalActionError(`${hero.name} has no stats of its own`)
    const result = baseStats
      ? { ...baseStats }
      : add(grow(hero, build), ownBoosts(hero, build))
    const emblem = emblemSkill(build)
    for (const id of [...Object.values(skills), ...(emblem ? [emblem] : [])]) {
      const skill = db.skill(id)
      if (skill.slot === 'weapon') result.atk += skill.might
      for (const { effect } of skill.rules) {
        if (effect.type !== 'permanent_stats') continue
        for (const stat of STATS) result[stat] += effect.stats[stat] ?? 0
      }
    }
    return result
  }

  const chosenBy = (build?: Build) =>
    build?.chosenBy ? db.hero(build.chosenBy.hero) : null

  function allyBoosts(
    { heroId, build }: Pick<UnitSetup, 'heroId' | 'build'>,
    allies: Pick<UnitSetup, 'heroId'>[],
    seasons: Element[],
    arena = false,
  ): Stats {
    const hero = db.hero(heroId)
    const blessings = blessingsOf(hero, build ?? {}, chosenBy(build), {
      seasons,
      arena,
    })
    return add(
      ...allies.map((ally) =>
        allyBoost(hero, blessings, db.hero(ally.heroId), seasons),
      ),
    )
  }

  const createTeam = (setup: BattleSetup, team: Team): UnitState[] => {
    const { seasons = [], arena } = setup
    const setups = setup[team]
    const emblems = setups.flatMap((s) => s.build?.engage?.hero ?? [])
    if (new Set(emblems).size !== emblems.length)
      throw new IllegalActionError('an Emblem Hero engages with only one hero')
    const chosen = setups.flatMap((s) => s.build?.chosenBy?.hero ?? [])
    if (new Set(chosen).size !== chosen.length)
      throw new IllegalActionError(
        'a Chosen Hero grants its powers to only one hero',
      )
    return setups.map((unit, i) => {
      const allies = setups.filter((other) => other !== unit)
      const hero = db.hero(unit.heroId)
      return {
        ...createUnit(
          unit,
          team,
          i,
          allyBoosts(unit, allies, seasons, arena),
          fortressStats(setup.aetherRaids, team),
        ),
        chosenPower: hasChosenPower(hero, chosenBy(unit.build), team, setup),
      }
    })
  }

  /** Rival Domains: the heroes as they come during the battle, those of the start included. */
  function createBrigade(state: BattleState, setup: BattleSetup, team: Team) {
    const brigade = setup.brigades?.[team]
    const { supports = [] } = setup
    const start = setup[team]
    const names = [...start, ...(brigade?.units ?? [])].map(
      (u, i) => u.id ?? `${team}-${i + 1}`,
    )
    const own = supports.filter(({ units }) => names.includes(units[0]))
    if (!brigade) {
      if (setup.brigades) for (const s of own) pair(state.units, s)
      return
    }
    const { limit = start.length } = brigade
    if (deploySpaces(state, team).length === 0)
      throw new IllegalActionError('a brigade needs the fortress of its team')
    const position = { x: 0, y: 0 }
    const fresh = start.map(({ hp: _h, cooldown: _c, ...unit }) => unit)
    const units = createTeam(
      {
        ...setup,
        seasons: [],
        [team]: [...fresh, ...brigade.units.map((u) => ({ ...u, position }))],
      },
      team,
    )
    const ids = [
      ...units,
      ...state.units.filter((u) => u.team !== team),
      ...(state.reinforcements ?? []).map(({ unit }) => unit),
    ].map((u) => u.id)
    if (new Set(ids).size !== ids.length)
      throw new IllegalActionError('two units have the same id')
    for (const support of own) pair(units, support)
    for (const unit of state.units) {
      const same = units.find((u) => u.id === unit.id)
      if (!same || unit.team !== team) continue
      unit.partner = same.partner
      unit.partnerRank = same.partnerRank
    }
    state.domains!.brigades = {
      ...state.domains!.brigades,
      [team]: { units, next: start.length % units.length, limit },
    }
  }

  /** The heroes of a brigade which come at the end of the turn of their team, those defeated before included. */
  function deploy(state: BattleState, team: Team, events: BattleEvent[]) {
    const brigade = state.domains?.brigades?.[team]
    if (!brigade) return
    const { units, limit } = brigade
    const spaces = deploySpaces(state, team)
    for (let seen = 0; seen < units.length; seen++) {
      const living = state.units.filter((u) => u.hp > 0)
      if (living.filter((u) => u.team === team).length >= limit) return
      const unit = structuredClone(units[brigade.next]!)
      if (!living.some((u) => u.id === unit.id)) {
        const m = movement(state)
        const at = spaces.find((p) => m.canStay(unit, p))
        if (!at) return
        unit.position = { ...at }
        state.units = [...state.units.filter((u) => u.id !== unit.id), unit]
        events.push({ type: 'reinforcement', unit: unit.id, at: { ...at } })
      }
      brigade.next = (brigade.next + 1) % units.length
    }
  }

  /** The hero which comes on the Calling Circle of a team. */
  function calledUnit(
    setup: BattleSetup,
    team: Team,
  ): NonNullable<BattleState['reinforcements']> {
    const found = called(setup, team, db)
    if (!found) return []
    if (typeof found === 'string') throw new IllegalActionError(found)
    const { unit, stats: more, by } = found
    const { seasons = [] } = setup
    const { kind, element } = db.hero(unit.heroId)
    // in this slot, a Mythic Hero also gets what the others give
    const build =
      kind === 'mythic' ? { ...unit.build, blessing: element } : unit.build
    const boosts = allyBoosts(
      { heroId: unit.heroId, build },
      setup[team],
      seasons,
    )
    const id = unit.id ?? `${team}-called`
    const others = add(more, fortressStats(setup.aetherRaids, team))
    return [
      {
        turn: CALL_TURN,
        unit: createUnit({ ...unit, id }, team, 0, boosts, others),
        calledBy: by,
      },
    ]
  }

  function pair(units: UnitState[], { units: ids, rank }: AllySupport) {
    const [a, b] = ids.map((id) => units.find((u) => u.id === id))
    const error = supportError(a, b, rank)
    if (error) throw new IllegalActionError(error)
    a!.partner = b!.id
    b!.partner = a!.id
    a!.partnerRank = b!.partnerRank = rank
  }

  function appoint(state: BattleState, setup: BattleSetup, team: Team) {
    const captain = setup.captains?.[team]
    if (!captain) return
    const unit = state.units.find((u) => u.id === captain.unit)
    if (unit?.team !== team)
      throw new IllegalActionError(
        `the captain ${captain.unit} is not in the team ${team}`,
      )
    const category = db.skill(captain.skill).slot
    if (category !== 'captain')
      throw new IllegalActionError(
        `${captain.skill} is a ${category}, not a captain skill`,
      )
    unit.captainSkill = captain.skill
  }

  function createUnit(
    setup: UnitSetup,
    team: Team,
    index: number,
    boosts: Stats,
    /** Of the structures. */
    others: Partial<Stats> = {},
  ): UnitState {
    const skills: SkillSet = {}
    for (const slot of SLOTS) {
      const id = setup.skills[slot]
      if (!id) continue
      const category = db.skill(id).slot
      if (category !== slot)
        throw new IllegalActionError(`${id} is a ${category}, not a ${slot}`)
      skills[slot] = id
    }
    const unit: UnitState = {
      id: setup.id ?? `${team}-${index + 1}`,
      team,
      heroId: setup.heroId,
      name: db.hero(setup.heroId).name,
      skills,
      position: { ...setup.position },
      stats: {
        ...add(
          stats(setup.heroId, skills, setup.build, setup.baseStats),
          boosts,
          others,
        ),
        ...setup.stats,
      },
      level: setup.build?.level ?? 40,
      dragonflowers: setup.build?.dragonflowers ?? 0,
      allyBoosts: boosts,
      partner: null,
      partnerRank: null,
      entwined: entwinedOf(db.hero(setup.heroId), setup.build ?? {}),
      emblemSkill: emblemSkill(setup.build ?? {}),
      chosenPower: false,
      duoSkill: db.hero(setup.heroId).duoSkill ?? null,
      duoUsed: false,
      styleReady: 1,
      styleActive: false,
      hp: 0,
      cooldown: null,
      bonuses: zero(),
      penalties: zero(),
      positiveStatuses: [],
      negativeStatuses: [],
      greatTalent: zero(),
      transformed: false,
      acted: false,
      actedThisTurn: false,
      combats: { own: 0, foe: 0 },
      fought: false,
      hitByArea: false,
      cadenzaActive: false,
      cantoUsed: false,
      assists: { used: 0, received: 0 },
      usedThisTurn: [],
    }
    unit.hp = clamp(setup.hp ?? unit.stats.hp, 1, unit.stats.hp)
    if (skills.special) {
      const max = new World(db, [unit], 1).maxCooldown(unit)
      unit.cooldown = clamp(setup.cooldown ?? max, 0, max)
    }
    return unit
  }

  function createMap(map: BattleMap | undefined): BattleMap {
    if (!map) {
      const row = () => Array.from({ length: 6 }, () => 'plain' as const)
      return { width: 6, height: 8, terrain: Array.from({ length: 8 }, row) }
    }
    const { width, height, terrain } = map
    if (
      terrain.length !== height ||
      terrain.some((r) => r.length !== width || r.some((t) => !TERRAINS[t]))
    )
      throw new IllegalActionError('the terrain does not match the map')
    return structuredClone({ width, height, terrain })
  }

  function createBattle(setup: BattleSetup): ActionResult {
    const state: BattleState = {
      schema: 1,
      map: createMap(setup.map),
      veins: [],
      turn: 1,
      phase: 'player',
      units: [...createTeam(setup, 'player'), ...createTeam(setup, 'enemy')],
      canto: null,
      cadenza: null,
    }
    if (new Set(state.units.map((u) => u.id)).size !== state.units.length)
      throw new IllegalActionError('two units have the same id')
    for (const support of setup.supports ?? [])
      if (!setup.brigades) pair(state.units, support)
    for (const team of ['player', 'enemy'] as const) appoint(state, setup, team)
    if (setup.reinforcements?.length) {
      const later = createTeam(
        // "reinforcements do not gain boosts from Legendary Effects"
        { ...setup, seasons: [], enemy: setup.reinforcements },
        'enemy',
      )
      state.reinforcements = later.map((unit, i) => {
        const { id = `reinforcement-${i + 1}`, turn } =
          setup.reinforcements![i]!
        return { turn, unit: { ...unit, id } }
      })
    }
    const summoned = (['player', 'enemy'] as const).flatMap((team) =>
      calledUnit(setup, team),
    )
    if (summoned.length > 0)
      state.reinforcements = [...(state.reinforcements ?? []), ...summoned]
    if (state.reinforcements) {
      const ids = [
        ...state.units,
        ...state.reinforcements.map(({ unit }) => unit),
      ].map((u) => u.id)
      if (new Set(ids).size !== ids.length)
        throw new IllegalActionError('two units have the same id')
    }
    const { raid, error } = createRaid(setup, state.map)
    if (error) throw new IllegalActionError(error)
    if (raid) {
      state.raid = raid
      raid.turnLimit += Math.max(
        0,
        ...state.units.flatMap((unit) =>
          mapEffects(world(state), unit, 'turn_limit').map((e) => e.value),
        ),
      )
    }
    const domains = createDomains(state.map)
    if (domains) state.domains = domains
    for (const team of ['player', 'enemy'] as const)
      createBrigade(state, setup, team)
    const everybody = [
      ...state.units,
      ...Object.values(domains?.brigades ?? {}).flatMap((b) => b.units),
    ].map((u) => u.id)
    if (setup.supports?.some((s) => !everybody.includes(s.units[0])))
      throw new IllegalActionError(
        'Ally Support is between two units of a team',
      )
    for (const unit of state.units) checkSpace(state, unit, unit.position)
    const events: BattleEvent[] = []
    startPhase(state, events)
    return { state, events }
  }

  /** What the unit has now, of this kind, for its movement and the traps. */
  function mapEffects<T extends MapEffect['type']>(
    w: World,
    unit: UnitState,
    type: T,
  ): Extract<MapEffect, { type: T }>[] {
    return w
      .rules(unit)
      .filter(
        (rule) =>
          rule.when === 'map' &&
          rule.effect.type === type &&
          w.applies(rule, unit) === true,
      )
      .map(({ effect }) => effect as Extract<MapEffect, { type: T }>)
  }

  const positionsOf = ({ units }: BattleState) =>
    new Map(units.filter((u) => u.hp > 0).map((u) => [u.id, u.position]))

  /**
   * The raiders which ended a movement on a trap, since they were at these positions. Returns the kind of the trap for
   * those it catches. It only ends the action of the unit which acts: an ally it moved can still act (in game).
   */
  function springTraps(
    state: BattleState,
    before: Map<string, Position>,
    events: BattleEvent[],
    acting: string,
  ): Map<string, TrapKind> {
    const caught = new Map<string, TrapKind>()
    for (const unit of state.units) {
      const { id, team, position: at } = unit
      const from = before.get(id)
      if (unit.hp <= 0 || team !== 'player' || !from || !distance(from, at))
        continue
      const trap = state.raid?.traps.find(
        (t) => !t.spent && distance(t.at, at) === 0,
      )
      if (!trap) continue
      const { kind } = trap
      const w = world(state)
      const power = trapPower(trap)
      const less = mapEffects(w, unit, 'reduce_trap_condition')
      const limit =
        power -
        Math.max(0, ...less.filter((e) => !e.stacks).map((e) => e.hp)) -
        less.filter((e) => e.stacks).reduce((sum, e) => sum + e.hp, 0)
      const result = trap.decoy
        ? 'decoy'
        : mapEffects(w, unit, 'disarm_trap').some(
              ({ traps, maxLevel = Infinity }) =>
                traps.includes(kind) && trapLevel(trap) <= maxLevel,
            )
          ? 'disarmed'
          : kind === 'Hex' && unit.hp > limit
            ? 'resisted'
            : 'triggered'
      // even by a unit with too many HP for it (in game)
      trap.spent = true
      events.push({ type: 'trap', unit: id, at: { ...at }, kind, result })
      if (result !== 'triggered') continue
      caught.set(id, kind)
      if (id === acting) {
        if (!unit.acted) finishAction(unit)
        unit.cantoUsed = true
      }
      const skillId = `${kind} Trap`
      for (const hit of w.living) {
        if (distance(hit.position, at) > TRAP_REACH[kind]) continue
        if (kind === 'Bolt' && !w.hasEffect(hit, 'no_damage_outside_combat')) {
          const from = hit.hp
          hit.hp = Math.max(1, from - power)
          if (hit.hp !== from)
            events.push({
              type: 'hp_changed',
              unit: hit.id,
              by: id,
              skillId,
              from,
              to: hit.hp,
            })
        }
        const status = 'Gravity'
        if (
          kind === 'Heavy' &&
          hit.hp <= power &&
          !hit.negativeStatuses.includes(status) &&
          !w.isImmune(hit, status)
        ) {
          hit.negativeStatuses.push(status)
          events.push({
            type: 'status',
            unit: hit.id,
            by: id,
            skillId,
            status,
            positive: false,
          })
        }
      }
    }
    return caught
  }

  /** The trap ends the action of the unit, without Canto, but the effects "after unit acts" trigger (in game). */
  function trapped(state: BattleState, unit: UnitState, events: BattleEvent[]) {
    if (state.canto?.curbed) uncurbCanto(unit)
    state.canto = null
    endStyle(state, unit, events)
    actionOver(state, unit, events)
  }

  /** The unit moves before it acts: a trap cancels what it was about to do, and its Canto. */
  function isTrapped(
    state: BattleState,
    unit: UnitState,
    from: Position,
    events: BattleEvent[],
  ): boolean {
    const { id } = unit
    if (!springTraps(state, new Map([[id, from]]), events, id).has(id))
      return false
    trapped(state, unit, events)
    return true
  }

  /** Whether one of these statuses has this effect. */
  const statusHas = (statuses: string[], type: Effect['type']): boolean =>
    statuses.some((name) =>
      db.status(name)?.rules.some(({ effect }) => effect.type === type),
    )

  /** The statuses which go with those neutralized: Schism takes Pathfinder away. */
  function withTheirs(unit: UnitState, statuses: string[]): string[] {
    const others = statuses.flatMap((name) =>
      (db.status(name)?.rules ?? []).flatMap(({ effect }) =>
        effect.type === 'removed_together' ? effect.statuses : [],
      ),
    )
    const own = [...unit.positiveStatuses, ...unit.negativeStatuses]
    return [
      ...statuses,
      ...others.filter((s) => own.includes(s) && !statuses.includes(s)),
    ]
  }

  function removeStatuses(unit: UnitState, statuses: string[]) {
    // Grand Strategy: the penalties it kept go with it
    if (statusHas(statuses, 'keep_stat_penalties')) unit.penalties = zero()
    const without = (list: string[]) =>
      list.filter((s) => !statuses.includes(s))
    unit.positiveStatuses = without(unit.positiveStatuses)
    unit.negativeStatuses = without(unit.negativeStatuses)
  }

  function startPhase(state: BattleState, events: BattleEvent[]) {
    events.push({ type: 'phase_started', turn: state.turn, phase: state.phase })
    state.defeats = []
    state.combats = 0
    if (state.phase === 'player') {
      delete state.usedByTeam
      reinforce(state, events)
    }
    callUnits(state, events)
    for (const unit of state.units) {
      if (state.phase === 'player') {
        unit.combats = { own: 0, foe: 0 }
        unit.foesFought = []
        unit.assists = { used: 0, received: 0 }
        unit.usedThisTurn = []
        unit.actedThisTurn = false
        unit.timesActed = 0
        unit.hitByArea = false
        unit.specialThisTurn = false
      }
      unit.usedThisTurn = unit.usedThisTurn.filter(
        (key) => !key.endsWith(PER_PHASE),
      )
      if (unit.team !== state.phase) {
        delete unit.extraAction
        continue
      }
      unit.acted = false
      unit.cantoUsed = false
      unit.bonuses = zero()
      removeStatuses(unit, unit.positiveStatuses)
    }
    for (const vein of state.veins) if (vein.team === state.phase) vein.turns--
    state.veins = state.veins.filter((v) => v.turns > 0)
    const run = (
      own: When[],
      foe: When[],
      hurt?: Hurt[],
      others: Moment[] = [],
    ) =>
      runMoment(
        state,
        events,
        [
          ...state.units.flatMap((unit) =>
            (unit.team === state.phase ? own : foe).map((when) => ({
              unit,
              when,
            })),
          ),
          ...others,
        ],
        { hurt },
      )
    const stopped = state.units.filter(
      (unit) =>
        unit.team === state.phase &&
        world(state).hasStatus(unit, 'False Start'),
    )
    run(
      ['turn_start', 'phase_start'],
      ['phase_start', 'foe_phase_start'],
      veinDamage(state),
      [...structureMoments(state, world(state)), ...baseMoments(state)],
    )
    const shot = catapultTargets(state, canBeDestroyed)
    if (shot) removeStructures(state, shot.gone, shot.by, shot.by, events)
    const marker = events.push({ type: 'after_start_of_turn' })
    run(
      ['turn_start_late', 'phase_start_late'],
      ['phase_start_late', 'foe_phase_start_late'],
    )
    // once False Start is neutralized, the healing and damage it stopped
    const freed = stopped.filter(
      (unit) => !world(state).hasStatus(unit, 'False Start'),
    )
    if (freed.length > 0)
      runMoment(
        state,
        events,
        freed.map((unit) => ({ unit, when: 'turn_start' })),
        { only: ['heal', 'hurt'] },
      )
    closeFence(state, events)
    if (events.length === marker) events.pop()
  }

  /** Safety Fence: the turn of the defenders is over before they act, whatever protects their actions. */
  function closeFence(state: BattleState, events: BattleEvent[]) {
    if (!state.raid) return
    const w = world(state)
    const m = movement(state)
    const fence = closedFence(state, (raider) =>
      w
        .foes(raider)
        .some((foe) =>
          m
            .destinations(foe)
            .some(({ to }) => w.canHit(foe, to, raider.position)),
        ),
    )
    if (!fence) return
    for (const unit of w.living) {
      if (unit.team !== 'enemy' || unit.acted) continue
      finishAction(unit)
      unit.timesActed!--
      events.push({
        type: 'action_ended',
        unit: unit.id,
        skillId: fence.name,
      })
    }
  }

  /** The heroes of the Calling Circles, on the circle or on the nearest free space; without any, they never come. */
  function callUnits(state: BattleState, events: BattleEvent[]) {
    const { phase, turn } = state
    const isDue = (r: { turn: number; unit: UnitState; calledBy?: string }) =>
      r.calledBy !== undefined && r.unit.team === phase && r.turn <= turn
    const due = state.reinforcements?.filter(isDue) ?? []
    if (due.length === 0) return
    state.reinforcements = state.reinforcements!.filter((r) => !isDue(r))
    if (state.reinforcements.length === 0) delete state.reinforcements
    for (const { unit, calledBy } of due) {
      // its team already lost
      if (!state.units.some((u) => u.team === phase && u.hp > 0)) continue
      const m = movement(state)
      const free = spacesOf(state.map, (p) => m.canStay(unit, p))
      const at = arrival(state, unit.position, free)
      if (!at) continue
      unit.position = { ...at }
      if (phase === 'player') unit.extraAction = calledBy!
      state.units.push(unit)
      events.push({ type: 'reinforcement', unit: unit.id, at: { ...at } })
    }
  }

  /** The other action of a unit which came on a Calling Circle, unless its skills already gave one. */
  function useExtraAction(unit: UnitState, events: BattleEvent[]) {
    const skillId = unit.extraAction
    if (!skillId || !unit.acted || unit.hp <= 0) return
    delete unit.extraAction
    unit.acted = false
    const by = unit.id
    events.push({ type: 'another_action', unit: unit.id, by, skillId })
  }

  /** The enemies which come on this turn, or could not come before. */
  function reinforce(state: BattleState, events: BattleEvent[]) {
    const isFree = ({ position }: UnitState) =>
      state.units.every((u) => u.hp <= 0 || distance(u.position, position) > 0)
    state.reinforcements = state.reinforcements?.filter(
      ({ turn, unit, calledBy }) => {
        if (calledBy) return true
        if (turn > state.turn || !isFree(unit)) return true
        state.units.push(unit)
        events.push({
          type: 'reinforcement',
          unit: unit.id,
          at: { ...unit.position },
        })
        return false
      },
    )
    if (!state.reinforcements?.length) delete state.reinforcements
  }

  /** Divine Veins which hurt the foes standing on them at the start of their phase. */
  function veinDamage(state: BattleState): Hurt[] {
    const w = world(state)
    return w.living
      .filter(
        (unit) =>
          unit.team === state.phase &&
          !w.hasEffect(unit, 'no_damage_outside_combat'),
      )
      .flatMap((unit) =>
        (w.veinOn(unit, 'foes')?.rules ?? []).flatMap(
          ({ effect, when, skillId }) =>
            effect.type === 'hurt' && when === 'foe_phase_start'
              ? {
                  unit,
                  value: w.value(effect.value, unit),
                  by: w.veinAt(unit.position)!.by,
                  skillId,
                }
              : [],
        ),
      )
  }

  /** False Start: only the transformation, the Duo Skills and the statuses still work at the start of a turn. */
  function isFalseStart(w: World, unit: UnitState, rule: Rule): boolean {
    return (
      TURN_STARTS.has(rule.when) &&
      !['transform', 'duo_reset'].includes(rule.effect.type) &&
      !db.status(rule.skillId) &&
      w.hasStatus(unit, 'False Start')
    )
  }

  /** Run the effects of a moment outside combat. All are decided on the state before any of them applies. */
  function runMoment(
    state: BattleState,
    events: BattleEvent[],
    moments: Moment[],
    {
      combat,
      hurt = [],
      assist,
      spared,
      before,
      rewarded,
      afterMoves,
      only,
    }: MomentOptions = {},
  ) {
    const w = world(state)
    w.assist = assist ?? null
    const apply: (() => void)[] = []
    /** After all the other changes of the Special cooldowns. */
    const resets: (() => void)[] = []
    const veins: VeinSpace[] = []
    /** The units under which a vein of their team disappears. */
    const neutralized: UnitState[] = []
    /** Penalties which do not take effect at this moment. */
    const resisted = new Map<UnitState, Set<string>>()
    /** Healing and damage of the moment are added up; damage alone never defeats a unit. */
    const hp = new Map<
      UnitState,
      { delta: number; by: string; skillId: string }
    >()

    /** Undone when False Start comes at this same moment: these effects are the last to apply. */
    const start: { unit: UnitState; undo: () => void }[] = []

    for (const { unit, value, by, skillId } of hurt)
      hp.set(unit, { delta: -value, by, skillId })

    type Turn = { unit: UnitState; when: When; foe?: UnitState; rules: Rule[] }
    const turns = moments.flatMap(({ unit, when, foe, rules: own }): Turn[] => {
      if (own) return [{ unit, foe, when, rules: own }]
      if (foe && when === 'after_combat')
        return [{ unit, foe, when, rules: w.combatRules(unit, foe) }]
      const rules = w
        .rules(unit)
        .filter(
          (r) =>
            r.when === when &&
            !isFalseStart(w, unit, r) &&
            !w.isSpent(r, unit) &&
            (!only || only.includes(r.effect.type)),
        )
      return [
        { unit, foe, when, rules: rules.filter((r) => !r.group) },
        // "at start of turn, for allies within 2 spaces": each of them has the effect
        ...rules.flatMap((rule) =>
          rule.group && unit.hp > 0
            ? w.targets(rule.group, unit).map((member) => ({
                unit: member,
                foe,
                when,
                rules: [w.bind(rule, unit, foe)],
              }))
            : [],
        ),
      ]
    })
    for (const { unit, when, foe, rules } of turns) {
      if (unit.hp <= 0 && !rules.some((r) => r.evenDefeated)) continue
      let transforms: boolean | undefined
      const spent = new Set<string>()
      const late =
        when === 'after_combat' && unit === rewarded ? actionRules(rules) : []
      const foiled = foiledThefts(
        w,
        rules.filter((r) => !!r.afterMoves === !!afterMoves),
        { unit, when, foe, combat },
      )
      if (foiled.size > 0) {
        const { bonuses, positiveStatuses: statuses } = structuredClone(unit)
        apply.push(() => {
          removeStatuses(unit, statuses)
          for (const stat of COMBAT_STATS)
            if (unit.bonuses[stat] === bonuses[stat]) unit.bonuses[stat] = 0
          events.push({
            type: 'stripped',
            unit: unit.id,
            by: unit.id,
            skillId: [...foiled][0]!,
            statuses,
            stats: true,
          })
        })
      }
      for (const rule of rules) {
        if (rule.when !== when || rule.charged || late.includes(rule)) continue
        if (!!rule.afterMoves !== !!afterMoves) continue
        if (
          foiled.has(rule.skillId) &&
          ['copy_statuses', 'strip'].includes(rule.effect.type)
        )
          continue
        if (unit.hp <= 0 && !rule.evenDefeated) continue
        const { effect, skillId } = rule
        const once = onceKey(rule)
        // the first part counts as the same use
        const before = afterMoves?.used.get(unit)
        const applies =
          !isUsedUp(rule, before ? { usedThisTurn: before } : unit) &&
          w.applies(rule, unit, foe, combat) === true
        // one use for all the effects of the skill at this moment
        if (applies && rule.oncePerTurn && !spent.has(once)) {
          spent.add(once)
          const { length = 0 } = before ?? []
          if (!before || !unit.usedThisTurn.slice(length).includes(once))
            apply.push(() => unit.usedThisTurn.push(once))
        }
        if (applies && rule.restTurns)
          apply.push(() => spend(state, unit, rule))
        if (effect.type === 'transform') transforms ||= w.transforms(unit)
        if (applies && effect.type === 'apply_vein') {
          const at = w.veinSpaces(effect.area, unit, foe).filter((p) => {
            const { broken } = terrainAt(state.map, p)
            const there = w.living.find((u) => distance(u.position, p) === 0)
            const has = (list: VeinSpace[]) =>
              list.some(
                (v) => v.vein === effect.notOnVein && distance(v.at, p) === 0,
              )
            return (
              state.map.terrain[p.y]![p.x] !== 'wall' &&
              !(effect.notOnBreakable && broken) &&
              !(effect.notOnWarps && isWarpSpace(state.map, p)) &&
              !(effect.notOnFoes && there && there.team !== unit.team) &&
              !has(state.veins) &&
              !has(veins)
            )
          })
          const { vein, turns } = effect
          const added = at.map((p) => ({
            at: p,
            vein,
            team: unit.team,
            by: unit.id,
            turns,
          }))
          veins.push(...added)
          if (at.length === 0) continue
          const by = unit.id
          const event: BattleEvent = { type: 'vein', by, skillId, vein, at }
          events.push(event)
          if (TURN_STARTS.has(when))
            start.push({
              unit,
              undo: () => {
                for (const v of added) veins.splice(veins.indexOf(v), 1)
                events.splice(events.indexOf(event), 1)
              },
            })
          continue
        }
        if (applies && effect.type === 'destroy_ice') {
          const { rows } = effect
          const at = w.veins
            .map((v) => v.at)
            .filter(
              (p) => w.isIced(unit, p) && w.inArea(unit.position, p, { rows }),
            )
          apply.push(() =>
            at.forEach((p) => breakSpace(state, unit, p, events)),
          )
        }
        if (applies && effect.type === 'raid_transform' && w.transforms(unit))
          transforms = true
        if (applies && effect.type === 'destroy_structure')
          apply.push(() => raze(state, unit, effect.structure, skillId, events))
        if (applies && effect.type === 'remove_vein') neutralized.push(unit)
        if (applies && effect.type === 'move_across')
          apply.push(() => moveAcross(state, unit, skillId, events))
        if (applies && effect.type === 'reset_weapon_uses')
          apply.push(() => {
            const { weapon } = unit.skills
            const used = state.usedOnMap?.[unit.team]
            if (used)
              state.usedOnMap![unit.team] = used.filter((id) => id !== weapon)
            if (weapon) delete unit.readyAt?.[weapon]
          })
        if (applies && effect.type === 'reset_once_per_turn') {
          const id = unit.skills[effect.slot]
          const keys = id ? db.skill(id).rules.map(onceKey) : []
          apply.push(() => {
            unit.usedThisTurn = unit.usedThisTurn.filter(
              (key) => !keys.includes(key),
            )
          })
        }
        if (!applies || !('target' in effect)) continue
        const targets = w
          .targets(effect.target, unit, foe)
          .filter((u) => u.hp > 0 && u !== spared)
        const source = { by: unit.id, skillId }
        for (const target of targets) {
          switch (effect.type) {
            case 'visible_stats': {
              const value = Math.abs(w.value(effect.value, unit, foe, combat))
              const { kind } = effect
              apply.push(() => {
                const current =
                  target[kind === 'bonus' ? 'bonuses' : 'penalties']
                const changed: Partial<CombatStats> = {}
                for (const stat of effect.stats) {
                  if (
                    kind === 'penalty' &&
                    (resisted.get(target)?.has(stat) ||
                      w.isImmune(target, 'Penalty'))
                  )
                    continue
                  // only the highest value counts
                  if (value <= current[stat]) continue
                  current[stat] = value
                  changed[stat] = value
                }
                if (Object.keys(changed).length > 0)
                  events.push({
                    type: 'stats_changed',
                    unit: target.id,
                    ...source,
                    kind,
                    stats: changed,
                  })
              })
              break
            }
            case 'cleanse': {
              const removed = withTheirs(
                target,
                target.negativeStatuses.slice(0, effect.statuses),
              )
              const { penalties } = structuredClone(target)
              if (
                removed.length === 0 &&
                !(effect.stats && Object.values(penalties).some((v) => v > 0))
              )
                break
              apply.push(() => {
                removeStatuses(target, removed)
                // a penalty of the same moment stays
                if (effect.stats)
                  for (const stat of COMBAT_STATS)
                    if (target.penalties[stat] === penalties[stat])
                      target.penalties[stat] = 0
                events.push({
                  type: 'cleansed',
                  unit: target.id,
                  ...source,
                  statuses: removed,
                  stats: effect.stats,
                })
              })
              break
            }
            case 'strip': {
              if (PROTECTED_MOMENTS.includes(when) && w.keepsBonuses(target))
                break
              const removed = target.positiveStatuses.slice(0, effect.statuses)
              // reversed by Panic, they are penalties
              const stats = effect.stats && !w.panicked(target)
              const { bonuses } = structuredClone(target)
              if (
                removed.length === 0 &&
                !(stats && Object.values(bonuses).some((v) => v > 0))
              )
                break
              apply.push(() => {
                removeStatuses(target, removed)
                if (stats)
                  for (const stat of COMBAT_STATS)
                    if (target.bonuses[stat] === bonuses[stat])
                      target.bonuses[stat] = 0
                events.push({
                  type: 'stripped',
                  unit: target.id,
                  ...source,
                  statuses: removed,
                  stats,
                })
              })
              break
            }
            case 'remove_status': {
              const { status } = effect
              if (!w.hasStatus(target, status)) break
              const statuses = withTheirs(target, [status])
              apply.push(() => {
                const positive = target.positiveStatuses.includes(status)
                removeStatuses(target, statuses)
                events.push({
                  type: positive ? 'stripped' : 'cleansed',
                  unit: target.id,
                  ...source,
                  statuses,
                  stats: false,
                })
              })
              break
            }
            case 'lower_highest_stats': {
              const shown = w.visibleStats(target)
              const read = (stat: CombatStat) =>
                shown[stat] - (stat === 'atk' ? effect.atkHandicap : 0)
              const least = COMBAT_STATS.map(read).sort((a, b) => b - a)[
                effect.count - 1
              ]!
              apply.push(() => {
                const changed: Partial<CombatStats> = {}
                for (const stat of COMBAT_STATS) {
                  if (
                    read(stat) < least ||
                    resisted.get(target)?.has(stat) ||
                    w.isImmune(target, 'Penalty')
                  )
                    continue
                  if (effect.value <= target.penalties[stat]) continue
                  target.penalties[stat] = effect.value
                  changed[stat] = effect.value
                }
                if (Object.keys(changed).length > 0)
                  events.push({
                    type: 'stats_changed',
                    unit: target.id,
                    ...source,
                    kind: 'penalty',
                    stats: changed,
                  })
              })
              break
            }
            case 'raise_bonuses': {
              const { bonuses } = structuredClone(target)
              apply.push(() => {
                const changed: Partial<CombatStats> = {}
                for (const stat of COMBAT_STATS) {
                  if (bonuses[stat] === 0) continue
                  const next = Math.min(
                    bonuses[stat] + effect.value,
                    effect.max,
                  )
                  if (next <= target.bonuses[stat]) continue
                  target.bonuses[stat] = next
                  changed[stat] = next
                }
                if (Object.keys(changed).length > 0)
                  events.push({
                    type: 'stats_changed',
                    unit: target.id,
                    ...source,
                    kind: 'bonus',
                    stats: changed,
                  })
              })
              break
            }
            // the bonuses of the same moment count
            case 'level_bonuses':
              resets.push(() => {
                const { bonuses } = target
                const best = Math.max(
                  ...COMBAT_STATS.map(
                    (stat) => w.counted(target, 'bonuses')[stat],
                  ),
                )
                const changed: Partial<CombatStats> = {}
                for (const stat of COMBAT_STATS)
                  if (bonuses[stat] < best) changed[stat] = bonuses[stat] = best
                if (Object.keys(changed).length > 0)
                  events.push({
                    type: 'stats_changed',
                    unit: target.id,
                    ...source,
                    kind: 'bonus',
                    stats: changed,
                  })
              })
              break
            case 'end_action':
              if (
                w.keepsAction(target) &&
                (target.team !== unit.team || db.status(skillId))
              )
                break
              apply.push(() => {
                if (target.acted) return
                finishAction(target)
                target.timesActed!--
                events.push({ type: 'action_ended', unit: target.id, skillId })
              })
              break
            case 'penalties_to_bonuses': {
              const { penalties } = structuredClone(target)
              apply.push(() => {
                const changed: Partial<CombatStats> = {}
                for (const stat of COMBAT_STATS) {
                  if (penalties[stat] === 0) continue
                  target.penalties[stat] = 0
                  if (penalties[stat] <= target.bonuses[stat]) continue
                  target.bonuses[stat] = penalties[stat]
                  changed[stat] = penalties[stat]
                }
                if (Object.keys(changed).length > 0)
                  events.push({
                    type: 'stats_changed',
                    unit: target.id,
                    ...source,
                    kind: 'bonus',
                    stats: changed,
                  })
              })
              break
            }
            case 'bonuses_to_penalties': {
              if (PROTECTED_MOMENTS.includes(when) && w.keepsBonuses(target))
                break
              // reversed by Panic, they are penalties already
              if (w.panicked(target)) break
              const { bonuses } = structuredClone(target)
              apply.push(() => {
                const changed: Partial<CombatStats> = {}
                for (const stat of COMBAT_STATS) {
                  // a bonus of the same moment stays
                  if (!bonuses[stat] || target.bonuses[stat] !== bonuses[stat])
                    continue
                  target.bonuses[stat] = 0
                  if (
                    bonuses[stat] <= target.penalties[stat] ||
                    w.isImmune(target, 'Penalty')
                  )
                    continue
                  target.penalties[stat] = bonuses[stat]
                  changed[stat] = bonuses[stat]
                }
                if (Object.keys(changed).length > 0)
                  events.push({
                    type: 'stats_changed',
                    unit: target.id,
                    ...source,
                    kind: 'penalty',
                    stats: changed,
                  })
              })
              break
            }
            case 'copy_statuses': {
              const from =
                effect.from === 'unit'
                  ? [unit]
                  : effect.from === 'map'
                    ? w.living.filter((u) => u !== target)
                    : w.targets(
                        effect.from === 'foe_with_most'
                          ? { who: 'foes', most_bonus_effects: true }
                          : effect.from,
                        unit,
                        foe,
                      )
              const copied = new Set(from.flatMap((u) => u.positiveStatuses))
              for (const status of effect.without ?? []) copied.delete(status)
              const bonuses = effect.withStats
                ? from.map((u) =>
                    effect.from === 'unit' && !assist
                      ? { ...u.bonuses }
                      : w.counted(u, 'bonuses'),
                  )
                : []
              apply.push(() => {
                const raised: Partial<CombatStats> = {}
                for (const stat of COMBAT_STATS) {
                  const value = Math.max(0, ...bonuses.map((b) => b[stat]))
                  if (value <= target.bonuses[stat]) continue
                  target.bonuses[stat] = value
                  raised[stat] = value
                }
                if (Object.keys(raised).length > 0)
                  events.push({
                    type: 'stats_changed',
                    unit: target.id,
                    ...source,
                    kind: 'bonus',
                    stats: raised,
                  })
                for (const status of copied) {
                  if (target.positiveStatuses.includes(status)) continue
                  target.positiveStatuses.push(status)
                  events.push({
                    type: 'status',
                    unit: target.id,
                    ...source,
                    status,
                    positive: true,
                  })
                }
              })
              break
            }
            case 'copy_penalties': {
              const { penalties, negativeStatuses } = structuredClone(unit)
              apply.push(() => {
                const changed: Partial<CombatStats> = {}
                for (const stat of COMBAT_STATS) {
                  const value = penalties[stat]
                  if (value <= target.penalties[stat]) continue
                  if (
                    resisted.get(target)?.has(stat) ||
                    w.isImmune(target, 'Penalty')
                  )
                    continue
                  target.penalties[stat] = value
                  changed[stat] = value
                }
                if (Object.keys(changed).length > 0)
                  events.push({
                    type: 'stats_changed',
                    unit: target.id,
                    ...source,
                    kind: 'penalty',
                    stats: changed,
                  })
                for (const status of negativeStatuses) {
                  if (
                    resisted.get(target)?.has(status) ||
                    w.isImmune(target, status) ||
                    target.negativeStatuses.includes(status)
                  )
                    continue
                  target.negativeStatuses.push(status)
                  events.push({
                    type: 'status',
                    unit: target.id,
                    ...source,
                    status,
                    positive: false,
                  })
                }
              })
              break
            }
            case 'another_action':
              apply.push(() => {
                if (!target.acted || target.team !== state.phase) return
                target.acted = false
                events.push({
                  type: 'another_action',
                  unit: target.id,
                  ...source,
                })
              })
              break
            case 'reset_duo':
              apply.push(() => {
                target.duoUsed = false
                events.push({ type: 'duo_ready', unit: target.id, skillId })
              })
              break
            case 'reset_style':
              apply.push(() => {
                target.styleReady = 1
              })
              break
            case 're_enable_canto':
              apply.push(() => {
                target.cantoUsed = false
              })
              break
            case 'swap_hp':
              for (const [u, other] of [
                [unit, target],
                [target, unit],
              ] as const) {
                const delta = Math.min(other.hp, u.stats.hp) - u.hp
                // Deep Wounds: the other unit still loses HP
                hp.set(u, {
                  delta: delta > 0 ? percentOf(delta, w.healRate(u)) : delta,
                  ...source,
                })
              }
              break
            case 'great_talent': {
              const max = target === unit ? effect.max : effect.maxAllies
              apply.push(() => {
                const changed: Partial<CombatStats> = {}
                for (const stat of effect.stats) {
                  const current = target.greatTalent[stat]
                  // a higher limit already used is kept
                  const next = Math.min(
                    current + Math.min(effect.value, 99 - target.stats[stat]),
                    Math.max(current, max),
                  )
                  if (next <= current) continue
                  target.greatTalent[stat] = next
                  target.stats[stat] += next - current
                  changed[stat] = next - current
                }
                if (Object.keys(changed).length > 0)
                  events.push({
                    type: 'stats_changed',
                    unit: target.id,
                    ...source,
                    kind: 'great_talent',
                    stats: changed,
                  })
              })
              break
            }
            case 'resist': {
              const names = resisted.get(target) ?? []
              resisted.set(
                target,
                new Set([...names, ...effect.stats, ...effect.statuses]),
              )
              break
            }
            case 'status':
              apply.push(() => {
                if (
                  (!effect.positive &&
                    resisted.get(target)?.has(effect.status)) ||
                  w.isImmune(target, effect.status, effect.positive)
                )
                  return
                const list = effect.positive
                  ? target.positiveStatuses
                  : target.negativeStatuses
                if (list.includes(effect.status)) return
                list.push(effect.status)
                events.push({
                  type: 'status',
                  unit: target.id,
                  ...source,
                  status: effect.status,
                  positive: effect.positive,
                })
              })
              break
            case 'cooldown': {
              const change = w.value(effect.value, unit, foe, combat)
              apply.push(() => {
                if (target.cooldown === null) return
                const from = target.cooldown
                target.cooldown = clamp(from + change, 0, w.maxCooldown(target))
                if (target.cooldown !== from)
                  events.push({
                    type: 'cooldown_changed',
                    unit: target.id,
                    ...source,
                    from,
                    to: target.cooldown,
                  })
              })
              break
            }
            case 'reset_cooldown':
              resets.push(() => {
                const from = target.cooldown
                const to = w.maxCooldown(target)
                if (from === null || from === to) return
                target.cooldown = to
                events.push({
                  type: 'cooldown_changed',
                  unit: target.id,
                  ...source,
                  from,
                  to,
                })
              })
              break
            case 'heal':
            case 'rehabilitate':
            case 'hurt': {
              if (
                effect.type === 'hurt' &&
                w.hasEffect(target, 'no_damage_outside_combat')
              )
                break
              const value =
                effect.type === 'rehabilitate'
                  ? effect.min + Math.max(0, target.stats.hp - 2 * target.hp)
                  : w.value(effect.value, unit, foe, combat)
              const entry = hp.get(target) ?? { delta: 0, ...source }
              // Life Unending: the Deep Wounds do not count for its own healing
              const rate = () =>
                target === unit &&
                rules.some(
                  (r) =>
                    r.when === when &&
                    r.skillId === skillId &&
                    r.effect.type === 'resist_wounds' &&
                    r.effect.percent === 100 &&
                    w.applies(r, unit, foe, combat) === true,
                )
                  ? 100
                  : target === unit || target === foe
                    ? (combat?.healRate(target.id) ?? w.healRate(target))
                    : w.healRate(target)
              const delta =
                effect.type === 'hurt' ? -value : percentOf(value, rate())
              entry.delta += delta
              hp.set(target, entry)
              if (TURN_STARTS.has(when) && !db.status(skillId))
                start.push({ unit, undo: () => (entry.delta -= delta) })
            }
          }
        }
      }
      if (transforms !== undefined && transforms !== unit.transformed) {
        const transformed = transforms
        apply.push(() => {
          unit.transformed = transformed
          events.push({ type: 'transformed', unit: unit.id, transformed })
        })
      }
    }
    before?.()
    // those stopped before this moment are not among its effects
    const stopped = moments
      .map(({ unit }) => unit)
      .filter((unit) => w.hasStatus(unit, 'False Start'))
    ;[...apply, ...resets].forEach((run) => run())
    for (const { unit, undo } of start)
      if (!stopped.includes(unit) && w.hasStatus(unit, 'False Start')) undo()
    applyVeins(state, veins)
    // "application, destruction, and neutralization of the effect are processed in order"
    for (const { id, team, position } of neutralized) {
      const vein = state.veins.find((v) => distance(v.at, position) === 0)
      if (vein?.team !== team) continue
      state.veins = state.veins.filter((v) => v !== vein)
      events.push({
        type: 'vein_broken',
        by: id,
        at: { ...vein.at },
        vein: vein.vein,
        becomes: null,
      })
    }
    for (const [unit, { delta, by, skillId }] of hp) {
      const from = unit.hp
      unit.hp = clamp(from + delta, 1, unit.stats.hp)
      if (unit.hp !== from)
        events.push({
          type: 'hp_changed',
          unit: unit.id,
          by,
          skillId,
          from,
          to: unit.hp,
        })
    }
  }

  /**
   * The skills which would steal the bonuses of a unit with Drain Cancel: they do nothing, to anybody, and the thief
   * loses its own bonuses.
   */
  function foiledThefts(
    w: World,
    rules: Rule[],
    at: { unit: UnitState; when: When; foe?: UnitState; combat?: CombatView },
  ): Set<string> {
    const { unit, when, foe, combat } = at
    const active = rules.filter(
      (r) =>
        r.when === when &&
        !isUsedUp(r, unit) &&
        w.applies(r, unit, foe, combat) === true,
    )
    const strips = active.flatMap(({ skillId, effect }) =>
      effect.type === 'strip' ? [{ skillId, target: effect.target }] : [],
    )
    return new Set(
      strips
        .filter(
          ({ skillId, target }) =>
            active.some(
              (r) =>
                r.skillId === skillId &&
                r.effect.type === 'copy_statuses' &&
                r.effect.from !== 'unit' &&
                r.effect.from !== 'map',
            ) &&
            w
              .targets(target, unit, foe)
              .some((u) => w.hasEffect(u, 'prevent_bonus_theft')),
        )
        .map(({ skillId }) => skillId),
    )
  }

  /** Each ally next to the unit goes to the opposite space, when it is free before any of them moves. */
  function moveAcross(
    state: BattleState,
    unit: UnitState,
    skillId: string,
    events: BattleEvent[],
  ) {
    const m = movement(state)
    const { x, y } = unit.position
    const moves = world(state)
      .allies(unit)
      .filter((u) => distance(u.position, unit.position) === 1)
      .map((ally) => ({
        ally,
        to: { x: 2 * x - ally.position.x, y: 2 * y - ally.position.y },
      }))
      .filter(({ ally, to }) => isOnMap(state.map, to) && m.canStay(ally, to))
    for (const { ally, to } of moves) {
      const from = ally.position
      events.push({ type: 'moved', unit: ally.id, from, to, skillId })
      ally.position = to
    }
  }

  /** A vein replaces the one of the space; different ones at the same moment cancel each other. */
  function applyVeins(state: BattleState, veins: VeinSpace[]) {
    const isSame = (a: VeinSpace, b: VeinSpace) =>
      a.vein === b.vein && a.team === b.team
    const alone = veins.filter((v, i) =>
      veins.every(
        (o, j) =>
          o === v ||
          distance(o.at, v.at) > 0 ||
          // one of them is enough: the one which lasts longer, or the first
          (isSame(o, v) &&
            (o.turns < v.turns || (o.turns === v.turns && j > i))),
      ),
    )
    state.veins = [
      ...state.veins.filter(
        (v) => !alone.some((o) => distance(o.at, v.at) === 0),
      ),
      ...alone,
    ]
  }

  function checkSpace(state: BattleState, unit: UnitState, to: Position) {
    if (!isOnMap(state.map, to))
      throw new IllegalActionError(`(${to.x}, ${to.y}) is not on the map`)
    if (!movement(state).canStay(unit, to))
      throw new IllegalActionError(`(${to.x}, ${to.y}) is not free`)
  }

  function find(state: BattleState, id: string): UnitState {
    const unit = state.units.find((u) => u.id === id)
    if (!unit) throw new IllegalActionError(`unknown unit: ${id}`)
    if (unit.hp <= 0) throw new IllegalActionError(`${id} is defeated`)
    return unit
  }

  /** Move the unit in `state`, after checking it may act. */
  function moveUnit(
    state: BattleState,
    id: string,
    to: Position | undefined,
    events: BattleEvent[],
    /** The kind of action its Style is used for. */
    style?: 'attack' | 'assist' | 'break' | false,
  ): { unit: UnitState; spaces: number; made: MoveMade } {
    const unit = find(state, id)
    if (state.canto)
      throw new IllegalActionError(`${state.canto.unit} has to end its Canto`)
    if (state.cadenza)
      throw new IllegalActionError(
        `${state.cadenza.unit} has to use its Cadenza, or give it up`,
      )
    if (unit.team !== state.phase)
      throw new IllegalActionError(`it is not the phase of ${id}`)
    if (unit.acted) throw new IllegalActionError(`${id} has already acted`)
    if (style) {
      const error = styleError(state, unit, style)
      if (error) throw new IllegalActionError(error)
      const { name, skill } = world(state).style(unit)!
      unit.styleActive = true
      events.push({ type: 'style', unit: id, style: name, skillId: skill.id })
    }
    const m = movement(state)
    const made: MoveMade = {
      from: unit.position,
      to: to ? { ...to } : unit.position,
      cost: 0,
      warp: false,
      // "remaining movement granted from Canto is treated as 0"
      movement: world(state).activeStyle(unit)?.stationary
        ? 0
        : m.movement(unit),
      controlled: m.isControlled(unit),
    }
    const spaces = to ? distance(unit.position, to) : 0
    if (to && spaces > 0) {
      checkSpace(state, unit, to)
      const found = m.destinations(unit).find((d) => distance(d.to, to) === 0)
      if (!found)
        throw new IllegalActionError(`${id} cannot reach (${to.x}, ${to.y})`)
      made.cost = found.cost
      made.warp = found.warp
      events.push({
        type: 'moved',
        unit: id,
        from: unit.position,
        to: { ...to },
      })
      unit.position = { ...to }
    }
    return { unit, spaces, made }
  }

  /** Who attacks whom, once the unit has moved. */
  function aim(
    state: BattleState,
    action: Extract<Action, { type: 'attack' }>,
    events: BattleEvent[],
  ) {
    const { unit, spaces, made } = state.cadenza
      ? startCadenza(state, action)
      : moveUnit(
          state,
          action.unit,
          action.to,
          events,
          action.style && 'attack',
        )
    const target = find(state, action.target)
    if (target.team === unit.team)
      throw new IllegalActionError(`${target.id} is not a foe of ${unit.id}`)
    const w = world(state)
    if (w.range(unit) === 0)
      throw new IllegalActionError(`${unit.id} has no weapon`)
    if (!unit.cadenzaActive && !w.canHit(unit, unit.position, target.position))
      throw new IllegalActionError(
        `${target.id} is not in the range of ${unit.id}`,
      )
    return { unit, target, made, spaces }
  }

  /** The status of the target which cancels this attack: Foresight Snare, before the first combat of a phase. */
  function snare(
    state: BattleState,
    unit: UnitState,
    target: UnitState,
  ): string | null {
    const w = world(state)
    if (state.combats || w.hasEffect(unit, 'ignore_foresight_snare'))
      return null
    const found = w
      .rules(target)
      .find(
        ({ when, effect }) =>
          when === 'first_foe_attack' && effect.type === 'cancel_attack',
      )
    return found?.skillId ?? null
  }

  function fight(
    state: BattleState,
    { unit, target, made, spaces }: ReturnType<typeof aim>,
    events: BattleEvent[],
  ) {
    const w = world(state)
    const area = unit.cadenzaActive
      ? null
      : areaSpecial(w, unit, target, spaces, events)
    const savior = findSavior(w, movement(state), unit, target)
    if (!savior)
      return {
        unit,
        target,
        made,
        spaces,
        savior: null,
        ...resolveCombat(w, unit, target, spaces, area),
      }
    // it comes after the Special before combat, which hits the ally
    const use: SaviorUse = {
      ally: target,
      home: savior.position,
      hpBefore: target.hp,
    }
    if (area) hurtByArea(unit, target, area.damage, events)
    events.push({ type: 'savior', unit: savior.id, protects: target.id })
    savior.position = { ...target.position }
    return {
      unit,
      target: savior,
      made,
      spaces,
      savior: use,
      ...resolveCombat(w, unit, savior, spaces, area, use),
    }
  }

  /** The Special before combat, if it triggers: the other foes in its area lose HP now. */
  function areaSpecial(
    w: World,
    unit: UnitState,
    target: UnitState,
    spaces: number,
    events: BattleEvent[],
  ): AreaUse | null {
    const { special } = unit.skills
    if (!special || db.skill(special).special !== 'aoe') return null
    const damage = resolveAreaOfEffect(w, unit, target, spaces)
    if (damage === null) return null
    const others = w
      .foes(unit)
      .filter(
        (foe) =>
          foe !== target &&
          inSpecialArea(
            db.skill(special).areaShape,
            target.position,
            unit.position,
            foe.position,
          ) === true,
      )
      // all of them before anybody loses HP
      .map((foe) => ({
        foe,
        damage: resolveAreaOfEffect(w, unit, foe, spaces, true)!,
      }))
    target.hitByArea = true
    const splash = others.map(({ foe, damage }) => {
      const hpBefore = foe.hp
      hurtByArea(unit, foe, damage, events)
      return { unit: foe.id, damage, hpBefore, hpAfter: foe.hp }
    })
    return { damage, splash }
  }

  /** It never defeats. */
  function hurtByArea(
    unit: UnitState,
    foe: UnitState,
    damage: number,
    events: BattleEvent[],
  ) {
    foe.hitByArea = true
    const from = foe.hp
    foe.hp = Math.max(1, from - damage)
    if (foe.hp !== from)
      events.push({
        type: 'hp_changed',
        unit: foe.id,
        by: unit.id,
        skillId: unit.skills.special!,
        from,
        to: foe.hp,
      })
  }

  /** The unit attacks again, from where it is. */
  function startCadenza(
    state: BattleState,
    action: Extract<Action, { type: 'attack' }>,
  ): { unit: UnitState; spaces: number; made: MoveMade } {
    const { unit: id, targets, made, spaces } = state.cadenza!
    const unit = find(state, id)
    if (action.unit !== id)
      throw new IllegalActionError(
        `${id} has to use its Cadenza, or give it up`,
      )
    if (action.style || (action.to && distance(action.to, unit.position) > 0))
      throw new IllegalActionError(
        `${id} can neither move nor use its Style with Cadenza`,
      )
    if (!targets.includes(action.target))
      throw new IllegalActionError(
        `${action.target} is not in the area of the Cadenza of ${id}`,
      )
    unit.cadenzaActive = true
    return { unit, spaces, made }
  }

  /** Every effect whose area contains the target counts as used; those which repeat come back. */
  function useCadenza(state: BattleState, unit: UnitState, target: string) {
    const used = state.cadenza!.effects.filter((e) =>
      e.targets.includes(target),
    )
    for (const { skillId } of used) unit.usedThisTurn.push(cadenzaKey(skillId))
    state.cadenza = null
    return used.filter(({ effect }) => effect.repeats)
  }

  const cadenzaKey = (skillId: string) => `cadenza ${skillId}`

  /** The effects which let the unit attack again after this combat. */
  function cadenzas(
    state: BattleState,
    unit: UnitState,
    foe: UnitState,
    view: CombatView,
  ) {
    const w = world(state)
    return w
      .combatRules(unit, foe)
      .flatMap((rule) =>
        rule.effect.type === 'cadenza' &&
        w.applies(rule, unit, foe, view) === true
          ? [{ skillId: rule.skillId, effect: rule.effect }]
          : [],
      )
  }

  /** `at`: where the combat took place, before anybody moved. */
  function inCadenzaArea(
    w: World,
    { of, special, rangePlus, ...area }: CadenzaArea,
    unit: UnitState,
    at: { unit: Position; target: Position },
    foe: UnitState,
  ): boolean {
    if (special)
      return (
        inSpecialArea(
          db.skill(unit.skills.special!).areaShape,
          at.target,
          at.unit,
          foe.position,
        ) === true
      )
    if (rangePlus !== undefined) area.within = w.range(unit) + rangePlus
    return w.inArea(
      of === 'unit' ? unit.position : at.target,
      foe.position,
      area,
    )
  }

  /** After a combat: whether the unit can attack again, which it has to do or give up before anything else. */
  function enableCadenza(
    state: BattleState,
    unit: UnitState,
    effects: Omit<CadenzaState['effects'][number], 'targets'>[],
    at: { unit: Position; target: Position },
    { made, spaces }: Pick<CadenzaState, 'made' | 'spaces'>,
    events: BattleEvent[],
  ): boolean {
    if (unit.hp <= 0) return false
    const w = world(state)
    const enabled = effects
      .filter(({ skillId, effect }) => {
        const team = effect.shared
          ? state.units.filter((u) => u.team === unit.team)
          : [unit]
        const used = team
          .flatMap((u) => u.usedThisTurn)
          .filter((key) => key === cadenzaKey(skillId)).length
        return used < effect.uses
      })
      .map(({ skillId, effect }) => ({
        skillId,
        effect,
        targets: w
          .foes(unit)
          .filter(
            (foe) =>
              (!effect.fought || foe.fought || foe.hitByArea) &&
              inCadenzaArea(w, effect.area, unit, at, foe),
          )
          .map((foe) => foe.id),
      }))
      .filter(({ targets }) => targets.length > 0)
    const targets = [...new Set(enabled.flatMap((e) => e.targets))]
    if (targets.length === 0) return false
    state.cadenza = { unit: unit.id, targets, effects: enabled, made, spaces }
    events.push({ type: 'cadenza', unit: unit.id, targets })
    return true
  }

  /** The unit does not attack again. */
  function giveUpCadenza(state: BattleState, events: BattleEvent[]) {
    const { unit, made } = state.cadenza!
    state.cadenza = null
    endAction(state, find(state, unit), made, events)
  }

  /** The space of the user is `at`; null when the Assist cannot be used from there. */
  function assistFrom(
    state: BattleState,
    user: UnitState,
    at: Position,
    target: UnitState,
  ): { usage: AssistUsage; moves: { unit: UnitState; to: Position }[] } | null {
    if (!user.skills.assist) return null
    const skill = db.skill(user.skills.assist)
    const usage = skill.assist!
    const w = world(state)
    const area = w.activeStyle(user)?.assistArea
    if (
      target.id === user.id ||
      target.team !== user.team ||
      target.hp <= 0 ||
      !(area
        ? w.inArea(at, target.position, area)
        : distance(at, target.position) === skill.range) ||
      w.hasStatus(user, 'Isolation') ||
      w.hasStatus(target, 'Isolation')
    )
      return null
    // "if target ally has already acted, grants another action": useful before too
    const refreshes = skill.rules.some(
      (r) =>
        r.effect.type === 'another_action' &&
        r.if.length === 0 &&
        r.effect.target.who === 'foe',
    )
    if (usage.notOnRefreshers && w.isRefresher(target)) return null
    const heals = usage.kinds.includes('heal')
    const others = skill.rules.some(
      ({ when, effect }) =>
        when === 'assist' &&
        ![
          'heal',
          'rehabilitate',
          'hurt',
          'another_action',
          're_enable_canto',
        ].includes(effect.type),
    )
    // nothing to do: an ally who can still act, or with all its HP
    if (!usage.move && !others) {
      if (refreshes && !target.acted) return null
      if (heals && target.hp === target.stats.hp) return null
    }
    if (!usage.move) return { usage, moves: [] }
    const moves = movement(state).assistMoves(usage.move, user, at, target)
    if (moves) return { usage, moves }
    // a staff heals even when nobody can move
    return heals
      ? {
          usage: {
            ...usage,
            kinds: usage.kinds.filter((k) => k !== 'movement'),
          },
          moves: [],
        }
      : null
  }

  function useAssist(
    state: BattleState,
    action: Extract<Action, { type: 'assist' }>,
    events: BattleEvent[],
  ) {
    if (state.canto) {
      useCantoAssist(state, action, events)
      return
    }
    const { unit, made } = moveUnit(
      state,
      action.unit,
      action.to,
      events,
      action.style && 'assist',
    )
    const target = find(state, action.target)
    const use = assistFrom(state, unit, unit.position, target)
    if (!use)
      throw new IllegalActionError(
        `${unit.id} cannot use its Assist on ${target.id} from there`,
      )
    if (isTrapped(state, unit, made.from, events)) return
    const before = positionsOf(state)
    const skillId = unit.skills.assist!
    events.push({ type: 'assist', unit: unit.id, target: target.id, skillId })
    for (const { unit: moved, to } of use.moves) {
      events.push({
        type: 'moved',
        unit: moved.id,
        from: moved.position,
        to,
        skillId,
      })
      moved.position = { ...to }
    }
    const w = world(state)
    const staff = w.hero(unit).weapon === 'Staff'
    const kinds = use.usage.kinds.filter(
      (k) => staff || (k !== 'heal' && k !== 'charge'),
    )
    const assist: AssistUse = {
      user: unit.id,
      target: target.id,
      kinds,
      restored: 0,
    }
    const hp = target.hp
    runMoment(state, events, [{ unit, when: 'assist', foe: target }], {
      assist,
      before: () => finishAction(unit),
    })
    assist.restored = Math.max(0, target.hp - hp)
    unit.assists.used++
    target.assists.received++
    const ready = unit.cooldown === 0
    runMoment(
      state,
      events,
      [
        { unit, when: 'after_assist', foe: target },
        // the target, and those whose skills are about the Assists of the others
        ...[target, ...w.allies(unit).filter((u) => u !== target)].map(
          (ally) => ({ unit: ally, when: 'after_assist' as const, foe: unit }),
        ),
      ],
      { assist },
    )
    w.assist = assist
    const frozen = w
      .rules(unit)
      .some(
        (rule) =>
          rule.effect.type === 'cooldown_frozen' &&
          w.applies(rule, unit, target) === true,
      )
    if (kinds.includes('charge') && !frozen && unit.cooldown !== null) {
      const special = db.skill(unit.skills.special!)
      const from = unit.cooldown
      if (!ready) unit.cooldown = Math.max(0, from - 1)
      else if (special.rules.some((r) => r.when === 'after_assist'))
        unit.cooldown = world(state).maxCooldown(unit)
      if (unit.cooldown !== from)
        events.push({
          type: 'cooldown_changed',
          unit: unit.id,
          by: unit.id,
          skillId,
          from,
          to: unit.cooldown,
        })
    }
    if (springTraps(state, before, events, unit.id).has(unit.id))
      trapped(state, unit, events)
    else endAction(state, unit, made, events)
  }

  /** What the unit can use after its Canto; with several such skills, nothing. */
  function cantoAssist(
    state: BattleState,
    unit: UnitState,
  ): NonNullable<CantoState['assist']> | undefined {
    const w = world(state)
    const rules = w
      .rules(unit)
      .filter((r) => r.when === 'map' && w.applies(r, unit) === true)
    const found = rules.flatMap(({ skillId, effect, ...rule }) => {
      if (effect.type !== 'canto_assist') return []
      const { range, move, otherCanto } = effect
      if (rule.oncePerTurn && unit.usedThisTurn.includes(cantoKey(skillId)))
        return []
      if (
        otherCanto &&
        !movement(state).hasGuidedCanto(unit) &&
        !rules.some((r) => r.effect.type === 'canto' && r.skillId !== skillId)
      )
        return []
      return { skillId, range, ...(move && { move }) }
    })
    return found.length === 1 ? found[0] : undefined
  }

  const cantoKey = (skillId: string) => `${skillId} canto`

  /** Null when it cannot be used from there; the target may be moved, or act again. */
  function cantoAssistFrom(
    state: BattleState,
    user: UnitState,
    at: Position,
    target: UnitState,
    assist: CantoState['assist'],
  ): { unit: UnitState; to: Position }[] | null {
    if (
      !assist ||
      target.id === user.id ||
      target.team !== user.team ||
      target.hp <= 0 ||
      distance(at, target.position) !== assist.range
    )
      return null
    if (!assist.move) return target.acted ? [] : null
    return movement(state).assistMoves(assist.move, user, at, target)
  }

  /** The end of a Canto; it is not an Assist skill for the others. */
  function useCantoAssist(
    state: BattleState,
    action: Extract<Action, { type: 'assist' }>,
    events: BattleEvent[],
  ) {
    const unit = cantoUnit(state, action.unit)
    const { assist } = state.canto!
    if (action.style)
      throw new IllegalActionError(`${unit.id} cannot use its Style now`)
    const from = unit.position
    moveInCanto(state, unit, action.to ?? from, events)
    const target = find(state, action.target)
    const moves = cantoAssistFrom(state, unit, unit.position, target, assist)
    if (!assist || !moves)
      throw new IllegalActionError(
        `${unit.id} cannot help ${target.id} from there`,
      )
    if (isTrapped(state, unit, from, events)) return
    const before = positionsOf(state)
    const { skillId } = assist
    events.push({ type: 'assist', unit: unit.id, target: target.id, skillId })
    for (const { unit: moved, to } of moves) {
      const from = moved.position
      events.push({ type: 'moved', unit: moved.id, from, to, skillId })
      moved.position = { ...to }
    }
    if (!assist.move) {
      target.acted = false
      const by = unit.id
      events.push({ type: 'another_action', unit: target.id, by, skillId })
    }
    unit.usedThisTurn.push(cantoKey(skillId))
    if (springTraps(state, before, events, unit.id).has(unit.id))
      trapped(state, unit, events)
    else endCanto(state, unit, events)
  }

  function cantoUnit(state: BattleState, id: string): UnitState {
    const { unit } = state.canto!
    if (id !== unit)
      throw new IllegalActionError(`${unit} has to end its Canto`)
    return find(state, unit)
  }

  function moveInCanto(
    state: BattleState,
    unit: UnitState,
    to: Position,
    events: BattleEvent[],
  ) {
    if (!state.canto!.to.some((p) => distance(p, to) === 0))
      throw new IllegalActionError(`${unit.id} cannot reach (${to.x}, ${to.y})`)
    const from = unit.position
    if (distance(from, to) > 0)
      events.push({ type: 'moved', unit: unit.id, from, to: { ...to } })
    unit.position = { ...to }
  }

  /** Hit and Run, Lunge...: the first skill which moves somebody. */
  function displace(
    state: BattleState,
    unit: UnitState,
    foe: UnitState,
    view: CombatView,
    events: BattleEvent[],
  ) {
    const w = world(state)
    if (w.activeStyle(unit)?.noDisplacement) return
    for (const [owner, other] of [
      [unit, foe],
      [foe, unit],
    ] as const) {
      if (owner.hp <= 0) continue
      const found = w
        .combatRules(owner, other)
        .flatMap((rule) =>
          rule.effect.type === 'displace' &&
          w.applies(rule, owner, other, view) === true
            ? [{ skillId: rule.skillId, kind: rule.effect.kind }]
            : [],
        )
      if (found.length === 0) continue
      const { skillId } = found[0]!
      const moves = movement(state).combatMoves(
        found.filter((f) => f.skillId === skillId).map((f) => f.kind),
        owner,
        other,
        w.partner(owner),
      )
      for (const { unit: moved, to } of moves ?? []) {
        events.push({
          type: 'moved',
          unit: moved.id,
          from: moved.position,
          to,
          skillId,
        })
        moved.position = { ...to }
      }
      return
    }
  }

  function uncurbCanto(unit: UnitState) {
    unit.negativeStatuses = unit.negativeStatuses.filter(
      (s) => s !== 'Canto Control',
    )
  }

  /** After Canto, or when the unit gives it up. */
  function endCanto(
    state: BattleState,
    unit: UnitState,
    events: BattleEvent[],
  ) {
    if (state.canto?.curbed) uncurbCanto(unit)
    state.canto = null
    runMoment(state, events, [{ unit, when: 'after_canto' }])
    actionOver(state, unit, events)
  }

  /** The effects of the unit, then those of its allies about its action. */
  function actionOver(
    state: BattleState,
    unit: UnitState,
    events: BattleEvent[],
  ) {
    runMoment(state, events, [{ unit, when: 'after_action' }])
    if (unit.hp > 0)
      runMoment(
        state,
        events,
        world(state)
          .allies(unit)
          .map((ally) => ({ unit: ally, when: 'ally_acts', foe: unit })),
      )
  }

  /** The effects of the others when a unit is defeated in combat, by one who started it or not. */
  function afterDefeats(
    state: BattleState,
    [attacker, defender]: [UnitState, UnitState],
    events: BattleEvent[],
  ) {
    const w = world(state)
    const moments = (
      defeated: UnitState,
      when: 'ally_defeated' | 'foe_defeated',
    ) =>
      defeated.hp > 0
        ? []
        : w.living
            .filter(
              (u) => (u.team === defeated.team) === (when === 'ally_defeated'),
            )
            .map((unit) => ({ unit, when, foe: defeated }))
    // both are about a combat which the attacker started
    runMoment(state, events, [
      ...moments(defender, 'ally_defeated'),
      ...moments(defender, 'foe_defeated'),
    ])
    for (const { hp, team } of [attacker, defender])
      if (hp === 0) state.defeats = [...(state.defeats ?? []), team]
  }

  function raze(
    state: BattleState,
    unit: UnitState,
    which: string,
    skillId: string,
    events: BattleEvent[],
  ) {
    if (!state.raid) return
    const gone = razed(state.raid, which, unit.position)
    removeStructures(state, gone, unit.id, skillId, events)
  }

  function removeStructures(
    state: BattleState,
    gone: RaidStructure[],
    by: string,
    skillId: string,
    events: BattleEvent[],
  ) {
    const { map } = state
    const raid = state.raid!
    raid.structures = raid.structures.filter((s) => !gone.includes(s))
    for (const { name, at } of gone) {
      map.terrain[at.y]![at.x] = 'plain'
      const type = 'structure_destroyed'
      events.push({ type, by, skillId, name, at: { ...at } })
    }
  }

  /** What the allies of both units do then, wherever these units are now. */
  function afterAllyCombat(
    state: BattleState,
    [attacker, defender]: [UnitState, UnitState],
    events: BattleEvent[],
  ) {
    const w = world(state)
    const about = (foe: UnitState, when: When) =>
      w.allies(foe).map((unit) => ({ unit, when, foe }))
    runMoment(state, events, [
      ...about(attacker, 'after_ally_attack'),
      ...about(defender, 'after_ally_defense'),
    ])
  }

  /** Share Spoils: the foe which the unit defeated gives it another action, before its own skills. */
  function spoils(
    state: BattleState,
    unit: UnitState,
    foe: UnitState,
    view: CombatView,
    events: BattleEvent[],
  ): boolean {
    if (foe.hp > 0 || unit.hp <= 0 || !unit.acted) return false
    const w = world(state)
    const used = state.usedByTeam?.[unit.team] ?? []
    const times = (status: string) =>
      Math.max(
        1,
        ...w.living
          .filter((u) => u.team === unit.team)
          .flatMap((u) => w.rules(u).map(({ effect }) => effect))
          .map((e) =>
            e.type === 'status_uses' && e.status === status ? e.times : 1,
          ),
      )
    const found = w
      .rules(foe)
      .filter(
        (rule) =>
          rule.when === 'defeated' && w.applies(rule, foe, unit, view) === true,
      )
    const rule =
      found.find((r) => !r.perTeam) ??
      found.find(
        ({ skillId }) =>
          used.filter((id) => id === skillId).length < times(skillId),
      )
    if (!rule) return false
    // with both statuses, both count as triggered
    const limited = found.filter((r) => r.perTeam).map((r) => r.skillId)
    if (limited.length > 0)
      state.usedByTeam = {
        ...state.usedByTeam,
        [unit.team]: [...used, ...limited],
      }
    unit.acted = false
    events.push({
      type: 'another_action',
      unit: unit.id,
      by: foe.id,
      skillId: rule.skillId,
    })
    return true
  }

  /** The rules which give another action to their unit, with the other effects of the same sentences. */
  function actionRules(rules: Rule[]): Rule[] {
    const same = (a: Rule, b: Rule) =>
      a.skillId === b.skillId &&
      a.oncePerTurn === b.oncePerTurn &&
      a.restTurns === b.restTurns &&
      JSON.stringify(a.if) === JSON.stringify(b.if)
    const actions = rules.filter(
      ({ when, effect }) =>
        when === 'after_combat' &&
        effect.type === 'another_action' &&
        effect.target.who === 'unit',
    )
    return rules.filter((rule) => actions.some((action) => same(action, rule)))
  }

  /** Galeforce: a Special which is ready once the other effects after combat are over. */
  function chargedAction(
    state: BattleState,
    unit: UnitState,
    foe: UnitState,
    view: CombatView,
    events: BattleEvent[],
  ) {
    if (unit.hp <= 0 || unit.cooldown !== 0) return
    const w = world(state)
    const rules = w.combatRules(unit, foe).filter((r) => r.charged)
    /** Requiem Dance gives the action to an ally. */
    const targets = ({ effect }: Rule) =>
      effect.type === 'another_action' || effect.type === 'status'
        ? w.targets(effect.target, unit, foe).filter((u) => u.hp > 0)
        : []
    const applies = (r: Rule) =>
      !isUsedUp(r, unit) && w.applies(r, unit, foe, view) === true
    const action = rules.find(
      (r) =>
        r.effect.type === 'another_action' &&
        applies(r) &&
        targets(r).some((u) => u.acted),
    )
    if (!action) return
    const { skillId } = action
    // all chosen before anything changes
    const helped = targets(action).filter((u) => u.acted)
    const statuses = rules
      .filter((r) => r.skillId === skillId && applies(r))
      .flatMap((r) => {
        const { effect } = r
        if (effect.type !== 'status') return []
        return targets(r).map((target) => ({ target, effect }))
      })
    if (action.oncePerTurn) unit.usedThisTurn.push(onceKey(action))
    unit.cooldown = w.maxCooldown(unit)
    const by = unit.id
    events.push({
      type: 'cooldown_changed',
      unit: unit.id,
      by,
      skillId,
      from: 0,
      to: unit.cooldown,
    })
    for (const target of helped) {
      target.acted = false
      events.push({ type: 'another_action', unit: target.id, by, skillId })
    }
    // Njörun's Zeal: what comes with it
    for (const { target, effect } of statuses) {
      const { status, positive } = effect
      const list = positive ? target.positiveStatuses : target.negativeStatuses
      if (list.includes(status) || w.isImmune(target, status, positive))
        continue
      list.push(status)
      events.push({
        type: 'status',
        unit: target.id,
        by,
        skillId,
        status,
        positive,
      })
    }
  }

  /** What kept a unit at 1 HP, and cannot do it again before some turns or on this map. */
  function spentBy(
    w: World,
    unit: UnitState,
    foe: UnitState,
    view: CombatView,
  ): Rule[] {
    if (!view.survived(unit.id)) return []
    return w
      .combatRules(unit, foe)
      .filter(
        (rule) =>
          (rule.oncePerMap || rule.restTurns) &&
          rule.effect.type === 'survive' &&
          w.applies(rule, unit, foe, view) === true,
      )
  }

  function spend(
    state: BattleState,
    unit: UnitState,
    { skillId, oncePerMap, restTurns }: Rule,
  ) {
    if (oncePerMap) {
      const used = (state.usedOnMap ??= {})
      used[unit.team] = [...(used[unit.team] ?? []), skillId]
    }
    if (restTurns)
      unit.readyAt = { ...unit.readyAt, [skillId]: state.turn + restTurns }
  }

  /** Canto Control from a foe around, as Canto triggers: it ends with this action (seen in game). */
  function curbCanto(
    state: BattleState,
    unit: UnitState,
    made: MoveMade,
    events: BattleEvent[],
  ): boolean {
    const status = 'Canto Control'
    const w = world(state)
    if (unit.negativeStatuses.includes(status) || w.isImmune(unit, status))
      return false
    if ((movement(state).canto(unit, made)?.length ?? 0) <= 1) return false
    for (const foe of w.foes(unit))
      for (const { effect, skillId } of w.rules(foe)) {
        if (effect.type !== 'curb_canto') continue
        if (distance(foe.position, unit.position) > effect.within) continue
        unit.negativeStatuses.push(status)
        events.push({
          type: 'status',
          unit: unit.id,
          by: foe.id,
          skillId,
          status,
          positive: false,
        })
        return true
      }
    return false
  }

  /** After an attack, an Assist or a hit on a structure: Canto if the unit has it, else the end of its action. */
  function endAction(
    state: BattleState,
    unit: UnitState,
    made: MoveMade,
    events: BattleEvent[],
  ) {
    endStyle(state, unit, events)
    useExtraAction(unit, events)
    const curbed =
      unit.hp > 0 &&
      unit.acted &&
      !unit.cantoUsed &&
      curbCanto(state, unit, made, events)
    const to =
      // with another action, Canto waits for its end
      unit.hp > 0 && unit.acted && !unit.cantoUsed
        ? movement(state)
            .canto(unit, made)
            ?.map((d) => d.to)
        : null
    const assist = to ? cantoAssist(state, unit) : undefined
    // without a space to go to, an ally to help is enough
    const helps = (at: Position) =>
      state.units.some((u) => cantoAssistFrom(state, unit, at, u, assist))
    if (to && (to.length > 1 || to.some(helps))) {
      unit.cantoUsed = true
      state.canto = {
        unit: unit.id,
        to,
        ...(assist && { assist }),
        ...(curbed && { curbed }),
      }
      events.push({ type: 'canto', unit: unit.id, to })
      runMoment(state, events, [{ unit, when: 'before_canto' }])
      return
    }
    // "after Canto (including cases where action is ended due to Canto Control)"
    const lost =
      unit.hp > 0 &&
      unit.acted &&
      !unit.cantoUsed &&
      movement(state).losesCanto(unit, made)
    if (curbed) uncurbCanto(unit)
    if (lost) {
      unit.cantoUsed = true
      endCanto(state, unit, events)
      return
    }
    actionOver(state, unit, events)
  }

  /** Why the unit cannot use its Style for this kind of action, or for any. */
  function styleError(
    state: BattleState,
    unit: UnitState,
    use?: 'attack' | 'assist' | 'break',
  ): string | null {
    const { id } = unit
    const w = world(state)
    const style = w.style(unit)
    if (!style) return `${id} has no Style`
    if (state.turn < Math.max(unit.styleReady, style.fromTurn))
      return `${id} cannot use its Style on this turn`
    if (
      (style.unitRange && style.unitRange !== w.range(unit)) ||
      !style.if.every((c) => w.check(c, unit) === true)
    )
      return `${id} does not meet the conditions of its Style`
    if (!use) return null
    const useful =
      use === 'break'
        ? !style.noStructures && !style.forAssist && style.range !== undefined
        : style.forAssist === (use === 'assist')
    return useful ? null : `${id} cannot use its Style for this action`
  }

  /** The action is over: its Style too. */
  function endStyle(
    state: BattleState,
    unit: UnitState,
    events: BattleEvent[],
  ) {
    const style = world(state).activeStyle(unit)
    unit.styleActive = false
    if (!style) return
    if (style.spends) unit.usedThisTurn.push(style.spends)
    const helped = events.find((e) => e.type === 'assist')?.target
    const others = events.some(
      (e) =>
        e.type === 'another_action' &&
        e.by === unit.id &&
        e.unit !== unit.id &&
        e.unit !== helped,
    )
    if (!style.cooldownIfAction || others)
      unit.styleReady = Math.max(unit.styleReady, state.turn + style.cooldown)
    if (style.kind === 'status') {
      const { id } = style.skill
      unit.positiveStatuses = unit.positiveStatuses.filter((s) => s !== id)
      events.push({
        type: 'stripped',
        unit: unit.id,
        by: unit.id,
        skillId: id,
        statuses: [id],
        stats: false,
      })
    }
  }

  function reach(state: BattleState, id: string): Reach {
    const unit = find(state, id)
    const m = movement(state)
    if (state.canto?.unit === id) {
      const { to, assist } = state.canto
      return {
        movement: m.movement(unit),
        moves: to.map((p) => ({ to: p, cost: 0, warp: false })),
        attacks: [],
        assists: state.units
          .map((u) => ({
            target: u.id,
            from: to.filter((p) => cantoAssistFrom(state, unit, p, u, assist)),
          }))
          .filter((a) => a.from.length > 0),
        breaks: [],
        duo: false,
        style: null,
      }
    }
    if (state.cadenza?.unit === id) {
      const from = [{ ...unit.position }]
      return {
        movement: m.movement(unit),
        moves: from.map((to) => ({ to, cost: 0, warp: false })),
        attacks: state.cadenza.targets.map((target) => ({ target, from })),
        assists: [],
        breaks: [],
        duo: false,
        style: null,
      }
    }
    const style = world(state).style(unit)
    const ready = style !== null && styleError(state, unit) === null
    const none = { moves: [], attacks: [], assists: [], breaks: [] }
    return {
      movement: m.movement(unit),
      ...options(state, unit),
      duo: duoError(state, unit) === null,
      style: style && {
        name: style.name,
        ready,
        ...usesLeft(unit, style),
        ...(ready ? styleOptions(state, unit, style) : none),
      },
    }
  }

  /** Light Eternal: the activations left, which its Style and its other action share. */
  function usesLeft(unit: UnitState, style: CompiledStyle): { uses?: number } {
    const left = style.if.flatMap((c) =>
      c.type === 'uses_left'
        ? [c.uses - unit.usedThisTurn.filter((k) => k === c.key).length]
        : [],
    )
    return left.length > 0 ? { uses: Math.max(0, Math.min(...left)) } : {}
  }

  function styleOptions(
    state: BattleState,
    unit: UnitState,
    style: CompiledStyle,
  ): Options {
    const user = { ...unit, styleActive: true }
    const found = options(
      { ...state, units: state.units.map((u) => (u === unit ? user : u)) },
      user,
    )
    const breaks = styleError(state, unit, 'break') === null
    return {
      ...found,
      attacks: style.forAssist ? [] : found.attacks,
      assists: style.forAssist ? found.assists : [],
      breaks: breaks ? found.breaks : [],
    }
  }

  function options(state: BattleState, unit: UnitState): Options {
    const w = world(state)
    const moves = movement(state).destinations(unit)
    const from = (at: Position) =>
      moves.filter((d) => w.canHit(unit, d.to, at)).map((d) => d.to)
    const breaks = spacesOf(state.map, (p) => isBreakable(state, unit, p)).map(
      (at) => ({ at, from: from(at) }),
    )
    return {
      moves,
      attacks: state.units
        .filter((u) => u.hp > 0 && u.team !== unit.team)
        .map((u) => ({ target: u.id, from: from(u.position) }))
        .filter((a) => a.from.length > 0),
      assists: state.units
        .map((u) => ({
          target: u.id,
          from: moves
            .filter((d) => assistFrom(state, unit, d.to, u))
            .map((d) => d.to),
        }))
        .filter((a) => a.from.length > 0),
      breaks: breaks.filter((b) => b.from.length > 0),
    }
  }

  /** A structure, or the ice of the foes; not under a unit, which is hit instead. */
  function isBreakable(state: BattleState, unit: UnitState, at: Position) {
    const w = world(state)
    const own = unit.team === 'player' ? 'offense' : 'defense'
    return (
      !w.living.some((u) => distance(u.position, at) === 0) &&
      !state.raid?.structures.some(
        (s) => s.side === own && distance(s.at, at) === 0,
      ) &&
      (terrainAt(state.map, at).broken !== undefined ||
        foeBase(state, unit.team, at) !== undefined ||
        w.isIced(unit, at))
    )
  }

  function breakSpace(
    state: BattleState,
    unit: UnitState,
    at: Position,
    events: BattleEvent[],
  ) {
    const w = world(state)
    const base = foeBase(state, unit.team, at)
    if (base) {
      const { kind, team } = base
      hitBase(state, base, unit.team)
      events.push({
        type: 'base_hit',
        by: unit.id,
        at: { ...at },
        kind,
        team: base.team,
        hp: base.hp,
        captured: base.team !== team,
      })
      return
    }
    if (!w.isIced(unit, at)) {
      const terrain = terrainAt(state.map, at).broken!
      state.map.terrain[at.y]![at.x] = terrain
      events.push({ type: 'broken', by: unit.id, at: { ...at }, terrain })
      if (state.raid)
        state.raid.structures = state.raid.structures.filter(
          (s) => distance(s.at, at) > 0,
        )
      return
    }
    const ice = w.veinAt(at)!
    const { becomes } = db.vein(ice.vein)!
    events.push({
      type: 'vein_broken',
      by: unit.id,
      at: { ...at },
      vein: ice.vein,
      becomes,
    })
    if (becomes) ice.vein = becomes
    else state.veins = state.veins.filter((v) => v !== ice)
  }

  /** Why the unit cannot use its Duo Skill now; it can even after its action. */
  function duoError(state: BattleState, unit: UnitState): string | null {
    const { id } = unit
    if (!unit.duoSkill) return `${id} has no Duo or Harmonized Skill`
    if (unit.team !== state.phase) return `it is not the phase of ${id}`
    if (state.canto) return `${state.canto.unit} has to end its Canto`
    if (state.cadenza)
      return `${state.cadenza.unit} has to use its Cadenza, or give it up`
    if (unit.duoUsed && !isIndulged(state, unit))
      return `${id} has already used its Duo Skill`
    if (isHindered(state, unit))
      return `Duo's Hindrance stops the Duo Skill of ${id}`
    const w = world(state)
    // "those skills can be used after unit has acted"
    if (!unit.acted && w.style(unit))
      return `${id} has a Style: its Duo Skill comes after its action`
    const { usableIf } = db.skill(unit.duoSkill)
    return usableIf.every((c) => w.check(c, unit) === true)
      ? null
      : `${id} does not meet the conditions of its Duo Skill`
  }

  function finishAction(unit: UnitState) {
    unit.acted = true
    unit.actedThisTurn = true
    unit.timesActed = (unit.timesActed ?? 0) + 1
    if (!statusHas(unit.positiveStatuses, 'keep_stat_penalties'))
      unit.penalties = zero()
    unit.negativeStatuses = []
  }

  function preview(
    state: BattleState,
    action: Extract<Action, { type: 'attack' }>,
  ): CombatForecast {
    const copy = structuredClone(state)
    const aimed = aim(copy, action, [])
    const { unit, target, made } = aimed
    const sprung = springTraps(
      structuredClone(copy),
      new Map([[unit.id, state.cadenza ? unit.position : made.from]]),
      [],
      unit.id,
    ).get(unit.id)
    const cancelledBy = sprung ? `${sprung} Trap` : snare(copy, unit, target)
    const { forecast } = fight(copy, aimed, [])
    return cancelledBy ? { ...forecast, cancelledBy } : forecast
  }

  function apply(previous: BattleState, action: Action): ActionResult {
    const state = structuredClone(previous)
    const events: BattleEvent[] = []

    switch (action.type) {
      case 'move': {
        if (state.canto) {
          const unit = cantoUnit(state, action.unit)
          const from = unit.position
          moveInCanto(state, unit, action.to, events)
          if (!isTrapped(state, unit, from, events))
            endCanto(state, unit, events)
          break
        }
        if (state.cadenza) {
          const { unit: id } = state.cadenza
          if (
            action.unit !== id ||
            distance(find(state, id).position, action.to) > 0
          )
            throw new IllegalActionError(
              `${id} has to use its Cadenza, or give it up`,
            )
          giveUpCadenza(state, events)
          break
        }
        const { unit, made } = moveUnit(state, action.unit, action.to, events)
        if (isTrapped(state, unit, made.from, events)) break
        finishAction(unit)
        runMoment(state, events, [{ unit, when: 'without_combat' }])
        actionOver(state, unit, events)
        break
      }
      case 'attack': {
        const aimed = aim(state, action, events)
        const isMoving = !state.cadenza
        if (isMoving && isTrapped(state, aimed.unit, aimed.made.from, events))
          break
        const before = positionsOf(state)
        const skillId = snare(state, aimed.unit, aimed.target)
        if (skillId) {
          const { unit, target } = aimed
          events.push({
            type: 'attack_cancelled',
            unit: unit.id,
            target: target.id,
            skillId,
          })
          finishAction(unit)
          runMoment(state, events, [
            { unit: target, when: 'first_foe_attack', foe: unit },
          ])
          endStyle(state, unit, events)
          actionOver(state, unit, events)
          break
        }
        const { unit, target, made, spaces, savior, forecast, view, used } =
          fight(state, aimed, events)
        const at = { unit: unit.position, target: target.position }
        const apart = distance(at.unit, at.target)
        const again = state.cadenza
          ? useCadenza(state, unit, action.target)
          : null
        events.push({ type: 'combat', forecast })
        for (const [u, side] of [
          [unit, forecast.attacker],
          [target, forecast.defender],
        ] as const) {
          u.hp = side.hpAfter
          u.cooldown = side.cooldownAfter
          if (u.hp === 0) events.push({ type: 'defeated', unit: u.id })
        }
        for (const u of [unit, target])
          for (const key of used.get(u.id) ?? [])
            for (const other of state.units)
              if (
                other === u ||
                (other.team === u.team && key.includes(PER_TEAM))
              )
                other.usedThisTurn.push(key)
        // before the effects of this combat, which last through the next action; Cadenza is not another action
        if (!again) finishAction(unit)
        const w = world(state)
        const spent = [
          ...spentBy(w, unit, target, view).map((r) => [unit, r] as const),
          ...spentBy(w, target, unit, view).map((r) => [target, r] as const),
        ]
        const rewarded = spoils(state, unit, target, view, events) ? unit : null
        const both = [
          { unit, when: 'after_combat', foe: target },
          { unit: target, when: 'after_combat', foe: unit },
        ] as const
        const options = { combat: view, spared: savior?.ally, rewarded }
        const usedBefore = new Map(
          [unit, target].map((u) => [u, [...u.usedThisTurn]]),
        )
        runMoment(state, events, [...both], options)
        chargedAction(state, unit, target, view, events)
        for (const [u, rule] of spent) spend(state, u, rule)
        afterDefeats(state, [unit, target], events)
        if (savior) target.position = savior.home
        else if (!again) displace(state, unit, target, view, events)
        runMoment(state, events, [...both], {
          ...options,
          afterMoves: { used: usedBefore },
        })
        afterAllyCombat(state, [unit, target], events)
        runMoment(
          state,
          events,
          state.units
            .filter((u) => before.has(u.id))
            .map((u) => ({ unit: u, when: 'after_team_combat' })),
        )
        const caught = springTraps(state, before, events, unit.id)
        // after the effects which ask whether this combat was the first
        unit.combats.own++
        target.combats.foe++
        unit.fought = target.fought = true
        state.combats = (state.combats ?? 0) + 1
        for (const u of [unit, target])
          u.specialThisTurn ||= view.triggered(u.id)
        unit.specialThisTurn ||= forecast.defender.aoeDamage !== null
        for (const [u, foe] of [
          [unit, target],
          [target, unit],
        ] as const)
          u.foesFought = [
            ...(u.foesFought ?? []),
            { foe: foe.id, own: u === unit, spaces: apart },
          ]
        const effects = again ?? cadenzas(state, unit, target, view)
        unit.cadenzaActive = false
        endStyle(state, unit, events)
        if (caught.has(unit.id)) {
          state.cadenza = null
          trapped(state, unit, events)
        } else if (
          !enableCadenza(state, unit, effects, at, { made, spaces }, events)
        )
          endAction(state, unit, made, events)
        break
      }
      case 'assist':
        useAssist(state, action, events)
        break
      case 'break': {
        const { unit, made } = moveUnit(
          state,
          action.unit,
          action.to,
          events,
          action.style && 'break',
        )
        const { at } = action
        if (!isOnMap(state.map, at) || !isBreakable(state, unit, at))
          throw new IllegalActionError(`(${at.x}, ${at.y}) is not breakable`)
        if (!world(state).canHit(unit, unit.position, at))
          throw new IllegalActionError(
            `(${at.x}, ${at.y}) is not in the range of ${unit.id}`,
          )
        if (isTrapped(state, unit, made.from, events)) break
        breakSpace(state, unit, at, events)
        finishAction(unit)
        runMoment(state, events, [{ unit, when: 'without_combat' }])
        endAction(state, unit, made, events)
        break
      }
      case 'duo': {
        const unit = find(state, action.unit)
        const error = duoError(state, unit)
        if (error) throw new IllegalActionError(error)
        const skillId = unit.duoSkill!
        recordDuo(state, unit, unit.duoUsed)
        unit.duoUsed = true
        events.push({ type: 'duo', unit: unit.id, skillId })
        const before = positionsOf(state)
        runMoment(state, events, [{ unit, when: 'duo' }])
        springTraps(state, before, events, unit.id)
        break
      }
      case 'end_phase':
        if (state.cadenza) giveUpCadenza(state, events)
        if (state.canto) {
          const unit = find(state, state.canto.unit)
          endCanto(state, unit, events)
        }
        for (const unit of state.units) {
          if (unit.team === state.phase && !unit.acted) finishAction(unit)
        }
        deploy(state, state.phase, events)
        if (state.phase === 'enemy') state.turn++
        state.phase = other(state.phase)
        startPhase(state, events)
        break
      default:
        throw new IllegalActionError(
          `unknown action: ${JSON.stringify(action satisfies never)}`,
        )
    }
    // the actions which end without Canto: a move, a cancelled attack, a trap
    if (!state.canto && !state.cadenza)
      for (const unit of state.units) useExtraAction(unit, events)
    return { state, events }
  }

  return { createBattle, preview, reach, apply, stats, allyBoosts }
}
