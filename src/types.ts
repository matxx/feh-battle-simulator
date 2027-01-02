/** Public types. Every state, action and event is plain JSON, so it can be stored or sent over HTTP. */
import type { MoveMade } from './movement.js'

export const STATS = ['hp', 'atk', 'spd', 'def', 'res'] as const
export type Stat = (typeof STATS)[number]
export type Stats = Record<Stat, number>
export const COMBAT_STATS = ['atk', 'spd', 'def', 'res'] as const
export type CombatStat = (typeof COMBAT_STATS)[number]
export type CombatStats = Record<CombatStat, number>

export const ELEMENTS = [
  'Fire',
  'Water',
  'Wind',
  'Earth',
  'Light',
  'Dark',
  'Astra',
  'Anima',
] as const
export type Element = (typeof ELEMENTS)[number]
export const SUPPORT_RANKS = ['C', 'B', 'A', 'S', 'S+'] as const
export type SupportRank = (typeof SUPPORT_RANKS)[number]

export type Team = 'player' | 'enemy'
export type MoveType = 'Infantry' | 'Armored' | 'Cavalry' | 'Flying'
export type Position = { x: number; y: number }

export type KitName = 'weapon' | 'prfs' | 'base'
export const KIT_NAMES: KitName[] = ['weapon', 'prfs', 'base']

export const SLOTS = [
  'weapon',
  'assist',
  'special',
  'passivea',
  'passiveb',
  'passivec',
  'sacredseal',
  'passivex',
] as const
export type Slot = (typeof SLOTS)[number]
export type SkillSet = Partial<Record<Slot, string>>

/** What a player did to a 5★ level 40 hero. */
export interface Build {
  /** 1 to 5; default: 5. */
  rarity?: number
  /** 1 to 40; default: 40. */
  level?: number
  /** 0 to 10. */
  merges?: number
  /** 0 to `maxDragonflowers` of the hero. */
  dragonflowers?: number
  /** The Asset and the Flaw: both, or none. */
  boon?: Stat
  bane?: Stat
  /** The Ascended Asset; never the same stat as the boon. */
  ascended?: Stat
  /** The Resplendent attire is owned. */
  resplendent?: boolean
  /** Rank of the Summoner Support. */
  support?: SupportRank
  /** Vignettes used, 0 to `maxVignettes` of the hero. */
  vignettes?: number
  /** An Aide's Essence was used. */
  essence?: boolean
  /** It gives stats only next to a Legendary or Mythic Hero of this element, during its season. */
  blessing?: Element
  /** The Emblem Hero engaged with this one, and its merges. */
  engage?: { hero: string; merges?: number }
  /** The Chosen Hero which grants its powers to this one, and its merges. */
  chosenBy?: { hero: string; merges?: number }
  /** The Entwined Hero whose Bouquet was given to this one. */
  bouquet?: string
}

/** Ally Support between two units of a team, by their ids. S+ needs an Entwined Hero, or a Bouquet, on one side. */
export interface AllySupport {
  units: [string, string]
  rank: SupportRank
}

export interface UnitSetup {
  /** Unique in the battle. Default: `<team>-<index>`. */
  id?: string
  /** `PID_...` */
  heroId: string
  skills: SkillSet
  position: Position
  /** Default: neutral, without merges nor Dragonflowers. */
  build?: Build
  /** Those of a unit of a map of the game: without its skills, instead of the ones which come from its build. */
  baseStats?: Stats
  /** Final stats as shown on the unit's page, instead of the ones which come from its build and skills. */
  stats?: Partial<Stats>
  hp?: number
  cooldown?: number
}

export type Terrain =
  | 'plain'
  | 'forest'
  | 'trench'
  | 'mountain'
  | 'water'
  | 'wall'
  /** Walls and structures which one hit, or two, destroy. */
  | 'breakable'
  | 'breakable_2'
  | 'defensive'
  | 'defensive_forest'
  | 'defensive_trench'
  /** Of Rival Domains. */
  | 'player_fortress'
  | 'enemy_fortress'
  | 'player_camp'
  | 'enemy_camp'

export interface BattleMap {
  width: number
  height: number
  /** `terrain[y][x]`; the row 0 is where player units start in the game, at the bottom. */
  terrain: Terrain[][]
}

