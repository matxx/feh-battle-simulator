/**
 * Translate the parsed descriptions of feh-data-builder into rules the engine executes.
 *
 * Nothing is guessed: a part without an exact translation goes to `ignored`, with its text.
 */
import { describe } from './describe.js'
import type { RawSkill, RawSkillEffects } from './data.js'
import {
  greater,
  hasUnknown,
  parseValue,
  type Side,
  type Value,
  type ValueReader,
} from './values.js'
import {
  STATS,
  type AssistMoveKind,
  type CadenzaEffect,
  type CombatStat,
  type IgnoredEffect,
  type Slot,
  type Stat,
  type Stats,
} from './types.js'

export interface Target {
  /** `both`: the user of an Assist and its target. */
  who:
    | 'unit'
    | 'foe'
    | 'both'
    | 'allies'
    | 'foes'
    | 'nearest_foes'
    | 'nearest_allies'
    | 'giver'
  /** With `giver`, the owner of a skill which concerns another unit: set by `bind` in world.ts. */
  id?: string
  include?: Side | 'both'
  within?: number
  rows?: number
  cardinal?: boolean
  /** With `nearest_foes`: also the foes at this distance of them. */
  splash?: number
  /** With `splash`: only those with a Savior skill. */
  splashSavior?: boolean
  /** Center of the area, default `unit`; `another_foe`: those with another foe around. */
  of?: Side | 'both' | 'another_foe'
  /** Only the units with this status, or of this movement type. */
  status?: string | string[]
  move?: string | string[]
  /** Those with the fewest spaces to a foe. */
  closest_to_foes?: boolean
  /** The bottom of the map is the side of the raiders. */
  closest_to?: 'bottom_of_map'
  /** Only the units which acted this turn, even if they can act again. */
  acted_this_turn?: boolean
  /** Those with this percentage of their HP. */
  hp?: { op: Op; value: number }
  /** Neither the target of the Assist, nor units with Sing or Dance. */
  notTargetNorRefreshers?: boolean
  /** Only the units from a title of the owner. */
  same_title?: boolean
  /** Or, whatever their titles, those with this status. */
  or_status?: string
  /** Or, wherever they are, those with this status, or with this percentage of their HP. */
  or?: {
    status?: string
    hp?: { op: Op; value: number }
    support_partner?: boolean
    /** Those whose support partner is on the map. */
    support_pair?: boolean
  }
  /** Not those with this status. */
  without?: string
  /** Of one of these classes: weapons or movement types. */
  classes?: string[]
  /** In the area of the Special before combat of the unit. */
  special_area?: boolean
  /** Within a square of this size. */
  square?: number
  /** Within this many rows, or columns, across the whole map; both: a rectangle. */
  band?: { rows?: number; columns?: number }
  weapons?: string[]
  /** Of one of these weapons, or the support partner. */
  or_partner?: boolean
  /** That can equip Sing or Dance. */
  refresher?: boolean
  /** Only the units which have already acted, or not yet. */
  acted?: boolean
  yet_to_act?: boolean
  /** With an Emblem Hero. */
  engaged?: boolean
  /** With this Range. */
  range?: number
  /** Whose Special cooldown is this much under its maximum. */
  cooldown_from_max?: number
  /** The unit itself, without any other. */
  orUnit?: boolean
  /** Only the units with, for example, Res < unit's Res. */
  filter?: {
    stat: Stat
    op: Op
    /** Compared to this number, instead of the stat of the unit. */
    value?: number
    /** The maximum HP, not the current ones. */
    max_hp?: boolean
    /** Compared to the maximum HP of the unit. */
    than?: 'max_hp'
    plus?: number
    /** Added for each space between the two units. */
    per_space?: number
  }
  /** The support partner of the unit; `preferred`: or, without one on the map, the ally which the rest tells. */
  partner?: 'only' | 'preferred'
  /** The units with the highest total of these stats. */
  highest?: Stat[]
  /** Not the current HP. */
  maxHp?: boolean
  /** Stats of the start of the battle, instead of the ones shown now. */
  battle?: boolean
  /** The highest one is looked for within these spaces. */
  amongWithin?: number
  /** Nobody when two units have the highest stats. */
  onlyOne?: boolean
  /** The allies with this status, and the support partner. */
  partnerOrStatus?: string
  /** Never cavalry with Range = 2. */
  notRangedCavalry?: boolean
  /** The ones of the area with the lowest total of these stats; `by_range`: among those with the same Range. */
  lowest?: Stat[]
  by_range?: boolean
  /** With `lowest`: only among the ones with this status, when there are some. */
  first_with?: string
  /** Not of these classes. */
  other_than?: string[]
  /** Without another unit of their team next to them. */
  alone?: boolean
  /** Only when their team has at most this many units of their movement type. */
  few_of_move?: number
  /** Not the unit in combat with the owner. */
  without_target?: boolean
  /** With `weapons`: also those with a skill effective against this class. */
  or_effective?: string
  /** Only Mythic Heroes. */
  mythic?: boolean
  /** With at least this much in bonuses. */
  total_bonuses?: number
  special_ready?: boolean
  /** Equipped with a Savior skill. */
  savior_skill?: boolean
  /** With `savior_skill`: or with a status which triggers Savior. */
  savior_status?: boolean
  /** With this many positive statuses, or the most of them. */
  bonus_effects?: number
  most_bonus_effects?: boolean
  /** The units which miss the most HP. */
  most_damaged?: boolean
  /** With a penalty on a stat. */
  stat_penalties?: boolean
  /** Equipped with a Special which triggers when it attacks. */
  attack_special?: boolean
  /** Whose Special cooldown is at most this. */
  cooldown_up_to?: number
}

/** `charge`: a heal which charges the Special. */
export type AssistKind = 'rally' | 'movement' | 'refresh' | 'heal' | 'charge'

/** How an Assist is used. Its effects are rules at the moment `assist`. */
export interface AssistUsage {
  kinds: AssistKind[]
  move?: {
    kind: AssistMoveKind
    spaces: number
  }
  /** "Cannot target an ally with Sing or Dance". */
  notOnRefreshers: boolean
}

export type Op = '≥' | '≤' | '=' | '>' | '<'
export type Condition =
  | { type: 'all' | 'any'; items: Condition[] }
  | { type: 'unknown' }
  | { type: 'initiates'; who: Side }
  /** `start`: always the HP at the start of the combat. */
  | { type: 'hp_percent'; who: Side; op: Op; value: number; start?: true }
  | { type: 'hp_full'; who: Side; full: boolean; start?: true }
  | {
      type: 'stat_compare'
      who: Side
      stat: Stat
      op: Op
      other: Side
      otherStat: Stat
      plus: number
      /** Compare the stats shown before combat. */
      visible: boolean
      /** A change of stats which waits for the other ones. */
      late?: true
    }
  | { type: 'range'; who: Side; range: number }
  | { type: 'distance'; op: Op; spaces: number }
  /** The two units are in the same row or column. */
  | { type: 'cardinal'; negated: boolean }
  /** How many units of its team were defeated. */
  | { type: 'allies_defeated'; op: Op; value: number }
  | { type: 'near_support'; within: number }
  | { type: 'has_status'; who: Side; status: string; negated: boolean }
  /** Not defeated, whatever its HP at the start of the combat. */
  | { type: 'standing'; who: Side }
  /** The other unit is the support partner. */
  | { type: 'is_support' }
  /** The Style of the unit can be used, or was used for this action. */
  | { type: 'style_free' }
  | { type: 'support_on_map'; negated: boolean; rank?: string }
  /** Two allies of the unit which are partners. */
  | { type: 'near_support_pair'; within?: number }
  | { type: 'aoe_special'; who: Side; negated: boolean }
  | {
      type: 'near'
      who: Side
      side: 'ally' | 'foe'
      within?: number
      rows?: number
      square?: number
      negated: boolean
      hp?: { op: Op; value: number }
      move?: string
      enteredCombat?: boolean
      status?: string
      /** Weapons or movement types. */
      classes?: string[]
      range?: number
      /** Without a title in common. */
      differentTitle?: boolean
      /** Not of these classes. */
      otherThan?: string[]
    }
  | {
      type: 'adjacent_allies'
      op: Op
      value: number
      /** Without the allies of these classes. */
      otherThan?: string[]
    }
  | { type: 'only_beast_dragon_adjacent' }
  | { type: 'status_active'; who: Side; status: string }
  | {
      type: 'has'
      negated?: boolean
      who: Side
      what: 'bonuses' | 'penalties'
      /** On one of these stats. */
      stats?: CombatStat[]
    }
  /** The HP of the support partner on the map. */
  | { type: 'support_hp'; op: Op; value: number }
  /** A target ally is in this area around the unit. */
  | { type: 'near_target'; target: Target; within?: number; rows?: number }
  /** How many times it acted this turn, without its Canto. */
  | { type: 'times_acted'; op: Op; value: number }
  /** The attacker, or a foe which counterattacks. */
  | { type: 'can_attack'; who: Side }
  /** The damage is the one of a Special before combat. */
  | { type: 'in_area_special' }
  | { type: 'transformed'; who: Side }
  | { type: 'weapon'; who: Side; weapons: string[]; negated: boolean }
  | { type: 'move'; who: Side; move: string }
  | { type: 'foe_kind'; kinds: string[] }
  | { type: 'color'; who: Side; color: string }
  | {
      type: 'assist_equipped'
      who: Side
      /** Sing or Dance, or one which only its hero can learn. */
      kind: 'refresh' | 'exclusive'
      negated: boolean
    }
  | { type: 'acted_this_turn'; who: Side }
  | { type: 'triangle'; who: Side; value: 1 | -1 }
  /** `period`: the turn 1, then every so many turns. */
  | { type: 'turn'; parity?: 0 | 1; turn?: number; op?: Op; period?: number }
  /** An Assist of this kind is being used; `received`: also on the unit. */
  | { type: 'assist'; kinds: (AssistKind | 'any')[]; received: boolean }
  /** By an ally with this status. */
  | { type: 'ally_assist'; kinds: AssistKind[]; status: string }
  /** A Savior skill which is not only against physical weapons. */
  | { type: 'other_savior_equipped'; negated: boolean }
  | {
      type: 'assist_used_this_turn' | 'canto_used' | 'duo_used'
      who: Side
    }
  | { type: 'no_assist_this_turn' }
  | { type: 'acted'; who: Side; negated: boolean }
  | { type: 'special_ready'; who: Side }
  | { type: 'special_ready_or_triggered'; who: Side | 'unit_or_foe' }
  | { type: 'special_triggered'; who: Side }
  /** No Special of the unit triggered before in this combat. */
  | { type: 'first_special'; who: Side; negated: boolean }
  | { type: 'special_named'; who: Side; names: string[] }
  /** Whether a skill neutralizes the penalties to one of these stats in this combat. */
  | {
      type: 'penalties_neutralized'
      who: Side
      stats: CombatStat[]
      negated: boolean
    }
  /** `minus`: this much under its maximum. */
  | { type: 'cooldown_max'; who: Side; minus?: number }
  /** With an Emblem Hero. */
  | { type: 'engaged'; who: Side }
  | { type: 'max_cooldown'; who: Side; op: Op; value: number }
  | { type: 'can_follow_up'; who: Side; negated: boolean }
  | { type: 'attacks_twice'; who: Side; negated: boolean }
  /** Its maximum Special cooldown is lower than the one of the skill. */
  | { type: 'special_accelerated'; who: Side }
  | { type: 'same_range' }
  /** After a combat. */
  | { type: 'defeated'; who: 'foe' }
  | { type: 'has_special'; who: Side; negated: boolean }
  /** With a skill or a status "effective against" these units. */
  | { type: 'player_controlled'; who: Side }
  | { type: 'has_effective'; who: Side; against: string; negated: boolean }
  /** Spd is enough for a follow-up when this much less is necessary. */
  | { type: 'potent_check'; spd: number }
  /** Its Special triggers with the attack being made. */
  | { type: 'special_now'; who: Side }
  /** A skill kept it at 1 HP in this combat. */
  | { type: 'survived'; who: Side }
  | { type: 'can_transform' }
  /** The foe attacks again without a counterattack in between. */
  | { type: 'consecutive'; negated: boolean }
  /** Both even, or both odd. */
  | { type: 'same_hp_parity' }
  /** The first of the turn against such foes, among those started by the same side. */
  | { type: 'first_combat_against'; who: Side; kinds: string[] }
  /** The team has already used this skill, which works once per map. */
  | { type: 'used_on_map'; skillId: string }
  /** This skill kept the unit at 1 HP during this combat. */
  | { type: 'survived_by'; who: 'unit'; skillId: string }
  /** An effect of the unit, by its key in `usedThisTurn`, can still trigger this turn. */
  | { type: 'uses_left'; key: string; uses: number }
  /** The team of the unit lost nobody during this phase. */
  | { type: 'no_defeat_this_phase' }
  /** About the owner of a skill which concerns another unit: see `bind` in world.ts. */
  | { type: 'by_giver'; condition: Condition }
  /** No ally has the same Style. */
  | { type: 'style_unique' }
  /** Equipped with a weapon that only it can have. */
  | { type: 'own_weapon'; who: Side }
  | {
      type: 'stat_sum_compare'
      who: Side
      stats: CombatStat[]
      op: Op
      other: Side
      otherStats: CombatStat[]
      plus: number
      visible: boolean
    }
  /** One of the first `count` combats of the turn among those started by `by`, or by the one who started this combat. */
  | {
      type: 'first_combat'
      who: Side
      by?: Side
      count: number
      /** Among those against a foe at most this many spaces away. */
      within?: number
      negated: boolean
    }
  /** Some units are in this area. */
  | { type: 'target_exists'; target: Target; negated: boolean }
  /** The strike being made belongs to a follow-up attack. */
  | { type: 'in_follow_up' }
  /** During a combat of this turn. */
  | { type: 'special_triggered_this_turn'; who: Side }
  | { type: 'moved_and_initiates'; who: Side | 'either' }
  /** On a space with a Divine Vein; `own`: applied by the team of the unit. */
  | {
      type: 'on_vein'
      who: Side
      vein?: string
      own: boolean
      negated: boolean
    }
  /** None of these veins of the team of the unit on the map. */
  | { type: 'no_vein'; veins: string[] }
  | {
      type: 'near_terrain'
      who: Side | 'unit_or_foe'
      within: number
      terrain: TerrainKind[]
    }
  /** A space which can be broken around the unit. */
  | { type: 'near_structure'; who: Side; within: number }
  /** In Aether Raids, on this side, in one of these seasons. */
  | {
      type: 'raid'
      who: Side
      side: 'attack' | 'defense'
      seasons?: string[]
      negated: boolean
    }
  /** Whatever its state. */
  | { type: 'near_trap'; who: Side; within: number }
  | { type: 'entered_combat'; who: Side; negated: boolean }
  | { type: 'entered_combat_this_phase'; who: Side; negated: boolean }
  /** The unit is in this combat in the place of an ally. */
  | { type: 'savior'; who: Side | 'any'; negated: boolean }
  /** This combat is a Cadenza of the unit. */
  | { type: 'cadenza'; who: Side; negated: boolean }
  /** On this map, before this combat. */
  | { type: 'entered_combat_on_map'; who: Side }
  | { type: 'hit_by_area_special'; who: Side }
  /** How many foes its Special hit before combat. */
  | { type: 'special_hits'; who: Side; op: Op; value: number }
  /** It triggered before this combat, or was ready at its start. */
  | { type: 'special_before_combat'; who: Side }
  /** The skills of its allies are disabled in this combat. */
  | { type: 'feud_triggers'; who: Side }
  | { type: 'attacked'; who: Side }
  /** `unit_or_foe`: the Special of the unit, by an attack of either. */
  | {
      type: 'can_trigger_special'
      who: Side | 'unit_or_foe'
      /** "Excluding area-of-effect Specials". */
      notArea?: true
      /** The Special which reduces the damage of the foe's attacks. */
      on?: 'defense'
    }
  | { type: 'value'; value: Value; op: Op; than: number }
  | {
      type: 'stat_threshold'
      who: Side
      stat: Stat
      op: Op
      value: number
      at: 'visible' | 'combat' | 'battle'
    }

export type TerrainKind = 'vein' | 'difficult' | 'defensive' | 'impassable'

/** The spaces of a Divine Vein: a center and one shape. */
export interface VeinArea {
  of: Side | 'both' | 'nearest_foes'
  /** With `at`: as far from this ally too. */
  andOf?: Target
  /** Among the nearest foes, only those with the lowest stat. */
  lowest?: CombatStat
  within?: number
  /** Exactly this many spaces away. */
  at?: number
  square?: number
  cross?: number
  /** Spaces across the direction of the attack; `rows`: with the ones behind. */
  line?: number
  rows?: number
  diagonal?: boolean
}

export type Strikes =
  | 'all'
  /** The first attack, with both strikes of "attacks twice". */
  | 'first'
  /** Only the first strike, even of "attacks twice". */
  | 'first_strike'
  | 'follow_up'
  | 'second_onward'
  /** The second strike of "attacks twice", in the first attack. */
  | 'second_of_first'
  | 'next'
  | 'none'

/** `Canto (2)`, `Canto (Rem. +1; Min 2)`, `Canto (Ally 2)`... */
export interface CantoEffect {
  type: 'canto'
  kind:
    | { type: 'fixed'; spaces: number }
    | { type: 'remaining' | 'distance' | 'recall' }
    | { type: 'ally'; allyWithin: number; within: number }
    | { type: 'square'; radius: number }
  plus: number
  min?: number
  max?: number
  /** From this turn to that one. */
  turns?: [number, number]
}

/** `follow`: the foe takes the space the unit leaves. */
export type Displacement =
  'unit_away' | 'foe_away' | 'follow' | 'swap' | 'swap_partner'

/** What changes where units can go. */
export type MapEffect =
  | CantoEffect
  | { type: 'turn_limit'; value: number }
  | { type: 'disarm_trap'; traps: string[]; maxLevel?: number }
  /** `stacks`: added to the ones of other skills, else only the highest value counts. */
  | { type: 'reduce_trap_condition'; hp: number; stacks: boolean }
  /** Salvage: the spaces of Canto under Canto Control, with Range 1 and with Range 2. */
  | { type: 'eased_canto_control'; near: number; far: number }
  /** Inevitable Death: the foes within these spaces can go where they reach the unit. */
  | { type: 'approached_by_foes'; within: number }
  | { type: 'canto_control' }
  /** The foes which trigger Canto within these spaces have Canto Control. */
  | { type: 'curb_canto'; within: number }
  /** An Assist which the unit can use on an ally once its Canto is over; without `move`, Sing or Dance. */
  | {
      type: 'canto_assist'
      range: number
      move?: AssistUsage['move']
      /** Not with the Canto of the same skill. */
      otherCanto?: boolean
    }
  | { type: 'extra_movement'; value: number }
  | { type: 'gravity' | 'stall' | 'pass' | 'leap' | 'pathfinder' }
  | { type: 'ignore_terrain' }
  /** For foes with this Range, or all of them. */
  | { type: 'obstruct' | 'prevent_warp'; within: number; range?: number }
  | {
      type: 'difficult_terrain'
      within?: number
      diagonal?: boolean
      range?: number
    }
  | {
      type: 'warp'
      within: number
      allyWithin?: number
      /** Around the unit itself, instead of an ally. */
      ofUnit?: boolean
      /** Around these allies. */
      ally?: Target
      /** Around the support partner, or an ally with this status. */
      partner?: true | { orStatus: string }
      /** Only to spaces with a Divine Vein. */
      vein?: boolean
      /** Around the spaces with one of these, within so many spaces of the unit. */
      around?: { within: number; kinds: (TerrainKind | 'ally')[] }
      /** With this status. */
      status?: string
      hp?: { op: Op; value: number }
      enteredCombat?: boolean
      /** With `enteredCombat`: or used an Assist. */
      orAssist?: boolean
      /** The move types of the ally. */
      move?: string | string[]
    }
  /** To the nearest spaces `at` this distance of each foe around. */
  | {
      type: 'warp_to_foe'
      at: number | 'unit_range'
      foeWithin?: number
      /** Only the foes which were in a combat of this battle. */
      fought?: boolean
    }
  /** The warps of the same skill are never stopped. */
  | { type: 'warp_unobstructed' }
  /** Other units cannot remove the bonuses of the target at the start of a phase, or with a Duo Skill. */
  | { type: 'protect_bonuses'; target: Target }
  | {
      type: 'guidance'
      within: number
      allyWithin?: number
      unobstructed: boolean
      /** The move types which can use it. */
      move?: string | string[]
      weapons?: string[]
    }
  /** With Canto, allies with this status can go near the unit, however far their Canto goes. */
  | {
      type: 'canto_guidance'
      within: number
      allyWithin: number
      status?: string
      weapons?: string[]
    }
  /** What this status of the foes gives can be used so many times per turn. */
  | { type: 'status_uses'; status: string; times: number }
  /** Charge: in a line. */
  | { type: 'dash'; spaces: number; unobstructed: boolean }

