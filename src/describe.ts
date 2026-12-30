/** Parsed effects as text, close to the words of the game: what a player reads when the engine ignores one. */

/* eslint-disable @typescript-eslint/no-explicit-any */
type Node = Record<string, any>
type Text = (node: Node) => string

const WHO: Record<string, string> = {
  any: 'any unit',
  initiator: 'the unit that initiated combat',
  most_damaged_ally: 'the most damaged ally',
  nearest_ally: 'the closest ally',
  nearest_foes: 'the closest foes',
  that_ally: 'that ally',
  target_ally: 'target ally',
  those_units: 'those units',
}
const STAT: Record<string, string> = { hp: 'HP', max_hp: 'max HP' }
const TIMING: Record<string, string> = {
  combat: 'during combat',
  special_triggers: 'when Special triggers',
  start_of_odd_turn: 'at start of odd-numbered turns',
  start_of_even_turn: 'at start of even-numbered turns',
}
const SCOPE: Record<string, string> = {
  after_combat: 'after combat',
  after_their_combat: 'after their combat',
  before_first_attack: 'before the first attack',
  next_action: 'through the next action',
  turn: 'for 1 turn',
}
const PER: Record<string, string> = {
  attack: ' per attack',
  unit_attack: " per unit's attack",
  foe_attack: " per foe's attack",
}

const words = (name: unknown) =>
  String(name)
    .replaceAll('_', ' ')
    .replace(/\bfollow up/g, 'follow-up')
    .replace(/\bnon special\b/g, 'non-Special')
    .replace(/\bspecial\b/g, 'Special')
const who = (name: unknown = 'unit') => WHO[String(name)] ?? words(name)
const own = (name: unknown = 'unit') => `${who(name)}'s`
const isPlural = (name: unknown) => /s$|_and_/.test(String(name))
const verb = (name: unknown, one: string, many: string) =>
  isPlural(name) ? many : one
const statName = (stat: string) =>
  STAT[stat] ?? stat[0]!.toUpperCase() + stat.slice(1)
const statNames = (stats: string[]) => stats.map(statName).join('/')
const list = (items: string[], last = 'and') =>
  items.length < 2
    ? items.join('')
    : `${items.slice(0, -1).join(', ')} ${last} ${items.at(-1)}`
const signed = (text: string) => (/^[-+]/.test(text) ? text : `+${text}`)
const isNode = (value: unknown): value is Node =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** `6`, `X`, `20% of foe's Atk (max 10)`. */
function amount(value: unknown): string {
  if (!isNode(value)) return String(value)
  let text =
    typeof value.expr === 'string'
      ? value.expr
      : value.stat
        ? `${value.percent}% of ${own(value.of)} ${statName(value.stat)}`
        : value.of === 'stat_difference' || value.percent !== undefined
          ? `${value.percent}% of the difference between stats`
          : value.cases
            ? cases(value)
            : typeof value.formula === 'number'
              ? String(value.formula)
              : 'a computed amount'
  if (value.min !== undefined) text += ` (min ${value.min})`
  if (value.max !== undefined) text += ` (max ${value.max})`
  return text
}

/** `+7 damage`, but `damage = 20% of foe's Atk`. */
function amountOf(value: unknown, noun: string): string {
  const text = amount(value)
  return /^[\w× ]{1,7}$/.test(text) ? `+${text} ${noun}` : `${noun} = ${text}`
}
function percentage(value: unknown): string {
  const text = amount(value)
  return /^\w+$/.test(text) ? `${text}%` : `a percentage = ${text}`
}

function cases({ cases }: Node): string {
  return (cases as Node[])
    .map((one, i) =>
      one.if
        ? `${amount(one.value)} if ${condition(one.if)}`
        : i > 0
          ? `otherwise ${amount(one.value)}`
          : amount(one.value),
    )
    .join(', ')
}

function area(node: Node): string {
  if (node.rows)
    return ` within ${node.rows} rows or ${node.columns} columns centered on ${who(node.of)}`
  if (node.within)
    return ` within ${node.within} space${node.within > 1 ? 's' : ''} of ${who(node.of)}`
  return node.map ? ' on the map' : ''
}