/** A season of Aether Raids: Chaos ones exist besides those of the elements. */
export type RaidSeason = Element | 'Chaos'

export interface RaidStructure {
  /** Its name in the game: `Safety Fence (O)`. Nothing destroys a `Fortress`, an `Escape Ladder` or a `Calling Circle`. */
  name: string
  /** `offense`: of the raiders. */
  side: 'offense' | 'defense'
  at: Position
  /** Only a `structure` counts for the skills which count them. Default: `structure`. */
  kind?: 'structure' | 'resource' | 'ornament'
  /** Default: the highest one. */
  level?: number
}

export type TrapKind = 'Bolt' | 'Heavy' | 'Hex'

export interface RaidTrap {
  kind: TrapKind
  at: Position
  /** Default: the highest one. */
  level?: number
  /** It looks like a trap, and does nothing. */
  decoy?: boolean
}

/** The raiders are the team `player`, which plays first; the team `enemy` defends. */
export interface RaidSetup {
  /** Chaos season. Those of the elements are in `seasons`. */
  chaos?: boolean
  structures?: RaidStructure[]
  traps?: RaidTrap[]
  /** The hero of the reinforcement slot of each side: it comes on turn 3, on the Calling Circle of its side. */
  reinforcements?: Partial<
    Record<RaidStructure['side'], Omit<UnitSetup, 'position'>>
  >
}

export interface RaidState {
  seasons: RaidSeason[]
  /** The raiders have this many turns: for display, the engine does not end the battle. */
  turnLimit: number
  /** Those still standing. */
  structures: RaidStructure[]
  /** `spent`: triggered, disarmed or found to be a decoy. */
  traps: (RaidTrap & { spent?: boolean })[]
  /** The first Duo or Harmonized Skill of the raiders; `again`: used a second time with Duo's Indulgence. */
  firstDuo?: { unit: string; turn: number; again?: boolean }
}

/** A fortress or a camp of Rival Domains. */
export interface Base {
  at: Position
  kind: 'fortress' | 'camp'
  team: Team
  /** The hits left. */
  hp: number
}

/** The rest of a brigade, after the units on the map: they come when others are defeated, again and again. */
export interface BrigadeSetup {
  units: Omit<UnitSetup, 'position'>[]
  /** How many units of the team can be on the map. Default: as many as at the start. */
  limit?: number
}

export interface DomainsState {
  bases: Base[]
  /** For display: the engine does not end the battle. */
  turnLimit: number
  /** The team which destroyed a fortress; the engine does not end the battle. */
  winner?: Team
  /** `units`: the whole brigade as it comes on the map, in its order; `next`: the first one to look at. */
  brigades?: Partial<
    Record<Team, { units: UnitState[]; next: number; limit: number }>
  >
}

export interface BattleSetup {
  /** Default: 6×8, only plains. */
  map?: BattleMap
  /** The elements of the current seasons, for the blessings and the Chosen Heroes. Default: none. */
  seasons?: Element[]
  /**
   * Arena, Arena Assault or Allegiance Battles: the Chosen Heroes grant more than stats there. The player controls
   * its own team only. Default: false.
   */
  arena?: boolean
  /** Aether Raids, with its structures and its traps. */
  aetherRaids?: RaidSetup
  /** At most one for each unit. */
  supports?: AllySupport[]
  /** Summoner Duels: the captain of each team, by its id, and the captain skill it has. */
  captains?: Partial<Record<Team, { unit: string; skill: string }>>
  player: UnitSetup[]
  enemy: UnitSetup[]
  /** Enemies which come at the start of a turn, from the second one. */
  reinforcements?: (UnitSetup & { turn: number })[]
  /** Rival Domains: on a map with the fortress of the team. */
  brigades?: Partial<Record<Team, BrigadeSetup>>
}