export type Effect =
  | { type: 'permanent_stats'; stats: Partial<Stats> }
  | {
      type: 'combat_stats'
      target: Target
      stats: CombatStat[]
      value: Value
      sign: 1 | -1
    }
  | {
      type: 'visible_stats'
      target: Target
      stats: CombatStat[]
      value: Value
      kind: 'bonus' | 'penalty'
    }
  | { type: 'status'; target: Target; status: string; positive: boolean }
  | { type: 'max_cooldown'; value: number }
  | {
      type: 'apply_vein'
      vein: string
      area: VeinArea
      turns: number
      /** Not on the spaces of foes, or on structures which break. */
      notOnFoes: boolean
      notOnBreakable: boolean
      /** Not on the fortresses and camps, nor next to them. */
      notOnWarps?: boolean
      notOnVein?: string
    }
  | MapEffect
  | {
      type: 'cooldown'
      target: Target
      value: Value
      /** `area`: before the Special which triggers before combat; `each`: before every strike. */
      before?: {
        who: Side
        strike:
          'first' | 'second' | 'follow_up' | 'area' | 'each' | 'each_follow_up'
      }
    }
  /** Once the Special of the unit has triggered for the first time in the combat. */
  | { type: 'cooldown_after_special'; value: Value }
  | {
      type: 'charge'
      who: Side
      value: number
      during: 'any' | 'own_attack' | 'foe_attack'
    }
  | {
      type: 'neutralize_stats'
      what: 'bonuses' | 'penalties'
      who: Side
      stats: CombatStat[]
    }
  | {
      type: 'neutralize'
      what:
        | 'follow_up_blockers'
        | 'unit_follow_up_prevention'
        | 'foe_follow_up_guarantee'
        | 'follow_up_guarantees'
        | 'unit_special_charge_penalty'
        | 'foe_special_charge_bonus'
        | 'special_charge_effects'
        | 'unit_counter_prevention'
        | 'panic'
        | 'foe_non_special_miracle'
        | 'unit_non_special_miracle'
        | 'unit_non_special_damage_reduction'
        | 'foe_desperation'
        | 'triangle_adept'
        // for both units
        | 'follow_up_preventions'
        | 'counter_preventions'
    }
  /** `first`: only the first attack; `firstFollowUp`: only the first follow-up attack. */
  | {
      type: 'damage'
      value: Value
      specialOnly: boolean
      first?: boolean
      firstFollowUp?: boolean
      potentFollow?: boolean
      /** Only the damage of the Special before combat. */
      areaOnly?: boolean
      /** When the Special triggers, "excluding area-of-effect Specials". */
      notArea?: true
    }
  | { type: 'ignore_reduction'; strikes?: 'follow_up' }
  | { type: 'pierce_reduction'; percent: Value }
  /** The reductions of the Special which work once per combat work twice. */
  | { type: 'special_reduction_twice'; unlimited?: boolean }
  /** Before reductions: enough to leave the foe with this many HP. */
  | { type: 'minimum_damage'; leaves: number; strikes: 'first' | 'all' }
  | {
      type: 'reduce'
      percent?: Value
      flat?: Value
      strikes: Strikes
      /** Only the damage of a Special. */
      fromSpecial: boolean
      /** Counts as the reduction of a Special, which other skills do not neutralize. */
      asSpecial?: boolean
      aoe: boolean
      uses?: number
      /** The next attack of the foe after the Special of the unit triggered on its own attack. */
      afterSpecial?: boolean
    }
  | { type: 'dodge'; multiplier: Value; stat: CombatStat }
  | { type: 'follow_up'; who: Side; value: 1 | -1 }
  | { type: 'follow_up_threshold'; who: Side; value: Value }
  | { type: 'potent_follow'; percent: Value }
  /** Any Potent Follow is at least at 100%. */
  | { type: 'full_potent_follow' }
  /** The percentages of its own non-Special reductions are reduced by this much. */
  | { type: 'weaken_own_reduction'; percent: number }
  /** The damage of its next attack, once its Special triggered during an attack of the foe. */
  | {
      type: 'next_attack_damage'
      value: Value
      ignoresReduction: boolean
      /** After a Special on an attack of the unit, instead of one of the foe. */
      afterSpecial?: boolean
    }
  /** When the Special triggers: the one of the foe does not, during this attack. */
  | { type: 'prevent_special_on_hit'; strikes: 'all' | 'follow_up' }
  /** The Special which reduces damage works twice in one attack, then this much is removed. */
  | { type: 'special_twice'; value: number }
  /** Removed too when the Special reduces damage. */
  | { type: 'special_block'; value: number }
  | { type: 'attacks_twice'; who: Side }
  | { type: 'counter_any_range' }
  | { type: 'prevent_counter'; who: Side }
  | { type: 'prevent_special'; who: Side }
  | { type: 'prevent_heal'; who: Side }
  | { type: 'vantage' }
  /** The foe has it. */
  | { type: 'foe_vantage' }
  | { type: 'desperation' }
  /** The foe has it. */
  | { type: 'foe_desperation' }
  | { type: 'disable_priority_change'; own: boolean }
  | { type: 'effective'; against: string[] }
  | { type: 'neutralize_effective'; against: string[] }
  | { type: 'lower_def_res'; notArea?: boolean }
  | { type: 'target_res' }
  /** This percentage of another stat in the place of Atk. */
  | { type: 'attack_with'; stat: CombatStat; percent: number }
  | { type: 'disable_lower_def_res' }
  /** Units with these weapons are effective against it. */
  | { type: 'weakness'; weapons: string[] }
  /** Skills effective against this class are effective against it. */
  | { type: 'counts_as_class'; classes: string[] }
  /** Back to the maximum, whatever charges it at the same moment. */
  | { type: 'reset_cooldown'; target: Target }
  | { type: 'triangle_advantage'; color?: string; moves?: string[] }
  /** One stage better: from disadvantage to nothing, from nothing to advantage. */
  | { type: 'triangle_stage'; moves: string[] }
  // for the attacks made with a Style
  | { type: 'counts_as_color'; color: string }
  /** Only in the weapon triangle, for a unit `of` this color against a foe which counts as `against`. */
  | { type: 'triangle_color'; color: string; of: string; against: string }
  /** The armored foes with this Range counterattack. */
  | { type: 'style_counter'; armored: number | 'any' | 'unit' }
  | { type: 'prevent_area_special'; who: Side }
  // for both units, during the combat
  | { type: 'disable_defensive_terrain' }
  | { type: 'disable_support' }
  /** The staff of the foe. */
  | { type: 'disable_staff_full_damage' }
  /** Nobody deals damage. */
  | { type: 'no_damage' }
  /** The Style can be used again this turn. */
  | { type: 'reset_style'; target: Target }
  | { type: 'phantom_stat'; who: Side; stat: CombatStat; value: number }
  | { type: 'heal'; target: Target; value: Value }
  /** Max HP − 2 × HP, in addition to `min`. */
  | { type: 'rehabilitate'; target: Target; min: number }
  /** The penalties and statuses which would be applied at the same moment. */
  | {
      type: 'resist'
      target: Target
      stats: CombatStat[]
      statuses: string[]
    }
  /** Remove bonuses: `statuses` is how many of the positive statuses, from the first. */
  | {
      type: 'strip'
      target: Target
      stats: boolean
      statuses: number
    }
  | { type: 'remove_status'; target: Target; status: string }
  // --- what the statuses do to other statuses
  /** Ploy, Schism: these statuses of the unit stay, without their effects. */
  | { type: 'disable_statuses'; statuses: string[] }
  /** The unit does not count among those with these statuses. */
  | { type: 'not_counted'; statuses: string[] }
  /** Neutralized with the status itself. */
  | { type: 'removed_together'; statuses: string[] }
  /** Grand Strategy: the stat penalties last until the status is removed. */
  | { type: 'keep_stat_penalties' }
  /** Drain Cancel: who tries to steal its bonuses loses its own instead. */
  | { type: 'prevent_bonus_theft' }
  /** Perform: not for the units with Sing or Dance. */
  | { type: 'not_on_refreshers' }
  /** The unit counts as one with Sing or Dance. */
  | { type: 'refresher' }
  /** The other skills of the unit do not give it another action after its combats, or once it has acted. */
  | { type: 'no_other_action' }
  /** Foresight Snare, before the combat; Null Foresight Snare. */
  | { type: 'cancel_attack' }
  | { type: 'ignore_foresight_snare' }
  /** En Garde. */
  | { type: 'no_damage_outside_combat' }
  /** Time's Grip: the skills of the unit do nothing in the combats of the others. */
  | { type: 'silence_self' }
  /** These statuses cannot be inflicted. */
  | { type: 'immune'; target: Target; statuses: string[] }
  /** Add to each bonus which is not 0. */
  | { type: 'raise_bonuses'; target: Target; value: number; max: number }
  /** Each stat gets the highest bonus of the four. */
  | { type: 'level_bonuses'; target: Target }
  /** Using an Assist does not charge the Special. */
  | { type: 'cooldown_frozen' }
  /** For the team of the unit, "adjacent to an ally" with this status means within these spaces. */
  | { type: 'extended_status'; status: string; within: number }
  /** The Divine Veins of the foes which are ice. */
  | { type: 'destroy_ice'; rows: number }
  | { type: 'end_action'; target: Target }
  /** The skills and the statuses of the foes cannot end their action. */
  | { type: 'protect_action'; target: Target }
  /** The Divine Vein of its team under the unit. */
  | { type: 'remove_vein' }
  /** The allies next to the unit go to the other side of it. */
  | { type: 'move_across' }
  /** Its effects "once per turn" can trigger again. */
  | { type: 'reset_once_per_turn'; slot: Slot }
  /** The effects of its weapon which rest for some turns, or trigger once per map, can trigger again. */
  | { type: 'reset_weapon_uses' }
  | { type: 'swap_hp'; target: Target }
  /** Harsh Command. */
  | { type: 'penalties_to_bonuses' | 'bonuses_to_penalties'; target: Target }
  /** The positive statuses of the unit, of everyone else on the map, or of the foe with the most of them. */
  | {
      type: 'copy_statuses'
      target: Target
      from: 'unit' | 'map' | 'foe_with_most' | Target
      /** With its stat bonuses. */
      withStats?: boolean
      /** Never these statuses. */
      without?: string[]
    }
  /** On the highest stats of each unit, so many of them; `atkHandicap`: removed from Atk to compare them. */
  | {
      type: 'lower_highest_stats'
      target: Target
      value: number
      count: number
      atkHandicap: number
    }
  /** The penalties and the negative statuses of the unit. */
  | { type: 'copy_penalties'; target: Target }
  | {
      type: 'another_action' | 're_enable_canto' | 'reset_duo'
      target: Target
    }
  | { type: 'hurt'; target: Target; value: Value }
  /** `ifAttacks`: "activates only when unit can attack in combat". */
  | {
      type: 'hurt_before_combat'
      who: Side
      value: Value
      ifAttacks?: boolean
      /** The highest one applies, when there are others. */
      alone?: boolean
    }
  /** `asSpecial: false`: a Special skill does it without triggering. */
  | { type: 'survive'; asSpecial?: false }
  /** The next attack deals what was reduced from the foe's attacks, or a percentage of them before reductions. */
  | { type: 'reflect'; strikes: 'first' | 'all'; percent?: number }
  /** Added to the 20% of the weapon triangle. */
  | { type: 'triangle_adept'; who: Side; percent: number }
  /** Cancel Affinity: Triangle Adept of this side does nothing, or the opposite. */
  | { type: 'cancel_affinity'; who: Side; reverse: boolean }
  | {
      type: 'damage_cap'
      /** Whose damage is limited; default: the foe's. */
      by?: Side
      value: number
      strikes: 'all' | 'first' | 'follow_up'
    }
  /** Deep Wounds: this percentage of the healing is kept. */
  | { type: 'resist_wounds'; percent: number }
  /** Remove penalties: `statuses` is how many of the negative statuses, from the first. */
  | { type: 'cleanse'; target: Target; stats: boolean; statuses: number }
  | { type: 'silence_other_foes'; color?: string }
  | { type: 'silence_allies' }
  /** The foe's attacks deal more damage to the unit. */
  | { type: 'vulnerable'; value: Value }
  /** "Calculates damage from foe's attacks at 80%". */
  | { type: 'scale_damage'; who: Side; percent: number }
  /** `maxPercent`: at most this part of the maximum HP, plus the damage dealt as combat begins. */
  | { type: 'heal_before_combat'; value: Value; maxPercent?: number }
  | {
      type: 'great_talent'
      target: Target
      stats: CombatStat[]
      value: number
      max: number
      /** The limit for allies. */
      maxAllies: number
    }
  | { type: 'staff_full_damage' }
  /** For the allies within these spaces, against foes with this Range (`unit`: its own) or these weapons. */
  | {
      type: 'savior'
      within: number
      /** Only for these allies. */
      ally?: Target
      range?: number | 'unit'
      weapons?: string[]
    }
  /** Nobody protects its foes; the unit protects nobody; nobody protects it. */
  | { type: 'stop_savior'; of: 'foes' | 'by_unit' | 'for_unit' }
  | { type: 'ignore_undefended' }
  /** After combat. */
  | { type: 'displace'; kind: Displacement }
  | CadenzaEffect
  | { type: 'transform' }
  /** In Aether Raids, before the first turn of the defense: as at the start of its turn. */
  | { type: 'raid_transform' }
  /** A name, or where it is. */
  | { type: 'destroy_structure'; structure: string }
  /** Without the condition to transform. */
  | { type: 'always_transform' }
  /** Shown on the map, as a part of the stats: not a bonus. */
  | { type: 'transformed_stats'; stats: CombatStat[]; value: number }
  // the main effect of a Special
  | { type: 'special_defense_percent'; percent: number }
  | { type: 'special_damage_percent'; percent: number }
  | { type: 'special_drain'; percent: number }
  | { type: 'special_aoe'; percent: number }
  /** `anyRange`: its description tells no distance, but is not about adjacent foes only. */
  | { type: 'special_shield'; percent: Value; anyRange?: boolean }

export type When =
  | 'passive'
  | 'turn_start'
  | 'phase_start'
  | 'foe_phase_start'
  // once the effects of the start of the turn are applied
  | 'turn_start_late'
  | 'phase_start_late'
  | 'foe_phase_start_late'
  /** After an action without combat, before Canto. */
  | 'without_combat'
  /** After the action when Canto follows: `after_action` waits for its end. */
  | 'before_canto'
  | 'after_action'
  | 'after_canto'
  /** What an Assist does, then what it triggers. */
  | 'assist'
  | 'after_assist'
  /** The player uses the Duo or Harmonized Skill. */
  | 'duo'
  /** An ally of the unit, or a foe of its team, is defeated. */
  | 'ally_defeated'
  | 'foe_defeated'
  /** The unit itself is defeated, in a combat. */
  | 'defeated'
  /** The action of an ally is over. */
  | 'ally_acts'
  /** After the combat which an ally started, or where it was attacked, once the units have moved. */
  | 'after_ally_attack'
  | 'after_ally_defense'
  /** After any combat of its team, even when it is defeated in it. */
  | 'after_team_combat'
  /** At any moment outside combat: movement. */
  | 'map'
  /** Before the first combat of a phase, when a foe attacks the unit. */
  | 'first_foe_attack'
  /** Before a combat: who fights. */
  | 'savior'
  | 'combat'
  | 'on_special'
  | 'on_hit'
  | 'would_die'
  | 'after_combat'

export interface Rule {
  skillId: string
  when: When
  if: Condition[]
  effect: Effect
  /** "For allies within 2 spaces...": who has the effect instead of the owner. For foes, their opponent has it. */
  group?: Target
  oncePerTurn?: boolean
  /** With `oncePerTurn`: when it is more than once. */
  timesPerTurn?: number
  /** With `oncePerTurn`: once in the player phase and once in the enemy phase. */
  perPhase?: boolean
  /** One use for the whole team which benefits from it. */
  perTeam?: boolean
  /** With `oncePerTurn`: a combat where its conditions are met uses it, even when it changes nothing. */
  evenUnused?: boolean
  /** Even when the unit is defeated in the combat. */
  evenDefeated?: boolean
  /** After a combat, once the units have moved. */
  afterMoves?: boolean
  /** A Special which triggers after combat when it is ready then. */
  charged?: boolean
  /** Once for the whole team. */
  oncePerMap?: boolean
  /** Not again before this many turns, the one when it triggers included. */
  restTurns?: number
}

export type SpecialKind = 'offensive' | 'defensive' | 'aoe' | 'none'

export interface CompiledSkill {
  id: string
  name: string
  slot: string
  might: number
  range: number
  cooldown: number | null
  special: SpecialKind
  /** Of an area-of-effect Special: see `area.ts`. */
  areaShape?: number
  assist: AssistUsage | null
  /** What a Duo or Harmonized Skill needs to be used. */
  usableIf: Condition[]
  rules: Rule[]
  styles: CompiledStyle[]
  /** `area`: may concern the combats of other units. */
  ignored: (Omit<IgnoredEffect, 'unit'> & { area?: boolean })[]
}

/** Another way to act, which the player chooses: its rules only exist for the action where it is used. */
export interface CompiledStyle {
  name: string
  /** Those of the arcane weapons and of the statuses give way to the others. */
  kind: 'skill' | 'arcane' | 'status'
  if: Condition[]
  /** Another Range for the attack; the skills still read the one of the weapon. */
  range?: number
  /** With an arcane weapon. */
  arcaneRange?: number
  /** Attack from where the unit is, in this area. */
  area?: { within: number; rows: number }
  /** Use the Assist in this area. */
  assistArea?: { within: number; rows: number }
  /** It changes the Assist, not the attack. */
  forAssist: boolean
  /** The unit does not move, and has no movement left for Canto. */
  stationary: boolean
  noStructures: boolean
  noDisplacement: boolean
  /** Bulwark stops the unit within these spaces. */
  bulwark?: number | 'range'
  /** Range the unit needs. */
  unitRange?: number
  fromTurn: number
  /** The number of turns before it can be used again: 1 for once per turn, 0 without limit. */
  cooldown: number
  /** It only counts as used when it gives another action to somebody else. */
  cooldownIfAction: boolean
  /** It also takes one use of this effect, by its key in `usedThisTurn`. */
  spends?: string
  skill: CompiledSkill
}

type Node = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any

const ALL_COMBAT: CombatStat[] = ['atk', 'spd', 'def', 'res']

const TIMINGS: Record<string, { when: When[]; if?: Condition }> = {
  start_of_turn: { when: ['turn_start'] },
  start_of_odd_turn: { when: ['turn_start'], if: { type: 'turn', parity: 1 } },
  start_of_even_turn: { when: ['turn_start'], if: { type: 'turn', parity: 0 } },
  start_of_every_third_turn: {
    when: ['turn_start'],
    if: { type: 'turn', period: 3 },
  },
  start_of_every_fourth_turn: {
    when: ['turn_start'],
    if: { type: 'turn', period: 4 },
  },
  start_of_turn_1: { when: ['turn_start'], if: { type: 'turn', turn: 1 } },
  start_of_turn_and_after_action: { when: ['turn_start', 'after_action'] },
  after_action: { when: ['after_action'] },
  after_canto: { when: ['after_canto'] },
  after_action_and_canto: { when: ['before_canto', 'after_action'] },
  start_of_phase: { when: ['phase_start'] },
  start_of_phase_and_after_action: { when: ['phase_start', 'after_action'] },
  start_of_phase_and_after_combat: { when: ['phase_start', 'after_combat'] },
  start_of_turn_3_onward: {
    when: ['turn_start'],
    if: { type: 'turn', turn: 3, op: '≥' },
  },
  start_of_player_phase: { when: ['turn_start'] },
  start_of_enemy_phase: { when: ['foe_phase_start'] },
  after_start_of_turn: { when: ['turn_start_late'] },
  after_start_of_phase: { when: ['phase_start_late'] },
  after_start_of_enemy_phase: { when: ['foe_phase_start_late'] },
  start_of_combat: { when: ['combat'] },
  combat: { when: ['combat'] },
  after_combat: { when: ['after_combat'] },
  after_action_without_combat: { when: ['without_combat'] },
  special_triggers: { when: ['on_special'] },
  before_combat: { when: ['combat'] },
  ally_defeated: { when: ['ally_defeated'] },
  foe_defeated: { when: ['foe_defeated'] },
  ally_acts: { when: ['ally_acts'] },
  after_ally_combat: { when: ['after_ally_attack'] },
  after_team_combat: { when: ['after_team_combat'] },
}

const RAID_DEFENSE: Node = { type: 'aether_raids_defense' }
const FIRST_TURN: Node = { type: 'turn', op: '=', value: 1 }
/** "Or, if defending in Aether Raids": a second moment, during the phase of the raiders. */
const RAID_TIMINGS: Record<string, { timing: string; if: Node[] }[]> = {
  after_action_or_raid_defense: [
    { timing: 'after_action', if: [] },
    { timing: 'start_of_enemy_phase', if: [RAID_DEFENSE] },
  ],
  start_of_player_phase_or_raid_defense: [
    { timing: 'start_of_player_phase', if: [] },
    { timing: 'start_of_enemy_phase', if: [RAID_DEFENSE, FIRST_TURN] },
  ],
  after_start_of_turn_or_raid_defense: [
    { timing: 'after_start_of_turn', if: [] },
    { timing: 'after_start_of_enemy_phase', if: [RAID_DEFENSE, FIRST_TURN] },
  ],
}

const LATE: Partial<Record<When, When>> = {
  turn_start: 'turn_start_late',
  phase_start: 'phase_start_late',
  foe_phase_start: 'foe_phase_start_late',
}

const CHARGE_MOMENTS: Record<string, 'any' | 'own_attack' | 'foe_attack'> = {
  attack: 'any',
  unit_attack: 'own_attack',
  foe_attack: 'foe_attack',
}

/** Effects on the map: no direct part in a combat. */
const MAP_EFFECTS = new Set(['range_from_weapon'])

const CANTO_TRIGGERS = new Set(['canto_triggers'])
/** The Assists of Canto, as they are when they are skills. */
const CANTO_ASSISTS: Record<
  string,
  { range: number; move: NonNullable<AssistUsage['move']> }
> = {
  Reposition: { range: 1, move: { kind: 'reposition', spaces: 1 } },
  Shove: { range: 1, move: { kind: 'push', spaces: 1 } },
  Smite: { range: 1, move: { kind: 'push', spaces: 2 } },
  'Distant Swap': { range: 2, move: { kind: 'swap', spaces: 1 } },
  'Foul Play': { range: 3, move: { kind: 'swap', spaces: 1 } },
}

const AFTER_ALLY = 'after_ally_combat'
/** "Support partner or an ally within 3 spaces of unit initiates combat": the moment tells who fights. */
function whichAlly(node: Node): Node {
  if (node.type !== 'ally_initiates' && node.type !== 'ally_fights') return node
  const where: Node[] = [
    ...(node.within
      ? [{ type: 'distance', op: '≤', spaces: node.within }]
      : []),
    ...(node.or_partner ? [{ type: 'is_support' }] : []),
    ...(node.status
      ? [{ type: 'status_active', who: 'foe', status: node.status }]
      : []),
  ]
  return {
    ...(where.length === 1 ? where[0] : { any: where }),
    ...(node.type === 'ally_fights' && { fights: true }),
  }
}

function aboutAlly(conditions: Node[], effect: Node): Node[] {
  return [
    ...conditions.map(asPartner).flatMap(flattenAll).map(whichAlly),
    // the action which its own skills just gave comes before
    ...(effect.type === 'another_action' && effect.target?.who === 'that_ally'
      ? [{ type: 'acted', who: 'foe' }]
      : []),
  ]
}

/** Rules of the game about the unit or the status, whatever happens. */
const MAP_RULES: Record<string, 'not_on_refreshers' | 'refresher'> = {
  not_on_refreshers: 'not_on_refreshers',
  counts_as_refresh_skill: 'refresher',
}

const SAVIOR = new Map<string, 'foes' | 'by_unit' | 'for_unit'>([
  ['disable_foe_savior', 'foes'],
  ['disable_savior', 'by_unit'],
  ['prevent_savior', 'for_unit'],
])

/** Effects which only exist outside combat. */
const OUTSIDE_COMBAT = new Set([
  'another_action',
  're_enable_canto',
  'duo_reset',
  'end_action',
  'move_adjacent_allies_across',
  'reset_once_per_turn',
  'reset_weapon_uses',
])

