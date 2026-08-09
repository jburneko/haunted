import { UserUtils } from "../utlis/user-utils.mjs";
import { SocketEvents } from "../networking/socket-events.mjs";
import { DiceFormater } from "../utlis/dice-formater.mjs";
import { HauntedActor } from "./haunted-actor.mjs";
import { DebugUtils } from "../utlis/debug-utils.mjs";
import { SocialDiagram } from "./haunted-diagram.mjs";
import { ConflictSelectionDialog } from "../applications/conflict-selection-dialog.mjs";

export class HauntedConflict extends Combat {
  static get conflict() {
    return game.combat;
  }

  static async _addRoll(actorId, dice) {
    const conflict = HauntedConflict.conflict;

    await conflict.setFlag("haunted", "conflictData", { [actorId]: dice });

    const character = conflict.combatants.find(
      (entry) => entry.actorId === actorId,
    );
    if (character) await character.update({ hidden: false });

    await conflict.processRolls();
  }

  get ghostHelped() {
    const flag = this.getFlag("haunted", "ghostHelped");
    if (flag === undefined) return false;
    return flag;
  }

  set ghostHelped(flag) {
    this.setFlag("haunted", "ghostHelped", flag);
  }

  /** The awaitable form of the `ghostHelped` setter, for callers that must not race it. */
  async setGhostHelped(flag) {
    await this.setFlag("haunted", "ghostHelped", flag);
  }

  get conflictData() {
    return this.getFlag("haunted", "conflictData");
  }

  get sortableData() {
    const result = [];
    const data = this.conflictData;

    for (const key in data) {
      const entry = { actorId: key, victories: 0, dice: [...data[key]] };
      result.push(entry);
    }

    return result;
  }

  get allIn() {
    const entries = this.combatants;
    const data = this.conflictData;
    for (const entry of entries) if (!(entry.actorId in data)) return false;
    return true;
  }

  async showSelectionDialog() {
    const dialog = new ConflictSelectionDialog();
    dialog.init(this);
    dialog.render(true);
  }

  async rollInitiative(ids, options) {
    const combatantId = ids[0];
    const combatant = this.combatants.get(combatantId);
    const actorId = combatant.actorId;
     if (this.started) {
      const actor = game.actors.get(actorId);
      if (actor.isGhost) {
        actor.rollAttribute(HauntedActor.ATTRIBUTE.PRESENCE);
      } else actor.showInfluenceRollDialog();
    }
  }

  async addActorsToConflict(actorList) {
    const scene = this.scene;
    const combatants = [];

    for (const id of actorList) {
      const token = scene.tokens.find((token) => token.actorId === id);
      if (!token) continue;
      combatants.push({
        sceneId: scene.id,
        actorId: token.actorId,
        tokenId: token.id,
      });
    }

    // A single create: one round-trip, and one combat tracker re-render.
    if (combatants.length)
      await this.createEmbeddedDocuments("Combatant", combatants);
  }

  async addRoll(actor, dice) {
    if (UserUtils.isSourceOfTruth()) HauntedConflict._addRoll(actor.id, dice);
    else SocketEvents.addConflictRoll(actor.id, dice);
  }

  countVictories(outcome) {
    const secondHighest = outcome[1].dice[0];

    if (outcome[0].dice[0] === 0) return 0; // Super Edge Case of All Dice Canceling Each Other

    if (secondHighest === 0) return 1; // Edge case of the loser having all dice canceled.

    return outcome[0].dice.reduce((accumulator, die) => {
      if (die > secondHighest) return accumulator + 1;
      return accumulator;
    }, 0);
  }