function target(node: Node | undefined, none = 'unit'): string {
  if (!node) return none
  if (node.who === 'text') return node.text
  const kinds = [node.move, node.weapons].flat().filter(Boolean).join('/')
  const best = node.highest
    ? ` with the highest ${node.highest.map(statName).join('+')}`
    : ''
  return [
    node.include ? `${who(node.include)} and ` : '',
    kinds && `${kinds} `,
    who(node.who),
    best,
    area(node),
    node.status ? ` with 【${node.status}】` : '',
    node.savior_skill
      ? ` with a Savior skill${node.savior_status ? ' or status' : ''}`
      : '',
    node.hp ? ` with HP ${node.hp.op} ${node.hp.value}%` : '',
  ].join('')
}

function item(node: Node, sign: string): string {
  if (node.status) return `【${node.status}】`
  if (node.effect) return `"${node.effect}"`
  if (!node.stats) return effect(node)
  const value = amount(node.value)
  const by = node.negative || sign === '-' ? '-' : '+'
  return `${statNames(node.stats)}${/^[-+]/.test(value) ? value : by + value}`
}

const items = (node: Node, sign: string) =>
  list((node.items as Node[]).map((one) => item(one, sign)))

const plus = ({ plus = 0 }: Node) =>
  plus === 0 ? '' : signed(String(plus)).replace('+-', '-')

const season = ({ season: one, seasons = one && [one] }: Node) =>
  seasons ? ` during ${seasons.join(' or ')} season` : ''

const CONDITIONS: Record<string, Text> = {
  adjacent_allies: (n) =>
    `the number of allies adjacent to unit${n.other_than ? ` other than ${n.other_than.join(' or ')} allies` : ''} ${n.op} ${n.value}`,
  aether_raids_attack: (n) => `on offense in Aether Raids${season(n)}`,
  aether_raids_defense: (n) =>
    `${n.negated ? 'not ' : ''}on defense in Aether Raids${season(n)}`,
  aether_raids_defense_transform: () =>
    'on defense in Aether Raids and unit can transform',
  any_ally_hp: (n) => `any ally's HP ${n.op} ${n.value}%`,
  assist_used: (n) => {
    const kinds = n.kinds.includes('any')
      ? 'an'
      : `a ${n.kinds.map((k: string) => words(k)).join(' or ')}`
    return `${kinds} Assist skill is used${n.targets_unit ? ' by unit or targets unit' : ' by unit'}`
  },
  attacked: (n) => `${who(n.who)} attacked`,
  can_follow_up: (n) => `${who(n.who)} can make a follow-up attack`,
  can_trigger_special: (n) =>
    `${who(n.who)} can trigger an attack or defense Special`,
  canto_triggered: (n) => `${who(n.who)} has used Canto`,
  canto_triggers: () => 'Canto triggers',
  deals_damage: (n) => `${who(n.who)} deals damage`,
  distance: (n) => `${who(n.who)} is ${n.spaces} spaces away`,
  first_combat_of_turn: (n) =>
    `it is ${n.negated ? 'not ' : ''}${own(n.who)} first combat of the turn${n.by ? ` initiated by ${who(n.by)}` : ''}`,
  foe_attacks_ally: (n) =>
    `foe attacks an ally within ${n.within} spaces of unit`,
  foe_kind: (n) => `foe is a ${n.kinds.map(words).join(' or ')} foe`,
  foe_stat_adjacent_foe: (n) =>
    `foe's ${statName(n.stat)} ${n.op} unit's ${statName(n.stat)}${plus(n)} and foe is adjacent to another foe`,
  has_bonuses: (n) => `${who(n.who)} has Bonuses active`,
  has_effective: (n) =>
    `${who(n.who)} ${n.negated ? 'has no skill' : 'has a skill'} effective against ${n.against}s`,
  hp_full: (n) => `${own(n.who)} HP is ${n.full ? '' : 'not '}full`,
  hp_percent: (n) => `${own(n.who)} HP ${n.op} ${n.value}%`,
  initiates: (n) => `${who(n.who)} initiates combat`,
  initiates_after_ally_acted: () =>
    'unit initiates combat after an ally has acted',
  initiates_after_moving: (n) =>
    `${who(n.who)} initiates combat after moving to a different space`,
  max_cooldown: (n) => `${own(n.who)} max Special cooldown ${n.op} ${n.value}`,
  move: (n) => `${who(n.who)} is ${[n.move].flat().join('/')}`,
  near_ally: (n) =>
    n.different_title
      ? near(n, 'an ally from a different title', 'allies')
      : near(
          n,
          `a${n.kinds ? ` ${n.kinds.join(' or ')}` : 'n'} ally`,
          'allies',
        ),
  near_foe: (n) => near(n, 'a foe', 'foes'),
  near_support: (n) =>
    `unit is within ${n.within} spaces of their support partner`,
  no_assist_this_turn: () => 'no Assist skill has been used this turn',
  no_vein: (n) =>
    `there is no 【Divine Vein (${n.veins.join('/')})】 applied by unit's team`,
  on_vein: (n) =>
    `${who(n.who)} is ${n.negated ? 'not ' : ''}on a space with a Divine Vein${n.vein ? ` (${n.vein})` : ''}`,
  only_beast_dragon_adjacent: () =>
    'unit is not adjacent to any allies other than beast or dragon allies',
  potent_check: (n) =>
    `${own(n.who)} Spd would allow a follow-up attack with ${n.spd} less difference`,
  player_controlled: (n) => `${who(n.who)} is controlled by the player`,
  rally_bonus_active: (n) =>
    `${who(n.who)} has ${n.negated ? 'no bonus' : 'a bonus'} on a stat`,
  range: (n) => `${who(n.who)} has Range = ${n.range}`,
  refresh_used: () => 'Sing, Dance or an equivalent skill is used',
  savior: (n) =>
    `${n.negated ? 'no Savior effect triggers' : `a Savior effect triggers for ${who(n.who)}`}`,
  special_cooldown_max: (n) =>
    `${own(n.who)} Special cooldown count is at its maximum value${n.minus ? ` or ${n.minus} less` : ''}`,
  special_damage_dealt: (n) => `${who(n.who)} dealt damage with a Special`,
  special_ready: (n) => `${own(n.who)} Special is ready`,
  special_ready_or_triggered: (n) =>
    `${own(n.who)} Special is ready or has triggered`,
  special_triggered: (n) => `${own(n.who)} Special has triggered`,
  special_triggers: (n) => `${own(n.who)} Special triggers`,
  staff_heal: () => 'HP is restored with an Assist skill',
  stat_compare: (n) =>
    `${own(n.who)} ${statName(n.stat)} ${n.op} ${own(n.other)} ${statName(n.other_stat)}${plus(n)}`,
  stat_threshold: (n) => `${own(n.who)} ${statName(n.stat)} ${n.op} ${n.value}`,
  status_active: (n) => `【${n.status}】 is active on ${who(n.who)}`,
  transforms: (n) => `${who(n.who)} transforms`,
  triangle_disadvantage: (n) =>
    `${who(n.who)} has weapon-triangle disadvantage`,
  weapon: (n) =>
    `${who(n.who)} ${n.negated ? 'does not use' : 'uses'} ${list(n.weapons.map(words), 'or')}`,
  would_die: (n) => `${own(n.who)} HP would be reduced to 0`,
}