const ASSIST_CONDITIONS: Record<string, AssistKind[]> = {
  assist_used: [],
  refresh_used: ['refresh'],
  staff_heal: ['heal'],
  ally_assist_used: [],
}
const ASSISTS_EQUIPPED: Record<string, 'refresh' | 'exclusive'> = {
  'Sing,Dance': 'refresh',
  exclusive: 'exclusive',
}
const HEALS = new Set(['staff_heal'])
const ASSIST_CONDITION_TYPES = new Set(Object.keys(ASSIST_CONDITIONS))

/** "Excluding cavalry allies with Range = 2", about the target of an Assist. */
const NOT_ON_CAVALRY =
  /(?:excluding|no effect on) cavalry allies with Range = 2/

const EVEN_DEFEATED =
  /^((HP restored|Bonus granted) to allies|Granted) even if unit's HP reaches 0$/i

/** Effects judged where the units are once the movements after the combat are over. */
const AFTER_MOVES =
  /references unit's position after that movement|based on unit's final placement after that movement|is calculated based on the position (after|of unit after)/i
const FALLEN_WITHOUT_SPECIAL =
  /^this effect does not trigger if unit has not triggered Special and unit is defeated during combat$/i
const STYLE_RESTRICTED =
  /^does not trigger while restrictions on use of Style remain due to the effects of .+ Style, excluding immediately after using .+ Style$/i
const OTHER_CANTO =
  /^can be triggered by any Canto effect other than the Canto effect from this Special$/i
const partsOf = (note: Node) => ((note.text ?? '') as string).split('; ')

/** A limited effect which is used up by the combat itself. */
const COUNTED_ANYWAY =
  /^this effect is counted as having triggered even if foe does not perform a follow-up attack during combat$/

const HARMLESS_NOTES = [
  // Canto reads the HP once the combat is over
  /^also activates if conditions are met due to effects after combat$/,
  /^Skill cannot be inherited$/i,
  // the in-combat stat is read, which a Special does not change
  /^Ignores reductions to (Def|Res) from Special skills( like .+)?$/i,
  // the maximum cooldown is 0 without a Special
  /^minimum penalty of 1; if unit does not have a Special skill, penalty = 1$/,
  /^if unit does not have a Special skill, penalty = 1$/,
  /^minimum penalty of 1$/,
  // the nearest allies: the highest value of each stat
  /^if multiple allies meet the above conditions, only highest value applied$/,
  /^stacks with other damage reduction effects, like that from ?【Deep Star】$/,
  // read as data by the parser
  /^excludes warp spaces in Rival Domains$/,
  // read as data, or always so here
  /^once per map$/,
  /^If a Divine Vein effect is applied, destroyed, and neutralized at the same time, application, destruction, and neutralization of the effect are processed in order$/,
  /^((this effect|effects that can trigger on turn 2( onward)?) )?(will )?not (trigger )?again for 2 turns after triggering$/i,
  /^once per turn on player phase and enemy phase$/,
  /^once per turn for the entire map$/,
  /^only twice per turn for player's whole team$/,
  /^activates after combat where Special is triggered$/,
  // a trap ends the action: nothing comes after
  /^does not trigger when affected by effects of traps in Aether Raids during Canto$/,
  // Share Spoils comes before the others
  /^this effect has priority over other similar effects/i,
  /^if this status and Share Spoils are both active at the same time, they are both treated as having been triggered$/,
  /^other similar effects aside from Share Spoils are treated as not having triggered$/,
  /^in such cases, these other similar effects are treated as not having triggered$/,
  /^effect only triggers for player's team once per map$/,
  /^when this effect triggers, other similar effects granted to allies are considered triggered and vice-versa$/,
  /^does not prevent effects that designate a specific status to be canceled$/,
  /^this calculation stacks with other effects that calculate damage at X% such as Potent Follow$/,
  /^includes effects such as the "once per combat" from Armored Floe and "twice per combat" from Armored Ice Cap$/,
  /^does not include damage reductions for the "first attack," etc$/,
  /^rounded down$/,
  /^triggers only when X ≥ 1$/,
  /^considered a non-Special effect$/i,
  /^excluding when deployed as a cohort using Pair Up$/,
  /^including when (unit|unit or ally|they) attacks? twice or performs? a follow-up attack$/,
  /^does not affect skill effects that trigger based on attribute/i,
  /^Effect only active if team includes three or fewer Mythic Heroes, including unit$/,
  /^Stacks with effects of skills like Sol$/i,
  /^"max HP before entering battle" means unit's max HP excluding HP increases from/,
  /^effects that reduce damage during combat do not apply$/,
  /^excluding certain foes, such as Røkkr$/,
  /^effects do not stack even if ally conditions overlap$/,
  /^for staff Assist skills, stat value is determined after Assist skill is used$/,
  // read as data, or always so here
  /^(once|twice) per combat, excluding area-of-effect Specials$/,
  /^resets at end of combat$/i,
  /^excluding guaranteed or prevented follow-ups$/,
  /^calculates each stat independently$/,
  /^does not stack with (other )?non-Special effects that allow unit to survive with 1 HP if foe's attack would reduce (unit's )?HP to 0$/i,
  /^Special cooldown charge granted even if foe's attack deals 0 damage$/i,
  /^unless space is impassable terrain$/,
  /^cannot exceed the foe's maximum Special cooldown$/,
  // Feud disables the skill itself
  /^when an effect such as ?【Feud】 ?is triggered for allies, excluding unit, that effect will also neutralize this skill's/,
  // Assists: always so here
  /^(excluding cavalry allies|no effect on cavalry allies) with Range = 2$/,
  /^if another effect that grants action to (unit|ally) has been activated at the same time, this effect is also considered to have been triggered$/,
  /^Additional action granted( and Isolation inflicted)? once per turn only$/,
  /^Neither can go above their max HP$/,
  /^if any$/,
  // Duo Skills: read as data, or always so here
  /^Allies with Sing or Dance can be granted this effect as well$/,
  /^If multiple (units|allies) meet the (above )?conditions, effect will not trigger$/,
  /^Unit can move 1 extra space even if adjacent ally is not a flying ally$/,
  /^neutralizes the first applicable ?【Bonus】 ?effects on foe's list of active effects$/,
  /^Does not neutralize stat bonuses of foes inflicted with Panic$/,
  /^excludes boosted Special effects from engaging$/,
  // Summoner Duels are not simulated
  /^for foes who have not yet taken an action in Summoner Duels, instead of inflicting this effect, ends their action immediately$/,
  // support partners: read as data, and a unit has only one of them here
  /^if support partner( other than cavalry with a Range = 2)? is on player team, (targets|target ally is) any support partner( within \d+ spaces of unit)?$/i,
  /^otherwise, (targets|target ally is) (any ally|(the )?ally with (the )?highest (max )?(HP|Atk|Spd|Def|Res)( on player team)?( at start of battle)?( within \d+ spaces of unit)?(, excluding unit( and cavalry allies with Range = 2)?)?)$/,
  /^"at start of battle" excludes increases to (HP|Atk|Spd|Def|Res) granted after ally is deployed/,
  /^if number of allies that qualify ≥ 2, it's treated as though there is no target ally$/,
  /^if more than one support partner is present, effect is not granted$/i,
  /^if unit is within \d+ spaces of more than one support partner, swap does not occur$/i,
  // read as data
  /^triggers only when unit's Range = 1$/,
  /^does not trigger when equipped with an area-of-effect Special$/,
  /^excludes cavalry with Range = 2$/,
  /^counts as if damage reduction is from a Special$/,
  // a unit survives only once in a combat, and their use is shared: see survives in combat.ts
  /^does not stack with other similar effects$/,
  /^when this effect triggers, other similar effects granted to unit are considered triggered and vice-versa$/,
  /^including unit and (target|that ally)$/,
  /^Excludes unit$/i,
  /^Using this skill has no effect on Special cooldown charge/,
  // movement: see movement.ts
  /^(in either case, )?[dD]oes not affect foes with Pass skills( or warp effects from structures, like camps and fortresses in Rival Domains)?$/,
  /^that turn only$/i,
  // Styles: read as data, or always so here
  /^unit cannot attack (adjacent foes|foes 2 spaces away)$/,
  /^Røkkr take at least 1 damage\.?$/,
  /^excluding when dealing damage with an area-of-effect Special$/,
  /^This changes unit's and foe's weapon-triangle-advantage state by one stage/,
  /^only applies to first combat per turn when Style is used by unit$/,
  // Savior: see savior.ts; the conditions are read as data
  /^triggers only if unit is not equipped with a skill that can trigger (the|another) Savior effect$/,
  /^if unit is granted multiple statuses that enable ?["【]Savior["】] ?effects to trigger, ?【?Savior】? ?will not trigger$/,
  /^Only the Undefended status is neutralized, does not neutralize effects such as/,
  /^excluding when (unit's Savior effect triggers|foe triggers "Savior")$/i,
  /^if unit triggers Savior, value is treated as \d+$/,
  /^only highest value applied$/i,
  /^does not stack$/i,
  /^moving over (this|these) spaces? costs \+1 movement$/,
  /^does not apply to "cannot be slowed by terrain" effects$/,
  /^movement cost cannot exceed unit's allowed movement$/,
  /^(excluding|excludes) area-of-effect Specials$/i,
  // see `afterMoves`
  /^If a skill that moves unit after combat is used, references unit's position after that movement occurs$/i,
  /^if a skill effect moves unit after combat, this effect occurs based on unit's final placement after that movement$/i,
  /^"within \d+ spaces" is calculated based on the position (after|of unit after)\b/i,
  // the condition of this effect
  FALLEN_WITHOUT_SPECIAL,
  STYLE_RESTRICTED,
  // Canto: see `canto_assist`
  /^this effect is not treated as an Assist skill(, nor is it treated as a Sing or Dance skill)?$/i,
  OTHER_CANTO,
  /^if similar effects are active, this effect does not trigger$/,
  // what an ally already has is not given again, and the other skills of the moment all count as used
  /^if a skill (not )?belonging to that ally triggers an effect that grants (them|that ally) another action\b/i,
  // reversed by Panic, a bonus is not one
  /^granted bonuses exclude stat bonuses inverted by Panic$/i,
  // no experience nor points here
  /^using this skill has no effect on Special cooldown charge and unit does not gain EXP or SP$/i,
  /^While unit lives, all .+ allies on team get 2x (EXP|SP)( after combat or after using healing Assist skills)?$/,
  /^While unit survives, gets 1\.5x \S+ from a Training Tower map$/,
  /^While unit (lives|survives)(, all| and uses) .+ gets? \d(\.\d)?x (EXP|SP)( after combat or after using (a )?healing Assist skills?)?$/,
  // the number of turns is only for display
  /^If the Turn Limit is \d+, it will increase to \d+, etc$/,
  // the engine knows the structures which stay, and removes the others
  /^Does not affect structures that cannot be destroyed$/,
  /^Destroyed defensive structures are not counted$/i,
  // the cooldown never goes over it
  /^Cannot exceed the unit's maximum Special cooldown$/i,
  // the arena scores
  /^If unit is 5★(, | and )level 40\b.* treats unit's stats as \d+ in modes like Arena$/,
  // the effects of a moment are all decided on the same state
  /^If False Start is inflicted at the same time that start-of-turn effects trigger for the opponent\b/i,
  /^"?first attack"? normally means/i,
  // the "difference" of values.ts counts them
  /^Combos with Phantom (Spd|Res)$/,
  /^Calculates reduction before combat$/,
  /^Bonus granted to unit even if no allies are within \d spaces$/,
  /^If that ally does not have a Special skill, this skill has no effect$/,
  // see `reset_cooldown` and the changes of stats which are `late`
  /^Neutralizes Special cooldown count reductions after combat, but skills that Accelerate and Slow Specials? are still effective$/,
  /^If unit and foe both have this weapon equipped, effect is calculated first for whoever initiates combat$/,
  // the Def or Res read for fixed damage is never the one a Special reduces
  /^Ignores reductions to Def from special skills like Lunar Flash$/,
  /^Ignores reductions to Res from Special skills$/,
  // so is every reduction of area-of-effect Specials
  /^If area-of-effect Special triggers outside of combat, checks stats and conditions for damage reduction at time of trigger and again at start of combat$/,
  // Petrify: read as data
  /^Specified stats: Turn 1 = HP, /,
  /^from skills like Fortify, Rally, etc\.?$/,
  /^otherwise, unit reverts$/,
  /^excluding unit$/,
  /^bonuses converted into penalties$/,
  /^Even though the effect is neutralized, the Panic status remains/,
  /^calculates each stat (bonus|penalty) independently$/,
  /^excluding effects from ?【Phantom】$/,
  /^does not apply to impassable terrain$/i,
  /^including (from )?area-of-effect Specials$/,
  /^triggers after effects that deal damage as combat begins$/,
  /^cannot exceed the unit's maximum Special cooldown$/,
  /^this calculation stacks with other effects that calculate damage at X% such as Potent Follow$/,
  // the effects of a moment are all decided before any of them applies
  /^(does not apply to|excludes) ?【?Penalty】? effects (that are|being) applied at the same time$/,
  /^neutralizes the first applicable Penalty effects on unit's or ally's list of active effects$/,
  /^even if foe initiates combat, unit attacks twice$/i,
  /^triggers even if 0 damage is dealt\.?$/i,
  /^cannot exceed (the )?foe's maximum Special cooldown\.?$/i,
  /^max \d+%$/,
  /^unit's Atk (minus|-) foe's Def or Res$/,
  /^Higher-scoring opponents will appear/,
  // Divine Veins: read as data, or always true here
  /^exclud(es|ing) spaces (adjacent to or occupied by unit or target ally, spaces )?(occupied by a foe|(with|that have had) ?【Divine Vein)/,
  /^with 1 HP$/,
  /^activates only when unit can attack in combat$/,
  /^does not affect units with Pass skills or warp effects from structures like camps and fortresses in Rival Domains$/,
  /^will not reduce foe's HP below 1$/,
  /^effects that reduce damage "during combat" do not apply$/,
  /^excluding Røkkr area-of-effect Specials$/,
  /^including an area-of-effect Special triggered by unit; excluding Røkkr area-of-effect Specials$/,
  /^including target; including foes dealt 0 damage$/,
  // the parser puts it in the damage itself: `aoe`
  /^including when dealing damage with (a Special triggered before combat|an area-of-effect Special)(, in which case X is calculated using HP before Special triggers)?$/i,
  // read as data, or always so here
  /^This skill grants max of ?【Great Talent】 ?\+\d+( for unit and ?【Great Talent】 ?\+\d+ for allies)?$/,
  /^"at start of battle" excludes increases to (HP|Atk|Spd|Def|Res) granted after (unit|foe) is deployed/,
  /^otherwise, targets ally with highest max (HP|Atk|Spd|Def|Res) on player team at start of battle, excluding unit: "at start of battle" excludes increases to/i,
  /^calculates damage from staff after combat damage is added$/i,
  /^for effects that grant "unit attacks twice," it means the first and second strikes$/i,
  /^except when dealing damage with area-of-effect Specials$/i,
  /^excluding area-of effect Specials$/i,
  /^treated as Warp movement$/i,
  /^stacks with similar skills$/i,
  /^calculates each stat bonus and penalty independently$/i,
  /^will not reduce unit's HP below 1$/i,
  /^does not stack even if effect ranges of unit and ally overlap$/i,
  /^max = unit's Special cooldown count value at start of combat$/i,
  /^if another effect that grants action to target ally has been activated at the same time, this effect is also considered to have been triggered$/i,
  /^by any source, including other skills$/i,
  /^when any other such effect triggers, this effect will trigger too$/i,
  /^Spd must be ≥ 25 to make a follow-up attack$/,
  /^this effect will not trigger again for 2 turns after triggering and does not trigger when affected by effects of traps in Aether Raids during Canto$/i,
  /^this calculation stacks with other effects that calculate damage at X% such as Potent Follow$/i,
  /^does not apply to Bonus effects being applied at the same time$/i,
  /^neutralizes the first applicable Bonus effects on foe's list of active effects$/i,
  // always so here: what the skills say of themselves, and their examples
  /^Bonus granted to unit even if no allies are adjacent$/,
  /^This skill is treated as a Rally Assist skill$/,
  /^neutralizes the first applicable ?【?Penalty】? ?effects on unit's list of active effects$/i,
  /^excluding penalties inflicted at (the )?start of (the same )?turn$/i,
  /^((if the "calculates damage from staff like other weapons" effect is (neutralized|not active), )?damage from staff is calculated after combat damage is added)$/i,
  /^even if foe initiates combat$/i,
  /^(calculates each stat penalty independently; )?(for )?example[,:]\s/i,
  // no such foe here
  /^excluding damage dealt to Røkkr$/i,
  // it reads the difference as such
  /^calculates each stat bonus independently at start of combat$/i,
  /^if unit's stat is highest, unit's stat will decrease$/i,
  // read as data
  /^does not trigger when unit is equipped with "Savior" effects other than ?【P Save】$/i,
  /^no effect on Special cooldown counts already at maximum$/i,
  /^does not (apply to|convert|neutralize) ?(【?Bonus】? ?effects|bonuses)( that are)? applied at the same time$/i,
  /^excluding area of-effect Specials$/i,
  /^"follow-up attack" normally means only the second strike$/i,
  /^for effects that grant "unit attacks twice," it means the third and fourth strikes$/i,
  /^still inflicts penalty on foe even if foe triggers an effect that neutralizes penalties during combat$/i,
  /^if another effect that grants additional action to unit has been triggered at the same time, this effect is also considered to have been triggered$/i,
  /^does not stack even if effect ranges of unit and target overlap$/i,
  /^including target ally$/i,
  /^excluding stat bonuses$/i,
  // read with the damage: `alone`
  /^does not stack with other "deals X damage as combat begins" effects$/i,
  // the strikes, always so here
  /^"follow-up attack" normally means the second strike$/i,
  /^for standard attacks, "first attack" means only the first strike$/i,
  // what `disable_priority_change` disables
  /^Vantage, Desperation, etc$/i,
  // the statuses of a moment are read before any of them applies
  /^excludes Bonus effects being applied at the same time$/i,
  /^excluding Bonus effects being granted at the same time$/i,
  // Hexblade, Inevitable Death: what the engine does
  /^including damage dealt by Specials before combat$/i,
  /^not affected by movement-obstruction effects from skills$/i,
  /^unless space is impassable terrain$/i,
  // Foresight Snare
  /^These effects? trigger after Aether Raids traps but before Savior$/,
  /^does not trigger in Pawns of Loki$/i,
  // neither mode is simulated
  /^except for in Summoner Duels and Pawns of Loki$/,
  // see `evenUnused`
  COUNTED_ANYWAY,
  // Feud
  /^excluding unit's$/i,
  /^excluding (bonuses granted|penalties inflicted) at the start of the same turn$/i,
  // the area around the target never contains it
  /^excluding target$/i,
  // the combats of the phase are counted so
  /^includes combat instances unit does not participate in$/i,
  /^battles on player phase and on enemy phase are counted separately$/i,
  /^does not include this current combat instance$/i,
  // Aether Raids and the special slot are not simulated
  /^does not neutralize effects from Aether Raid structures or the special slot$/i,
  // read as data: `evenDefeated`, and one heal for a combat
  /^healing does not stack if triggered more than once per combat$/i,
  EVEN_DEFEATED,
  /^max difference between stats: 10$/i,
  // the skills of the allies are disabled by Feud, this one too
  /^When an effect such as ?【Feud】 ?is triggered for allies, excluding unit, that effect will also neutralize this skill's/,
]

/** What an effect of the combat says of the area-of-effect Special, which comes before. */
const NOT_AREA = /^excluding area-of-effect Specials$/i
/** Vital Astra, Circlet of Balance: the reductions of a Special skill which other skills can neutralize. */
const NON_SPECIAL = /(^|; |\. )considered a non-Special effect(; |\. |$)/i
const ALONE =
  /does not stack with other "deals X damage as combat begins" effects/i
const ONLY_ATTACKING = /\bactivates only when unit can attack in combat\b/

/** Notes which change an effect: without a typed form, the effect is not executed. */
const CHANGING_NOTES = /\b(max|min) \d|\b(once|twice) per (combat|turn)/i

export function compileSkill(
  raw: RawSkill,
  entry: RawSkillEffects | undefined,
): CompiledSkill {
  const skill: CompiledSkill = {
    id: raw.id,
    name: raw.name,
    slot: raw.category,
    might: raw.might ?? 0,
    range: raw.range ?? 0,
    cooldown: raw.category === 'special' ? (raw.cd ?? null) : null,
    special: 'none',
    ...(raw.area_shape !== undefined && { areaShape: raw.area_shape }),
    assist: null,
    usableIf: [],
    rules: [],
    styles: [],
    ignored: [],
  }
  // the descriptions do not state it: a melee weapon refined for an effect gives HP+3
  if (raw.category === 'weapon' && raw.refine_kind && raw.range === 1) {
    skill.rules.push({
      skillId: raw.id,
      when: 'passive',
      if: [],
      effect: { type: 'permanent_stats', stats: { hp: 3 } },
    })
  }
  if (raw.stats) {
    skill.rules.push({
      skillId: raw.id,
      when: 'passive',
      if: [],
      effect: { type: 'permanent_stats', stats: raw.stats },
    })
  }
  const input = (entry?.effects ?? { body: [] }) as CompilerInput
  if (skill.slot === 'assist')
    skill.assist = { kinds: [], notOnRefreshers: false }
  new Compiler(skill, input).run()
  if (skill.assist) classify(skill, skill.assist, input.body)
  if (skill.special === 'none' && skill.slot === 'special') {
    skill.special = specialKind(skill.rules)
  }
  // Galeforce, Requiem Dance: what comes with the action also waits for the Special
  if (skill.rules.some((r) => r.charged))
    for (const rule of skill.rules)
      if (rule.when === 'after_combat') rule.charged = true
  return skill
}

/** Known by the engine: Panic changes the bonuses, Isolation stops the Assists, False Start the start of the turn. */
const EXECUTED_STATUSES = ['Panic', 'Isolation', 'False Start']

/** Run a status from its definition. */
export function compileStatus(name: string, body: unknown[]): CompiledSkill {
  const status: CompiledSkill = {
    id: name,
    name,
    slot: 'status',
    might: 0,
    range: 0,
    cooldown: null,
    special: 'none',
    assist: null,
    usableIf: [],
    rules: [],
    styles: [],
    ignored: [],
  }
  const movement = movementKeyword(name)
  if (movement)
    status.rules.push({ skillId: name, when: 'map', if: [], effect: movement })
  else if (!EXECUTED_STATUSES.includes(name))
    new Compiler(status, { body: [body as Node[]] }).run()
  return status
}

export interface CompiledVein extends CompiledSkill {
  /** Whom the space concerns: the team which applied it, or its foes. */
  side: 'allies' | 'foes'
  /** Foes cannot enter the space, but can destroy it. */
  ice: boolean
  /** The vein it leaves once destroyed. */
  becomes: string | null
  cantoControl: boolean
}