export interface UnitState {
  id: string
  team: Team
  heroId: string
  name: string
  skills: SkillSet
  position: Position
  /** Stats without bonuses and penalties. */
  stats: Stats
  level: number
  /** How many were used on the unit: some skills depend on it. */
  dragonflowers: number
  /** The part of `stats` which comes from the Legendary and Mythic Heroes of its team. */
  allyBoosts: Stats
  /** The id of its support partner. */
  partner: string | null
  partnerRank: SupportRank | null
  /** The Entwined Hero whose stats it gives with its Ally Support: itself, or the one of its Bouquet. */
  entwined: string | null
  /** The skill which enhances its Special, from an Emblem Hero. */
  emblemSkill: string | null
  /** A Chosen Hero boosts its combats with weapon-triangle advantage. */
  chosenPower: boolean
  /** Its Duo or Harmonized Skill, and whether it was used. */
  duoSkill: string | null
  duoUsed: boolean
  /** Of the captain of a team, in Summoner Duels. */
  captainSkill?: string
  /** The first turn its Style can be used again. */
  styleReady: number
  /** Its Style is used for the action under way. */
  styleActive: boolean
  hp: number
  /** Current Special cooldown, null without a Special. */
  cooldown: number | null
  bonuses: CombatStats
  penalties: CombatStats
  /** Status effects, by their name in the game. */
  positiveStatuses: string[]
  negativeStatuses: string[]
  /** Added to `stats` until the end of the battle. */
  greatTalent: CombatStats
  transformed: boolean
  acted: boolean
  /** Even when another action was granted since. */
  actedThisTurn: boolean
  /** How many times. */
  timesActed?: number
  /** Combats of the turn, by who started them. */
  combats: { own: number; foe: number }
  /** The same combats, with their foes and how far these were. */
  foesFought?: { foe: string; own: boolean; spaces?: number }[]
  /** It was in a combat of this battle. */
  fought: boolean
  /** An area-of-effect Special hit it this turn. */
  hitByArea: boolean
  /** The combat under way is a Cadenza of this unit. */
  cadenzaActive: boolean
  /** Canto triggers once per phase. */
  cantoUsed: boolean
  /** Its Special triggered in a combat of this turn. */
  specialThisTurn?: boolean
  /** Assists of the turn, used by the unit and used on it. */
  assists: { used: number; received: number }
  /** Effects "once per turn" which already triggered. */
  usedThisTurn: string[]
  /** The first turn when a skill which has to rest works again, by skill. */
  readyAt?: Record<string, number>
  /** A Calling Circle gives it another action on this turn. */
  extraAction?: string
}

/** A Divine Vein on a space. */
export interface VeinSpace {
  at: Position
  /** `Stone`, `Flame`... */
  vein: string
  /** The team which applied it, and the unit. */
  team: Team
  by: string
  /** It ends at the start of this many phases of its team. */
  turns: number
}

/** Where Cadenza can hit: around the unit, or around the target of the combat before it. */
export interface CadenzaArea {
  of: 'unit' | 'target'
  within?: number
  /** The Range of the unit, and this many more spaces. */
  rangePlus?: number
  square?: number
  cardinal?: boolean
  /** The area of the Special of the unit. */
  special?: boolean
}

export interface CadenzaEffect {
  type: 'cadenza'
  area: CadenzaArea
  /** Per turn. */
  uses: number
  /** Again after a Cadenza against a foe of its area. */
  repeats: boolean
  /** The uses are counted for the whole team. */
  shared: boolean
  /** Only the foes which were in a combat, or hit by an area-of-effect Special this turn. */
  fought: boolean
}

/** A unit can attack again after its combat. */
export interface CadenzaState {
  unit: string
  targets: string[]
  /** The effects which allow it, each with its own targets. */
  effects: { skillId: string; effect: CadenzaEffect; targets: string[] }[]
  /** The move before the first combat, and its spaces: the skills still read them. */
  made: MoveMade
  spaces: number
}

