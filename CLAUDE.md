# CLAUDE.md

## Skill effects

- Skill effects come from feh-skill-effects. Never write a workaround here for something it gets wrong, leaves as text
  or does not type: no parsing of descriptions or `text` nodes, no correction of its output, no guess from context.
- Fix the problem in feh-skill-effects directly: the two repositories are worked on together. Its `grammar` skill
  describes the work loop, and its passive stats check must stay at 100%.
- Until it is fixed, the part concerned goes to `ignored`: never execute an effect that is not fully understood.
- The projects are published in any order. `src/vocabulary.ts` is what the engine knows: anything else goes to `ignored`.
  Run `npm run vocabulary` only once the engine handles what is new, and read its diff.
- Amounts are read from their `formula`, never from `expr`, which is only there for display.

## Rules of the game

- Write every rule and its source in `docs/rules.md`. The FEH wiki is a source; only read it, never edit it.
- Never execute from memory a rule that no source confirms: list it under "To confirm in the game".