/** Its rules have the point of view of the team which applied it: `foe` is a foe on the space. */
export function compileVein(vein: string, body: unknown[]): CompiledVein {
  const result: CompiledVein = {
    ...compileStatus(`Divine Vein (${vein})`, []),
    side: 'foes',
    ice: false,
    becomes: null,
    cantoControl: false,
  }
  const sentences = structuredClone(body) as Node[]
  const known = (effect: Node) => {
    if (effect.type === 'impassable') result.ice = true
    else if (effect.type === 'becomes_vein') result.becomes = effect.vein
    else if (effect.target?.canto_here) result.cantoControl = true
    else return ['allies_can_enter', 'ally_hit_first'].includes(effect.type)
    return true
  }
  for (const node of sentences) {
    if (node.space) result.side = node.space
    node.effects = ((node.effects ?? []) as Node[]).filter((e) => !known(e))
    for (const effect of node.effects)
      if (effect.target?.who === 'foes') effect.target = { who: 'foe' }
  }
  const rest = sentences.filter((n) => n.effects.length > 0)
  new Compiler(result, { body: [rest] }).run()
  return result
}

/** The kinds of an Assist, which other skills ask for. */
function classify(skill: CompiledSkill, assist: AssistUsage, body: Node[][]) {
  const text = JSON.stringify(body)
  const onTarget = (type: Effect['type']) =>
    skill.rules.some(
      ({ when, effect }) =>
        when === 'assist' &&
        effect.type === type &&
        'target' in effect &&
        ['foe', 'both'].includes(effect.target.who),
    )
  const { kinds } = assist
  if (
    /^Rally /.test(skill.name) ||
    /counts_as_rally|rally_without_special_charge|treated as a Rally/.test(text)
  )
    kinds.push('rally')
  if (assist.move) kinds.push('movement')
  if (text.includes('sing_or_dance')) {
    kinds.push('refresh')
    assist.notOnRefreshers = true
  }
  if (onTarget('heal') || onTarget('rehabilitate')) {
    kinds.push('heal')
    if (
      !/no_special_charge|rally_without|no effect on Special cooldown charge/i.test(
        text,
      )
    )
      kinds.push('charge')
  }
}

/** What a sentence tells of the use of a Style itself; false when it is an effect. */
function readStyle(style: CompiledStyle, sentence: Node): boolean {
  for (const rule of (sentence.rules ?? [sentence.rule]) as string[])
    switch (rule) {
      case 'style_no_move':
      case 'style_no_canto_remaining':
        style.stationary = true
        break
      case 'style_no_structures':
        style.noStructures = true
        break
      case 'no_movement_effects':
        style.noDisplacement = true
        break
      case 'style_not_on_turn_1':
        style.fromTurn = 2
        break
      case 'style_once_per_turn':
        style.cooldown = 1
        break
      // the turn when it was used and the next one (seen in game)
      case 'style_cooldown_2_turns':
        style.cooldown = 2
        break
      case 'style_cooldown_2_turns_if_action':
        style.cooldown = 2
        style.cooldownIfAction = true
        break
      // the effect which its condition is about
      case 'style_uses_effect':
        style.spends = style.if.flatMap((c) =>
          c.type === 'uses_left' ? [c.key] : [],
        )[0]
    }
  if (sentence.rule) return true
  const effect = sentence.effects?.length === 1 ? sentence.effects[0] : null
  switch (effect?.type) {
    case 'attack_range':
      style.range = effect.range
      style.arcaneRange = effect.arcane_range
      return true
    case 'attack_area':
      style.area = { within: effect.within, rows: effect.rows }
      return true
    case 'assist_area':
      style.assistArea = { within: effect.within, rows: effect.rows }
      return true
    case 'style_bulwark':
      style.bulwark = effect.within
      return true
    case 'style_range':
      style.unitRange = effect.range
      return true
    // the one of its weapon, which the skills read here
    case 'range_treated_as':
      return true
    default:
      return false
  }
}

function specialKind(rules: Rule[]): SpecialKind {
  const has = (type: Effect['type']) =>
    rules.some((rule) => rule.effect.type === type)
  if (has('special_aoe')) return 'aoe'
  if (has('special_shield')) return 'defensive'
  if (
    has('special_defense_percent') ||
    has('special_damage_percent') ||
    has('special_drain') ||
    rules.some((r) => r.effect.type === 'damage' && r.when === 'on_special')
  )
    return 'offensive'
  return 'none'
}

interface Context {
  timing?: string
  scope?: string
  conditions: Node[]
  notes: Node[]
  group?: Target
  /** See `Rule`. */
  afterMoves?: boolean
  /** The definitions of X, Y and Z. */
  variables: Record<string, Node>
  uses?: { count: number; per: string }
  asSpecial?: boolean
}

/** The part of a context the effects read. */
interface Clause {
  timing?: string
  scope?: string
  when: When
  conditions: Node[]
  read: (raw: unknown, changed?: Side) => Value | null
  uses?: number
  asSpecial?: boolean
  /** "Activates only when unit can attack in combat". */
  ifAttacks: boolean
  /** "Does not stack with other "deals X damage as combat begins" effects". */
  alone: boolean
  /** "Excluding area-of-effect Specials". */
  notArea: boolean
}

interface CompilerInput {
  body: Node[][]
  glossary?: Record<string, Node[]>
}

class Compiler {
  constructor(
    private skill: CompiledSkill,
    private input: CompilerInput,
  ) {
    // the condition is about the skill itself
    if (NAMED.test(JSON.stringify(input.body)))
      this.input = {
        ...input,
        body: named(input.body, skill.id),
      }
  }

  run() {
    for (const paragraph of this.input.body) {
      for (const sentence of paragraph) {
        this.clause(sentence, { conditions: [], notes: [], variables: {} })
      }
    }
    // "Granted only if number of that ally's movement type on current team ≤ 2": all that the skill grants
    if (this.input.body.flat().some((n) => n.rule === 'movement_type_limit'))
      for (const { effect } of this.skill.rules)
        if ('target' in effect && effect.target?.who === 'allies')
          effect.target.few_of_move = 2
  }

  private ignore(
    node: Node,
    kind: IgnoredEffect['kind'] = 'combat',
    area = this.inGroup || concernsOthers(node),
  ) {
    // it only acts when the player uses it
    if (this.skill.slot === 'duo' && kind === 'combat') kind = 'map'
    const text = describe(node)
    if (this.skill.ignored.some((i) => i.text === text && i.kind === kind))
      return
    this.skill.ignored.push({
      skillId: this.skill.id,
      skill: this.skill.name,
      text,
      kind,
      ...(area && { area: true }),
    })
  }

  private inGroup = false
  /** A sentence of its own may tell it of the ones before. */
  private get evenDefeated(): boolean {
    return /(to allies|"granted) even if unit's HP reaches 0/i.test(
      JSON.stringify(this.input.body),
    )
  }

  private clause(node: Node, parent: Context) {
    if (node.usable_if) {
      const usable = condition(node.usable_if, true, {
        variables: {},
        target,
        condition: () => ({ type: 'unknown' }),
      })
      if (hasUnknown(usable)) this.ignore({ if: [node.usable_if], effect: {} })
      else this.skill.usableIf.push(usable)
      return
    }
    if (node.rule) {
      this.rule(node, parent)
      return
    }
    if (node.style !== undefined) {
      this.style(node)
      return
    }
    if (node.for) {
      this.group(node, parent)
      return
    }
    // "Allies within 2 spaces gain: ...": these sentences already have the point of view of the ally.
    // A condition on the whole would be about the unit, not about the ally: it is ignored below.
    const gaining = node.gain && !parent.group ? target(node.gain) : null
    if (
      gaining?.who === 'allies' &&
      Object.keys(node).every((k) => k === 'gain' || k === 'skill') &&
      (gaining.include === undefined || gaining.include === 'unit')
    ) {
      this.inGroup = true
      for (const sentence of node.skill as Node[])
        this.clause(sentence, { ...parent, group: gaining })
      this.inGroup = false
      return
    }
    // the limit of a sentence is on its last effect: the others are not concerned
    const limited = [node, node.also?.at(-1)].some((n) =>
      hasLimit(n?.effects?.at(-1) ?? {}),
    )
    const own = ((node.notes ?? []) as Node[]).filter(
      (n) =>
        !limited || CHANGING_NOTES.test(unreadNote(n.text ?? '', true) ?? ''),
    )
    const ctx: Context = {
      timing: node.timing ?? parent.timing,
      scope: node.scope ?? parent.scope,
      conditions: [
        ...parent.conditions,
        ...(node.if ? [node.if] : []),
        ...exceptions(node),
      ],
      notes: [...parent.notes, ...own],
      afterMoves:
        parent.afterMoves ||
        ((node.notes ?? []) as Node[]).some((n) =>
          AFTER_MOVES.test(n.text ?? ''),
        ),
      group: parent.group,
      variables: { ...parent.variables, ...node.variables },
      uses: usesOf(node) ?? parent.uses,
      asSpecial: node.as_special ?? parent.asSpecial,
    }
    if (!node.effects) {
      // a sentence of another shape, such as a skill given to other units
      if (
        Object.keys(node).some(
          (k) =>
            ![
              'notes',
              'variables',
              'uses',
              'uses_per',
              'except',
              'only_if',
              'as_special',
            ].includes(k),
        )
      )
        this.ignore(node)
      for (const note of node.notes ?? []) this.note(note)
      return
    }
    for (const effect of node.effects as Node[]) {
      if (effect.effects) this.clause(effect, ctx)
      else this.effect(effect, ctx)
    }
    for (const also of (node.also ?? []) as Node[]) {
      this.clause(
        { ...also, ...(also.if && { if: readInCombat(also.if) }) },
        { ...ctx, notes: parent.notes },
      )
    }
    for (const note of node.notes ?? []) this.note(note, limited)
  }

  private style(node: Node) {
    const reader: ValueReader = {
      variables: {},
      target,
      condition: () => ({ type: 'unknown' }),
    }
    const style: CompiledStyle = {
      name: node.style,
      kind:
        this.skill.slot === 'status'
          ? 'status'
          : /Arcane/.test(node.kind)
            ? 'arcane'
            : 'skill',
      if: node.if ? [condition(node.if, false, reader)] : [],
      forAssist: false,
      stationary: false,
      noStructures: false,
      noDisplacement: false,
      fromTurn: 1,
      cooldown: 0,
      cooldownIfAction: false,
      skill: {
        ...this.skill,
        slot: 'style',
        usableIf: [],
        rules: [],
        styles: [],
        ignored: [],
      },
    }
    // the rules common to the Range+ Styles are in the definition of the keyword
    const common = /^Range\+/.test(node.kind)
      ? (this.input.glossary?.[node.kind] ?? [])
      : []
    const rest = [...(node.body as Node[]), ...common].filter(
      (sentence) => !readStyle(style, sentence),
    )
    new Compiler(style.skill, { ...this.input, body: [rest] }).run()
    style.forAssist =
      style.assistArea !== undefined ||
      style.skill.rules.some((rule) => rule.when === 'after_assist')
    this.skill.styles.push(style)
    if (style.if.some(hasUnknown))
      this.ignore({ if: [node.if], effect: { text: node.style } }, 'map')
    for (const { text, kind } of style.skill.ignored)
      this.ignore(
        { text: `${node.style}: ${text}` },
        kind === 'note' ? kind : 'map',
      )
  }

  /** A sentence known by a name: how a skill works, rather than an effect. */
  private rule(node: Node, ctx: Context) {
    if (node.rule === 'text') this.note(node)
    const known = MAP_RULES[node.rule]
    if (known)
      this.skill.rules.push({
        skillId: this.skill.id,
        when: 'map',
        if: [],
        effect: { type: known },
      })
    if (node.rule !== 'staff_full_damage') return
    if (ctx.conditions.length > 0 || ctx.group) this.ignore({ text: node.rule })
    else
      this.skill.rules.push({
        skillId: this.skill.id,
        when: 'combat',
        if: [],
        effect: { type: 'staff_full_damage' },
      })
  }

  /** "For allies within 2 spaces of unit, ...": the rest, as the skill of each unit of the group. */
  private group(raw: Node, parent: Context) {
    const node = withFilter(raw)
    const { for: area, ...rest } = node
    const group = target(area)
    // "for unit, X = 10; for allies, X = 5"
    const own = group?.include === 'unit' ? forMember(rest, 'unit') : null
    const { include: _include, ...others } = area
    if (own) {
      const clause =
        !parent.group && parent.conditions.length === 0
          ? asMember(own, 'allies')
          : null
      if (!clause) {
        this.ignore(node)
        return
      }
      this.clause(clause, parent)
      this.clause({ ...forMember(rest, 'allies')!, for: others }, parent)
      return
    }
    const clause =
      group &&
      (group.who === 'allies' || group.who === 'foes') &&
      group.of === undefined &&
      !parent.group &&
      // conditions on the owner, which is not in this combat
      parent.conditions.length === 0
        ? asMember(forMember(rest, 'allies') ?? rest, group.who)
        : null
    if (!clause) {
      this.ignore(node)
      return
    }
    this.inGroup = true
    this.clause(clause, { ...parent, group: group! })
    this.inGroup = false
  }

  /** `limited`: the amount this note is about has a limit, read with it. */
  private note(note: Node | string, limited = false) {
    const text = typeof note === 'string' ? note : note.text
    if (text === undefined) return
    const unread = unreadNote(text, limited)
    if (!unread) return
    this.ignore({ text: unread }, 'note')
  }

  /** What an Assist does when it is used, or what its use triggers; null for the other moments. */
  private assistMoment(
    raw: Node,
    ctx: Context,
  ): 'assist' | 'after_assist' | 'duo' | null {
    if (ctx.timing || raw.timing) return null
    if (this.skill.slot === 'duo') return 'duo'
    if (ctx.group) return null
    if (ctx.conditions.some((c) => mentions(c, ASSIST_CONDITION_TYPES)))
      return raw.type === 'lose_restored_hp' ? null : 'after_assist'
    if (this.skill.slot !== 'assist') return null
    // Gold Serpent+: "if total bonuses on unit = 0 during combat, unit deals +Y damage"
    if (ctx.conditions.some((c) => c.at === 'combat')) return null
    if ((raw.scope ?? ctx.scope) === 'combat') return null
    if (['keyword', 'special_cooldown', 'stats'].includes(raw.type)) return null
    if (raw.items?.some((i: Node) => i.type === 'permanent_stats')) return null
    return 'assist'
  }

  private effect(raw: Node, parent: Context) {
    const moment = this.assistMoment(raw, parent)
    if (moment === 'duo') return this.compile(raw, parent, moment)
    // the other unit of these moments has the place of the foe
    const timing = raw.timing ?? parent.timing
    const partner =
      moment !== null || timing === 'ally_acts' || timing === AFTER_ALLY
    this.compile(
      partner ? asPartner(raw) : raw,
      partner
        ? {
            ...parent,
            conditions:
              timing === AFTER_ALLY
                ? aboutAlly(parent.conditions, raw)
                : parent.conditions.map(asPartner),
            variables: asPartner(parent.variables),
          }
        : parent,
      moment,
    )
  }