  determineOutcome() {
    let data = this.sortableData;
    let tieFound;

    do {
      tieFound = false;
      data = DiceFormater.sortDiceList(data);
      const highDie = data[0].dice[0];
      if (highDie !== 0) {
        const tiedSets = data.filter((entry) => entry.dice[0] === highDie);
        if (tiedSets.length > 1) {
          tieFound = true;
          for (const set of tiedSets) set.dice[0] = 0;
          for (const entry of data)
            entry.dice = DiceFormater.sortDiceArray(entry.dice);
        }
      }
    } while (tieFound);

    const victories = this.countVictories(data);
    data[0].victories = victories;

    return data;
  }

  getOutcomeState(outcome) {
    const outcomeState = {
      didMurdererWin: false,
      didGhostWin: false,
      didGhostRoll: false,
      ghostActor: null,
    };

    const winner = game.actors.get(outcome[0].actorId);

    if (winner.type === HauntedActor.CHARACTER_TYPE.MURDERER)
      outcomeState.didMurdererWin = true;
    if (winner.type === HauntedActor.CHARACTER_TYPE.GHOST)
      outcomeState.didGhostWin = true;

    for (const entry of outcome) {
      const character = game.actors.get(entry.actorId);
      if (character.type === HauntedActor.CHARACTER_TYPE.GHOST) {
        outcomeState.didGhostRoll = true;
        outcomeState.ghostActor = character;
        break;
      }
    }

    return outcomeState;
  }

  async applyVictories(outcome) {
    const victories = outcome[0].victories;
    const outcomeState = this.getOutcomeState(outcome);
    if (outcomeState.didGhostRoll) {
      if (outcomeState.didMurdererWin)
        await outcomeState.ghostActor.adjustPresence(-victories, false);
      if (outcomeState.didGhostWin)
        await outcomeState.ghostActor.adjustPresence(victories, false);
    } else {
      const winner = game.actors.get(outcome[0].actorId);
      await winner.increaseEffort(victories);
    }

    if (!this.ghostHelped && !outcomeState.didGhostRoll) {
      const ghost = HauntedActor.getCharacterType(
        HauntedActor.CHARACTER_TYPE.GHOST,
      )[0];
      if (ghost) await ghost.adjustPresence(1, false);
    }
  }

  async processRolls() {
    if (!this.allIn) return;

    const outcome = this.determineOutcome();
    // Ordered: the presence and effort writes must complete before the combat
    // deletes itself, or they race the deletion and can be lost.
    await this.applyVictories(outcome);
    await this.reportConflictOutcome(outcome);
    await this.forceConflictEnd();
  }

  addPrintInfo(outcome) {
    for (const entry of outcome) {
      const actor = game.actors.get(entry.actorId);
      entry.name = actor.name;
      if (actor.type === HauntedActor.CHARACTER_TYPE.GHOST)
        entry.attribute = game.i18n.localize("HAUNTED.Character.Presence");
      else entry.attribute = game.i18n.localize("HAUNTED.Character.Influence");
    }
  }

  async reportConflictOutcome(outcome) {
    this.addPrintInfo(outcome);

    const chatData = {
      outcome: outcome,
    };

    const html = await foundry.applications.handlebars.renderTemplate(
      "systems/haunted/templates/chat/conflict-outcome.hbs",
      chatData,
    );

    const message = await ChatMessage.create({
      content: html,
      sound: CONFIG.sounds.dice, //TODO: Support Dice So Nice?
      speaker: { alias: game.i18n.localize("HAUNTED.Chat.ConflictOutcome") },
    });
  }

  forceConflictEnd() {
    return this.delete();
  }
}

Hooks.on("preCreateCombat", (combat, data, options, userID) => {});

Hooks.on("createCombat", (combat, options, id) => {
  if (UserUtils.isSourceOfTruth()) {
    const scene = SocialDiagram.instance;
    combat.updateSource({ scene: scene });

    const murdererToken = scene.tokens.find((token) => token.actor.isMurderer);

    combat.createEmbeddedDocuments("Combatant", [
      {
        sceneId: scene.id,
        actorId: murdererToken.actorId,
        tokenId: murdererToken.id,
      },
    ]);

    combat.showSelectionDialog();
  }
});
