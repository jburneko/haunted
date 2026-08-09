# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

A Foundry VTT **game system** for *Haunted* ("a game about murder and what comes after"). It targets Foundry v13+ (verified 14.360) and uses the modern `foundry.*` namespaced API — ApplicationV2 sheets, `TypeDataModel` schemas, `foundry.canvas.placeables.Token`.

## Build / run

There is no build step, package manager, test runner, or linter. `module/haunted.mjs` is loaded directly as an ES module by Foundry (`esmodules` in [system.json](system.json)); all source is plain `.mjs` served as-is.

The repo checkout **is** the deployed system — it lives at `FoundryVTT/Data/systems/haunted`. To see changes: reload the Foundry client (F5). Changes to [system.json](system.json), [lang/en.json](lang/en.json), or the compendium require a full Foundry server restart.

Verification is manual, in a running Foundry world. `CONFIG.debug.hooks = true` is set in the `init` hook, so hook traffic appears in the browser console.

Note: `packs/scenes/*` (the LevelDB compendium contents) is gitignored while `packs/scenes.db` is tracked.

## Foundry API source (ground truth)

The full, unminified Foundry client API — with JSDoc — is on this machine at:

```
C:\Program Files\Foundry Virtual Tabletop\resources\app\public\scripts\foundry.mjs
```

**Consult it instead of recalling the API from memory.** Foundry's v13/v14 namespaced API changed substantially from older versions, and half-remembered v10-era signatures are the main source of bugs here.

It is ~7.7 MB — never `Read` it whole. Grep it:

- Classes: `class ApplicationV2`, `class ActorSheetV2`, `class TypeDataModel`.
- Document and placeable classes are emitted as `let Combat$1 = class Combat extends ...` / `let Token$1 = class Token extends ...`, so grep the bare name (`class Combat\b`) rather than anchoring to line start.
- Once you have the line number, `Read` with an `offset` — the JSDoc block sits immediately above each definition and documents parameters, return types, and hook names.

`vendor.mjs` alongside it holds the bundled third-party libraries (PIXI, etc.). This path is outside the repo and is version-specific to the installed Foundry build.

## Domain model

Five actor types, all registered in the `init` hook of [module/haunted.mjs](module/haunted.mjs):

| Type | Data model | Notes |
|---|---|---|
| `murderer` | `MurdererDataModel` | influence/effort + ambition. **Exactly one per world.** |
| `ghost` | `GhostDataModel` | presence `{value,max}` + unfinishedBusiness. **Exactly one per world.** |
| `support-murderer` | `SupportDataModel` | influence/effort + disposition |
| `support-victim` | `VictimSupportDataModel` | + problem |
| `support-both` | `VictimSupportDataModel` | + problem |

`HauntedActor.CHARACTER_TYPE` is the single source for these string ids — always go through it rather than writing the literals. `CHARACTER_TYPE.SUPPORT` is an *array* of the three support ids (so `isSupport`, which uses `in`, is wrong; membership tests elsewhere correctly use `.includes()`).

`HauntedActor.create()` seeds starting stats per type (murderer 2/4; support rolls 2d6 to split 5 points between influence and effort; ghost presence 7/7), sets the type icon, default ownership, and prototype-token layout. `preCreateActor` in [module/documents/haunted-actor.mjs](module/documents/haunted-actor.mjs) enforces the one-murderer/one-ghost rules and refuses creation when no source of truth exists.

## Architectural spine

### 1. Source of truth (multiplayer authority)

`UserUtils.isSourceOfTruth()` = active GM **with `FILES_UPLOAD` permission**. This user is the only one that mutates shared state (help-dice spending, presence changes, conflict rolls, token creation/deletion).

Note the distinction: *mutating documents* is gated on the source of truth; *rendering* is not, and should never be. Anything derivable from replicated data should be computed locally on each client rather than pushed over a socket.

The pattern throughout is: a public instance method checks authority, then either calls a `static _` implementation directly or fires a socket event:

```js
async addRoll(actor, dice) {
  if (UserUtils.isSourceOfTruth()) HauntedConflict._addRoll(actor.id, dice);
  else SocketEvents.addConflictRoll(actor.id, dice);
}
```

[module/networking/socket-events.mjs](module/networking/socket-events.mjs) emits on `system.haunted`; [module/networking/socket-handler.mjs](module/networking/socket-handler.mjs) switches on `event_id` and re-checks authority before acting. Adding a cross-client action means touching both files plus the `_`-prefixed static.

### 2. Tokens are index cards drawn at runtime

Tokens use one shared, blank card image (`assets/tokens/index-card.svg`) as their texture. The character's name and stats are drawn *over* it as `PreciseText` children of the Token — the same way core Foundry draws nameplates, tooltips, and resource bars.

The mechanism ([module/placeables/HauntedToken.mjs](module/placeables/HauntedToken.mjs)):

- `HauntedToken.RENDER_FLAGS` adds a `refreshCard` flag and appends it to `refreshSize`'s propagation list, so it is reached through core's `refresh` → `refreshTransform` → `refreshSize` chain after every draw.
- `_applyRenderFlags` dispatches to `_refreshCard()`, which rebuilds the text from `_getCardLines()`.
- The `updateActor` hook runs `HauntedToken.refreshCard(actor)` on **every** client — each derives the card from its own replicated actor data. No file, no socket, no GM privileges.

Consequences: a new field that should appear on the token goes in `HauntedToken.CARD_PROPERTIES`. Card metrics (`CARD_MARGIN`, `CARD_FONT_SIZE`, `CARD_LEADING`) are expressed against `CARD_WIDTH` (the authored 500px) and scaled to the token's real pixel size, so they stay correct if `INDEX_CARD_SIZES` changes. Word wrap is PIXI's (`wordWrap` + `wordWrapWidth`) — do not hand-roll text measurement.