  private compile(
    raw: Node,
    parent: Context,
    assist: 'assist' | 'after_assist' | 'duo' | null,
  ) {
    // what the target clause also tells: a condition, a moment
    const { when: given, scope: moment, ...who } = raw.target ?? {}
    // Damiell Bow: for the target of an Assist, a condition
    const notOnCavalry =
      assist !== null && who.who === 'foe' && who.without_ranged_cavalry
    if (notOnCavalry) delete who.without_ranged_cavalry
    const node: Node = raw.target ? { ...raw, target: who } : raw
    if (moment !== undefined) node.scope ??= moment
    const ctx: Context = {
      ...parent,
      timing: raw.timing ?? parent.timing,
      conditions: [
        ...parent.conditions,
        ...(given ? [given] : []),
        ...exceptions(raw),
      ],
      variables: { ...parent.variables, ...raw.variables },
      uses: usesOf(raw) ?? parent.uses,
    }
    const moments = RAID_TIMINGS[ctx.timing ?? '']
    if (moments) {
      for (const { timing, if: only } of moments)
        this.compile(
          { ...node, timing },
          { ...parent, conditions: [...parent.conditions, ...only] },
          assist,
        )
      return
    }
    const early = 'aether_raids_defense_transform'
    if (
      node.type === 'transform' &&
      ctx.conditions.some((c) => c.type === early)
    ) {
      this.compile(
        { type: 'raid_transform', timing: 'start_of_enemy_phase' },
        {
          ...parent,
          conditions: [
            ...parent.conditions.filter((c) => c.type !== early),
            RAID_DEFENSE,
            FIRST_TURN,
          ],
        },
        assist,
      )
      return
    }
    if (
      ctx.timing === 'canto_triggers' ||
      ctx.conditions.some((c) => mentions(c, CANTO_TRIGGERS))
    ) {
      this.cantoAssist(node, ctx)
      return
    }
    // Union: "if ally within 3 spaces of unit initiates combat, grants … to that ally after their combat"
    const theirs = ctx.conditions.find((c) => c.type === 'ally_initiates')
    if (theirs && who.who === 'that_ally' && moment === 'after_their_combat') {
      this.compile(
        { ...node, target: { who: 'unit' }, scope: 'after_combat' },
        {
          ...parent,
          conditions: [
            ...ctx.conditions.filter((c) => c !== theirs),
            { type: 'initiates', who: 'unit' },
          ],
          group: { who: 'allies', within: theirs.within },
        },
        assist,
      )
      return
    }
    // "by 40%, but by 70% from the second of consecutive attacks"
    if (node.type === 'damage_reduction' && node.consecutive) {
      const { consecutive, ...rest } = node
      for (const negated of [true, false])
        this.compile(
          { ...rest, percent: negated ? rest.percent : consecutive },
          {
            ...parent,
            conditions: [
              ...parent.conditions,
              { type: 'consecutive_attacks', negated },
            ],
          },
          assist,
        )
      return
    }
    // Pair Up is not simulated
    if (who.who === 'pair_up_cohort' && !who.include) return
    // how to read the amount of the previous sentence
    if (INDEPENDENT.includes(node.type)) return
    if (SAVIOR.has(node.type) || node.keyword === 'Savior') {
      this.savior(node, ctx)
      return
    }
    if (node.type === 'keyword' && !ctx.group) {
      const definition = this.input.glossary?.[node.keyword]
      if (
        definition &&
        !/"type":"(text|keyword)"/.test(
          JSON.stringify(definition, (key, value) =>
            key === 'notes' ? undefined : value,
          ),
        )
      ) {
        for (const sentence of definition) this.clause(sentence, ctx)
        return
      }
    }
    const scope: string | undefined = node.scope ?? ctx.scope
    const outside = assist !== null || OUTSIDE_COMBAT.has(node.type)
    const ignore = (
      kind: IgnoredEffect['kind'] | undefined = outside ? 'map' : undefined,
    ) =>
      this.ignore(
        ctx.conditions.length > 0 ? { if: ctx.conditions, effect: node } : node,
        kind,
      )
    if (assist === 'assist' && this.skill.assist) {
      const { spaces = 1 } = node
      if (node.type === 'assist_move' || node.type === 'swap') {
        if (ctx.conditions.length > 0) return ignore()
        if (node.kind !== 'follow')
          this.skill.assist.move = { kind: node.kind ?? 'swap', spaces }
        return
      }
    }
    if (
      MOBILITY.has(node.type) &&
      (ctx.timing || scope === 'next_action' || assist)
    ) {
      // "at start of turn, unit can move 1 extra space": a status
      const kind = node.type === 'gravity' ? 'inflict' : 'grant'
      // Njörun's Zeal: with the other action it grants
      if (ctx.timing === 'special_triggers') {
        if (this.skill.slot !== 'special' || kind !== 'inflict')
          return ignore('map')
        this.compile(
          { ...asStatus(node, kind), timing: 'after_combat' },
          parent,
          assist,
        )
        return
      }
      this.compile(asStatus(node, kind), parent, assist)
      return
    }
    if (
      node.type === 'extra_movement' &&
      ctx.conditions.some((c) => c.type === 'transforms')
    ) {
      this.effect(
        { ...asStatus(node, 'grant'), timing: 'after_start_of_turn' },
        parent,
      )
      return
    }
    const movement = mapEffect(node, ctx.conditions)
    if (movement) {
      const reader: ValueReader = {
        variables: ctx.variables,
        target,
        condition: (c) => condition(c, true, reader),
      }
      const conditions = ctx.conditions
        .flatMap(flattenAll)
        .filter((c) => c.type !== 'any_ally_hp')
        .map((c) => condition(c, true, reader))
      if (ctx.timing || ctx.group || conditions.some(hasUnknown))
        return ignore('map')
      this.skill.rules.push({
        skillId: this.skill.id,
        when: 'map',
        if: conditions,
        effect: movement,
      })
      return
    }
    if (MAP_EFFECTS.has(node.type) || isMapKeyword(node)) return ignore('map')

    // conditions which are moments: "when unit deals damage", "if foe would reduce unit's HP to 0"
    let trigger: When | undefined
    const atoms: Node[] = []
    for (const condition of ctx.conditions.flatMap(flattenAll)) {
      const own = condition.who === undefined || condition.who === 'unit'
      if (condition.type === 'deals_damage' && own) {
        trigger = 'on_hit'
        if (condition.strikes === 'follow_up')
          atoms.push({ type: 'in_follow_up' })
      } else if (condition.type === 'special_damage_dealt' && own)
        trigger = 'on_special'
      else if (condition.type === 'would_die' && own) {
        // "survives with 1 HP, and after combat, restores 99 HP"
        if (ctx.timing === 'after_combat' || scope === 'after_combat')
          atoms.push({ type: 'survived', who: 'unit' })
        else trigger = 'would_die'
      } else if (condition.type === 'defeated' && condition.who === 'unit')
        trigger = 'defeated'
      else if (condition.type === 'special_triggers' && own)
        trigger = 'on_special'
      else if (condition.type === 'foe_attacks_first_in_phase')
        trigger = 'first_foe_attack'
      // "If a skill compares unit's Spd to a foe's...": what a phantom stat is for
      else if (condition.type === 'stat_check' && node.type === 'phantom_stat')
        continue
      // the target of the effect is chosen the same way: without such a foe, nobody
      else if (
        condition.type === 'foe_in_area_stat' &&
        node.target?.who === 'foes' &&
        node.target.filter?.stat === condition.stat
      )
        continue
      else atoms.push(condition)
    }
    // the target of an attack; for other actions, such as assists, it is not the foe
    if (
      (ctx.timing === 'after_combat' || scope === 'after_combat') &&
      node.target
    ) {
      node.target = this.asFoe(node.target)
    }
    // "if a foe's Res < unit's Res and that foe is adjacent to another foe": which foes have the effect
    const weak = atoms.findIndex((a) => a.type === 'foe_stat_adjacent_foe')
    if (weak >= 0 && node.target?.who === 'foe') {
      const [{ stat, op, plus }] = atoms.splice(weak, 1) as [Node]
      node.target = {
        who: 'foes',
        of: 'another_foe',
        within: 1,
        filter: { stat, op, plus },
      }
    }
    const visible = ctx.timing === 'start_of_combat'
    const comparison = atoms.find(
      (a) => a.type === 'stat_compare' && a.stat !== 'hp' && !a.plus,
    )
    const atStart = visible && comparison?.at !== 'combat'
    const reader = (changed?: Side): ValueReader => ({
      variables: ctx.variables,
      compared: comparison?.stat,
      // the changes of stats come before the stats in combat, the other effects read these
      comparedAtStart: atStart && changed !== undefined,
      comparedPositive: atStart && comparison ? greater(comparison) : undefined,
      changed,
      target: (t) => target(this.asFoe(t)),
      condition: (c) =>
        // "X = 5 when Special triggers"
        c.type === 'special_triggers' && isSide(c.who)
          ? { type: 'special_now', who: c.who }
          : condition(c, visible, reader()),
    })
    // Vital Astra: compared in combat, as the difference it is about
    const inCombat =
      !['grant', 'inflict'].includes(node.type) &&
      readsCompared(node, ctx.variables)
    const conditions = atoms.map((atom) =>
      condition(atom, visible && !(inCombat && atom === comparison), reader()),
    )
    const told = [...ctx.notes, ...((node.notes ?? []) as Node[])].flatMap(
      partsOf,
    )
    if (told.some((part) => STYLE_RESTRICTED.test(part)))
      conditions.push({ type: 'style_free' })
    const fallen = told.some((part) => FALLEN_WITHOUT_SPECIAL.test(part))
    if (fallen)
      conditions.push({
        type: 'any',
        items: [
          { type: 'special_triggered', who: 'unit' },
          { type: 'standing', who: 'unit' },
        ],
      })
    // Heavenly Light: the Special triggers when it is ready
    if (
      this.skill.slot === 'special' &&
      assist === 'after_assist' &&
      ctx.conditions.some((c) => mentions(c, HEALS))
    )
      conditions.push(
        { type: 'special_ready', who: 'unit' },
        { type: 'assist', kinds: ['charge'], received: false },
      )
    if (
      assist &&
      (notOnCavalry ||
        [...ctx.notes, ...(node.notes ?? [])].some((n: Node) =>
          NOT_ON_CAVALRY.test(n.text ?? ''),
        ))
    )
      conditions.push({
        type: 'any',
        items: [
          ...['infantry', 'armored', 'flying'].map((move): Condition => ({
            type: 'move',
            who: 'foe',
            move,
          })),
          { type: 'range', who: 'foe', range: 1 },
        ],
      })
    if (conditions.some((c) => c.type === 'unknown')) return ignore()

    let timing: { when: When[]; if?: Condition } | undefined
    if (ctx.timing) {
      timing = TIMINGS[ctx.timing]
      if (!timing) return ignore('map')
    } else {
      timing = { when: [assist ?? 'combat'] }
      // it waits for what the Assist restored
      if (assist && node.type === 'lose_restored_hp')
        timing = { when: ['after_assist'] }
    }
    if (scope === 'after_combat' && timing.when[0] === 'combat')
      timing = { when: ['after_combat'] }
    if (trigger) {
      const from =
        trigger === 'defeated' ? ['after_combat'] : ['combat', 'on_special']
      if (!from.includes(timing.when[0]!)) return ignore()
      timing = { when: [trigger] }
    }
    if (timing.if) conditions.push(timing.if)
    if (ctx.conditions.some((c) => c.fights))
      timing = { when: ['after_ally_attack', 'after_ally_defense'] }
    // "if unit's HP ≥ 25% after start-of-turn healing and damage effects are applied"
    if (atoms.some((a) => a.at === 'after_start_of_turn')) {
      const late = timing.when.map((when) => LATE[when])
      if (late.some((when) => !when)) return ignore()
      timing = { when: late as When[] }
    }
    // Fire Emblem, Righteous Wind: what the Special itself does, for the whole team
    if (
      this.skill.slot === 'special' &&
      timing.when[0] === 'after_combat' &&
      node.target?.who === 'unit_and_allies' &&
      !conditions.some((c) => AFTER_SPECIAL.includes(c.type))
    )
      conditions.push({ type: 'special_triggered', who: 'unit' })
    // the effect of a Duo Skill, or of an Assist
    if (node.type === 'apply_vein' && timing.when[0] === 'combat')
      return ignore('map')

    const notes = [...ctx.notes, ...((node.notes ?? []) as Node[])]
    const effects = this.translate(node, {
      scope,
      timing: ctx.timing,
      when: timing.when[0]!,
      conditions: atoms,
      read: (value, changed) => parseValue(value, reader(changed)),
      // "once per turn" is about the combat, not about one strike of it
      uses:
        ctx.uses?.per === 'combat' || node.strikes === 'next'
          ? ctx.uses?.count
          : undefined,
      asSpecial: notes.some((n: Node) => NON_SPECIAL.test(n.text ?? ''))
        ? false
        : (raw.as_special ?? ctx.asSpecial),
      ifAttacks: notes.some((n: Node) => ONLY_ATTACKING.test(n.text ?? '')),
      alone: notes.some((n: Node) => ALONE.test(n.text ?? '')),
      notArea: notes.some((n: Node) => NOT_AREA.test(n.text ?? '')),
    })
    if (!effects) return ignore(isMovementOnly(node) ? 'map' : undefined)
    // a limit is read with the amount it follows
    const limited = hasLimit(node)
    const changes = (n: Node) =>
      CHANGING_NOTES.test(unreadNote(n.text ?? '', limited) ?? '')
    if (notes.some(changes)) return ignore()
    // "once per combat" is only followed by the reductions; a unit never survives twice in a combat
    const capPerTeam =
      node.type === 'damage_cap' && ctx.uses?.per === 'map_turn'
    const twicePerTurn =
      (capPerTeam ||
        ((node.type === 'damage_cap' || isMapMoment(timing.when[0]!)) &&
          ctx.uses?.per === 'turn')) &&
      ctx.uses?.count === 2
    const perPhase = ['phase', 'map_phase'].includes(ctx.uses?.per ?? '')
    const perTeam =
      ctx.uses?.per === 'map_phase' ||
      capPerTeam ||
      (ctx.uses?.per === 'map_turn' && timing.when[0] === 'defeated')
    const oncePerTurn =
      (ctx.uses?.per === 'turn' && ctx.uses.count === 1) ||
      perPhase ||
      capPerTeam ||
      twicePerTurn ||
      // "Additional action granted once per turn only"
      (assist === 'assist' &&
        node.type === 'another_action' &&
        node.target?.who !== 'foe')
    // "for allies within 3 spaces…, ally survives with 1 HP (once per turn)": once for all of them (seen in game)
    const shared =
      oncePerTurn &&
      ctx.group?.who === 'allies' &&
      !isMapMoment(timing.when[0]!)
    const evenUnused = ctx.notes
      .flatMap(partsOf)
      .some((part) => COUNTED_ANYWAY.test(part))
    // what keeps a unit at 1 HP, and what follows
    const rests =
      ctx.uses?.count === 1 &&
      ['map', 'three_turns'].includes(ctx.uses.per) &&
      (node.type === 'survive' ||
        (ctx.uses.per === 'three_turns' && isMapMoment(timing.when[0]!)) ||
        conditions.some((c) => c.type === 'survived' && c.who === 'unit'))
        ? ctx.uses.per
        : null
    if (
      ctx.uses &&
      !rests &&
      !(perTeam && !perPhase) &&
      !(oncePerTurn && isMapMoment(timing.when[0]!)) &&
      // it is after the combat: once
      !(
        node.type === 'heal' &&
        ctx.uses.per === 'combat' &&
        timing.when[0] === 'after_combat'
      ) &&
      ((![
        'damage_reduction',
        'damage_cap',
        'survive',
        'miracle',
        'no_damage',
        'triangle_color',
      ].includes(node.type) &&
        node.after !== 'first_special') ||
        !(oncePerTurn || ctx.uses.per === 'combat'))
    )
      return ignore()
    // the parts of a condition the engine cannot check: true only when another part of an "or" is
    if (conditions.some(hasUnknown)) ignore('note')
    for (const note of (node.notes ?? []) as Node[]) this.note(note, limited)

    const evenDefeated =
      fallen ||
      timing.when[0] === 'after_team_combat' ||
      (this.evenDefeated &&
        timing.when[0] === 'after_combat' &&
        (node.target?.who === 'unit_and_allies' ||
          (node.target?.who === 'allies' && node.target.include === 'unit')))
    // Galeforce, Njörun's Zeal: it triggers after the combat, when it is ready
    const galeforce =
      this.skill.slot === 'special' &&
      node.type === 'another_action' &&
      timing.when[0] === 'after_combat' &&
      (!conditions.some((c) => AFTER_SPECIAL.includes(c.type)) ||
        notes.some((n: Node) => TRIGGERS_AFTER.test(n.text ?? '')))
    const checked = galeforce
      ? conditions.filter((c) => c.type !== 'special_triggered')
      : conditions
    for (const { effect, when } of effects) {
      for (const moment of when ? [when] : timing.when) {
        if (!allowed(effect, moment)) {
          ignore()
          return
        }
        this.skill.rules.push({
          skillId: this.skill.id,
          when: moment,
          if: checked,
          effect,
          ...(ctx.group && { group: ctx.group }),
          ...(oncePerTurn && { oncePerTurn }),
          ...(twicePerTurn && { timesPerTurn: 2 }),
          ...(perPhase && { perPhase }),
          ...((perTeam || shared) && { perTeam: true }),
          ...(oncePerTurn && evenUnused && { evenUnused }),
          ...(evenDefeated && { evenDefeated }),
          ...(ctx.afterMoves &&
            moment === 'after_combat' && { afterMoves: true }),
          ...(galeforce && { charged: true }),
          ...(rests === 'map' && { oncePerMap: true }),
          // used on the turn 2, it is back on the turn 4 (seen in game)
          ...(rests === 'three_turns' && { restTurns: 2 }),
        })
      }
    }
  }

  /** "When Canto triggers, enables unit to use Reposition on ally". */
  private cantoAssist(node: Node, ctx: Context) {
    const use =
      node.type === 'canto_refresh'
        ? { range: 1 }
        : node.type === 'keyword'
          ? CANTO_ASSISTS[node.keyword]
          : undefined
    const reader: ValueReader = {
      variables: ctx.variables,
      target,
      condition: (c) => condition(c, true, reader),
    }
    const conditions = ctx.conditions
      .flatMap(flattenAll)
      .filter((c) => !CANTO_TRIGGERS.has(c.type))
      .map((c) => condition(c, true, reader))
    if (!use || ctx.group || conditions.some(hasUnknown)) {
      this.ignore({ if: ctx.conditions, effect: node }, 'map')
      return
    }
    this.skill.rules.push({
      skillId: this.skill.id,
      when: 'map',
      if: conditions,
      effect: {
        type: 'canto_assist',
        ...use,
        ...(ctx.notes
          .flatMap(partsOf)
          .some((part) => OTHER_CANTO.test(part)) && { otherCanto: true }),
      },
      ...(ctx.uses?.per === 'turn' && { oncePerTurn: true }),
    })
  }

  /** Who protects whom, read before the combat. */
  private savior(node: Node, ctx: Context) {
    const all = ctx.conditions.flatMap(flattenAll)
    const attack = all.find((c) => c.type === 'foe_attacks_ally')
    const reader: ValueReader = {
      variables: ctx.variables,
      target,
      condition: (c) => condition(c, true, reader),
    }
    const conditions = all
      .filter((c) => c !== attack)
      .map((c) => condition(c, true, reader))
    let effect: Effect | null
    if (node.type !== 'keyword')
      effect = {
        type: 'stop_savior',
        of: SAVIOR.get(node.type)!,
      }
    else
      effect =
        attack &&
        (attack.weapons ?? []).every((w: string) => w in WEAPONS) &&
        (!attack.target || target(attack.target))
          ? {
              type: 'savior',
              within: attack.within,
              ...(attack.target && { ally: target(attack.target)! }),
              ...(attack.range && { range: attack.range }),
              ...(attack.weapons && { weapons: attack.weapons }),
            }
          : null
    if (!effect || ctx.timing || ctx.group || conditions.some(hasUnknown)) {
      this.ignore({ if: ctx.conditions, effect: node }, 'combat', true)
      return
    }
    this.skill.rules.push({
      skillId: this.skill.id,
      when: 'savior',
      if: conditions,
      effect,
    })
  }

  /** The target of an attack is the foe. */
  private asFoe(node: Node): Node {
    const foe = (who: unknown) => (who === 'target' ? 'foe' : who)
    return {
      ...node,
      who: foe(node.who),
      ...(node.of && { of: foe(node.of) }),
      ...(node.include && { include: foe(node.include) }),
    }
  }

  private translate(
    node: Node,
    ctx: Clause,
  ): { effect: Effect; when?: When }[] | null {
    const one = (effect: Effect | null, when?: When) =>
      effect && [{ effect, when }]
    const isSpecial = this.skill.slot === 'special'
    const plain = !ctx.timing && !ctx.scope && ctx.when === 'combat'

    switch (node.type) {
      case 'stats':
        if (!plain || ctx.conditions.length > 0) return null
        return one(permanent([node]), 'passive')

      case 'grant':
      case 'inflict':
        return this.grant(node, ctx)

      case 'move_away':
        if (!isSide(node.who) || node.value !== 1) return null
        return one({
          type: 'displace',
          kind: node.who === 'unit' ? 'unit_away' : 'foe_away',
        })
      case 'follow':
        return one({ type: 'displace', kind: 'follow' })
      case 'swap_spaces':
        return one({
          type: 'displace',
          kind: node.with === 'foe' ? 'swap' : 'swap_partner',
        })

      case 'cadenza': {
        const { range_plus: rangePlus, ...area } = node.area
        return one({
          type: 'cadenza',
          area: { ...area, ...(rangePlus !== undefined && { rangePlus }) },
          uses: node.per_turn,
          repeats: node.repeats ?? false,
          shared: node.shared ?? false,
          fought: node.only === 'fought',
        })
      }

      case 'apply_vein': {
        const of =
          { target: 'foe', unit_and_ally: 'both' }[node.area.of as string] ??
          node.area.of
        const { and_of: other, ...area } = node.area
        const andOf = other && target(other)
        if (andOf === null) return null
        const without = (kind: string) => node.exclude?.includes(kind) ?? false
        return one({
          type: 'apply_vein',
          vein: node.vein,
          area: { ...area, of, ...(andOf && { andOf }) },
          turns: node.turns,
          notOnFoes: without('foes'),
          notOnBreakable: without('destructible'),
          ...(without('warp_spaces') && { notOnWarps: true }),
          ...(node.exclude_vein && { notOnVein: node.exclude_vein }),
        })
      }

      case 'special_cooldown':
        return one({ type: 'max_cooldown', value: node.value }, 'passive')

      case 'cooldown_count': {
        const value = signed(ctx.read(node.value), node.negative)
        const to = target(node.target ?? { who: 'unit' })
        if (!value || !to) return null
        if (node.after === 'first_special')
          return to.who === 'unit'
            ? one({ type: 'cooldown_after_special', value })
            : null
        if (ctx.scope === 'before_first_attack') {
          if (to.who !== 'unit' && to.who !== 'foe') return null
          return one({
            type: 'cooldown',
            target: to,
            value,
            before: { who: to.who, strike: 'first' },
          })
        }
        if (node.before === undefined) {
          return ctx.when === 'combat'
            ? null
            : one({ type: 'cooldown', target: to, value })
        }
        if (node.before === 'Special triggers before combat')
          return one({
            type: 'cooldown',
            target: to,
            value,
            before: { who: 'unit', strike: 'area' },
          })
        const each = /^each of unit's (follow-up )?attacks$/.exec(node.before)
        if (each)
          return one({
            type: 'cooldown',
            target: to,
            value,
            before: {
              who: 'unit',
              strike: each[1] ? 'each_follow_up' : 'each',
            },
          })
        if (node.before === "foe's second strike")
          return one({
            type: 'cooldown',
            target: to,
            value,
            before: { who: 'foe', strike: 'second' },
          })
        const moments = String(node.before)
          .split(' and before ')
          .map((text) =>
            /^(unit|foe)'s first (attack|follow-up attack)$/.exec(text),
          )
        if (moments.some((m) => m === null)) return null
        return moments.map((m) => ({
          effect: {
            type: 'cooldown',
            target: to,
            value,
            before: {
              who: m![1] as Side,
              strike: m![2] === 'attack' ? 'first' : 'follow_up',
            },
          },
        }))
      }

      case 'reset_cooldown': {
        const to = target(node.target)
        return to && ctx.when !== 'combat'
          ? one({ type: node.type, target: to })
          : null
      }

      case 'cancel_affinity':
        return isSide(node.who)
          ? one({ type: node.type, who: node.who, reverse: !!node.reverse })
          : null

      case 'weakness':
        if (node.who === 'unit' && node.against?.every(isClass))
          return one({ type: 'counts_as_class', classes: node.against })
        return node.who === 'unit' && node.weapons?.every(isClass)
          ? one({ type: node.type, weapons: node.weapons })
          : null

      case 'special_charge':
        return this.charge(node)

      case 'neutralize':
        if (node.what === 'other_another_actions')
          return one({ type: 'no_other_action' }, 'map')
        // Null Panic: the bonuses count again, in and out of combat
        if (node.what === 'panic' && ctx.when === 'combat')
          return one({ type: 'neutralize', what: 'panic' }, 'passive')
        if (node.what === 'foe_foresight_snare')
          return one({ type: 'ignore_foresight_snare' }, 'map')
        if (node.what === 'status')
          return node.status === 'Undefended'
            ? one({ type: 'ignore_undefended' }, 'savior')
            : null
        if (node.what === 'new_penalties')
          return one({
            type: 'resist',
            target: { who: 'unit' },
            stats: node.stats,
            statuses: node.statuses,
          })
        return one(cleanse(node, ctx.when) ?? neutralize(node))
      case 'damage_cap':
        return one({
          type: 'damage_cap',
          value: node.value,
          strikes: node.on ?? 'all',
          ...(node.who === 'foe' && { by: 'unit' as const }),
        })
      case 'reduce_status_effect':
        return node.status === 'Deep Wounds'
          ? one({ type: 'resist_wounds', percent: node.percent })
          : null

      case 'damage':
      case 'special_damage': {
        const value = ctx.read(node.value)
        // the damage of the foe is not understood here
        if (!value || node.who) return null
        // in a Special, "boosts damage by" and "deals +X damage" have the same node without a timing
        if (
          isSpecial &&
          node.type === 'damage' &&
          plain &&
          // "if unit's Special is ready or triggered": during the whole combat
          !ctx.conditions.some((c) => mentions(c, READY_OR_TRIGGERED))
        )
          return null
        return one({
          type: 'damage',
          value: node.aoe ? { ...value, aoe: true } : value,
          specialOnly: node.type === 'special_damage',
          ...(node.on === 'first' && { first: true }),
          ...(node.on === 'first_follow_up' && { firstFollowUp: true }),
          ...(node.on === 'potent_follow' && { potentFollow: true }),
          ...(node.on === 'area_special' && { areaOnly: true }),
          ...(ctx.when === 'on_special' &&
            (ctx.notArea || noted(node, NOT_AREA)) && { notArea: true }),
        })
      }

      // "foe suffers +10 damage"
      case 'damage_taken': {
        const value = ctx.read(node.value)
        if (!value || !isSide(node.who)) return null
        return one(
          node.who === 'foe'
            ? { type: 'damage', value, specialOnly: false }
            : { type: 'vulnerable', value },
        )
      }

      case 'pierce_damage_reduction': {
        const percent = ctx.read(node.percent)
        return one(percent && { type: 'pierce_reduction', percent })
      }
      case 'special_reduction_uses':
        if (node.times === 'unlimited')
          return one({ type: 'special_reduction_twice', unlimited: true })
        return node.times === 2
          ? one({ type: 'special_reduction_twice' })
          : null
      case 'attack_with':
        return one({
          type: node.type,
          stat: node.stat,
          percent: node.percent,
        })

      case 'damage_reduction': {
        if (node.who) return null
        const effect = this.reduction(node, ctx)
        return one(
          effect,
          effect?.type === 'special_shield' ? 'combat' : undefined,
        )
      }

      case 'dodge': {
        const compare = ctx.conditions.find(
          (c) => c.type === 'stat_compare' && c.stat !== 'hp',
        )
        if (!compare) return null
        const multiplier = ctx.read(node.multiplier)
        return one(
          multiplier && { type: 'dodge', multiplier, stat: compare.stat },
        )
      }

      case 'follow_up':
        return one({ type: 'follow_up', who: node.who, value: 1 })
      case 'prevent_follow_up':
        return one({ type: 'follow_up', who: node.who, value: -1 })
      case 'follow_up_threshold': {
        const value = signed(ctx.read(node.value), node.negative)
        const who = node.who ?? 'unit'
        return value && isSide(who)
          ? one({ type: node.type, who, value })
          : null
      }
      case 'potent_follow': {
        const percent = ctx.read(node.percent)
        return one(percent && { type: 'potent_follow', percent })
      }
      case 'miracle':
        return one({ type: 'survive' }, 'would_die')
      case 'reflect_damage':
        return one({
          type: 'reflect',
          strikes: node.strikes,
          ...(node.percent && { percent: node.percent }),
        })
      case 'disable_ally_skills':
        return one({ type: 'silence_allies' })
      case 'damage_scale':
        return one({
          type: 'scale_damage',
          who: node.who,
          percent: node.percent,
        })
      case 'precombat_heal': {
        const value = ctx.read(node.value)
        return one(
          value && {
            type: 'heal_before_combat',
            value,
            ...(node.max_percent && { maxPercent: node.max_percent }),
          },
        )
      }
      case 'disable_foe_skills_outside_combat':
        return one({
          type: 'silence_other_foes',
          ...(node.color && { color: node.color }),
        })
      case 'remove_status': {
        const to = target(node.target)
        return one(to && { type: node.type, target: to, status: node.status })
      }
      case 'immune': {
        const to = target(node.target)
        if (!to || !plain || ctx.conditions.length > 0) return null
        return one(
          { type: node.type, target: to, statuses: node.statuses },
          'map',
        )
      }
      case 'additional_bonus': {
        const to = target(node.target)
        if (!to || !node.max) return null
        const { value, max } = node
        return one({ type: 'raise_bonuses', target: to, value, max })
      }
      case 'destroy_ice':
        return one({ type: node.type, rows: node.rows })
      // Triangle Adept: "with advantage, +20%; with disadvantage, -20%"
      case 'stat_percent': {
        const triangle = ctx.conditions.find((c) =>
          /^triangle_/.test(c.type),
        )?.type
        // the foe has the opposite of the unit
        const sign =
          { triangle_advantage: 1, triangle_disadvantage: -1 }[
            triangle as string
          ]! * (node.who === 'foe' ? -1 : 1)
        const percent = node.percent * sign
        if (!(percent > 0) || String(node.stats) !== 'atk') return null
        return one({ type: 'triangle_adept', who: node.who ?? 'unit', percent })
      }
      case 'great_talent': {
        const to = target(node.target)
        if (!to || !node.max || node.stats.includes('hp')) return null
        return one({
          type: 'great_talent',
          target: to,
          stats: node.stats,
          value: node.value,
          max: node.max,
          maxAllies: node.max_allies ?? node.max,
        })
      }
      case 'lower_def_res':
        return one({
          type: node.type,
          ...(ctx.notArea && { notArea: true }),
        })
      case 'attacks_twice':
      case 'counter_any_range':
      case 'vantage':
      case 'foe_vantage':
      case 'desperation':
      case 'foe_desperation':
      case 'full_potent_follow':
      case 'target_res':
      case 'disable_lower_def_res':
      case 'transform':
      case 'effective':
      case 'phantom_stat':
        return one(node as Effect)
      case 'survive':
        return one({
          type: node.type,
          ...(ctx.asSpecial === false && { asSpecial: false }),
        })
      case 'disable_priority_change':
        // "disables unit's skills that change attack priority": not those of the foe
        return one({ type: node.type, own: node.who === 'unit' })
      // "grants advantage against, and inflicts disadvantage on": the same thing twice
      case 'triangle_advantage':
      case 'triangle_disadvantage':
        return one({
          type: 'triangle_advantage',
          ...(node.color && { color: node.color }),
          ...(node.moves && { moves: node.moves }),
        })
      case 'triangle_stage':
        return one({ type: node.type, moves: node.moves })
      case 'triangle_color': {
        const { color, of, against } = node
        return one(
          of && against ? { type: node.type, color, of, against } : null,
        )
      }
      case 'counts_as_color':
        return one({ type: node.type, color: node.color })
      case 'style_counter':
        return one({ type: node.type, armored: node.armored })
      case 'prevent_area_special':
        return one({ type: node.type, who: node.who ?? 'unit' })
      case 'disable_defensive_terrain':
      case 'disable_support':
      case 'disable_staff_full_damage':
      case 'no_damage':
      case 'staff_full_damage':
        return one({ type: node.type })
      case 'prevent_own_area_special':
        return one({ type: 'prevent_area_special', who: 'unit' })
      case 'weaken_own_reduction':
        return one({ type: node.type, percent: node.percent })
      case 'special_twice':
      case 'special_block':
        return one({ type: node.type, value: node.value })
      case 'prevent_special_on_hit':
        return one(
          { type: node.type, strikes: node.strikes ?? 'all' },
          'on_special',
        )
      case 'next_attack_damage': {
        const value = ctx.read(node.value)
        return one(
          value && {
            type: node.type,
            value,
            ignoresReduction: node.ignores_reduction ?? false,
            ...(node.after === 'own_special' && { afterSpecial: true }),
          },
        )
      }
      case 'copy_bonuses': {
        const to = target(node.target)
        const from =
          typeof node.from === 'string'
            ? node.from
            : target(this.asFoe(node.from))
        return one(
          to &&
            from && {
              type: 'copy_statuses',
              target: to,
              from,
              ...(node.with_stats && { withStats: true }),
              ...(node.without && { without: node.without }),
            },
        )
      }
      case 'inflict_highest': {
        const to = target(node.target)
        return one(
          to && {
            type: 'lower_highest_stats',
            target: to,
            value: -node.value,
            count: node.count,
            atkHandicap: node.atk_handicap ?? 0,
          },
        )
      }
      case 'copy_penalties': {
        const to = target(node.target)
        return one(to && { type: node.type, target: to })
      }
      case 'extended_status': {
        const { type, status, within } = node
        return one({ type, status, within }, 'map')
      }
      // Special cooldown charge +0 when unit uses an Assist
      case 'cooldown_frozen':
        return node.who === 'unit' ? one({ type: node.type }) : null
      // Stall takes back the movement which start-of-turn skills just gave
      case 'neutralize_extra_movement':
        return one({
          type: 'remove_status',
          status: 'Mobility increased',
          target: { who: 'unit' },
        })
      case 'reset_style':
        return one({ type: node.type, target: { who: 'unit' } })
      case 'disable_statuses':
      case 'not_counted':
      case 'removed_together':
        return one({ type: node.type, statuses: node.statuses }, 'map')
      case 'keep_stat_penalties':
      case 'prevent_bonus_theft':
      case 'no_damage_outside_combat':
        return one({ type: node.type }, 'map')
      case 'cancel_attack':
        return one({ type: node.type })
      case 'disable_own_skills_in_ally_combat':
        return one({ type: 'silence_self' }, 'map')
      case 'prevent_counter':
      case 'prevent_special':
      case 'prevent_heal':
        if (node.who !== 'unit' && node.who !== 'foe') return null
        return one({ type: node.type, who: node.who })

      case 'another_action': {
        const to = target(node.target ?? { who: 'unit' })
        return one(to && { type: node.type, target: to })
      }
      case 'always_transform':
        return one({ type: node.type }, 'turn_start')
      case 'end_action': {
        const to = target(node.target ?? { who: 'unit' })
        return one(to && { type: node.type, target: to })
      }
      case 'remove_vein':
      case 'raid_transform':
        return one({ type: node.type })
      case 'destroy_structure':
        return one({ type: node.type, structure: node.structure })
      case 'protect_bonuses':
      case 'protect_action': {
        const to = target(node.target)
        if (!to || !plain || ctx.conditions.length > 0) return null
        return one({ type: node.type, target: to }, 'map')
      }
      case 'minimum_damage':
        return one({
          type: node.type,
          leaves: node.foe_hp_minus,
          strikes: node.on,
        })
      case 'move_adjacent_allies_across':
        return one({ type: 'move_across' })
      case 'reset_weapon_uses':
        return one({ type: node.type })
      case 'reset_once_per_turn':
        return one({ type: node.type, slot: node.of })
      // "if Canto has already been triggered by target ally, re-enables Canto"
      case 're_enable_canto': {
        if (node.target) {
          const to = target(node.target)
          return one(to && { type: node.type, target: to })
        }
        const canto = ctx.conditions.find((c) => c.type === 'canto_triggered')
        const who = canto?.who === 'foe' ? 'foe' : 'unit'
        return one({ type: node.type, target: { who } })
      }
      case 'duo_reset':
        return one({ type: 'reset_duo', target: { who: 'unit' } })
      case 'swap_hp':
        return one({ type: node.type, target: { who: 'foe' } })
      case 'penalties_to_bonuses':
      case 'bonuses_to_penalties': {
        const to = target(node.target)
        return one(to && { type: node.type, target: to })
      }
      case 'rehabilitate':
        return one({
          type: node.type,
          target: target(node.target)!,
          min: node.min ?? 0,
        })
      case 'lose_restored_hp':
        return one({
          type: 'hurt',
          target: { who: 'unit' },
          value: { formula: { type: 'hp_restored' } },
        })

      // "restores an additional 10 HP to target ally"
      case 'additional_heal':
      case 'heal':
      case 'fixed_damage': {
        const to = target(node.target ?? { who: 'unit' })
        const value = ctx.read(node.value)
        if (!to || !value) return null
        return one({
          type: node.type === 'fixed_damage' ? 'hurt' : 'heal',
          target: to,
          value,
        })
      }
      case 'self_damage':
      case 'precombat_damage': {
        const who = node.type === 'self_damage' ? 'unit' : node.target?.who
        const value = ctx.read(node.value)
        if (!isSide(who) || !value || ctx.when !== 'combat') return null
        return one({
          type: 'hurt_before_combat',
          who,
          value,
          ...(ctx.ifAttacks && { ifAttacks: true }),
          ...(ctx.alone && { alone: true }),
        })
      }

      case 'special_defense_percent':
      case 'special_damage_percent':
      case 'special_drain':
        // Absorb: at each attack
        if (
          node.type === 'special_drain' &&
          this.skill.slot === 'weapon' &&
          !ctx.timing
        )
          return one({ type: 'special_drain', percent: node.percent }, 'on_hit')
        return isSpecial ||
          (node.type === 'special_drain' && ctx.when === 'on_special')
          ? one({ type: node.type, percent: node.percent }, 'on_special')
          : null
      case 'special_aoe':
        return isSpecial
          ? one({ type: 'special_aoe', percent: node.percent }, 'passive')
          : null
      default:
        return null
    }
  }

