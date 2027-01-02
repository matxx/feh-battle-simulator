# feh-battle-simulator

Battle engine for Fire Emblem Heroes. It takes two teams on a map, plays one action at a time and returns the new
state, with everything that happened. Pure functions over plain JSON, no dependency: it runs in a browser, on a
server or in a terminal.

- Heroes, stats and kits come from [feh-data](https://github.com/matxx/feh-data).
- Skill effects come from the `skill-effects.json` of feh-data-builder. In a browser, load `skill-effects.min.json` (390 KB
  once compressed) and give it to `expandSkillEffects`.
- The rules of the game are written down, with their sources, in [docs/rules.md](docs/rules.md).

An effect the engine does not know is never guessed: it is listed in the `ignored` field of the forecast. When
that list has an item of kind `combat`, the result may differ from the game.

## Usage

```ts
import { createDatabase, createEngine } from 'feh-battle-simulator'

const db = createDatabase({
  units,
  unitsStats,
  skills,
  skillsUnits,
  skillEffects,
})
const engine = createEngine(db)

let { state, events } = engine.createBattle({
  player: [
    {
      id: 'ike',
      heroId: 'PID_アイク',
      skills: db.kit('PID_アイク', 'base'),
      position: { x: 0, y: 2 },
    },
  ],
  enemy: [
    {
      id: 'camilla',
      heroId: 'PID_カミラ',
      skills: db.kit('PID_カミラ', 'base'),
      position: { x: 0, y: 0 },
    },
  ],
})

engine.reach(state, 'ike') // where it can go, whom it can attack and from where

const action = {
  type: 'attack',
  unit: 'ike',
  to: { x: 0, y: 1 },
  target: 'camilla',
}
const forecast = engine.preview(state, action) // the panel the game shows before a fight
;({ state, events } = engine.apply(state, action))
;({ state, events } = engine.apply(state, { type: 'end_phase' }))
```

`createBattle` also takes `reinforcements`: enemies with the `turn` at the start of which they come. On a map with a
fortress, `brigades: { player: { units }, enemy: { units } }` holds the other heroes of Rival Domains: they come when
others are defeated.

- `db.kit(heroId, kit)`: `weapon` (the PRF weapon), `prfs` (every PRF skill) or `base` (the skills the hero comes
  with). A PRF weapon has its effect refine in `weapon` and `prfs`, not in `base`. Slots without a skill are absent.
- `apply` and `preview` never change the state they receive. A forbidden action throws `IllegalActionError`.
- The map is `{ width, height, terrain }`, `terrain[y][x]` being `plain`, `forest`, `trench`, `mountain`, `water`,
  `wall`, `breakable`, `breakable_2`, `defensive`, `defensive_forest`, `defensive_trench`, and for Rival Domains
  `player_fortress`, `enemy_fortress`, `player_camp` or `enemy_camp`. Without `map`: 6×8 plains.
  `gameMap(field)` reads a map of the game (`SRPGMap` of feh-assets-json).
- `reach` also works for units which are not in their phase, to show what foes threaten.
- `{ type: 'assist', unit, target, to }` uses the Assist of a unit on an ally, from `to`. `reach` lists the allies it can
  help and from where. A unit which gets another action has `acted: false` again.
- When a unit has Canto, `state.canto` holds the spaces it can go to: the next action is its `move` (to its own space
  to stay), or `end_phase`. With `state.canto.assist`, it can also be an `assist` on one of the allies of `reach`.
- When a unit has Cadenza, `state.cadenza` holds the `targets` it can attack again: the next action is an `attack` on one
  of them, its `move` to its own space to give it up, or `end_phase`. `preview` and `reach` work as for other attacks.
- `forecast.splash` lists the other foes an area-of-effect Special hits.
- Units are 5★, level 40 by default. `build` in the setup holds their `rarity`, `level`, `merges`, `dragonflowers`,
  `boon`, `bane` and `ascended` boon, the rank of their Summoner `support`, `resplendent`, `vignettes`,
  `essence`, `blessing`, `bouquet` (an Entwined Hero), `engage` and `chosenBy` (an Emblem and a Chosen Hero, with their `merges`); without it they are neutral.
  `stats` overrides the final stats. `engine.stats(heroId, skills, build)` gives them.
- `seasons` in the setup lists the elements whose blessings are active: Legendary and Mythic Heroes then raise the stats of
  their team (`engine.allyBoosts`).
- `arena: true` in the setup turns on what the Chosen Heroes only grant in Arena, for the heroes of the team `player`.
- `aetherRaids` in the setup lists the structures and the traps of a raid: `{ structures: [{ name: 'Safety Fence (O)',
side: 'offense', at }], traps: [{ kind: 'Hex', at }] }`. The team `player` raids, the team `enemy` defends. Without it,
  the effects about Aether Raids do nothing. The structures act on their own at the start of the turns; their `level` is
  the highest one by default. `reinforcements: { offense, defense }` holds the heroes the Calling Circles call.
  `RAID_STRUCTURES` and `TRAP_LEVELS` list what can be placed, with the highest levels.
- `supports` in the setup lists the Ally Support of each team: `{ units: ['player-1', 'player-2'], rank: 'S' }`.
- `captains` in the setup gives a captain skill of Summoner Duels to one unit of each team:
  `{ player: { unit: 'player-1', skill: 'CAPTAIN_叱咤激励' } }`. The rest of this mode (Capture Area, score, alternate
  actions) is not simulated.
- `{ type: 'duo', unit }` uses the Duo or Harmonized Skill of a unit; `engine.reach` tells whether it can.
- `style: true` on an `attack`, `assist` or `break` action uses the Style of the unit. `reach(state, unit).style` is null
  without one; else it has its `name`, whether it is `ready`, and the `moves`, `attacks`, `assists` and `breaks` it allows.
- `readGameMap(maps[id])` reads a map of the game, from the `maps.json` of feh-data: its terrain, the spaces of the
  player's team, and the units it places, ready for the setup of a battle. Give `enemies.json` to `createDatabase` too
  (`enemies`): these maps have generic enemies and skills no hero has. `leftOut` counts the units the engine cannot place:
  those which come when other units are defeated, or several times.
- In Node, `loadDatabase()` of `feh-battle-simulator/node` reads the files.

## Command line

```sh
npm install && npm run build
node dist/cli.js units camilla
node dist/cli.js kit "Ike Young Mercenary" --kit prfs
node dist/cli.js preview "Ike Young Mercenary" "Camilla Bewitching" --cooldown 0
node dist/cli.js kit "Ike Young Mercenary" --build merges=10,dragonflowers=5,boon=atk,bane=res
node dist/cli.js apply request.json
```

`apply` reads `{ "setup" }` or `{ "state", "action" }` and prints the new state and its events.

The data is read from `FEH_DATA` (the `data` folder of feh-data) and `FEH_SKILL_EFFECTS` (`skill-effects.min.json`) if
set, else from `feh-data` and `feh-data-builder` checked out next to this repo.

## Versions

The effects of the skills, feh-data and this engine are published separately, in any order:

- **Effects newer than the engine:** `src/vocabulary.ts` lists every type, field and value the engine knows. A sentence
  with anything else is not executed and goes to `ignored`, with the part which is not known.
- **Skill without published effects:** it goes to `ignored` too. A skill which has no effect is in the file, with an empty
  `body`.
- **Engine newer than the effects:** it still reads what it knew before, except the notes feh-data-builder has typed
  since: an effect with a note the engine does not know is not executed, and goes to `ignored`.

After a change of feh-data-builder, handle what is new, run `npm run vocabulary` and read the diff: each new line is
something the engine executes from then on. Never add a line the engine does not handle.

## Development

Node 22. `npm test`, `npm run typecheck`, `npm run prettier`. `test/wiki.test.ts` replays the worked examples of the
wiki; `test/in-game/` replays maps and forecasts seen in the game and compares every number; `test/real-data.test.ts`
runs every hero. The last two are skipped when the data is not there.

| File                              | Content                            |
| --------------------------------- | ---------------------------------- |
| `src/types.ts`                    | States, actions, events, forecast  |
| `src/data.ts`                     | Database, kits, search             |
| `src/growth.ts`                   | Rarity, level, merges, traits...   |
| `src/boosts.ts`                   | Attire, items, supports, blessings |
| `src/compile.ts`, `src/values.ts` | Parsed descriptions → rules        |
| `src/describe.ts`                 | Ignored effects → text             |
| `src/supported.ts`                | What the engine knows how to read  |
| `src/world.ts`                    | Areas, targets, conditions         |
| `src/terrain.ts`                  | Kinds of spaces, maps of the game  |
| `src/domains.ts`                  | Rival Domains                      |
| `src/raid.ts`                     | Structures and traps of the raids  |
| `src/structures.ts`               | What these structures do           |
| `src/movement.ts`                 | Movement range, warps, Canto       |
| `src/combat.ts`                   | One combat                         |
| `src/engine.ts`                   | Turns and actions                  |

## Not done yet

- Statuses whose definition is not fully read: they are recorded, and listed in `ignored` when their unit fights.
