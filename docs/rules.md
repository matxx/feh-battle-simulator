# Rules of the engine

Main sources, on the wiki: [Damage calculation](https://feheroes.fandom.com/wiki/Damage_calculation),
[Skill interaction](https://feheroes.fandom.com/wiki/Skill_interaction),
[Combat](https://feheroes.fandom.com/wiki/Combat), [Follow-up](https://feheroes.fandom.com/wiki/Follow-up),
[Cooldown](https://feheroes.fandom.com/wiki/Cooldown).

## Stats of a unit

From its rarity and level ([growth](https://feheroes.fandom.com/wiki/Stat_growth),
[merges](https://feheroes.fandom.com/wiki/Merge_Allies),
[Dragonflowers](https://feheroes.fandom.com/wiki/Use_Dragonflowers)).

- Level 40 = level 1 + trunc(39 × applied rate%), where the applied rate is trunc(growth rate × (0.79 + 0.07 × rarity)).
  A boon is +1 at level 1 and +5% of growth rate, a bane the opposite: 3 or 4 points at 5★.
- At level 1, going to 2★ and 4★ gives +1 to the two highest stats besides HP (ties: Atk, Spd, Def, Res), going to 3★
  and 5★ gives +1 to HP and the other two.
- Between levels 1 and 40, a growth vector of the game files tells which levels raise a stat. Its number is
  (3 × neutral 5★ level 1 stat + offset of the stat + applied rate + `bv_id` of the hero) mod 64. Checked in the game with
  Beruka: Quiet Assassin, 3★, at levels 1, 5 and 6.
- The order of a hero, whatever its rarity and level: its stats at 5★ level 1 with its boon and bane, from
  the highest; ties: HP, Atk, Spd, Def, Res.
- Each merge gives +1 to the next two stats of this order, again from the start after the fifth stat.
- The first merge also removes the bane, or gives +1 to the first three stats of a neutral hero. Checked in
  the game with two neutral 3★ heroes: Beruka: Quiet Assassin at level 6 (HP, Def, Atk, although Spd was higher than Atk
  at that level) and Homer: Traveling Bard at level 1 (HP, Res, Atk).
- Each Dragonflower gives +1 to one stat: HP, then the other stats in their order.
- An ascended boon counts like a boon ([source](<https://feheroes.fandom.com/wiki/Video_Supplement:_About_Ascended_Heroes_(Notification)>),
  a notice of the game). It cancels a bane on the same stat until the first merge. It does not change the order of the
  merges and Dragonflowers, but the +1 of the first merge of a neutral hero skips its stat. The wiki page about
  Dragonflowers says that it changes their order: the notice wins here.

Then, for every stat unless written otherwise:

- [Resplendent attire](https://feheroes.fandom.com/wiki/Resplendent_Heroes): +2, whichever attire is worn.
- [Aide's Essence](https://feheroes.fandom.com/wiki/Aide%27s_Essence): +1, once. Aided Heroes have it without the item.
- [Vignette](https://feheroes.fandom.com/wiki/Vignette): +2, and a second one for the heroes released two versions before
  the current one (8.9 as of 10.9). Vista Heroes have the first one without the item.
- [Summoner Support](https://feheroes.fandom.com/wiki/Summoner_Support): C HP+3 Res+2; B HP+4 Def/Res+2; A HP+4
  Spd/Def/Res+2; S HP+5 and +2 to the others; S+ HP+7 and +2 to the others.
- [Blessings](https://feheroes.fandom.com/wiki/Confer_Blessing): during the season of its element, a Legendary Hero gives
  HP+3 to its blessed allies, a Mythic Hero HP+5, and one more stat for most of them (the game files say which). A hero with an
  element has no blessing; when the seasons have both elements, Legendary Heroes get the stats of Mythic Heroes, and
  Mythic and Chosen Heroes those of Legendary Heroes.

- [Engage](https://feheroes.fandom.com/wiki/Engage): one Emblem Hero for a hero, and one hero for an Emblem Hero. Each merge
  of the Emblem Hero gives +1 to one stat, in the order of the Dragonflowers. It also enhances the Special of the hero:
  its effect is one more skill, which the hero has even without a Special (seen in game).
- Emblem Edelgard: the other skills of the unit no longer give it another action after its combats or once it has acted,
  nor what comes with it (Gravity, Isolation, Canto again). Galeforce, the statuses, and the skills which only ask for
  an Assist still work (description of the skill).
- Emblem Leif: the color of the unit changes against one color of foe, only for the weapon triangle. Up to 3 spaces
  away, only the combats where it changes something use its limit of one per turn.
- Emblem Byleth, like the skills which "count as Sing or Dance", makes its unit an ally which Sing and Dance cannot target.
- "First combat this turn initiated by foe where the number of spaces ≤ 3": the combats against farther foes do not count
  (Japanese text of Emblem Hector).

## Chosen Heroes

Sources: a [notice](<https://feheroes.fandom.com/wiki/What_Are_Chosen_Heroes%3F_(Notification)>) of the game, its help
texts, and [Chosen Heroes](https://feheroes.fandom.com/wiki/Chosen_Heroes). A Chosen Hero grants its powers to one hero:

- Each of its merges gives +1 to one stat, in the order of the Dragonflowers and starting from HP again, whatever the
  season and the mode. It adds up with Engage. The wiki page limits it to the season: the notice wins here.
- In Arena, Arena Assault and Allegiance Battles, during the season of the Chosen Hero, a hero with weapon-triangle
  advantage deals +20 damage and takes 20 less, except for area-of-effect Specials. A colorless hero has the advantage
  against colorless foes, for its other skills too. Nothing happens when the advantage is negated. Only the units which
  the player controls have it, not the defensive teams: here, the ones of the team `player`.
- In the same modes and season, a hero also counts as having the blessing of the element of the Chosen Hero.
- A Legendary Hero only gets the damage, when it has the element of the Chosen Hero, and never the blessing.
- Chosen Heroes also get the stats of Mythic Heroes when the seasons have both elements
  ([source](<https://feheroes.fandom.com/wiki/Scheduled_Update_Regarding_Chosen_Heroes_(Notification)>), a notice about
  Aether Raids).

Clash, and "Powerful Foes", only change the score of the opponents: they have no effect in a battle.

## Ally Support

Sources: [Ally Support](https://feheroes.fandom.com/wiki/Ally_Support),
[Entwined Heroes](https://feheroes.fandom.com/wiki/Category:Entwined_Heroes) and a
[notice](<https://feheroes.fandom.com/wiki/What_Are_Entwined_Heroes%3F_(Notification)>) of the game.

- During combat, both partners get +2 when they are adjacent, +1 two spaces away: rank C Res; B Def/Res; A Spd/Def/Res; S
  Atk/Spd/Def/Res. At rank S+, it is always +2 to the four stats while both are on the map.
- S+ needs an Entwined Hero, or a hero which received a Bouquet. When the support gives stats, such a hero also gives +2
  to two stats of both partners; a Bouquet gives the same ones as the Entwined Hero it comes from.
- A unit has one support partner. "Certain target ally" is this partner when it is on the map, wherever it is; otherwise
  the ally the skill describes. Allies with the same highest stat are all targets, unless the skill says otherwise.

## Damage of a strike

1. Atk in combat; +50% if effective; ±20% for the weapon triangle. Each step drops the fraction it adds or removes.
   Triangle Adept and gem weapons add their percentage to the 20%, without stacking, for both units even when only one
   has them. Cancel Affinity removes this addition, or subtracts it from the 20% (level 3 with a disadvantage)
   ([source](https://feheroes.fandom.com/wiki/Weapon_triangle)).
2. Minus Def or Res in combat. The result may be negative at this point.
3. Special: + its damage. "Boosts damage dealt by X%" uses the result of step 2, at least 0. "Treats Def/Res as if
   reduced by X%" adds X% of that stat.
4. At least 0, then + fixed damage. Each effect is rounded down before they are added up (seen in game, twice). The
   wiki says that the fractions add up first, but its worked examples give the same result either way.
5. Staff: half, rounded down, unless a skill "calculates damage from staff like other weapons".
6. Percent reductions: all multiplied together, then rounded up once. "Reduces the percentage of foe's reductions by
   X%" changes each percentage, except those of a Special skill. What it removes from a percentage is rounded down: 45%
   halved is 23% (written in the descriptions of the game), 25% halved is 13% (seen in game). Two such effects apply one
   after the other: 25%, 13%, 7% (seen in game).
7. − fixed reductions, each rounded down as in step 4 (seen in game; the wiki says otherwise too). At least 0.

The forecast number (`damage`) stops at step 5, without Special, without the damage of the first attack only,
and without the effects which depend on the Special being ready. The game shows at most 99 and counts the strike of Potent Follow in "×3" (seen in game): here `damage` is
the real number, and `potent` is apart from `strikes`.

## Skills of other units

- "For allies within X spaces of unit...": each ally of the group has the effect in its own combats, as if it were
  its skill. "For foes...": whoever fights a foe of the group has it. Areas are read when the combat starts, and
  again after it.
- The effects of several units add up, except the Special charge, where only the highest value counts.
- When a condition or an amount could be about the owner of the skill, the sentence goes to `ignored`.

## Statuses

- A status is run from its own definition in the descriptions, as a skill of the unit which has it. Panic is the
  exception: it changes the bonuses themselves.
- "Number of Bonus (or Penalty) effects active, excluding stat bonuses" counts the statuses of the unit.
- "Current bonus on each stat" is read stat by stat, and is 0 when that bonus is neutralized.

- An effect granted in quotes ("foe cannot make a follow-up attack") is a status too, named by its text.
- Panic neutralized (Null Panic): the bonuses count again, the status stays.
- "Grants the Bonus effects active on the foe with the most", "inflicts Penalty effects active on unit on foes": the
  statuses are copied as they were before the skills of this moment.
- "Prevents 'action ends immediately'": the status is not given, and the skills of the foe do not end the action.
- Deep Wounds: no healing, unless a skill reduces its effect; then that percentage is healed.
- [Ploy](https://feheroes.fandom.com/wiki/Ploy) and [Schism](https://feheroes.fandom.com/wiki/Schism): the statuses they
  name stay on the unit and do nothing. A unit with Schism does not count for the Triangle Attack and Dual Strike of its
  allies. When a skill neutralizes Schism, these statuses go with it.
- [Grand Strategy](https://feheroes.fandom.com/wiki/Grand_Strategy): the stat penalties of the unit stay after its
  action, until the status ends; its other negative statuses end as usual (Japanese text).
- [Time's Grip](https://feheroes.fandom.com/wiki/Time%27s_Grip): the Atk/Spd/Def/Res-4 is on the unit which has it. Its
  skills do nothing in the combats of its allies.
- [Goddess of Fate](https://feheroes.fandom.com/wiki/Goddess_of_Fate): the reduction to 1 damage works once per phase
  for the whole team, the +5 in every combat.
- [Foresight Snare](https://feheroes.fandom.com/wiki/Foresight_Snare): the first attack of the phase is cancelled before
  Savior. No combat takes place, the action of the attacker is over, and the whole team loses the status.
- [Essence Drain](https://feheroes.fandom.com/wiki/Essence_Drain): each unit of the team with this status gets the
  stolen bonuses, stats included. Against a foe with [Drain Cancel](https://feheroes.fandom.com/wiki/Drain_Cancel),
  nothing is stolen and the thief loses its own bonuses.
- [En Garde](https://feheroes.fandom.com/wiki/En_Garde): no damage outside of combat, from skills, Divine Veins or
  area-of-effect Specials.
- Perform: another action after the first one, once for the whole team. It cannot be given to units with Sing or Dance.

## Start of turn

"After start-of-turn skills trigger" is a second moment: it sees what the first one gave, and removes it when it
neutralizes penalties. The event `after_start_of_turn` tells where it starts, when something happens then. "First combat this turn" counts the combats of the unit since the start of the player phase, by who
initiated them.

[False Start](https://feheroes.fandom.com/wiki/False_Start) stops the "at start of turn" skills of the unit, except its
transformation and its Duo or Harmonized Skill, and not those "at start of player phase or enemy phase". When another
skill neutralizes it at that moment, only the healing and damage it stopped come after.
When it is inflicted at the same moment as these skills trigger, only their healing, damage and Divine Veins are stopped
(description of Staff of the Saint).

"If unit transforms, grants Atk+2": the game adds it to the stats shown on the map (seen in game), even when the sentence
goes on with changes "during combat". It is not a bonus. So it counts for area-of-effect Specials and when a skill
compares Atk outside of combat.

## Great Talent

[Great Talent](https://feheroes.fandom.com/wiki/Great_Talent) raises the stats of the unit until the end of the battle.
It is not a bonus. Each stat stops at the limit of the skill, and at 99. With several skills, the highest limit counts.

## Movement

- Infantry and flying units have 2 spaces, armored 1, cavalry 3. The cost of each terrain is the one of the game files:
  a forest costs 2 to infantry and stops cavalry, a trench costs 3 to cavalry, only flying units go over mountains and
  water.
- A unit goes through its allies, not its foes unless it has [Pass](https://feheroes.fandom.com/wiki/Pass).
- [Mobility increased](https://feheroes.fandom.com/wiki/Mobility_increased) and Gallop do not add up: the highest counts.
  Gravity has priority over both; Stall restricts to 1 space the units with Mobility increased only.
- Obstruct and Bulwark stop the movement _through_ a space: a unit can enter it, not go further. It can leave the space
  where it starts.
- No terrain costs more than the movement of the unit: with Gravity, infantry can enter a forest next to it (seen in
  game). Not applied to Canto.
- Difficult terrain costs 1 more, at most the movement of the unit.
- [Pathfinder](https://feheroes.fandom.com/wiki/Pathfinder): the space of the unit costs 0 to allies who can enter it.
- [Leap](https://feheroes.fandom.com/wiki/Leap): over one space which only flying units can enter.
- [Warps](https://feheroes.fandom.com/wiki/Warp) ignore costs, Gravity and Obstruct. Only effects against warps stop
  them, unless the unit has Pass. The space must be free and one the unit can stand on. Charge is a warp in a line, which
  foes (even with Pass, seen in game), blocking terrain and Obstruct stop.
- Defensive terrain adds 30% of the Def or Res which is attacked, rounded down (seen in game).

### Canto

[Canto](https://feheroes.fandom.com/wiki/Canto) comes after the after-combat effects, once per phase; the effects "after
unit acts" wait for its end.

- "Rem.": the movement not used, 0 after a warp. "Dist.": the spaces between the start and where the unit acted from,
  "prior to taking action": what moves it afterwards, such as Pivot or Hit and Run, does not count.
- Several Cantos: the most spaces count. A warp skill cannot go further than these spaces.
- Canto Control: 1 space with Range 1, no Canto with Range 2. With Salvage: 2 spaces and 1 space, and the
  warps near the unit with Salvage stay.
- "If foe within 4 spaces of unit triggers Canto, inflicts Canto Control": given as Canto triggers, so this Canto is
  already limited, and the status ends with this action (seen in game).
- "When Canto triggers, enables unit to use Reposition" (Smite, Shove, Distant Swap, Foul Play, Sing/Dance): on an ally
  from the space where Canto ends, instead of only moving. It is no Assist skill: nothing which an Assist triggers comes
  with it. When several skills enable one, none does. Canto also triggers for a unit which cannot move but can use it.
- "Unit can move 1 extra space ... if Stall is active on unit, neutralizes" it: after the start-of-turn skills, the
  extra movement ends, so Stall has nothing to convert.

## Assists

Sources: the pages of the skills on the wiki, such as [Smite](https://feheroes.fandom.com/wiki/Smite),
[Rehabilitate](https://feheroes.fandom.com/wiki/Rehabilitate) or
[Harsh Command+](https://feheroes.fandom.com/wiki/Harsh_Command%2B), and
[Isolation](https://feheroes.fandom.com/wiki/Isolation).

- The target is an ally exactly at the range of the skill. Isolation on either unit prevents it.
- Order: the units move, the effects of the skill, then what it triggers on the user and on the target. Areas are read
  from the new positions.
- Movement: both units must be able to stand on their new space. Smite goes over units and any terrain but walls and
  structures, and pushes 1 space when the second one is not possible. Skills which stop movement or warps have no effect.
- A staff skill which also moves (Rescue, Return, Nudge) still heals when nobody can move; it is then no movement skill.
- Sing and Dance: not on an ally with such a skill, and only on one which has acted.
- A skill which only heals needs an ally with missing HP. Atk is read before the penalties of the healer end.
- Rehabilitate: max HP − 2 × HP is added, when positive. Deep Wounds stops the healing, not the HP the user gives.
- Harsh Command: a penalty becomes a bonus of the same value if it is greater than the current one. Bonuses reversed by
  Panic are not penalties.
- A staff skill charges the Special of its user by 1, unless its description, or a skill of the user, says otherwise. A Special "when healing an
  ally with a staff" triggers when it is ready.
- "For allies within X spaces…, ally survives with 1 HP (once per turn)" (Devoted Breath): once for all of them, not for
  each (seen in game). Same when it reduces their damage (All for One, seen in game).
- "Grants another action": the unit can act again. "Once per turn" is counted for each skill. Canto waits for the last
  action.
- [Galeforce](https://feheroes.fandom.com/wiki/Galeforce) and Njörun's Zeal need a Special which is ready once the other
  effects after combat are over, and reset it. When something else already granted another action, they are kept.
- Requiem Dance does the same for the ally with the highest HP which has already acted: without such an ally, or when
  several are equal, the Special is kept. The movement limit only comes with the action.
- [Share Spoils](https://feheroes.fandom.com/wiki/Share_Spoils) comes before the skills of the unit which defeats the
  foe: those which would grant another action after this combat do not trigger, and are kept.
- "After Canto" effects also trigger when Canto Control ends the action.
- "Once per turn on player phase and enemy phase": once in each of them.
- "If ally initiates combat, grants another action to that ally after combat": after the movements which follow the
  combat, for the allies of the attacker. When the ally already has another action from its own skills, this effect does
  not trigger and is kept; when several allies give one at this moment, all count as used.
- Highest bonus of the target for its four stats (Prayer Wheel): the bonuses received at the same moment count.

## Divine Veins

[Divine Veins](https://feheroes.fandom.com/wiki/Divine_Vein) are effects on spaces. What each one does is read from its
definition in the descriptions.

- A space has one vein at most: a new one replaces it. Different ones applied at the same moment cancel each other
  out, and the one before stays; two of the same kind and team do not (seen in game). Unbreakable walls have none.
- "For 1 turn": until the start of the next phase of the team which applied it.
- A vein concerns one team only: Stone the team which applied it, all the others its foes. Its combat effects are for
  whoever fights the unit standing on it.
- Flame and Hell: damage at the start of the phase of the foes, from the space they are on, with the other damage of that
  moment. It does not defeat.
- Flame, Water (Range 2 only) and Hell are difficult terrain. Green and Vert stop the warps from and into their spaces,
  unless the unit has Pass. Vert also limits Canto as Canto Control does.
- Ice and Icicle stop foes, flying or not, and warps; allies cross them. One hit breaks them, and Icicle becomes Vert. A
  unit on the space is hit instead.
- A line "centered on foe's space" is across the direction of the attack.
- "Counts as difficult terrain": forests, trenches, and the spaces made so by a skill. Veins count on their own, whatever
  their team.

## Before the strikes

1. Area-of-effect Special: stats shown on the map, no weapon triangle, never defeats. Defensive terrain counts, and the
   lower of Def and Res only when the skill does not say "excluding area-of-effect Specials" (both seen in game). It triggers or not with the
   target of the attack; the other foes in its area then take the damage computed with their own stats and skills, all at
   the same time. The structures in the area take none (seen in game). The areas come from the
   [wiki](https://feheroes.fandom.com/wiki/Area-of-effect_Special), and the game files tell which one each Special has.
2. Neutralizations of bonuses and penalties. A neutralized bonus does not count for skills which read bonuses.
   Panic turns bonuses into penalties; neutralizing bonuses does not remove reversed ones.
3. In-combat stat changes all add up. Their conditions and amounts read the stats from before the combat.
4. Every other effect reads the in-combat stats, also "…, and also, if unit's Spd > foe's Spd, …" in a sentence which
   starts with "At start of combat, if unit's HP ≥ 25%" (seen in game). "HP ≥ X%" reads the HP at the start of combat.
5. Follow-up: guarantees and preventions cancel out one by one; if none is left, Spd ≥ foe's Spd + 5.
   Effects on the necessary Spd difference add up with this 5.
6. "As combat begins" damage. The effects add up (seen in game). Those which do "not stack with other" ones are not
   added: the highest of them, or the sum of the others when it is higher.

"Total damage dealt to foe" is what is missing from its HP at that moment, even before this combat: the Japanese texts
say ＨＰ減少量, the amount of HP lost.

## Strikes

- Order: attack, counterattack, follow-up, counter follow-up. Vantage puts the counterattack first, and the
  counter follow-up before the follow-up (seen in game); Desperation puts the follow-up right after the first attack;
  "disables skills that change attack priority" cancels both.
- "Attacks twice" doubles each attack. "First attack" then covers both strikes, also in "unit's first attack deals damage".
  In "reduces damage from foe's first attack", it does so only when the text says it.
- Each strike charges the Special of both units by 1, + the highest bonus, − the highest penalty, at least 0. The
  strike that triggers a Special resets it instead.
- [Potent Follow](https://feheroes.fandom.com/wiki/Potent_Follow): one more strike right after the follow-up, or in its
  place, for X% of the damage, rounded down. Only the highest X counts. It is not doubled by "attacks twice", and
  skills which prevent or neutralize follow-ups do not change it.
- "Reduces damage from foe's next attack", once per combat: the first strike received when its condition is met. "Special
  is ready or triggered" is read at that moment, not at the start of combat.
- "Unit's next attack deals damage = total damage reduced" ([source](https://feheroes.fandom.com/wiki/Reflex)): all
  reductions count, percentages and fixed amounts. It adds up over the attacks received and is used by the next strike.
  When the unit survives with 1 HP, all the damage but 1 counts as reduced. Several of these skills add up (seen in game
  with Aurgelmir and Reflex).
- "Reduces damage to a maximum of X" comes after every other reduction.
- "Unit's next attack deals damage = X% of foe's attack damage prior to reductions": the two strikes of a Brave weapon do
  not add up, and the first strike since the last attack of the unit counts, even when a stronger Special follows (seen
  in game).
- "Restores HP = X% of damage dealt": the damage beyond the HP of the foe does not count (seen in game, twice; the
  wiki takes the whole damage).
- "Calculates damage from foe's attacks at X%" and Potent Follow multiply each other on the final damage, which is
  rounded down once (seen in game: 23 at 60% and 80% is 11, and 22 at 80% with Potent Follow 40% is 7).
- A skill that survives a fatal strike is used before the Special Miracle. With several, all those which can work only
  once per map, or not again for 2 turns, count as used, and all of them give what comes after combat.
- "Will not trigger again for 2 turns after triggering": used on the turn 2, it is back on the turn 4 (seen in game).
  Same for a Style which "cannot be used for two turns" (seen in game).
- [Miracle](https://feheroes.fandom.com/wiki/Miracle) counts as a Special which the attack of the foe triggers, like
  Pavise: "if foe's attack can trigger unit's Special" is true for both.
- "Unit's next attack" after such a Special: the first strike of the unit after the one it reduced.
- [Wrath](https://feheroes.fandom.com/wiki/Template:Wrath) and the other effects on the damage of a Special read the HP of
  the unit when the Special triggers, not at the start of combat.
- "Grants Special cooldown count-X after the first time this Special triggers each combat": right after the reset, once.
- A Special which reduces damage "by percentage = 4 - cooldown, × difference between stats" is a reduction of a Special:
  what neutralizes or pierces the non-Special ones does not change it.
- "Special triggers twice, then reduces damage by X": its percentage applies twice, then X is a fixed reduction.
- "Sets damage before damage reduction as foe's HP - 1" is a minimum, read before the reductions of the foe.

## After combat

Penalties and negative statuses of the attacker end, then "after combat" effects apply. All conditions are checked
before any effect. Healing and damage add up and never defeat.

Bonuses last until the next phase of their team, penalties until the unit has acted.

"Converts bonuses into penalties": each bonus ends, and becomes a penalty of the same value if it is greater than the
current one. Bonuses already reversed by Panic stay as they are.

An HP condition "at start of combat" keeps the HP of that moment for the effects after combat. The Specials which act on
unit and all allies after combat, such as Fire Emblem, do it only when they triggered.
"HP restored to allies even if unit's HP reaches 0": the only effects which a defeated unit still has.

"Number of combat instances on current turn × 4": the combats of all units in this phase, without the current one.

### Movement after combat

[Hit and Run, Drag Back, Knock Back, Lunge](https://feheroes.fandom.com/wiki/Movement_Passives) come after the other
effects and before Canto. Nobody moves unless every unit can enter its new space: free, or left by the other one, and on
terrain it can stand on. Only the first skill which moves somebody counts.

Effects "based on unit's final placement after that movement" (Pure Storm, Raging Tempest) come after them.

## Cadenza

Sources: [Cadenza](https://feheroes.fandom.com/wiki/Cadenza), and the text of the skills.

- It comes after the effects and movements after combat, before "after unit acts" and Canto. The unit attacks one foe of
  the area, or gives it up; nothing else can be done in between.
- The unit attacks from where it is, whatever its Range. The foe counterattacks when it does so regardless of the range,
  when it has the same Range as the unit, or when its Range is the distance. Skills read the Range of the weapon.
- "Special cooldown count-1 before Special triggers before combat" still counts (seen in game).
- No area-of-effect Special, no Style, no structure, no movement after combat. The spaces moved, and what is left for
  Canto, are those from before the first combat.
- One Cadenza uses every effect whose area contains the foe. It does not enable another one, unless the skill says "after
  subsequent Cadenza combat" and the foe was in its area.
- It is not another action: the one granted by a skill after the first combat is kept.
- The penalties which last through the action of the unit end before it: the texts of the game say so, where the wiki says
  that they stay.
- "First follow-up attack": the follow-up, both strikes with "attacks twice"; Potent Follow when there is no other.

## Savior

Sources: [Savior](https://feheroes.fandom.com/wiki/Savior), and the text of the skills.

- It needs one unit, and only one, which can protect the ally and stand on its space. A status such as Assign Decoy does
  nothing when the unit has a Savior skill, or a second status of this kind.
- It comes after an area-of-effect Special, which hits the ally.
- The unit fights from the space of the ally, and counts as adjacent to it. It has the after-combat effects; the ally has
  none.
- An ally with the space taken counts as adjacent for Ally Support too.
- Loving Nurturer: "only twice per turn for player's whole team" counts the combats of all the units it protects, even
  those where the foe makes no follow-up attack. It protects the unit which fights: the one with Savior, when it takes
  the place of an ally.
- No movement after combat. "Excluding when unit's Savior effect triggers" stops the effect.

## Duo and Harmonized Skills

Sources: [Duo Heroes](https://feheroes.fandom.com/wiki/Duo_Heroes),
[Harmonized Heroes](https://feheroes.fandom.com/wiki/Harmonized_Heroes), the skills and the game files.

- Once per map, unless the skill says when it can be used again. It does not end the action of the unit.
- It can be used after the action of the unit, but not during its Canto: the button disappears (both seen in game).
- "At start of every third turn" is the turns 1, 4, 7...: the game files have (3, 0) for it, as they have (2, 0) for the
  odd turns and (2, 1) for the even ones. "Every fourth turn": 1, 5, 9...
- "From the same titles": the game gives one title to a game and its remakes, and to Three Houses and Three Hopes
  ([Titles](https://feheroes.fandom.com/wiki/Titles), and `origins` in the game files).
- Damage outside combat leaves 1 HP.

## Captain skills

Source: the text of the skills, English and Japanese.

- A captain skill of Summoner Duels is a skill of the captain: `unit` is the captain. "If your captain is defeated, the
  Captain Skill's effect will no longer be granted" (help of the game).
- "All allies" (Secret Maneuver) and "when a foe's Savior effect triggers" (Erosion) are about the whole team, captain
  included: these texts speak to the player, not to the captain.
- The other rules of Summoner Duels are not simulated: the Capture Area, the score, who attacks first, the number of
  actions.

## Styles

Sources: [Style](https://feheroes.fandom.com/wiki/Style),
[Range: 2 Style](https://feheroes.fandom.com/wiki/Range:_2_Style) and the skills.

- The player chooses to use the Style of a unit for an action: an attack, an Assist or breaking a structure. Its effects
  last until the end of this action, before Canto.
- A unit with two skills which have a Style can use neither. The Style of an arcane weapon gives way to the one of
  another skill; the status Range: 2 Style gives way to any other, needs Range = 1 and goes away once used.
- A Style with another Range breaks structures from this Range only: at 2 spaces, not the adjacent ones (seen in game).
- Another Range only changes where the unit attacks from. The skills which read its Range (Distant Counter, Pavise,
  Savior...) still read the one of its weapon.
- The foe counterattacks when its Range is the distance, when it does so regardless of the range, or when it is armored,
  with the Range the Style tells if any.
- A foe with Bulwark stops the unit within the number of spaces the Style tells; Obstruct is not changed.
- The Styles which attack in an area keep the unit where it is: no structure, no area-of-effect Special, no movement
  after combat, and its movement left is 0 for Canto.
- "Cannot be used on the first turn": from the turn 2.
- A unit with a Style can only use its Duo or Harmonized Skill after its action.
- The Style of Light Eternal takes one of the two uses of its other action as soon as it is used, before Canto
  ([notes](https://feheroes.fandom.com/wiki/Light_Eternal)): after two of them, Canto does not give another action.
  `reach` gives the number of `uses` left.

## Aether Raids

`aetherRaids` in the setup. The raiders are the team `player`, which plays first; the team `enemy` defends.

- "Enemy phase" and "enemy turn 1", in the skills of a defender, are those of the raiders (敵軍１ターン目): a beast which
  meets its conditions transforms before the raiders play.
- The structures stop the units, and one hit of the other team breaks them, except the Fortress and the Escape Ladder
  (game files). A skill about "defensive structures" does not count the ones which are destroyed.
- A [trap](https://feheroes.fandom.com/wiki/Traps) triggers when a raider ends a movement on it: its own, or the one an
  Assist, a combat or a skill makes it do, once all the movements are over. A defender never triggers it.
  - Its action ends, without attack, Assist or Canto, but the effects "after unit acts" trigger (seen in game). An ally moved by an Assist has the effect
    of the trap, but can still act (seen in game). A trap works once.
  - Bolt Trap: damage to both teams within 3 spaces, 1 HP is left. Heavy Trap: Gravity on both teams within 2 spaces,
    with HP ≤ 40 to 60. Hex Trap: only when the HP of the raider ≤ 40 to 65, but it is
    used up in any case (seen in game).
  - "Disarm Trap" skills destroy the first two without effect, and lower the HP limit of Hex Trap.
- The effects "after combat for unit or allies" which destroy the Safety Fence (O) trigger after any combat, since the
  team is always in it, even when the owner is defeated.
- The turn limit is only shown: the engine does not end the battle.

### What the structures do

Sources: the texts and the values by level of the game files, the pages of the
[structures](https://feheroes.fandom.com/wiki/Category:Aether_Raids_structures) and the
[notice](<https://feheroes.fandom.com/wiki/Feh_Channel_Supplement:_About_the_New_Aether_Raids_Structure_-_Calling_Circle_(Notification)>)
about the Calling Circle. (O) structures act at the start of the turn of the raiders, (D) ones at the start of the turn
of the defenders, together with the skills "at start of turn". Skills which stop damage outside combat, penalties or
healing work on them too.

- Fortress: +4 to Atk/Spd/Def/Res for each level above the Fortress of the other team.
- Bolt Tower: damage on turn 3, 1 HP is left. Panic Manor: Panic on foes with few enough HP. Both on 3 columns, and only
  3 rows away for (D).
- Tactics Room: Gravity on foes with a bow, dagger, magic or staff and few enough HP. (O): its column; (D): as above.
- Healing Tower: (O) 5 columns and 3 rows, from its own row up; (D) 5×5 around it.
- Schools: penalty on the foes of a movement type in 3 columns. Bright and Dark Shrine: penalty on the foe with the
  highest total of Atk + Spd, or Def + Res.
- Catapult: destroys the structures of the other team in its column, when their level is not higher than its own.
- Safety Fence (O): until turn 1 or 2, once the skills "at start of turn" of the defenders are over, their turn ends if
  all the raiders are outside their danger area or in the 7×2 area above the fence. What protects an action does not
  prevent it.
- Duo's Hindrance: until turn 3 to 7, the raiders cannot use Duo or Harmonized Skills while a Duo or Harmonized Hero of
  the defense is alive.
- Duo's Indulgence: until turn 3 to 7, the first Duo or Harmonized Skill used can be used again, on a later turn.
- Calling Circle: a hero comes on it on turn 3, or on a free space nearby without a trap. It has the effect of two
  Dragonflowers for each merge of a Mythic Hero in season which calls it (version 9.0.0 or later; Light or Astra for the
  raiders, Dark or Anima for the defenders). The one of the raiders has another action on this turn. Not in Chaos season.

## Reinforcements

They come at the start of the player phase of their turn, before the skills "at start of turn", which already see them
(seen in game).

Legendary and Mythic Heroes give them nothing ([source](https://feheroes.fandom.com/wiki/Reinforcements)).

## Rival Domains

Sources: the terrains and the help of the game files, [Rival Domains](https://feheroes.fandom.com/wiki/Rival_Domains),
[Camp](https://feheroes.fandom.com/wiki/Camp), [Fortress](https://feheroes.fandom.com/wiki/Fortress),
[Sigils](https://feheroes.fandom.com/wiki/Sigils) and
[Reinforcements](https://feheroes.fandom.com/wiki/Reinforcements).

- A map with fortresses or camps is enough. They are defensive terrain, only the units of their team can enter them, and
  they restore 10 HP to the one inside at the start of its turn.
- One hit removes 1 HP, when no unit is inside. A camp changes sides after two hits and has 2 HP again. A fortress falls
  after three: `domains.winner` tells who won. As for the limit of 10 turns, the engine does not end the battle.
- From a base (fortress or camp) of its team, or next to it, a unit can warp to another one or next to it. No skill
  stops this warp.
- `brigades`: when the turn of a team ends, its next heroes come on its fortress or next to it, on the free spaces, up to
  as many units as at the start. The brigade goes round: a defeated hero comes back with all its HP, in its order.
- These heroes get nothing from Legendary and Mythic Heroes.
- The Divine Veins which exclude the "warp spaces in Rival Domains" are not applied on the bases, nor next to them.
- The score, and Grand Conquests or Relay Defense, are not simulated.

## Tested in the game

`test/in-game/skill-studies/338.test.ts` replays a whole map played in the game (Skill Studies 338): the stats of every
unit at the start of three turns, and the nine forecasts of the player.

`test/in-game/rounding.test.ts` replays five forecasts chosen to settle the rounding of fixed damage and of fixed
reductions: the same attack with one then two effects "X% of unit's Spd".

`test/in-game/passives.test.ts` replays fifteen forecasts, one question each, and one movement range:

- a 25% reduction halved is 13%;
- two "deals 7 damage as combat begins" add up: 14;
- "damage = difference between unit's Spd and foe's Spd" counts the +7 of "treats unit's Spd as if granted Spd+7" of the
  same skill;
- two effects which halve a 25% reduction leave 7%;
- a fatal Noontime heals 30% of the HP the foe had left: 5 from 18 HP, nothing from 1 HP;
- "calculates damage at 60%" is rounded down;
- "calculates damage using the lower of foe's Def or Res" also counts for an area-of-effect Special;
- infantry with Gravity can enter a forest;
- with Vantage and both follow-ups: foe, unit, foe, unit;
- "30% of foe's attack damage prior to reductions" does not add up the two strikes of a Brave weapon;
- "damage = 30% of foe's Atk as combat begins" reads Atk in combat;
- "150% of unit's Def instead of Atk" comes before the weapon triangle;
- two attacks of the foe with one of the unit in between are not "consecutive attacks";
- "…, and also, if unit's Spd > foe's Spd" after "At start of combat, if unit's HP ≥ 25%" reads the stats in combat, with
  the Spd+5 of the same skill;
- a staff halves "foe suffers +X damage" like other fixed damage.

`test/in-game/actions.test.ts` replays forty-five battles about actions and turns:

- infantry cannot enter a forest with 1 space of Canto, unlike with Gravity;
- a skill "after unit acts" also triggers before another action (from Share Spoils+);
- Canto Control given as Canto triggers ends with this action;
- a skill which does "not trigger again for 2 turns after triggering" is back two turns later: the turns 2 and 4;
- "moves 1 space away after combat" also works when the foe is defeated;
- "ally that has been dealt the most damage": two equal allies are both healed;
- "foe with the highest Res": two equal foes both have the penalty;
- a Style which "cannot be used for two turns" is back two turns later: the turns 1 and 3;
- Charge does not go through a foe, even with Pass;
- "within X spaces of both unit and target ally" (Snag 3): around either unit, not around the two at once;
- "nearest foes within 4 spaces of both unit and target ally": the nearest ones to each of the two units;
- "foe with the lowest Res": two equal foes both have the penalty;
- the highest and second highest stats of an ally: when two are equal in second place, three stats are lowered;
- an ally "from a different title than unit" has one title the unit does not have, even when they share another one;
- the Duo Skill of Peony: Álfar Dream Duo only looks at the allies who have already acted, as in the Japanese text;
- "the highest HP" is the current HP, not the max HP;
- "inflicts Penalty effects active on unit on closest foes" (Paranoia) also copies the stat penalties;
- "allies who have already acted" (Blade Session 3): those granted another action do not count;
- a line of spaces "centered on target" (Flared Sparrow) is on the other diagonal when the foe is diagonal;
  "the 5 spaces behind those spaces" (Blazing Lion) are the same line, one space further in diagonal;
- Canto Control does not limit the warps which an ally gives "even if that movement exceeds the Canto distance limit"
  (Salvage), with Range 1;
- "foes on the enemy team" (Regal Sunshade): the defeated ones do not count;
- "number of distinct game titles" (Dragon's Fist): a hero from two games counts for both;
- the "difference between stats" of Foxkit Fang is read at the start of combat;
- "a bonus granted by a skill like Rally or Hone is not active on foe" (Sun Dragonstone): a foe whose bonus is turned into a
  penalty by Panic has none;
- "nearest ally" (Morph Fimbulvetr): two allies as near are both concerned;
- the area of Override when the foe is diagonal is a square on its corner, as drawn by the wiki (the map hid its two
  spaces farthest up);
- Override gives its other action when one of the two foes hit takes 0 damage;
- an Emblem Hero does not have its own effect without engaging: Sigurd: Of the Holy War moves 3 spaces;
- the damage reductions of the other foes hit by an area-of-effect Special count (Close Call 3);
- "allies that have "effective against dragons"" (Divine Breath): a status is enough (the one of Divine Fang);
- two skills which deal the damage reduced (Aurgelmir and Reflex) both count;
- "if unit's attack can trigger unit's Special" is true with an area-of-effect Special (Rally Spectrum), unless the text
  adds "excluding area-of-effect Specials" (Trample Drift, in Skill Studies 338);
- "inflicts Atk/Spd/Res-9 on foes" without an area (The Plan: Part II): only the foe which the unit fights;
- "a bonus granted by a skill like Rally or Hone" (Tropical Treats+): the unit itself has none when Panic turns it into a
  penalty;
- "the closest foes in cardinal directions" (Future-Guided): the nearest among the foes in line, even when another foe is
  nearer;
- "foes on the enemy team with the lowest Spd" (Argent Aura): two equal foes both have the penalties;
- Essence Drain: the bonuses of a target defeated in the combat are stolen too;
- Rally Spectrum still works in the combat right after the area-of-effect Special of the unit triggered;
- "the ally with the second-lowest current HP" (Ymir, Everliving): with two equal allies, it is this HP itself;
- the Atk+2 of a transformed beast is a part of the stats shown on the map;
- an additional bonus "after start-of-turn skills trigger" (Quieting Antler, Delivering Antler) does not see the one of
  another skill which acts at the same moment: 6 + 3 = 9 for both;
- "unit and allies with the 【Coax】 effect active" (Maiden of Light): the unit itself does not need the status;
- "action without entering combat" (Lone Wolf) also counts an action which breaks a structure;
- the forecast does not show the damage which only the first attack deals (Large War Axe): "12×2" for 22, then 12;
- "a structure that a foe can destroy" (Charging Horn): in Aether Raids, the ones of the other team do not count;
- "150% of unit's Def instead of Atk" comes before effectiveness too: both multiply (Tiki: Dragon's Progeny);
- Petrify, "the foe with the lowest HP": two equal foes both have the penalties;
- an effect "as combat begins" which does not stack (New Year Fang) is not added to the one of an ally (Flower of
  Tribute): 16 and 5 deal 16;
- the "difference between stats" of Vital Astra is read in combat, even if its text starts with "At the start of combat";
- two Divine Veins of the same kind and team applied at the same moment do not cancel each other out;
- a hero without a Special also gets the effect of its Emblem Hero: one more space of movement with Sigurd: Of the Holy
  War;
- a defensive Special which "triggers twice" (Hardy Fighter) applies its reduction twice, but the damage it adds to the
  next attack once (Dual Ice Mirrors);
- Staff of Lilies resets the Special after the other changes of the same moment (Ascending Blade);
- Emblem Edelgard neutralizes the other action which the weapon of its unit grants after combat (Quietus Gullveig), and
  the one of a Special "after combat, if unit's Special triggered" (Time Is Light);
- "reduces damage from foe's next attack, and unit's next attack deals damage" (Divine Pulse): the first attack of each
  after the Special;
- "reduces Special damage by 8" (Emblem Marth) lowers what the Special adds: nothing for Noontime, which adds none. It
  comes before the damage reductions of the foe (Bonfire against Close Call 3);
- "if unit's Spd > foe's Spd at start of combat or during combat" (Guardian's Bow): the Spd+4 of an ally (Spur Spd 3)
  counts;
- an area-of-effect Special leaves the ice in its area;
- Foresight Snare leaves nothing of the cancelled attack: no area-of-effect Special, and no Canto;
- "allies closest to the bottom of the map within 3 columns" (New Year's Fan): the lowest ones among those in the columns;
- "boosts Special damage by X" (Emblem Sigurd) also counts for an area-of-effect Special, unless the text excludes them;
- En Garde also stops the damage which the unit takes from its own skills (Fury 3);
- the unit which used Savior is still in the space of its ally for the effects after combat (Savage Blow 3);
- "reduces damage from foe's first attack" only reduces the first strike of "attacks twice" (Counter Roar 3), unless the
  text adds that "it means the first and second strikes". The Japanese texts make the same difference;
- "30% of foe's attack damage prior to reductions" (Counter Roar 3) is about the first strike, even when the second one is
  a Special;
- "if unit's Spd > foe's Spd" of Vital Astra is read in combat, as its difference;
- "the foe with the most Bonus effects" (Thief): when several foes have as many, all of them count. Their stat bonuses are
  stolen too: "excluding stat bonuses" is only about the number of effects;
- the effects "after unit acts" trigger after an attack cancelled by Foresight Snare (Gróa), still without Canto;
- two "calculates damage at X%" (Echo Style of Pious Offering and Veteran's Axe) multiply, and the damage is rounded down
  once;
- Perform does not trigger after an action which another effect already renewed (Quietus Gullveig), but it does after the
  next one: three actions;
- "neutralizes the unit can move 1 extra space effect of this skill" with Stall (Comrade's Axe): the extra movement given
  by Emblem Sigurd ends too, so Stall does not limit the unit to 1 space;
- the other action which a skill gives to an ally after its combat (Glaðsbók) comes before the Canto of this ally, which
  comes after its next action;
- when Share Spoils+ gives the other action, the Gravity of Quietus Gullveig does not come, and its own other action can
  still be used in the next combat of the turn;
- "allies closest to the bottom of the map" (Mystic Gjallarhorn): when several are equally close, all of them get
  Foresight Snare;
- Circlet of Balance saves the unit without using the Special: its cooldown count goes on, even to 0 with the fatal
  strike;
- the forecast shows the HP lost for the strike which a unit survives with 1 HP: "32 → 7" for 40 HP;
- a raider moved onto a trap by an Assist can still act. With Heavy Trap it moves 1 space in this action, not in the one
  of the next turn, unlike an ally nearby which had already acted;
- a Hex Trap is used up by a raider with too many HP for it: the next one is not stopped;
- the effects "after unit acts" trigger after an action ended by a trap (Gróa), after Canto when Canto
  reaches it, and after an Assist which moves the unit onto it (Pivot);
- Devoted Breath keeps one ally at 1 HP per turn: the next one is defeated;
- All for One reduces the damage of one ally per turn when foes initiate combat;
- Isolation ends with the action, before Canto: the unit can then use Distant Swap;
- Heavy Trap: a raider which walks onto it still moves 1 space on its next turn;
- a hero called while a raider stands on the Calling Circle comes on the space above it, rather than on the one to its
  right;
- the other action of a called hero comes before its Canto, and a trap leaves it.

## To confirm in the game

The sources above do not settle these points:

- captain skills: whether "all allies" of Secret Maneuver includes the captain (it does here); whether what disables the
  skills of a unit, such as Feud or False Start, also disables its captain skill (it does here);
- whether "the number of times unit has acted" counts an action ended by a skill of the foe (it does not here);
- whether copied statuses include those given at the same moment (they do not here);
- whether "first combat this turn" against a kind of foe counts apart the combats started by each side (it does here);
- whether "effect only triggers for player's team once per map" also exists for the enemy team (once for it too here);
- whether the effects "once per map" of two units with the same skill are counted together (they are here);
- whether "unit has triggered Cadenza" stays true after the Cadenza combat, for example with another action (it does not
  here);
- where the area "centered on target" of Cadenza is when the target moved, or took the place of an ally with Savior
  (around the space of the combat here);
- Rival Domains: which of the free spaces around the fortress a hero takes (the fortress first here, then from the top
  and from the right), how many enemies can be on the map (as many as at the start here), and whether a unit can warp
  between two bases with Canto (it can here, within the distance of its Canto);
- Safety Fence (O): whether the raiders can be some outside the danger area, the others in the area of the fence (they can
  here);
- whether a Shrine lowers the stats of all the foes with the same highest total (it does here), and whether this total
  has the bonuses and penalties shown on the map (it does here);
- whether a Fortress gives stats when the other team has none (it does not here);
- whether Share Spoils+ is counted for each team (it is here);
- whether the unit kept at 1 HP by Invincible Sister gets HP, Special cooldown and Great Talent only once per phase, as
  the end of the damage (it does here);
- the skills of the other foes hit by an area-of-effect Special: what prevents Specials does not count here;
- whether "only applies to first combat per turn" counts the combats without the Style (it does not here);
- which penalties Crystalline Water stops: only those of the same start of phase here;
- "Moves allies adjacent to unit to opposite side": whether two allies face to face swap (neither moves here);
- whether "action ends immediately" also ends the penalties which last through the next action (it does here);
- whether the 20 HP of Emblem Micaiah still come once its other action of the turn is used (they do here);
- whether the stats of two Entwined Heroes, or Bouquets, add up when they are partners (they do here);
- whether the stats of an Entwined Hero also come with its Summoner Support during combat (they do not here);
- whether "reduces Special damage by 8" (Emblem Marth) also lowers the damage which other skills add to the Special (it
  does not here);
- whether the boosts of two Legendary or Mythic Heroes with the same element add up for a blessed ally (they do here);
- whether the bane still counts in the order of the Dragonflowers once a merge has removed it (it does here, as for the
  merges);
- whether X is rounded down before "X% of" or "X × 5" uses it (it is here);
- whether the skill about foes "equipped with a skill that can trigger the Savior effect" needs it for each foe of the
  area (it does here), or only for the nearest one;
- whether the combats which two units with Loving Nurturer protect count once for both (they do here: the limit is the
  one of the skill), and whether its unit needs a Savior skill to protect itself (it does not here);
- whether Canto Control stops the other Cantos which warp for a unit with Range 1, such as the ones back to the start or
  near an ally (it does here);
- whether the vein already there stays when two others applied at the same moment cancel out (it does here);
- when a vein applied after combat during the enemy phase ends (at the start of the player phase here);
- what reinforcements do when their space is taken (they wait for the next turn here);
- whether after-combat effects which help the protected ally are skipped too (they are here, like the harmful ones);
- whether a unit from two games has an ally "from a different title" in a hero who only has one of these two (no here);
- which skills "active on the protected ally" count for the unit which used Savior (only its own and the areas it is in
  count here, read from the space of the ally);
- movements after combat when the units are neither in a row nor in a column ("1 space away" does nothing here);
- whether a change of stats after "…, and also, if unit's Spd > foe's Spd" reads the stats from before the combat (so
  here) or those in combat, as the other effects do;
- whether "any foe within 2 spaces of target" (Total War Tome) counts the target itself (it does not here);
- whether "the first time Special triggers during the current combat" (Time Is Light) counts an area-of-effect Special
  before the combat (it does not here);
- Moonlight Drop: its follow-up only comes when unit initiates combat in the Japanese text, always in the English one (as
  here);
- "the number of Mythic Hero allies on team" (Wings of Light): the defeated ones do not count here;
- "a structure that a foe can destroy" (Charging Horn), outside Aether Raids: any breakable space of the map here; the
  ice of a Divine Vein never counts;
- Life Unending: only its own healing ignores Deep Wounds (so here), not the one other skills give after the same combat;
- Savage Breath (refined): "if unit's Atk > foe's Res" is read in combat here, as the one of Vital Astra;
- "number of flying units on team" (Whitedown Spear): the unit counts, the defeated ones do not here;
- "when under player's control" (Meisterbogen): the units of the player's team here, those of the enemy team are not;
- "if unit's Spd > foe's Spd at start of combat or during combat" (Guardian's Bow): when both units have
  it, read for the unit which initiates combat first here;
- "allies that have "effective against dragons"" (Divine Breath): a skill counts whatever its conditions here;
- Lyfjaberg: the 4 damage after combat needs HP ≥ 50% at start of combat, as in the Japanese text;
- "for each magic ally on your team (including unit)" (Missiletainn): the defeated ones do not count here;
- Schism which ends with the action of the unit: Triangle Attack, Dual Strike and Pathfinder stay here, they only go when
  a skill neutralizes Schism;
- Foresight Snare: a skill which protects the action of the unit does not prevent it here;
- an Assist used with Canto: Isolation received during the action, or on the ally, does not prevent it here, and
  Sing/Dance also works on an ally with such a skill;
- two skills which each enable an Assist with Canto: none of them works here;
- "if ally has entered combat during the current turn" (Shadow Slide): the combats of both
  phases of the turn count here;
- "cannot be inflicted with any Penalty" (Dew Dragonstone): the penalties of the stats are refused too,
  as in the Japanese text; a skill which turns its bonuses into penalties still removes the bonuses here;
- "a beast ally that can equip Sing or Dance": a hero who learns one here, even without it equipped;
- "nearest ally's stat values" (Þjálfi): the stats shown on the map, bonuses and penalties included, here;
- "foes who have yet to finish their actions" (Mirage Axe): the foe which attacks is one of them here;
- "the number of allies in the area is treated as 3" (Charging Horn): at least 3, as in the Japanese text;
- Imbue: its 10 more HP come after the ones of the Assist, so the skills which read the HP restored do not count them
  here;
- "foe can make a follow-up attack before unit can counterattack" (Gift of Magic): only with a foe of Range 2 which
  initiates combat, as in the Japanese text;
- the "defensive structures" of the AR-O and AR-D skills: the Fortress counts here (it is one of them in the game files),
  the traps, resources and ornaments do not;
- Upheaval+, "nearest offensive structure": when several are equally near, all of them are destroyed here;
- the effects "after unit acts" when the trap is reached by the movement after a combat of the unit: they trigger here,
  as after an Assist;
- a raider moved onto a trap by the combat of an ally, or by a Duo or Harmonized Skill: it can still act here, as with an
  Assist, unless it used this skill itself.