export interface BattleState {
  schema: 1
  map: BattleMap
  /** At most one on each space. */
  veins: VeinSpace[]
  turn: number
  phase: Team
  /** Defeated units stay in the list with 0 HP. */
  units: UnitState[]
  /** A unit has acted and may move again: only this move, or the end of the phase, comes next. */
  canto: CantoState | null
  /** Same with an attack: `attack` one of these targets, or `move` to its own position to give it up. */
  cadenza: CadenzaState | null
  /** The skills "once per map" each team has used. */
  usedOnMap?: Partial<Record<Team, string[]>>
  /** The effects limited to some uses per turn for a whole team, those of this turn. */
  usedByTeam?: Partial<Record<Team, string[]>>
  /** The units still to come. The enemies wait until their space is free. */
  reinforcements?: {
    turn: number
    unit: UnitState
    /** The Calling Circle it comes on, for either team; otherwise it is an enemy. */
    calledBy?: string
  }[]
  /** The teams which lost a unit during this phase. */
  defeats?: Team[]
  /** The combats of this phase. */
  combats?: number
  /** Only in Aether Raids. */
  raid?: RaidState
  /** Only on a map with fortresses or camps. */
  domains?: DomainsState
}

export type Action =
  /** Also the move of Canto; the unit stays there with its own position. */
  | { type: 'move'; unit: string; to: Position }
  /** `style`: with the Style of the unit, also for the next two. */
  | {
      type: 'attack'
      unit: string
      target: string
      to?: Position
      style?: boolean
    }
  /** `to`: where the unit goes first. */
  | {
      type: 'assist'
      unit: string
      target: string
      to?: Position
      style?: boolean
    }
  /** Hit a breakable space, or the ice of a Divine Vein. */
  | {
      type: 'break'
      unit: string
      at: Position
      to?: Position
      style?: boolean
    }
  /** Use the Duo or Harmonized Skill: the unit can still act. */
  | { type: 'duo'; unit: string }
  | { type: 'end_phase' }

/** What a unit can do from where it is. */
export type AssistMoveKind =
  'reposition' | 'push' | 'pivot' | 'draw_back' | 'swap'

export interface Reach extends Options {
  /** Spaces of normal movement. */
  movement: number
  /** Whether it can use its Duo or Harmonized Skill now. */
  duo: boolean
  /** Its Style, and what it can do with it: nothing while it is not `ready`. */
  style:
    | (Options & {
        name: string
        ready: boolean
        /** How many times it can still be used this turn, when the skill counts them. */
        uses?: number
      })
    | null
}

export interface CantoState {
  unit: string
  to: Position[]
  /** What the unit can use on an ally after this move, which ends its Canto: `assist` instead of `move`. */
  assist?: {
    skillId: string
    range: number
    /** Without it, another action for the ally. */
    move?: { kind: AssistMoveKind; spaces: number }
  }
  /** Canto Control came as Canto triggered: it ends with it. */
  curbed?: boolean
}

export interface Options {
  moves: { to: Position; cost: number; warp: boolean }[]
  /** The foes it can attack, and where from. */
  attacks: { target: string; from: Position[] }[]
  /** The allies it can use its Assist on, and where from. */
  assists: { target: string; from: Position[] }[]
  /** The breakable spaces it can hit, and where from. */
  breaks: { at: Position; from: Position[] }[]
}

export interface Strike {
  by: string
  /** More than the HP left when it defeats the unit hit, but only the HP lost when the unit survives with 1 HP. */
  damage: number
  /** The attacker's Special triggered. */
  special: boolean
  /** The defender's Special triggered. */
  shield: boolean
  /** The additional follow-up of Potent Follow. */
  potent: boolean
  /** HP of the unit hit, after the strike. */
  hpLeft: number
  healed: number
}

export interface CombatSide {
  id: string
  hpBefore: number
  hpAfter: number
  /** Damage of an area-of-effect Special, before combat. */
  aoeDamage: number | null
  /** Damage of one strike without Special, as in "12×2"; null when the unit cannot attack. */
  damage: number | null
  /** Planned strikes, even those a defeat cuts short. */
  strikes: number
  /** Percentage of the additional strike of Potent Follow, not counted in `strikes`. */
  potent: number | null
  /** Stats shown on the map (with bonuses and penalties). */
  visibleStats: CombatStats
  combatStats: CombatStats
  triangle: -1 | 0 | 1
  effective: boolean
  cooldownBefore: number | null
  cooldownAfter: number | null
}

