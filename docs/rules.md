# Rules of the engine

Main sources, on the wiki: [Damage calculation](https://feheroes.fandom.com/wiki/Damage_calculation),
[Skill interaction](https://feheroes.fandom.com/wiki/Skill_interaction),
[Combat](https://feheroes.fandom.com/wiki/Combat), [Follow-up](https://feheroes.fandom.com/wiki/Follow-up),
[Cooldown](https://feheroes.fandom.com/wiki/Cooldown).

## Damage of a strike

1. Atk in combat; +50% if effective; ±20% for the weapon triangle. Each step drops the fraction it adds or removes.
   Triangle Adept and gem weapons add their percentage to the 20%, without stacking
   ([source](https://feheroes.fandom.com/wiki/Weapon_triangle)).
2. Minus Def or Res in combat. The result may be negative at this point.
3. Special: + its damage. "Boosts damage dealt by X%" uses the result of step 2, at least 0. "Treats Def/Res as if
   reduced by X%" adds X% of that stat.
4. At least 0, then + fixed damage. The fractions of all effects add up before rounding down.
5. Staff: half, rounded down, unless a skill "calculates damage from staff like other weapons".
6. Percent reductions: all multiplied together, then rounded up once. "Reduces the percentage of foe's reductions by
   X%" changes each percentage, except those of a Special skill.
7. − fixed reductions, added up then rounded down. At least 0.

The forecast number (`damage`) stops at step 5, without Special and without the effects which depend on the Special
being ready.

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
- Deep Wounds: no healing, unless a skill reduces its effect; then that percentage is healed.

## Start of turn

"After start-of-turn skills trigger" is a second moment: it sees what the first one gave, and removes it when it
neutralizes penalties. "First combat this turn" counts the combats of the unit since the start of the player phase, by who
initiated them.

## Great Talent

[Great Talent](https://feheroes.fandom.com/wiki/Great_Talent) raises the stats of the unit until the end of the battle.
It is not a bonus. Each stat stops at the limit of the skill, and at 99. With several skills, the highest limit counts.

## Before the strikes

1. Area-of-effect Special: stats shown on the map, no weapon triangle, never defeats.
2. Neutralizations of bonuses and penalties. A neutralized bonus does not count for skills which read bonuses.
   Panic turns bonuses into penalties; neutralizing bonuses does not remove reversed ones.
3. In-combat stat changes all add up. Their conditions and amounts read the stats from before the combat.
4. Every other effect reads the in-combat stats. "HP ≥ X%" reads the HP at the start of combat.
5. Follow-up: guarantees and preventions cancel out one by one; if none is left, Spd ≥ foe's Spd + 5.
   Effects on the necessary Spd difference add up with this 5.
6. "As combat begins" damage.

## Strikes

- Order: attack, counterattack, follow-up, counter follow-up. Vantage puts the counterattack first; Desperation puts
  the follow-up right after the first attack; "disables skills that change attack priority" cancels both.
- "Attacks twice" doubles each attack. "First attack" then covers both strikes.
- Each strike charges the Special of both units by 1, + the highest bonus, − the highest penalty, at least 0. The
  strike that triggers a Special resets it instead.
- [Potent Follow](https://feheroes.fandom.com/wiki/Potent_Follow): one more strike right after the follow-up, or in its
  place, for X% of the damage, rounded down. Only the highest X counts. It is not doubled by "attacks twice", and
  skills which prevent or neutralize follow-ups do not change it.
- "Reduces damage from foe's next attack", once per combat: the first strike received when its condition is met. "Special
  is ready or triggered" is read at that moment, not at the start of combat.
- "Unit's next attack deals damage = total damage reduced" ([source](https://feheroes.fandom.com/wiki/Reflex)): all
  reductions count, percentages and fixed amounts. It adds up over the attacks received and is used by the next strike.
  When the unit survives with 1 HP, all the damage but 1 counts as reduced.
- "Reduces damage to a maximum of X" comes after every other reduction.
- "Calculates damage from foe's attacks at X%" and Potent Follow apply one after the other to the final damage.
- A skill that survives a fatal strike is used before the Special Miracle.

## After combat

Penalties and negative statuses of the attacker end, then "after combat" effects apply. All conditions are checked
before any effect. Healing and damage add up and never defeat.

Bonuses last until the next phase of their team, penalties until the unit has acted.

## To confirm in the game

The sources above do not settle these points:

- whether two skills which deal the damage reduced both count (only the highest does here);
- "number of distinct game titles": a hero from two games counts for both here;
- whether X is rounded down before "X% of" or "X × 5" uses it (it is here);
- the order of the last two attacks when Vantage triggers and both units follow up;
- the exact percentage when a reduction is reduced to a fraction (kept exact here: 45% halved is 22.5%);
- whether healing from "X% of damage dealt" is limited by the HP the foe had left (not limited here);
- whether "if unit's attack can trigger unit's Special" is false with an area-of-effect Special (false here);
- whether "foe suffers +X damage" is halved by a staff like other fixed damage (halved here);
- the rounding of "calculates damage at X%" (rounded down after each percentage here);
- which "lower of foe's Def or Res" skills also apply to area-of-effect Specials (all of them here).