  private grant(node: Node, { when, read, conditions }: Clause) {
    const effects: { effect: Effect; when?: When }[] = []
    const { canto_within: within } = node.target ?? {}
    if (within !== undefined)
      return when === 'combat' &&
        conditions.length === 0 &&
        (node.items as Node[]).every((i) => i.status === 'Canto Control')
        ? [
            {
              effect: { type: 'curb_canto', within } as Effect,
              when: 'map' as const,
            },
          ]
        : null
    const permanents = (node.items as Node[]).filter(
      (i) => i.type === 'permanent_stats',
    )
    if (permanents.length > 0) {
      if (node.target?.who !== 'unit' || Object.keys(node.target).length > 1)
        return null
      const effect = permanent(permanents)
      if (!effect) return null
      effects.push({ effect, when: 'passive' })
    }
    for (const item of node.items as Node[]) {
      if (item.type === 'permanent_stats') continue
      const to = target(node.target)
      if (!to) return null
      if (item.type === 'status' || item.type === 'effect') {
        const status = isExtraMovement(item)
          ? 'Mobility increased'
          : (item.status ?? item.effect)
        if (permanents.length > 0) {
          this.ignore({ text: status }, 'map')
          continue
        }
        if (when === 'combat') return null
        effects.push({
          effect: {
            type: 'status',
            target: to,
            status,
            positive: node.type === 'grant',
          },
        })
        continue
      }
      if (item.value?.formula?.highest) {
        const every = item.type === 'bonus' && item.stats.length === 4
        if (!every || item.value.formula.of !== node.target.who) return null
        effects.push({ effect: { type: 'level_bonuses', target: to } })
        continue
      }
      const value = read(
        item.value,
        item.type === 'stat_change' && (to.who === 'unit' || to.who === 'foe')
          ? to.who
          : undefined,
      )
      if (!value || item.stats.includes('hp')) return null
      const formula = typeof item.value === 'object'
      if (
        isTransformation(item, conditions) &&
        node.type === 'grant' &&
        to.who === 'unit'
      ) {
        effects.push({
          effect: {
            type: 'transformed_stats',
            stats: item.stats,
            value: item.value,
          },
          when: 'passive',
        })
        continue
      }
      if (item.type === 'stat_change') {
        effects.push({
          effect: {
            type: 'combat_stats',
            target: to,
            stats: item.stats,
            value,
            sign:
              item.negative || (formula && node.type === 'inflict') ? -1 : 1,
          },
        })
      } else {
        if (when === 'combat' || node.additional) return null
        effects.push({
          effect: {
            type: 'visible_stats',
            target: to,
            stats: item.stats,
            value,
            kind: item.type,
          },
        })
      }
    }
    return effects
  }

  private charge(node: Node) {
    const who = node.target?.who
    if (typeof node.value !== 'number' || (who !== 'unit' && who !== 'foe'))
      return null
    const during = CHARGE_MOMENTS[node.per]
    if (!during) return null
    return [
      { effect: { type: 'charge', who, value: node.value, during } as Effect },
    ]
  }

  private reduction(node: Node, ctx: Clause): Effect | null {
    // Buckler, Pavise... : the Special itself
    const triggers = ctx.timing === 'special_triggers'
    if (
      this.skill.slot === 'special' &&
      (!ctx.timing || triggers) &&
      !ctx.scope &&
      node.strikes !== 'next' &&
      // "if unit initiates combat, reduces damage from foe's attacks": not what the Special does when it triggers
      !ctx.conditions.some((c) => mentions(c, NOT_TRIGGERING))
    ) {
      const blocks =
        node.strikes === 'adjacent' ||
        (node.strikes === 'all' && triggers && ctx.conditions.length > 0) ||
        (node.strikes === 'all' &&
          ctx.conditions.length === 1 &&
          ctx.conditions[0]!.type === 'distance')
      // "reduces damage from foe's attacks by X%", without any distance
      const anyRange = node.strikes === 'all' && ctx.conditions.length === 0
      const percent = ctx.read(node.percent)
      return (blocks || anyRange) && percent
        ? { type: 'special_shield', percent, ...(anyRange && { anyRange }) }
        : null
    }
    // the newer texts say that it is about both strikes of "attacks twice"
    const strikes: Strikes | undefined =
      node.strikes === 'first' && !node.both_strikes
        ? 'first_strike'
        : node.strikes
    if (!strikes || node.strikes === 'adjacent') return null
    // "foe's next attack" from the moment the condition is met, so many times
    if (strikes === 'next' && !ctx.uses && !node.after) return null
    const amount: { percent?: Value; flat?: Value } = {}
    if (node.percent !== undefined) {
      const percent = ctx.read(node.percent)
      if (!percent) return null
      amount.percent = percent
    } else {
      const value = ctx.read(node.value)
      if (!value) return null
      amount.flat = value
    }
    return {
      type: 'reduce',
      ...amount,
      strikes,
      fromSpecial: node.special ?? false,
      aoe: node.aoe ?? false,
      ...(ctx.asSpecial !== undefined && { asSpecial: ctx.asSpecial }),
      ...(node.after === 'own_special' && { afterSpecial: true }),
      ...(ctx.uses && { uses: ctx.uses }),
    }
  }
}

function permanent(nodes: Node[]): Effect | null {
  const stats: Partial<Stats> = {}
  for (const node of nodes) {
    if (typeof node.value !== 'number') return null
    for (const stat of node.stats as Stat[]) {
      if (!STATS.includes(stat)) return null
      stats[stat] = (stats[stat] ?? 0) + node.value
    }
  }
  return { type: 'permanent_stats', stats }
}

/** "Neutralizes any Penalty on unit", outside combat. */
function cleanse(node: Node, when: When): Effect | null {
  const statuses = node.what === 'penalty_effects'
  const to = node.target && target(node.target)
  if (node.what === 'bonus_effects')
    return to
      ? {
          type: 'strip',
          target: to,
          stats: !node.statuses_only,
          statuses: node.count ?? Infinity,
        }
      : null
  const ofPartner = node.who === 'foe' && /assist/.test(when)
  if (
    (!statuses && node.what !== 'stat_penalties') ||
    (node.target ? !to : node.who !== 'unit' && !ofPartner)
  )
    return null
  return {
    type: 'cleanse',
    target: to ?? { who: node.who },
    // any Penalty: the stats too
    stats: !statuses || node.stat_penalties === true || !node.count,
    statuses: statuses ? (node.count ?? Infinity) : 0,
  }
}

function neutralize(node: Node): Effect | null {
  switch (node.what) {
    case 'bonuses':
    case 'penalties':
      if (node.who !== 'unit' && node.who !== 'foe') return null
      return {
        type: 'neutralize_stats',
        what: node.what,
        who: node.who,
        stats: node.stats ?? ALL_COMBAT,
      }
    case 'effective':
      return { type: 'neutralize_effective', against: node.against }
    case 'foe_non_special_damage_reduction':
      return {
        type: 'ignore_reduction',
        ...(node.strikes && { strikes: node.strikes }),
      }
    case 'special_charge_penalty':
      return { type: 'neutralize', what: 'unit_special_charge_penalty' }
    case 'deep_wounds':
      return node.who === 'unit'
        ? { type: 'resist_wounds', percent: 100 }
        : null
    case 'panic':
    case 'foe_non_special_miracle':
    case 'unit_non_special_miracle':
    case 'unit_non_special_damage_reduction':
    case 'follow_up_blockers':
    case 'follow_up_guarantees':
    case 'unit_follow_up_prevention':
    case 'foe_follow_up_guarantee':
    case 'unit_special_charge_penalty':
    case 'foe_special_charge_bonus':
    case 'special_charge_effects':
    case 'unit_counter_prevention':
    case 'foe_desperation':
    case 'triangle_adept':
    case 'follow_up_preventions':
    case 'counter_preventions':
      return { type: 'neutralize', what: node.what }
    default:
      return null
  }
}

const TARGET_KEYS = new Set([
  'who',
  'include',
  'within',
  'rows',
  'columns',
  'cardinal',
  'map',
  'of',
  'splash',
  'filter',
  'status',
  'move',
  'same_title',
  'or_status',
  'or',
  'without',
  'classes',
  'special_area',
  'square',
  'weapons',
  'rectangle',
  'or_partner',
  'refresher',
  'closest_to_foes',
  'closest_to',
  'acted_this_turn',
  'hp',
  'highest',
  'only_one',
  'partner_or_status',
  'acted',
  'yet_to_act',
  'engaged',
  'range',
  'cooldown_from_max',
  'lowest',
  'first_with',
  'alone',
  'without_target',
  'or_effective',
  'mythic',
  'by_range',
  'other_than',
  'total_bonuses',
  'special_ready',
  'savior_skill',
  'savior_status',
  'bonus_effects',
  'most_bonus_effects',
  'most_damaged',
  'stat_penalties',
  'attack_special',
  'cooldown_up_to',
  'splash_savior_skill',
])

/** A Special which does not trigger during the combat. */
const TRIGGERS_AFTER =
  /(^|; )activates after combat where Special is triggered(;|$)/

/** Conditions which tell that the Special of the unit triggered. */
const AFTER_SPECIAL = ['special_triggered', 'survived', 'special_hits']

const READY_OR_TRIGGERED = new Set(['special_ready_or_triggered'])

/** "For foes with Def ≤ unit's Def+5": the condition is about the owner of the skill, so it goes to the area. */
function withFilter(node: Node): Node {
  const { if: when, for: area } = node
  if (
    area.who !== 'foes' ||
    area.filter ||
    when?.type !== 'stat_compare' ||
    when.who !== 'foe' ||
    when.other !== 'unit' ||
    when.stat !== when.other_stat
  )
    return node
  const { if: _if, ...rest } = node
  const { stat, op, plus = 0 } = when
  return { ...rest, for: { ...area, filter: { stat, op, plus } } }
}

const NOT_TRIGGERING = new Set(['initiates', 'special_ready'])
const NAMED = /"(used_on_map|survived_by_skill|uses_left)"/

/** The conditions on the use of a skill, with its id. */
function named<T>(node: T, skillId: string): T {
  if (Array.isArray(node)) return node.map((n) => named(n, skillId)) as T
  if (typeof node !== 'object' || node === null) return node
  if (NAMED.test(`"${(node as Node).type}"`)) return { ...node, skillId }
  return Object.fromEntries(
    Object.entries(node).map(([key, child]) => [key, named(child, skillId)]),
  ) as T
}

function target(node: Node): Target | null {
  // Pair Up is not simulated: the unit is alone
  if (node.who === 'pair_up_cohort' && node.include === 'unit')
    return { who: 'unit' }
  if (node.who === 'owner') return { who: 'giver' }
  if (node.who === 'unit_and_allies')
    return target({ ...node, who: 'allies', include: 'unit' })
  if (node.who === 'most_damaged_ally')
    return { who: 'allies', most_damaged: true }
  const ally = chosenAlly(node)
  if (ally) return ally
  const both = (who: unknown) =>
    who === 'unit_and_target'
      ? 'both'
      : who === 'nearest_ally'
        ? 'nearest_allies'
        : who
  // the whole map: an area without limits
  const {
    columns: _columns,
    map: _map,
    only_one: onlyOne,
    partner_or_status: partnerOrStatus,
    splash_savior_skill: splashSavior,
    rectangle,
    ...rest
  } = {
    ...node,
    who: both(node.who),
    ...(node.of && { of: both(node.of) }),
    ...(node.include && { include: both(node.include) }),
  } as Node
  if (
    ![
      'unit',
      'foe',
      'both',
      'allies',
      'foes',
      'nearest_foes',
      'nearest_allies',
    ].includes(rest.who)
  )
    return null
  if (Object.keys(node).some((key) => !TARGET_KEYS.has(key))) return null
  // for the other allies, see `chosenAlly`
  if (node.highest && node.who !== 'foes' && !node.closest_to_foes) return null
  if (!['unit', 'foe', 'both', 'another_foe', undefined].includes(rest.of))
    return null
  if (rest.include && !['unit', 'foe', 'both'].includes(rest.include))
    return null
  if (onlyOne) rest.onlyOne = true
  if (splashSavior) rest.splashSavior = true
  if (partnerOrStatus) rest.partnerOrStatus = partnerOrStatus
  const weapons = rest.weapons as string[] | undefined
  if (weapons?.some((name) => !(name in WEAPONS))) return null
  if (rectangle) rest.band = rectangle
  // "within 3 rows or 3 columns" is a cross; "within 3 rows" only, a band
  if ((rest.rows === undefined) === (node.columns === undefined))
    return rest as Target
  const { rows, ...others } = rest
  return {
    ...others,
    band: rows === undefined ? { columns: node.columns } : { rows },
  } as Target
}

const CHOSEN_KEYS = new Set([
  'who',
  'include',
  'within',
  'rows',
  'columns',
  'highest',
  'at',
  'map',
  'otherwise',
  'only_one',
  'same_title',
  'or_status',
  'acted',
  'or_unit',
  'exclude',
  'without_ranged_cavalry',
  'range',
  'cooldown_from_max',
])

/** The support partner, the ally with the highest stat, or one when there is no other. */
function chosenAlly(node: Node): Target | null {
  const isPartner =
    node.who === 'support_partner' || node.who === 'partner_or_ally'
  if (!isPartner && !(node.highest && ['ally', 'allies'].includes(node.who)))
    return null
  if (Object.keys(node).some((key) => !CHOSEN_KEYS.has(key))) return null
  if (node.include && node.include !== 'unit') return null
  const best = node.otherwise ?? node
  return {
    who: 'allies',
    ...(isPartner && {
      partner: node.who === 'support_partner' ? 'only' : 'preferred',
    }),
    ...(best.highest && { highest: best.highest }),
    ...(best.max_hp && { maxHp: true }),
    ...(best.at === 'start_of_battle' && { battle: true }),
    ...(best.highest && best.within && { amongWithin: best.within }),
    ...(best.only_one && { onlyOne: true }),
    ...(node.include && { include: 'unit' as const }),
    ...(node.same_title && { same_title: true }),
    ...(node.or_status && { or_status: node.or_status }),
    ...(node.acted && { acted: true }),
    ...(node.or_unit && { orUnit: true }),
    ...(node.exclude && { notTargetNorRefreshers: true }),
    ...(node.without_ranged_cavalry && { notRangedCavalry: true }),
    ...(node.within && { within: node.within }),
    ...(node.rows && { rows: node.rows }),
    ...(node.range && { range: node.range }),
    ...(node.cooldown_from_max !== undefined && {
      cooldown_from_max: node.cooldown_from_max,
    }),
  }
}