**Fonts:** canvas text needs the family registered in `CONFIG.fontDefinitions` — a CSS `@font-face` alone does not reach PIXI reliably. [module/haunted.mjs](module/haunted.mjs) registers `Permanent Marker` against the self-hosted `assets/fonts/PermanentMarker-Regular.ttf`. `FontConfig.loadFont` adds it to `document.fonts`, so the same registration serves the sheets' CSS too; there is deliberately no Google Fonts `@import` any more, so the system works offline. Register any future canvas-drawn font the same way.

### 3. Single scene ("The Social Diagram")

The system plays on one scene, built in code from `SocialDiagram.SCENE_DATA` ([module/documents/haunted-diagram.mjs](module/documents/haunted-diagram.mjs)) rather than shipped as a compendium. On `ready`, `SceneLoader.loadScene()` creates it if the world has none and activates it — active GM only, since `Scene#activate` throws for other users.

Code that needs "the scene" reads `SocialDiagram.instance`, which is a **live lookup** by the `haunted.socialDiagram` flag, not a cached singleton. That matters: clients that were already loaded when the GM created the scene still resolve it. Deleting the scene is recoverable — the next `ready` rebuilds it.

**The background moved in v14.** It now lives on an embedded `Level` document, not the Scene, so `SCENE_DATA` is a getter that branches on `"levels" in Scene.schema.fields` and writes to whichever location the running core has. The level must use `Scene.metadata.defaultLevelId` as its `_id`, because `TokenDocument#level` defaults to that id.

Do not trust the shim in `Scene#_preCreate` that appears to convert the old `background` / `backgroundColor` keys: creation data is passed through `cleanData` first ([foundry.mjs:80787](file:///C:/Program%20Files/Foundry%20Virtual%20Tabletop/resources/app/public/scripts/foundry.mjs)), which drops fields the current schema lacks, so the legacy keys never survive to be converted. That shim only serves documents arriving from the database. This is a general trap for any Scene field that has moved between versions — verify against `Scene.schema.fields`, not against what `_preCreate` looks like it accepts.

### 4. Conflicts are Foundry Combats

`HauntedConflict extends Combat` ([module/documents/haunted-conflict.mjs](module/documents/haunted-conflict.mjs)). Flow:

1. `createCombat` hook auto-adds the murderer's combatant and opens `ConflictSelectionDialog` to pick opponents.
2. "Initiative" is repurposed as "roll": `rollInitiative` opens `InfluenceRollDialog` (or rolls presence directly for the ghost).
3. Rolls are `Nd10` where N = attribute + effort spent + help dice; results are stored under the combat flag `haunted.conflictData` keyed by actorId.
4. When `allIn`, `determineOutcome()` cancels ties by zeroing tied high dice and re-sorting until one set is highest, `countVictories()` counts dice beating the second-place high die, `applyVictories()` moves presence (if the ghost rolled) or effort, and awards the ghost +1 presence if it did not help or roll. The chat card is posted and the combat deletes itself.

The combat tracker UI is heavily post-processed by DOM surgery in [module/ui/conflict-ui.mjs](module/ui/conflict-ui.mjs) on `renderCombatTracker` — stripping core controls, injecting resource text and rendered dice. This is brittle against Foundry markup changes; expect to adjust selectors on version bumps.

### 5. Dice are rendered as a font, not images

`DiceFormater` ([module/utlis/dice-formater.mjs](module/utlis/dice-formater.mjs)) maps a die value 0-10 to a character in the `DPoly-Ten-Sider` font: lowercase = white die, uppercase = black (highlighted) die. A value of `0` means "canceled". Any element showing dice needs the `rolled-dice` / `die-label` CSS class from [styles/fonts.css](styles/fonts.css). The `attribute_dice`, `format_dice`, and `format_conflict_dice` Handlebars helpers exist for this.

## Conventions

- **`module/utlis/`** — the directory name is misspelled and load-bearing in every import path. Do not "fix" it.
- **Sheets**: `CharacterSheet` ([module/sheets/character-sheet.mjs](module/sheets/character-sheet.mjs)) is the ApplicationV2 base with `tabs`/`back` PARTS and a front/back tab pair; subclasses add a `front` PART pointing at their own `.hbs` and declare their own `DEFAULT_OPTIONS.actions`. Note subclass `DEFAULT_OPTIONS` are *not* spread from super — ApplicationV2 merges them itself — while `PARTS` **is** spread (`...super.PARTS`).
- **Actions over listeners**: interactivity is `data-action="foo"` in the template wired to a `static async #foo(event, target)` in `DEFAULT_OPTIONS.actions`. Inside these, `this` is the application.
- **New shared partials** must be added to the `templatePaths` list in `preloadTemplates()` ([module/utlis/handlebars.js](module/utlis/handlebars.js)); dialog and sheet PART templates load automatically.
- **All user-facing strings** go through [lang/en.json](lang/en.json) under the `HAUNTED.` namespace and `game.i18n.localize` / the `{{localize}}` helper. Enum-to-string lookups live as `*_STRS` arrays/maps on `HauntedActor` with `getStringID`/`getLocalString` accessors.
- **New actor types** require edits in four places: `HauntedActor.CHARACTER_TYPE`, `CONFIG.Actor.dataModels`, `CONFIG.Actor.trackableAttributes`, and `documentTypes` in [system.json](system.json).
- Styling is scoped under a `.haunted` class applied via `DEFAULT_OPTIONS.classes`.