/** What the game shows before a fight, and what happens in it. */
export interface CombatForecast {
  attacker: CombatSide
  defender: CombatSide
  /** The defender took the place of this ally, which only the Special before combat hits. */
  savior: { protects: string; hpBefore: number; hpAfter: number } | null
  /** The other foes which the Special before combat hits. */
  splash: { unit: string; damage: number; hpBefore: number; hpAfter: number }[]
  sequence: Strike[]
  /** The status, or the trap (`Bolt Trap`), which cancels this attack: the combat does not take place. */
  cancelledBy?: string
  /** Skill parts of both fighters which the engine does not execute. Empty: the result is complete. */
  ignored: IgnoredEffect[]
}

export interface IgnoredEffect {
  unit: string
  skillId: string
  skill: string
  text: string
  /** `map`: no direct effect on this combat; `note`: a detail of an effect which is executed. */
  kind: 'combat' | 'map' | 'note'
}

export type BattleEvent =
  | { type: 'phase_started'; turn: number; phase: Team }
  /** What follows, until the first action, comes "after start-of-turn skills trigger"; only when something does. */
  | { type: 'after_start_of_turn' }
  | { type: 'reinforcement'; unit: string; at: Position }
  /** `skillId`: moved by an Assist or after a combat. */
  | {
      type: 'moved'
      unit: string
      from: Position
      to: Position
      skillId?: string
    }
  | { type: 'savior'; unit: string; protects: string }
  | { type: 'combat'; forecast: CombatForecast }
  | {
      type: 'stats_changed'
      unit: string
      by: string
      skillId: string
      kind: 'bonus' | 'penalty' | 'great_talent'
      stats: Partial<CombatStats>
    }
  | {
      type: 'status'
      unit: string
      by: string
      skillId: string
      status: string
      positive: boolean
    }
  | {
      type: 'hp_changed'
      unit: string
      by: string
      skillId: string
      from: number
      to: number
    }
  | {
      type: 'cooldown_changed'
      unit: string
      by: string
      skillId: string
      from: number
      to: number
    }
  | {
      type: 'cleansed'
      unit: string
      by: string
      skillId: string
      statuses: string[]
      stats: boolean
    }
  /** Bonuses removed. */
  | {
      type: 'stripped'
      unit: string
      by: string
      skillId: string
      statuses: string[]
      stats: boolean
    }
  | { type: 'action_ended'; unit: string; skillId: string }
  /** Foresight Snare: no combat, and the action of the unit is over. */
  | { type: 'attack_cancelled'; unit: string; target: string; skillId: string }
  | { type: 'transformed'; unit: string; transformed: boolean }
  | { type: 'canto'; unit: string; to: Position[] }
  /** It can attack one of these foes again. */
  | { type: 'cadenza'; unit: string; targets: string[] }
  | { type: 'assist'; unit: string; target: string; skillId: string }
  | { type: 'duo'; unit: string; skillId: string }
  | { type: 'style'; unit: string; style: string; skillId: string }
  | { type: 'duo_ready'; unit: string; skillId: string }
  /** The unit can act again. */
  | { type: 'another_action'; unit: string; by: string; skillId: string }
  | { type: 'broken'; by: string; at: Position; terrain: Terrain }
  | {
      type: 'vein'
      by: string
      skillId: string
      vein: string
      at: Position[]
    }
  | {
      type: 'vein_broken'
      by: string
      at: Position
      vein: string
      /** The vein it leaves. */
      becomes: string | null
    }
  | { type: 'defeated'; unit: string }
  /** A hit on a fortress or a camp; `team`: whose it is now, `hp`: the hits left. */
  | {
      type: 'base_hit'
      by: string
      at: Position
      kind: Base['kind']
      team: Team
      hp: number
      captured: boolean
    }
  /** By a skill, or by the Catapult whose name is `by`; `broken` when a unit hits it. */
  | {
      type: 'structure_destroyed'
      by: string
      skillId: string
      name: string
      at: Position
    }
  /** The unit ended its movement on a trap. `triggered`: if it was acting, its action is over. `resisted`: too many HP for a Hex Trap. */
  | {
      type: 'trap'
      unit: string
      at: Position
      kind: TrapKind
      result: 'triggered' | 'resisted' | 'disarmed' | 'decoy'
    }

export interface ActionResult {
  state: BattleState
  events: BattleEvent[]
}