/** For an Assist, the other unit has the place of the foe. */
function asPartner<T>(node: T): T {
  if (Array.isArray(node)) return node.map(asPartner) as T
  if (typeof node !== 'object' || node === null) return node
  const names = ['target', 'target_ally', 'that_ally']
  const partner = (who: unknown) =>
    names.includes(who as string) ? 'foe' : asPartner(who)
  return Object.fromEntries(
    Object.entries(node).map(([key, child]) => [
      key,
      ['who', 'of', 'include', 'other'].includes(key)
        ? Array.isArray(child)
          ? child.map(partner)
          : partner(child)
        : asPartner(child),
    ]),
  ) as T
}

/** Moments when the engine runs each effect; elsewhere it would be silently lost. */
function allowed(effect: Effect, when: When): boolean {
  switch (effect.type) {
    case 'permanent_stats':
    case 'max_cooldown':
    case 'special_aoe':
    case 'transformed_stats':
      return when === 'passive'
    case 'neutralize':
      return when === (effect.what === 'panic' ? 'passive' : 'combat')
    case 'visible_stats':
    case 'resist':
    case 'cleanse':
    case 'great_talent':
    case 'status':
    case 'apply_vein':
    case 'another_action':
    case 're_enable_canto':
    case 'reset_duo':
    case 'reset_style':
    case 'strip':
    case 'end_action':
    case 'reset_cooldown':
    case 'move_across':
    case 'reset_once_per_turn':
    case 'reset_weapon_uses':
    case 'rehabilitate':
    case 'swap_hp':
    case 'penalties_to_bonuses':
    case 'bonuses_to_penalties':
    case 'copy_statuses':
    case 'lower_highest_stats':
    case 'remove_status':
    case 'raise_bonuses':
    case 'level_bonuses':
    case 'destroy_ice':
    case 'remove_vein':
    case 'copy_penalties':
    case 'raid_transform':
    case 'destroy_structure':
      return isMapMoment(when)
    case 'protect_bonuses':
    case 'protect_action':
    case 'curb_canto':
    case 'immune':
    case 'disable_statuses':
    case 'not_counted':
    case 'removed_together':
    case 'keep_stat_penalties':
    case 'prevent_bonus_theft':
    case 'no_damage_outside_combat':
    case 'ignore_foresight_snare':
    case 'silence_self':
    case 'no_other_action':
    case 'extended_status':
      return when === 'map'
    case 'cooldown_frozen':
      return when === 'after_assist'
    case 'cancel_attack':
      return when === 'first_foe_attack'
    case 'heal':
      return isMapMoment(when) || when === 'on_hit' || when === 'on_special'
    case 'hurt':
      return isMapMoment(when)
    case 'ignore_undefended':
      return when === 'savior'
    case 'displace':
    case 'cadenza':
      return when === 'after_combat'
    case 'transform':
    case 'always_transform':
      return when === 'turn_start'
    case 'cooldown':
      return effect.before ? when === 'combat' : isMapMoment(when)
    case 'damage':
    case 'ignore_reduction':
    case 'pierce_reduction':
    case 'lower_def_res':
      return when === 'combat' || when === 'on_special'
    case 'minimum_damage':
      return when === 'combat' || when === 'on_special'
    case 'attack_with':
    case 'prevent_special_on_hit':
      return when === 'on_special'
    case 'survive':
      return when === 'would_die'
    case 'special_defense_percent':
    case 'special_damage_percent':
      return when === 'on_special'
    case 'special_drain':
      return when === 'on_special' || when === 'on_hit'
    // Life Unending: for its own healing after combat
    case 'resist_wounds':
      return when === 'combat' || when === 'after_combat'
    default:
      return when === 'combat'
  }
}

function isMapMoment(when: When): boolean {
  return [
    'turn_start',
    'phase_start',
    'foe_phase_start',
    'turn_start_late',
    'phase_start_late',
    'foe_phase_start_late',
    'without_combat',
    'before_canto',
    'after_action',
    'after_canto',
    'after_combat',
    'assist',
    'after_assist',
    'duo',
    'ally_defeated',
    'foe_defeated',
    'defeated',
    'ally_acts',
    'after_ally_attack',
    'after_ally_defense',
    'after_team_combat',
    'first_foe_attack',
  ].includes(when)
}

/** Sentences such as "calculates each stat bonus independently". */
const INDEPENDENT = ['stat_bonus_independent', 'stat_penalty_independent']

/** Effects a group of foes may have: the others could be for the owner of the skill. */
const FOE_GROUP_EFFECTS = new Set([
  'grant',
  'inflict',
  'neutralize',
  'pierce_damage_reduction',
  'damage_taken',
  'special_charge',
  'cooldown_count',
  'reset_cooldown',
  'prevent_follow_up',
  'follow_up',
  'prevent_counter',
  'prevent_heal',
  'fixed_damage',
  'precombat_damage',
  'follow_up_threshold',
])
/** Conditions which are about the member of the group even without naming it. */
const MEMBER_CONDITIONS = new Set([
  'distance',
  'special_triggers',
  'special_cooldown_max',
  'odd_turn',
  'even_turn',
  'turn',
])

/**
 * Rewrite a group clause from the point of view of the member in combat: `unit` becomes the ally of the group,
 * or the opponent of the foe of the group. Null when a part could be about the owner of the skill.
 */