function near(node: Node, one: string, many: string): string {
  return node.negated
    ? `there are no ${many}${area({ ...node, of: node.who })}`
    : `${who(node.who)} is${area({ ...node, of: one })}`
}

const EFFECTS: Record<string, Text> = {
  another_action: (n) => `grants another action to ${target(n.target)}`,
  attacks_twice: (n) =>
    `${who(n.who)} ${verb(n.who, 'attacks', 'attack')} twice`,
  reset_cooldown: (n) => `resets the Special cooldown of ${target(n.target)}`,
  cooldown_count: (n) =>
    `grants Special cooldown count${signed(`${n.negative ? '-' : ''}${amount(n.value)}`)} to ${target(n.target)}${n.before ? ` before ${n.before}` : ''}`,
  cooldown_frozen: (n) =>
    `${own(n.who)} Special cooldown count does not change`,
  counter_any_range: () => "unit can counterattack regardless of foe's range",
  damage: (n) => `deals ${amountOf(n.value, 'damage')}`,
  damage_cap: (n) =>
    `damage from foe's ${n.on === 'first' ? 'first attack' : n.on === 'follow_up' ? 'follow-up attack' : 'attacks'} is at most ${amount(n.value)}`,
  damage_reduction: (n) =>
    n.percent !== undefined
      ? `reduces damage from ${n.from} by ${percentage(n.percent)}`
      : `reduces damage from ${n.from} by ${amount(n.value)}`,
  damage_taken: (n) =>
    `${who(n.who)} ${verb(n.who, 'suffers', 'suffer')} ${amountOf(n.value, 'damage')}`,
  desperation: () =>
    "unit can make a follow-up attack before foe's next attack",
  disable_foe_skills_outside_combat: () =>
    "disables foe's skills outside of combat",
  disable_lower_def_res: () =>
    'disables skills that calculate damage using the lower of Def or Res',
  dodge: (n) =>
    `reduces damage by the difference between Spd stats × ${n.multiplier ?? 4}%`,
  effect: (n) => n.effect,
  effective: (n) => `effective against ${list(n.against.map(words))}`,
  extra_movement: (n) =>
    `${target(n.target)} can move ${n.value} extra space${n.value > 1 ? 's' : ''}`,
  fixed_damage: (n) => `deals ${amount(n.value)} damage to ${target(n.target)}`,
  foe_vantage: () => 'foe can counterattack before the first attack of unit',
  follow_up: (n) =>
    `${who(n.who)} ${verb(n.who, 'makes', 'make')} a guaranteed follow-up attack`,
  grant: (n) =>
    `grants ${n.additional ? 'an additional ' : ''}${items(n, '+')} to ${target(n.target)}`,
  weakness: (n) =>
    n.against
      ? `skills effective against ${list(n.against)} units are effective against ${who(n.who)}`
      : `${list(n.weapons)} are effective against ${who(n.who)}`,
  cancel_affinity: (n) =>
    `${n.reverse ? 'reverses' : 'neutralizes'} weapon-triangle advantage granted by ${own(n.who)} skills`,
  turn_limit: (n) => `the Turn Limit is ${n.value} turn longer`,
  gravity: (n) => `restricts movement of ${target(n.target, 'foe')} to 1 space`,
  great_talent: (n) =>
    `grants ${statNames(n.stats)} 【Great Talent】+${n.value} to ${target(n.target)}`,
  heal: (n) => {
    const text = amount(n.value)
    return `restores ${/^\w+$/.test(text) ? `${text} HP` : `HP = ${text}`} to ${target(n.target)}`
  },
  inflict: (n) => `inflicts ${items(n, '-')} on ${target(n.target, 'foe')}`,
  keyword: (n) =>
    `【${n.keyword}】${n.target ? ` for ${target(n.target)}` : ''}`,
  lower_def_res: () => "calculates damage using the lower of foe's Def or Res",
  move_away: (n) =>
    `${who(n.who)} ${verb(n.who, 'moves', 'move')} ${n.value} space${n.value > 1 ? 's' : ''} away`,
  neutralize: (n) => {
    const stats = n.stats ? ` to ${statNames(n.stats)}` : ''
    const what = words(n.what)
    return /^(unit|foe) /.test(what)
      ? `neutralizes ${what.replace(/^(unit|foe) /, "$1's ")}${stats}`
      : `neutralizes ${n.count ? `${n.count} ` : ''}${what}${stats} of ${n.target ? target(n.target) : who(n.who)}`
  },
  neutralize_extra_movement: () => 'neutralizes the extra movement',
  no_stack: () => 'does not stack',
  pass: () => 'unit can move through foes',
  permanent_stats: (n) =>
    `permanently grants ${statNames(n.stats)}${signed(amount(n.value))}`,
  pierce_damage_reduction: (n) =>
    `reduces the percentage of foe's non-Special damage reduction by ${percentage(n.percent)}`,
  potent_follow: (n) => `【${n.keyword}】`,
  precombat_damage: (n) =>
    `deals ${amount(n.value)} damage to ${target(n.target, 'foe')} as combat begins`,
  precombat_heal: (n) => `restores ${amount(n.value)} HP as combat begins`,
  prevent_counter: (n) => `${who(n.who)} cannot counterattack`,
  prevent_follow_up: (n) => `${who(n.who)} cannot make a follow-up attack`,
  prevent_special: (n) => `${who(n.who)} cannot trigger Specials`,
  prevent_warp: () => 'prevents foes from warping near unit',
  re_enable_canto: () => 're-enables Canto',
  reduce_status_effect: (n) =>
    `reduces the effect of 【${n.status}】 by ${n.percent}%`,
  reflect_damage: (n) =>
    `adds ${n.percent ? `${percentage(n.percent)} of ` : ''}the damage reduced from ${n.strikes === 'first' ? "foe's first attack" : "foe's attacks"} to unit's next attack`,
  special_charge: (n) =>
    `Special cooldown charge ${signed(amount(n.value))}${PER[n.per] ?? ''} for ${target(n.target)}`,
  special_damage: (n) =>
    `deals ${amountOf(n.value, 'damage')} when Special triggers`,
  special_drain: (n) =>
    `restores HP = ${percentage(n.percent)} of damage dealt when Special triggers`,
  survive: () => 'unit survives with 1 HP',
  swap: () => 'unit and target ally swap spaces',
  transform: () => 'unit transforms',
  vantage: () => "unit can counterattack before foe's first attack",
  warp: (n) =>
    `can move to a space within ${n.within} space${n.within > 1 ? 's' : ''} of ${who(n.of ?? 'ally')}`,
}