function asMember(clause: Node, group: 'allies' | 'foes'): Node | null {
  const allies = group === 'allies'
  // "foe's combat target": the one who has the effect
  const names = allies ? ['ally', 'unit_or_ally'] : ['combat_target']
  const rename = (who: unknown) =>
    names.includes(who as string) ? 'unit' : who
  let certain = true

  const atom = (node: Node): Node => {
    if (node.any) return { ...node, any: node.any.map(atom) }
    if (node.all) return { ...node, all: node.all.map(atom) }
    const known = [...names, 'foe']
    // "if this unit's Res ≥ foe's Res+5": read when the effect is given
    if (allies && node.who === 'owner') return node
    // who protects whom in this combat, whoever has the skill
    if (node.type === 'savior' && node.who === 'any') return node
    if (
      node.type !== 'text' &&
      !(allies && MEMBER_CONDITIONS.has(node.type)) &&
      (!known.includes(node.who) ||
        (node.other !== undefined && !known.includes(node.other)))
    )
      certain = false
    return {
      ...node,
      ...(node.who !== undefined && { who: rename(node.who) }),
      ...(node.other !== undefined && { other: rename(node.other) }),
    }
  }
  const effect = (raw: Node): Node => {
    if (raw.effects) return visit(raw)
    if (raw.type === 'text') return raw
    const node = raw.items ? { ...raw, items: raw.items.map(eachOfGiver) } : raw
    const values = [
      node.value,
      node.percent,
      ...(node.items ?? []).map((i: Node) => i.value),
    ]
    if (values.some((v) => aboutOwner(v, variables))) certain = false
    const to = node.target?.who
    if (to === 'foes' || ALLIES.includes(to)) certain = false
    if (!allies) {
      if (!FOE_GROUP_EFFECTS.has(node.type) || to === 'unit') certain = false
      if (['heal', 'cooldown_count', 'fixed_damage'].includes(node.type) && !to)
        certain = false
      if (node.type === 'follow_up_threshold' && node.who === 'unit')
        certain = false
      if (
        node.type === 'neutralize' &&
        node.who !== 'foe' &&
        !String(node.what).startsWith('foe_')
      )
        certain = false
    }
    // the highest value of several units with this skill: only the charge does it
    if (hasNoStack(node) && node.type !== 'special_charge') certain = false
    return {
      ...node,
      ...(node.who !== undefined && { who: rename(node.who) }),
      ...(node.what === 'ally_counter_prevention' && {
        what: 'unit_counter_prevention',
      }),
      ...(node.before && {
        before: allies
          ? node.before
              .replace(/^(unit's or ally's|ally's) /, "unit's ")
              .replace(/^each of unit's or ally's /, "each of unit's ")
          : node.before,
      }),
      ...(node.target && {
        target: {
          ...node.target,
          who: rename(to),
          ...(node.target.when && { when: atom(node.target.when) }),
        },
      }),
    }
  }
  let variables: Record<string, Node> = {}
  const visit = (raw: Node): Node => {
    const node = raw.variables
      ? { ...raw, variables: ofGiver(raw.variables, !allies) }
      : raw
    variables = { ...variables, ...node.variables }
    if (node.for || node.only_if) certain = false
    const effects = (node.effects ?? []) as Node[]
    if (hasNoStack(node) && !effects.some((e) => e.type === 'special_charge'))
      certain = false
    return {
      ...node,
      ...(node.if && { if: atom(node.if) }),
      ...(node.effects && { effects: effects.map(effect) }),
      ...(node.also && { also: node.also.map(visit) }),
    }
  }
  const result = visit(clause)
  return certain ? (renameValues(result, names) as Node) : null
}

/** "Current bonus on each stat of the skill owner". */
function eachOfGiver<T>(node: T): T {
  if (Array.isArray(node)) return node.map(eachOfGiver) as T
  if (typeof node !== 'object' || node === null) return node
  const { each, of } = node as Node
  if (each && of === 'owner') return { by_giver: { ...node, of: 'unit' } } as T
  return Object.fromEntries(
    Object.entries(node).map(([key, child]) => [key, eachOfGiver(child)]),
  ) as T
}

/** "Number of allies on the map with this status, excluding unit": the allies of the owner of the skill. */
function ofGiver<T>(node: T, ofFoes: boolean): T {
  if (Array.isArray(node)) return node.map((n) => ofGiver(n, ofFoes)) as T
  if (typeof node !== 'object' || node === null) return node
  const { count, stat, of } = node as Node
  if (stat && of === 'owner') return { by_giver: { ...node, of: 'unit' } } as T
  if (count?.who === 'allies' && count.map && !count.include && !count.filter)
    return { by_giver: node } as T
  // for a foe, "number of Bonus effects active on unit": its opponent is not named so
  if (ofFoes && (node as Node).statuses && String((node as Node).of) === 'unit')
    return { by_giver: node } as T
  return Object.fromEntries(
    Object.entries(node).map(([key, child]) => [key, ofGiver(child, ofFoes)]),
  ) as T
}

function conditionAboutOwner(node: Node): boolean {
  if (node.any || node.all)
    return [...(node.any ?? []), ...(node.all ?? [])].some(conditionAboutOwner)
  // `owner`: read when the effect is given
  const known = ['foe', 'ally', 'unit_or_ally', 'combat_target', 'owner']
  return (
    !known.includes(node.who) ||
    (node.other !== undefined && !known.includes(node.other))
  )
}

/** Where an amount names a unit. */
const MEMBER_KEYS = [
  'of',
  'who',
  'other',
  'max_hp',
  'max_cooldown',
  'cooldown',
  'damage_taken',
]

/** "20% of unit's or ally's Spd": the amounts read the member. */
function renameValues(node: unknown, names: string[]): unknown {
  if (Array.isArray(node)) return node.map((n) => renameValues(n, names))
  if (typeof node !== 'object' || node === null) return node
  return Object.fromEntries(
    Object.entries(node).map(([key, child]) => {
      if (!MEMBER_KEYS.includes(key)) return [key, renameValues(child, names)]
      const own = (who: unknown) =>
        names.includes(who as string) ? 'unit' : who
      return [key, Array.isArray(child) ? child.map(own) : own(child)]
    }),
  )
}

/** "20% of unit's Res", "number of allies within 2 spaces": maybe of the owner rather than of the member. */
function aboutOwner(
  value: unknown,
  variables: Record<string, Node>,
  // "if ally's Def > foe's Def, X = difference between stats"
  compared = false,
): boolean {
  if (typeof value === 'string') {
    // Z = X ÷ 3
    const { [value]: definition, ...others } = variables
    return !definition || aboutOwner(definition, others)
  }
  if (Array.isArray(value))
    return value.some((v) => aboutOwner(v, variables, compared))
  if (typeof value !== 'object' || value === null) return false
  const node = value as Node
  if (node.by_giver) return false
  // the same for the whole team: "allies on the map with Union active, including unit"
  const area = node.count ?? node.among
  if (area?.map && area.include === 'unit' && !area.filter) return false
  // around the foe of the member
  if (area?.who === 'foes' && ['foe', 'target'].includes(area.of)) return false
  if (node.difference && ['combat_target', 'ally'].includes(node.of))
    return false
  if (node.difference === 'compared' && compared) return false
  if (node.count || node.among || node.difference || node.distance) return true
  if (node.if && conditionAboutOwner(node.if)) return true
  const ofMember =
    compared ||
    (node.if?.type === 'stat_compare' &&
      ['ally', 'unit_or_ally'].includes(node.if.who) &&
      node.if.other === 'foe')
  if (node.variable) return aboutOwner(node.variable, variables)
  if (node.of !== undefined)
    // a member named in the text is not the owner
    return [node.of]
      .flat()
      .some(
        (who) =>
          !['foe', 'changed', 'ally', 'unit_or_ally', 'combat_target'].includes(
            who,
          ),
      )
  if (node.max_hp) return !['foe', 'ally', 'unit_or_ally'].includes(node.max_hp)
  const named = node.max_cooldown ?? node.cooldown ?? node.damage_taken
  if (named !== undefined)
    return !['foe', 'ally', 'unit_or_ally', 'combat_target'].includes(named)
  if (node.dragonflowers) return true
  if (node.spaces_moved) return node.spaces_moved !== 'initiator'
  if (node.great_talent && node.of === undefined) return true
  return [
    'formula',
    'cases',
    'value',
    'sum',
    'product',
    'greatest',
    'least',
    'percent',
    'term',
    'quotient',
  ].some((key) =>
    aboutOwner(
      typeof node[key] === 'string' ? undefined : node[key],
      variables,
      ofMember,
    ),
  )
}

/** Keep the cases of X, Y, Z for `unit` or for `allies`; null when no case names one. */
function forMember(clause: Node, who: 'unit' | 'allies'): Node | null {
  let found = false
  const visit = (node: unknown): unknown => {
    if (Array.isArray(node)) return node.map(visit)
    if (typeof node !== 'object' || node === null) return node
    const entries = Object.entries(node).map(([key, child]) => {
      if (key !== 'cases' || !child.some((c: Node) => c.for))
        return [key, visit(child)]
      found = true
      const kept = (child as Node[]).filter((c) => !c.for || c.for.who === who)
      return [key, kept.map(({ for: _for, ...rest }) => rest)]
    })
    return Object.fromEntries(entries)
  }
  const result = visit(clause) as Node
  return found ? result : null
}

function usesOf(node: Node): Context['uses'] {
  return node.uses && { count: node.uses, per: node.uses_per }
}

function signed(value: Value | null, negative?: boolean): Value | null {
  if (!value || !negative) return value
  return {
    formula: {
      type: 'product',
      items: [{ type: 'variable', cases: [{ value }] }, -1],
    },
  }
}

/** What the parser gives as data: the definitions of X, Y, Z, their limits, the uses. */
const READ_NOTES = [
  /\b[ABXYZ] ?= /,
  /^calculates [XYZ] based on /i,
  /^(max|min):? \d+%?(, (max|min):? \d+%?)?$/,
  /^(only triggers |triggers only |up to )?(once|twice) per (combat|turn)$/i,
  /, (then the )?(value|[XYZ]) is treated as \d+$/,
  /^(if .+|otherwise), max \d+%?$/,
  // "five or more times grants +7, four times grants +6"
  /^((and )?\w+ (or (more|fewer) )?times? grants \+\d+(, max)?(, |$))+$/i,
]

/** The parts of a note the engine does not know, or null. */
function unreadNote(text: string, limited = false): string | null {
  const defines = READ_NOTES[0]!.test(text) || READ_NOTES[1]!.test(text)
  if (HARMLESS_NOTES.some((p) => p.test(text))) return null
  const parts = text
    // kept with the amount it limits
    .split(/; |\. (?=[A-Z])/)
    .map((part) => part.replace(/\.$/, ''))
    .filter(
      (part) =>
        !HARMLESS_NOTES.some((p) => p.test(part)) &&
        !(
          limited && /^(max|min):? \+?\d+%?(, (max|min):? \d+%?)?$/.test(part)
        ) &&
        !(defines ? READ_NOTES : READ_NOTES.slice(3)).some((p) =>
          p.test(part),
        ) &&
        // the rows of a table: "1 ally grants +8"
        !(READ_NOTES[1]!.test(text) && /grants \+\d+$/.test(part)),
    )
  return parts.length > 0 ? parts.join('; ') : null
}

/** An amount with its `max` or `min`. */
function hasLimit(node: Node): boolean {
  return [
    node.value,
    node.percent,
    ...(node.items ?? []).map((i: Node) => i.value),
  ].some((v) => v?.max !== undefined || v?.min !== undefined)
}

function hasNoStack(node: Node): boolean {
  return (node.notes ?? []).some((n: Node) => n.type === 'no_stack')
}

/** "If unit transforms, grants Atk+2": the one change which every transformed beast has. */
const isTransformation = (item: Node, conditions: Node[]): boolean =>
  item.type === 'stat_change' &&
  item.value === 2 &&
  item.stats.length === 1 &&
  item.stats[0] === 'atk' &&
  conditions.length === 1 &&
  conditions[0]!.type === 'transforms'

const ALLIES = ['allies', 'support_partner', 'partner_or_ally']

/** Whether an effect may change the combat of units other than the owner. */
function concernsOthers(node: Node): boolean {
  const who = [node.for, node.gain, node.target, node.effect?.target].map(
    (t) => t?.who,
  )
  return who.some((w) => w === 'foes' || ALLIES.includes(w))
}

/** "Excluding when unit's Savior effect triggers", "triggers only when unit's Range = 1". */
function exceptions(node: Node): Node[] {
  return [
    ...(node.except ? [{ ...node.except, negated: !node.except.negated }] : []),
    ...(node.only_if ? [node.only_if] : []),
  ]
}

const isSide = (who: unknown): who is Side => who === 'unit' || who === 'foe'

/**
 * "At start of combat, if unit's HP ≥ 25%, …, and also, if unit's Spd > foe's Spd, …": only the first condition is
 * about the start of combat. The changes of stats still read the stats from before, the others being unknown then.
 */
function readInCombat(node: Node): Node {
  for (const key of ['all', 'any'])
    if (node[key]) return { ...node, [key]: node[key].map(readInCombat) }
  return ['stat_compare', 'stat_sum_compare'].includes(node.type) &&
    node.stat !== 'hp' &&
    !node.at
    ? { ...node, at: 'combat' }
    : node
}

const noted = (node: Node, pattern: RegExp): boolean =>
  (node.notes ?? []).some((n: Node | string) =>
    pattern.test(typeof n === 'string' ? n : (n.text ?? '')),
  )

const withoutAreaSpecials = (node: Node): Node =>
  node.type === 'can_trigger_special'
    ? {
        ...node,
        notes: [...(node.notes ?? []), 'excluding area-of-effect Specials'],
      }
    : node

/** Whether an effect uses the difference between the compared stats, itself or through its variables. */
function readsCompared(
  node: Node,
  variables: Record<string, Node>,
  seen: string[] = [],
): boolean {
  // the texts to show are not references
  const text = JSON.stringify(node, (key, value) =>
    key === 'expr' || key === 'text' ? undefined : value,
  )
  return (
    text.includes('"difference":"compared"') ||
    Object.entries(variables).some(
      ([name, value]) =>
        !seen.includes(name) &&
        text.includes(`"${name}"`) &&
        readsCompared(value, variables, [...seen, name]),
    )
  )
}

function condition(
  node: Node,
  visible: boolean,
  reader: ValueReader,
): Condition {
  const unknown: Condition = { type: 'unknown' }
  if (node.notes?.length && node.type !== 'potent_check') {
    const texts = (node.notes as (Node | string)[]).map((n) =>
      typeof n === 'string' ? n : (n.text ?? ''),
    )
    if (texts.some((t) => !HARMLESS_NOTES.some((p) => p.test(t))))
      return unknown
    // the note of a whole condition is about the one on the Special
    if (node.all && texts.some((t) => NOT_AREA.test(t)))
      node = { ...node, all: node.all.map(withoutAreaSpecials) }
  }
  if (node.any) {
    const items = (node.any as Node[]).map((n) => condition(n, visible, reader))
    return items.every((i) => i.type === 'unknown')
      ? unknown
      : { type: 'any', items }
  }
  if (node.all) {
    const items = (node.all as Node[]).map((n) => condition(n, visible, reader))
    return items.some((i) => i.type === 'unknown')
      ? unknown
      : { type: 'all', items }
  }
  if (node.who === 'owner') {
    const own = condition({ ...node, who: 'unit' }, true, reader)
    return hasUnknown(own) ? unknown : { type: 'by_giver', condition: own }
  }
  // for an ally, `asMember` already put it in the place of the unit
  const who =
    node.who === 'unit_or_ally' && node.type !== 'savior'
      ? 'unit'
      : (node.who ?? 'unit')
  switch (node.type) {
    case 'survived':
      return isSide(who) && !node.special ? { type: node.type, who } : unknown
    case 'initiates':
      if (node.negated && isSide(who))
        return { type: node.type, who: who === 'unit' ? 'foe' : 'unit' }
    case 'special_ready':
    case 'special_triggered':
    case 'attacked':
    case 'acted_this_turn':
      return isSide(who) ? { type: node.type, who } : unknown
    case 'can_trigger_special':
      return isSide(who) || who === 'unit_or_foe'
        ? {
            type: node.type,
            who,
            ...(node.on && { on: node.on }),
            ...(noted(node, NOT_AREA) && { notArea: true }),
          }
        : unknown
    case 'first_special':
      return isSide(who)
        ? { type: node.type, who, negated: node.negated ?? false }
        : unknown
    case 'special_named':
      return isSide(who) ? { type: node.type, who, names: node.names } : unknown
    case 'penalties_neutralized':
      return isSide(who)
        ? {
            type: node.type,
            who,
            stats: node.stats,
            negated: node.negated ?? false,
          }
        : unknown
    // "when foe's attack triggers foe's Special"
    case 'special_triggers':
      return who === 'foe' ? { type: 'special_now', who } : unknown
    case 'support_hp':
    case 'times_acted':
      return { type: node.type, op: node.op, value: node.value }
    case 'near_target': {
      const ally = target(node.target)
      return ally
        ? {
            type: node.type,
            target: ally,
            ...(node.within && { within: node.within }),
            ...(node.rows && { rows: node.rows }),
          }
        : unknown
    }
    case 'can_attack':
      return isSide(who) ? { type: node.type, who } : unknown
    case 'can_counter':
      return isSide(who) ? { type: 'can_attack', who } : unknown
    case 'in_follow_up':
    case 'same_range':
      return { type: node.type }
    case 'special_accelerated':
      return isSide(who) ? { type: node.type, who } : unknown
    // of the unit itself, it is a moment
    case 'defeated':
      return who === 'foe' ? { type: node.type, who } : unknown
    case 'special_triggered_this_turn':
      return isSide(who) ? { type: node.type, who } : unknown
    case 'area_special_triggered':
      return isSide(who)
        ? { type: 'special_hits', who, op: '≥', value: 1 }
        : unknown
    case 'target_exists': {
      const some = target(node.target)
      return some
        ? { type: node.type, target: some, negated: node.negated ?? false }
        : unknown
    }
    case 'in_area_special':
      return { type: node.type }
    case 'color':
      return { type: node.type, who: node.who, color: node.color }
    case 'assist_equipped':
      return isSide(who) && ASSISTS_EQUIPPED[String(node.kinds)]
        ? {
            type: node.type,
            who,
            kind: ASSISTS_EQUIPPED[String(node.kinds)]!,
            negated: node.negated ?? false,
          }
        : unknown
    case 'can_follow_up':
    case 'attacks_twice':
    case 'has_special':
      return isSide(who)
        ? { type: node.type, who, negated: node.negated ?? false }
        : unknown
    case 'potent_check':
      return who === 'unit' ? { type: 'potent_check', spd: node.spd } : unknown
    case 'count_compare': {
      const value = parseValue(node, reader)
      return value
        ? { type: 'value', value, op: node.op, than: node.value }
        : unknown
    }
    case 'cooldown':
    case 'spaces_moved':
    case 'dragonflowers':
      return isSide(who) ||
        (node.type === 'spaces_moved' && who === 'initiator')
        ? {
            type: 'value',
            value: { formula: { type: node.type, who } },
            op: node.op,
            than: node.value,
          }
        : unknown
    case 'stat_sum_compare':
      if (!isSide(who) || !isSide(node.other)) return unknown
      return {
        type: 'stat_sum_compare',
        who,
        stats: node.stats,
        op: node.op,
        other: node.other,
        otherStats: node.other_stats,
        plus: node.plus,
        visible: visible && node.at !== 'combat',
      }
    case 'first_combat_of_turn':
      return isSide(who)
        ? {
            type: 'first_combat',
            who,
            by: node.by,
            count: node.count ?? 1,
            ...(node.within && { within: node.within }),
            negated: node.negated ?? false,
          }
        : unknown
    case 'hp_percent':
      return isSide(who)
        ? {
            type: 'hp_percent',
            who,
            op: node.op,
            value: node.value,
            ...((visible || node.at === 'start_of_combat') && { start: true }),
          }
        : unknown
    case 'hp_full':
      return isSide(who)
        ? {
            type: 'hp_full',
            who,
            full: node.full,
            ...((visible || node.at === 'start_of_combat') && { start: true }),
          }
        : unknown
    case 'stat_compare':
      if (!isSide(who) || !isSide(node.other)) return unknown
      return {
        type: 'stat_compare',
        who,
        stat: node.stat,
        op: node.op,
        other: node.other,
        otherStat: node.other_stat,
        plus: node.plus ?? 0,
        visible:
          (visible && !['combat', 'after_stat_changes'].includes(node.at)) ||
          node.at === 'start_of_combat',
        ...(node.at === 'after_stat_changes' && { late: true as const }),
      }
    case 'stat_threshold':
      if (!isSide(who)) return unknown
      return {
        type: 'stat_threshold',
        who,
        stat: node.stat,
        op: node.op,
        value: node.value,
        at:
          node.at === 'start_of_battle'
            ? 'battle'
            : visible || node.at === 'start_of_combat'
              ? 'visible'
              : 'combat',
      }
    case 'variable': {
      const value = parseValue(node.var, reader)
      return value
        ? { type: 'value', value, op: node.op, than: node.value }
        : unknown
    }
    case 'range':
      return isSide(who) ? { type: 'range', who, range: node.range } : unknown
    case 'distance':
      return { type: 'distance', op: node.op ?? '=', spaces: node.spaces }
    case 'cardinal':
      return { type: node.type, negated: node.negated ?? false }
    case 'allies_defeated':
      return { type: node.type, op: node.op, value: node.value }
    case 'near_support':
      return { type: node.type, within: node.within }
    case 'is_support':
      return { type: node.type }
    // "there is no ally on the map with Physical Twin Save", or the unit
    case 'ally_on_map': {
      const negated = node.negated ?? false
      const ally = {
        type: 'near' as const,
        who: 'unit' as const,
        side: 'ally' as const,
        ...(node.status && { status: node.status }),
        ...(node.entered_combat && { enteredCombat: true }),
      }
      if (!node.include) return { ...ally, negated }
      if (!negated || !node.status) return unknown
      return {
        type: 'all',
        items: [
          { ...ally, negated },
          { type: 'has_status', who: 'unit', status: node.status, negated },
        ],
      }
    }
    case 'near_support_pair':
      return {
        type: node.type,
        ...(node.within && { within: node.within }),
      }
    case 'support_on_map':
      return {
        type: node.type,
        negated: node.negated ?? false,
        ...(node.rank && { rank: node.rank }),
      }
    case 'aoe_special':
      return isSide(who)
        ? { type: node.type, who, negated: node.negated ?? false }
        : unknown
    case 'near_ally':
    case 'near_foe':
      if (!isSide(who)) return unknown
      return {
        type: 'near',
        who,
        side: node.type === 'near_ally' ? 'ally' : 'foe',
        within: node.within,
        rows: node.rows,
        ...(node.square && { square: node.square }),
        negated: node.negated ?? false,
        hp: node.ally_hp,
        ...(node.move && { move: node.move }),
        ...(node.entered_combat && { enteredCombat: true }),
        ...(node.status && { status: node.status }),
        ...(node.kinds && { classes: node.kinds }),
        ...(node.range && { range: node.range }),
        ...(node.different_title && { differentTitle: true }),
        ...(node.other_than && { otherThan: node.other_than }),
      }
    case 'adjacent_allies':
      return {
        type: 'adjacent_allies',
        op: node.op,
        value: node.value,
        ...(node.other_than && { otherThan: node.other_than }),
      }
    case 'only_beast_dragon_adjacent':
      return { type: 'only_beast_dragon_adjacent' }
    case 'status_active':
      return isSide(who)
        ? { type: 'status_active', who, status: node.status }
        : unknown
    case 'rally_bonus_active':
      return isSide(who)
        ? {
            type: 'has',
            who,
            what: 'bonuses',
            ...(node.negated && { negated: true }),
          }
        : unknown
    case 'player_controlled':
      return isSide(who) ? { type: node.type, who } : unknown
    case 'has_effective':
      return isSide(who)
        ? {
            type: node.type,
            who,
            against: node.against,
            negated: node.negated ?? false,
          }
        : unknown
    case 'initiates_after_ally_acted': {
      const value = parseValue(
        {
          formula: { count: { who: 'allies', map: true, acted: true } },
        },
        reader,
      )
      return value
        ? {
            type: 'all',
            items: [
              { type: 'initiates', who: 'unit' },
              { type: 'value', value, op: '≥', than: 1 },
            ],
          }
        : unknown
    }
    case 'has_bonuses':
    case 'has_penalties':
      return isSide(who)
        ? {
            type: 'has',
            who,
            what: node.type === 'has_bonuses' ? 'bonuses' : 'penalties',
            ...(node.stats && { stats: node.stats }),
          }
        : unknown
    case 'transforms':
      return isSide(who) ? { type: 'transformed', who } : unknown
    case 'weapon':
      if (!isSide(who) || !node.weapons.every(isClass)) return unknown
      return {
        type: 'weapon',
        who,
        weapons: node.weapons,
        negated: node.negated ?? false,
      }
    case 'move':
      return isSide(who) ? { type: 'move', who, move: node.move } : unknown
    case 'foe_kind':
      return node.kinds.every(isClass)
        ? { type: 'foe_kind', kinds: node.kinds }
        : unknown
    case 'triangle_advantage':
    case 'triangle_disadvantage':
      return isSide(who)
        ? {
            type: 'triangle',
            who,
            value: node.type === 'triangle_advantage' ? 1 : -1,
          }
        : unknown
    case 'assist_used':
    case 'refresh_used':
    case 'staff_heal':
      return {
        type: 'assist',
        kinds:
          node.kinds?.map((k: string) => k.toLowerCase()) ??
          ASSIST_CONDITIONS[node.type],
        received: node.targets_unit ?? false,
      }
    case 'ally_assist_used':
      return {
        type: 'ally_assist',
        kinds: node.kinds.map((k: string) => k.toLowerCase()),
        status: node.status,
      }
    case 'other_savior_equipped':
      return { type: node.type, negated: node.negated ?? false }
    case 'assist_used_this_turn':
      return isSide(who) ? { type: node.type, who } : unknown
    case 'acted':
      return isSide(who)
        ? { type: node.type, who, negated: node.negated ?? false }
        : unknown
    case 'own_weapon':
      return { type: node.type, who: 'unit' }
    case 'consecutive_attacks': {
      const consecutive: Condition = {
        type: 'consecutive',
        negated: node.negated ?? false,
      }
      const weapons: string[] | undefined = node.weapons
      if (!weapons) return consecutive
      if (node.negated || !weapons.every((w) => w in WEAPONS)) return unknown
      return {
        type: 'all',
        items: [
          consecutive,
          { type: 'weapon', who: 'foe', weapons, negated: false },
        ],
      }
    }
    case 'used_on_map':
      return { type: node.type, skillId: node.skillId }
    case 'survived_by_skill':
      return { type: 'survived_by', who: 'unit', skillId: node.skillId }
    case 'uses_left': {
      const { when } = TIMINGS[node.timing as string]!
      return {
        type: node.type,
        key: `${node.skillId} ${when[0]}`,
        uses: node.uses,
      }
    }
    case 'first_combat_against':
      return isSide(who) && node.kinds.every(isClass)
        ? { type: node.type, who, kinds: node.kinds }
        : unknown
    case 'same_hp_parity':
    case 'no_defeat_this_phase':
    case 'can_transform':
    case 'style_unique':
    case 'no_assist_this_turn':
      return { type: node.type }
    case 'duo_used':
      return { type: node.type, who: 'unit' }
    case 'canto_triggered':
      return isSide(who) ? { type: 'canto_used', who } : unknown
    case 'turn':
      return { type: 'turn', turn: node.value, op: node.op }
    case 'odd_turn':
      return { type: 'turn', parity: 1 }
    case 'even_turn':
      return { type: 'turn', parity: 0 }
    case 'special_ready_or_triggered':
      return { type: 'special_ready_or_triggered', who }
    case 'special_cooldown_max':
      return isSide(who)
        ? {
            type: 'cooldown_max',
            who,
            ...(node.minus && { minus: node.minus }),
          }
        : unknown
    case 'engaged':
      return isSide(who) ? { type: node.type, who } : unknown
    // by the foe
    case 'attacked_by_foe':
      return who === 'unit' ? { type: 'attacked', who: 'foe' } : unknown
    case 'max_cooldown':
      return isSide(who)
        ? { type: 'max_cooldown', who, op: node.op, value: node.value }
        : unknown
    case 'on_vein':
      return isSide(who)
        ? {
            type: 'on_vein',
            who,
            own: node.by === 'unit',
            negated: node.negated ?? false,
            ...(node.vein && { vein: node.vein }),
          }
        : unknown
    case 'no_vein':
      return { type: 'no_vein', veins: node.veins }
    case 'near_terrain':
      return {
        type: 'near_terrain',
        who,
        within: node.within,
        terrain: node.terrain,
      }
    case 'aether_raids_attack':
    case 'aether_raids_defense': {
      const seasons = node.seasons ?? (node.season && [node.season])
      return {
        type: 'raid',
        who: 'unit',
        side: node.type === 'aether_raids_attack' ? 'attack' : 'defense',
        ...(seasons && { seasons }),
        negated: node.negated ?? false,
      }
    }
    case 'near_trap':
    case 'near_structure':
      return isSide(who)
        ? { type: node.type, who, within: node.within }
        : unknown
    case 'savior':
      return { type: 'savior', who, negated: node.negated ?? false }
    case 'cadenza':
      return isSide(who)
        ? { type: 'cadenza', who, negated: node.negated ?? false }
        : unknown
    case 'entered_combat_on_map':
    case 'hit_by_area_special':
    case 'special_before_combat':
    case 'feud_triggers':
      return isSide(who) ? { type: node.type, who } : unknown
    case 'special_hits':
      return isSide(who)
        ? { type: 'special_hits', who, op: node.op, value: node.value }
        : unknown
    case 'entered_combat_this_turn':
      return isSide(who)
        ? { type: 'entered_combat', who, negated: node.negated ?? false }
        : unknown
    case 'entered_combat_this_phase':
      return isSide(who)
        ? { type: node.type, who, negated: node.negated ?? false }
        : unknown
    case 'initiates_after_moving':
      return isSide(who) || who === 'unit or foe'
        ? {
            type: 'moved_and_initiates',
            who: isSide(who) ? who : 'either',
          }
        : unknown
    default:
      return unknown
  }
}

/** Names used by the descriptions => weapon kinds of feh-data. */
export const WEAPONS: Record<string, string[]> = {
  sword: ['Sword'],
  lance: ['Lance'],
  axe: ['Axe'],
  bow: ['Bow'],
  dagger: ['Dagger'],
  staff: ['Staff'],
  magic: ['Tome'],
  dragonstone: ['Breath'],
  dragon: ['Breath'],
  beast: ['Beast'],
}

const COLORS = ['red', 'blue', 'green', 'colorless']
/** `blue tome`, `colorless bow` */
const COLORED = /^(red|blue|green|colorless) (tome|bow|dagger)$/
const MOVES = ['infantry', 'armored', 'cavalry', 'flying']

function isClass(name: string): boolean {
  return (
    name in WEAPONS ||
    COLORS.includes(name) ||
    MOVES.includes(name) ||
    name === 'all weapons' ||
    COLORED.test(name)
  )
}

/** Whether a unit belongs to a class of the descriptions: `flying`, `dragon`, `colorless bow`... */
export function isOfClass(
  unit: { moveType: string; color: string; weapon: string },
  name: string,
): boolean {
  if (name === 'all weapons') return true
  const colored = COLORED.exec(name)
  if (colored)
    return (
      unit.color.toLowerCase() === colored[1] &&
      unit.weapon.toLowerCase() === colored[2]
    )
  if (COLORS.includes(name)) return unit.color.toLowerCase() === name
  if (MOVES.includes(name)) return unit.moveType.toLowerCase() === name
  return WEAPONS[name]?.includes(unit.weapon) ?? false
}

function flattenAll(node: Node): Node[] {
  return node.all && !node.notes
    ? (node.all as Node[]).flatMap(flattenAll)
    : [node]
}

function mentions(node: Node, types: Set<string>): boolean {
  if (types.has(node.type)) return true
  return [...(node.any ?? []), ...(node.all ?? [])].some((n: Node) =>
    mentions(n, types),
  )
}

/** Effects written as such in some skills, and as a status in others. */
const MOBILITY = new Set(['extra_movement', 'gravity'])

function asStatus(node: Node, type: 'grant' | 'inflict'): Node {
  const { value: _value, ...rest } = node
  let status = 'Gravity'
  if (type === 'grant')
    status = node.value === 2 ? 'Gallop' : 'Mobility increased'
  return { ...rest, type, items: [{ type: 'status', status }] }
}

/** Statuses which only change where units go: nothing for this combat. */
function isMovementOnly(node: Node): boolean {
  const movement = (item: Node) =>
    item.type === 'status'
      ? movementKeyword(item.status) !== null
      : item.type === 'effect' &&
        (item.body as Node[]).every((clause) =>
          (clause.effects ?? [{}]).every((e: Node) => mapEffect(e, [])),
        )
  return node.items?.length > 0 && (node.items as Node[]).every(movement)
}

/** `"unit can move 1 extra space"`, granted in quotes. */
function isExtraMovement(item: Node): boolean {
  const effects = item.body?.length === 1 ? item.body[0].effects : null
  return (
    effects?.length === 1 &&
    effects[0].type === 'extra_movement' &&
    effects[0].value === 1
  )
}

/** The keywords and statuses about movement: `Pathfinder`, `Gravity`, `Canto (Rem. +1; Min 2)`... */
export function movementKeyword(name: string): MapEffect | null {
  switch (name) {
    case 'Mobility increased':
      return { type: 'extra_movement', value: 1 }
    case 'Gallop':
      return { type: 'extra_movement', value: 2 }
    case 'Gravity':
      return { type: 'gravity' }
    case 'Stall':
      return { type: 'stall' }
    case 'Pathfinder':
      return { type: 'pathfinder' }
    case 'Leap':
      return { type: 'leap' }
    case 'Charge':
      return { type: 'dash', spaces: 3, unobstructed: false }
    case 'True Charge':
      return { type: 'dash', spaces: 3, unobstructed: true }
    case 'Canto Control':
      return { type: 'canto_control' }
    default:
      return cantoKeyword(name)
  }
}

function cantoKeyword(name: string): CantoEffect | null {
  const text = /^Canto \((.+)\)$/.exec(name)?.[1]
  if (!text) return null
  const canto = (kind: CantoEffect['kind'], more = {}): CantoEffect => ({
    type: 'canto',
    kind,
    plus: 0,
    ...more,
  })
  if (/^\d$/.test(text)) return canto({ type: 'fixed', spaces: Number(text) })
  if (text === 'Recall') return canto({ type: 'recall' })
  const ally = /^Ally (\d)(?:, (\d))?$/.exec(text)
  if (ally)
    return canto({
      type: 'ally',
      allyWithin: Number(ally[1]),
      within: Number(ally[2] ?? 1),
    })
  const square = /^Unit (\d)[x×]\1$/.exec(text)
  if (square)
    return canto({ type: 'square', radius: (Number(square[1]) - 1) / 2 })
  const moved =
    /^(Rem|Dist)\.(?: \+(\d))?(?:; ((?:(?:Max|Min) \d(?:, )?)+))?$/.exec(text)
  if (!moved) return null
  const limit = (word: string) => {
    const found = new RegExp(`${word} (\\d)`).exec(moved[3] ?? '')?.[1]
    return found ? Number(found) : undefined
  }
  const [min, max] = [limit('Min'), limit('Max')]
  return canto(
    { type: moved[1] === 'Rem' ? 'remaining' : 'distance' },
    {
      plus: Number(moved[2] ?? 0),
      ...(min !== undefined && { min }),
      ...(max !== undefined && { max }),
    },
  )
}

/** A movement effect which is always on. */
function mapEffect(node: Node, conditions: Node[]): MapEffect | null {
  const hurt = conditions.find((c) => c.type === 'any_ally_hp')
  const spaces = (n: unknown): n is number => typeof n === 'number'
  if (hurt && node.type !== 'warp') return null
  switch (node.type) {
    case 'keyword': {
      const effect = movementKeyword(node.keyword)
      return effect?.type === 'canto' && node.turns
        ? { ...effect, turns: node.turns }
        : effect
    }
    case 'extra_movement':
      return node.target?.who === 'unit' && spaces(node.value)
        ? { type: 'extra_movement', value: node.value }
        : null
    case 'pass':
      return { type: 'pass' }
    case 'ignore_terrain':
      return { type: 'ignore_terrain' }
    case 'obstruct':
    case 'prevent_warp':
      if (!spaces(node.within) || (node.who && node.who !== 'foes')) return null
      return { type: node.type, within: node.within, range: node.range }
    case 'difficult_terrain':
      if (!node.diagonal && !spaces(node.within)) return null
      return {
        type: 'difficult_terrain',
        within: node.within,
        diagonal: node.diagonal,
        ...(node.range && { range: node.range }),
      }
    case 'guidance':
      if (!spaces(node.within)) return null
      return {
        type: 'guidance',
        within: node.within,
        ...(spaces(node.ally_within) && { allyWithin: node.ally_within }),
        unobstructed: node.unobstructed ?? false,
        ...(node.move && { move: node.move }),
        ...(node.weapons && { weapons: node.weapons }),
      }
    case 'warp_to_foe':
      if (node.only && node.only !== 'fought') return null
      return {
        type: node.type,
        at: node.at,
        ...(node.foe_within && { foeWithin: node.foe_within }),
        ...(node.only && { fought: true }),
      }
    case 'warp_unobstructed':
      return { type: node.type }
    case 'turn_limit':
      return { type: node.type, value: node.value }
    case 'disarm_trap':
      return {
        type: node.type,
        traps: node.traps,
        ...(node.max_level && { maxLevel: node.max_level }),
      }
    case 'reduce_trap_condition':
      return { type: node.type, hp: node.hp, stacks: node.stacks ?? false }
    case 'canto_guidance':
      return {
        type: node.type,
        within: node.within,
        allyWithin: node.ally_within,
        ...(node.status && { status: node.status }),
        ...(node.weapons && { weapons: node.weapons }),
      }
    case 'eased_canto_control':
      return { type: node.type, near: node.range_1, far: node.range_2 }
    case 'approached_by_foes':
      return { type: node.type, within: node.within }
    case 'status_uses':
      return { type: node.type, status: node.status, times: node.times }
    case 'warp':
      if (!spaces(node.within)) return null
      if (node.target) {
        const ally = target(node.target)
        return ally && { type: 'warp', within: node.within, ally }
      }
      if (node.of === 'space')
        return {
          type: 'warp',
          within: node.within,
          around: { within: node.space_within, kinds: node.space_with },
        }
      if (![undefined, 'unit', 'support_partner'].includes(node.of) && !hurt)
        return null
      return {
        type: 'warp',
        within: node.within,
        allyWithin: node.ally_within,
        ...(node.of === 'unit' && { ofUnit: true }),
        ...(node.of === 'support_partner' && {
          partner: node.or_status ? { orStatus: node.or_status } : true,
        }),
        ...(node.vein && { vein: true }),
        ...(hurt && { hp: { op: hurt.op, value: hurt.value } }),
        ...(node.ally_hp && { hp: node.ally_hp }),
        ...((node.entered_combat || node.after) && { enteredCombat: true }),
        ...(node.after?.includes('assist') && { orAssist: true }),
        ...(node.move && { move: node.move }),
        ...(node.status && { status: node.status }),
      }
    default:
      return null
  }
}

function isMapKeyword(node: Node): boolean {
  return (
    node.type === 'keyword' &&
    /^(Canto|Pathfinder$|Leap$|Smite$|Shove$|Reposition$|Distant Swap$|Foul Play$)/.test(
      node.keyword,
    )
  )
}