/** `X = the number of allies within 3 spaces of unit (max 3)`, for the letters which appear in the text. */
function definitions(text: string, variables: Node | undefined): string {
  const used = Object.entries(variables ?? {}).filter(([name]) =>
    new RegExp(`\\b${name}\\b`).test(text),
  )
  if (used.length === 0) return text
  return `${text}; ${used.map(([name, value]) => `${name} = ${amount(value)}`).join('; ')}`
}

function plain(node: Node): string {
  const details = Object.entries(node).filter(
    ([key, value]) =>
      !['type', 'who', 'scope', 'timing', 'at'].includes(key) &&
      ['string', 'number'].includes(typeof value),
  )
  const name = words(node.type)
  return [
    node.who ? `${who(node.who)}: ` : '',
    node.negated ? 'not ' : '',
    name,
    details.length > 0
      ? ` (${details.map(([key, value]) => `${words(key)} ${words(value)}`).join(', ')})`
      : '',
  ].join('')
}

function condition(node: Node): string {
  if (node.any) return node.any.map(condition).join(' or ')
  if (node.all) return node.all.map(condition).join(' and ')
  if (typeof node.text === 'string') return node.text.replace(/^if /i, '')
  const text = Object.hasOwn(CONDITIONS, node.type)
    ? CONDITIONS[node.type]!(node)
    : plain(node)
  return node.at === 'start_of_combat' ? `${text} at start of combat` : text
}

function effect(node: Node): string {
  if (node.effects || node.skill || node.if) return sentence(node)
  const text =
    typeof node.text === 'string'
      ? node.text
      : Object.hasOwn(EFFECTS, node.type)
        ? EFFECTS[node.type]!(node)
        : Object.hasOwn(CONDITIONS, node.type)
          ? condition(node)
          : plain(node)
  const scope = SCOPE[node.scope ?? node.duration]
  return definitions(
    [text, scope && !text.includes(scope) ? ` ${scope}` : ''].join(''),
    node.variables,
  )
}

/** A whole sentence, or its condition with one of its effects. */
function sentence(node: Node): string {
  const conditions = node.if
    ? [node.if].flat().map(condition).join(', and ')
    : ''
  const effects = [
    ...(node.effect ? [effect(node.effect)] : []),
    ...((node.effects ?? []) as Node[]).map(effect),
    ...((node.skill ?? []) as Node[]).map(sentence),
  ].filter(Boolean)
  const scope = SCOPE[node.scope]
  const start = [
    node.timing &&
      (TIMING[node.timing] ??
        `${/^(after|before)/.test(node.timing) ? '' : 'at '}${words(node.timing)}`),
    node.for && `for ${target(node.for)}`,
    node.gain && `for ${target(node.gain)}`,
    conditions && `if ${conditions}`,
  ].filter(Boolean)
  const text = [start.join(', '), list(effects)].filter(Boolean).join(': ')
  const also = ((node.also ?? []) as Node[]).map(sentence)
  return definitions(
    [scope ? `${text} ${scope}` : text, ...also].join('; '),
    node.variables,
  )
}

/** One line, for a part of a skill the engine does not execute. */
export function describe(node: Node): string {
  const text =
    typeof node.text === 'string'
      ? node.text
      : node.type
        ? effect(node)
        : node.any || node.all
          ? condition(node)
          : sentence(node)
  const line = text.replace(/\s+/g, ' ').trim()
  return line.charAt(0).toUpperCase() + line.slice(1)
}
