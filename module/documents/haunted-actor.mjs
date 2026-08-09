import { InfluenceRollDialog } from "../applications/influence-roll-dialog.mjs";
import { DiceFormater } from "../utlis/dice-formater.mjs";
import { SocketEvents } from "../networking/socket-events.mjs";
import { HauntedToken } from "../placeables/HauntedToken.mjs";
import { UserUtils } from "../utlis/user-utils.mjs";
import { RollInfo } from "../utlis/roll-info.mjs";
import { DebugUtils } from "../utlis/debug-utils.mjs";
import { SocialDiagram } from "./haunted-diagram.mjs";

const { DialogV2 } = foundry.applications.api;

export class HauntedActor extends Actor {
  static CHARACTER_TYPE = {
    MURDERER: "murderer",
    GHOST: "ghost",
    SUPPORT: ["support-murderer", "support-victim", "support-both"],
    SUPPORT_MURDERER: "support-murderer",
    SUPPORT_VICTIM: "support-victim",
    SUPPORT_BOTH: "support-both",
  };

  static ATTRIBUTE_STRS = {
    influence: "HAUNTED.Character.Influence",
    presence: "HAUNTED.Character.Presence",
  };

  static ATTRIBUTE = {
    INFLUENCE: "influence",
    PRESENCE: "presence",

    getStringID: (attribute) => {
      return HauntedActor.ATTRIBUTE_STRS[attribute];
    },

    getLocalString: (attribute) => {
      return game.i18n.localize(HauntedActor.ATTRIBUTE.getStringID(attribute));
    },
  };

  static DISPOSITION_STRS = [
    "HAUNTED.Disposition.Unknown",
    "HAUNTED.Disposition.Adversary",
    "HAUNTED.Disposition.Unfriendly",
    "HAUNTED.Disposition.Uncertain",
    "HAUNTED.Disposition.Friendly",
    "HAUNTED.Disposition.Advocate",
  ];

  static DISPOSITION = {
    UNKNOWN: 0,
    ADVERSARY: 1,
    UNFRIENDLY: 2,
    UNCERTAIN: 3,
    FRIENDLY: 4,
    ADVOCATE: 5,

    getStringID: (disposition) => {
      return HauntedActor.DISPOSITION_STRS[disposition];
    },

    getLocalString: (disposition) => {
      return game.i18n.localize(
        HauntedActor.DISPOSITION.getStringID(disposition),
      );
    },
  };

  static DISPOSITION_TABLE = [
    { min: 0, max: 0, disposition: HauntedActor.DISPOSITION.UNKNOWN },
    { min: 2, max: 3, disposition: HauntedActor.DISPOSITION.ADVERSARY },
    { min: 4, max: 5, disposition: HauntedActor.DISPOSITION.UNFRIENDLY },
    { min: 6, max: 8, disposition: HauntedActor.DISPOSITION.UNCERTAIN },
    { min: 9, max: 10, disposition: HauntedActor.DISPOSITION.FRIENDLY },
    { min: 11, max: 12, disposition: HauntedActor.DISPOSITION.ADVOCATE },
  ];

  static async create(data, options = {}) {
    data.system = data.system || {};
    data.ownership = data.ownership || {};
    data.prototypeToken = data.prototypeToken || {};

    const system = {};
    const ownership = {};
    const prototypeToken = {
      actorLink: true,
      height: HauntedToken.IndexCardSize.y,
      width: HauntedToken.IndexCardSize.x,
      movementAction: "blink",
      bar1: {
        attribute: "effort",
      },
      bar2: {
        attribute: "influence",
      },
      displayBars: CONST.TOKEN_DISPLAY_MODES.ALWAYS,
      turnMarker: {
        mode: CONST.TOKEN_TURN_MARKER_MODES.DISABLED,
      },
      texture: {
        src: HauntedToken.CARD_TEXTURE,
        fit: "fill",
      },
    };

    switch (data.type) {
      case HauntedActor.CHARACTER_TYPE.MURDERER:
        data.img = "systems/haunted/assets/icons/spy.svg";
        system.influence = 2;
        system.effort = 4;

        ownership.default = CONST.DOCUMENT_OWNERSHIP_LEVELS.LIMITED;
        break;

      case HauntedActor.CHARACTER_TYPE.GHOST:
        data.img = "systems/haunted/assets/icons/haunting.svg";
        system.presence = {
          value: 7,
          max: 7,
        };
        ownership.default = CONST.DOCUMENT_OWNERSHIP_LEVELS.LIMITED;
        prototypeToken.bar1.attribute = "presence";
        prototypeToken.bar2.attribute = null;
        break;

      case HauntedActor.CHARACTER_TYPE.SUPPORT_MURDERER:
      case HauntedActor.CHARACTER_TYPE.SUPPORT_BOTH:
        if (game.paused) {
          const disposition = await HauntedActor.generateDisposition();
          system.disposition = disposition;
        }

      case HauntedActor.CHARACTER_TYPE.SUPPORT_VICTIM:
        const roll = await new Roll("2d6").evaluate();
        let influence = 3;

        if (roll.total < 5) influence = 2;
        if (roll.total > 10) influence = 4;

        const effort = 5 - influence;

        system.influence = influence;
        system.effort = effort;

        data.img = "systems/haunted/assets/icons/character.svg";

        ownership.default = CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER;
        break;
    }

    foundry.utils.mergeObject(data.system, system, { overwrite: false });
    foundry.utils.mergeObject(data.ownership, ownership, { overwrite: false });
    foundry.utils.mergeObject(data.prototypeToken, prototypeToken, {
      overwrite: false,
    });

    return super.create(data, options);
  }

  static async generateDisposition() {
    const roll = new Roll("2d6");
    await roll.evaluate();
    const result = roll.total;

    for (const entry of HauntedActor.DISPOSITION_TABLE) {
      if (result >= entry.min && result <= entry.max) return entry.disposition;
    }
  }

  static getCharacterType(types) {
    if (!Array.isArray(types)) types = [types];
    return game.actors.contents.filter((character) =>
      types.includes(character.type),
    );
  }

  static get Murderer() {
    return game.actors.find(
      (actor) => actor.type === HauntedActor.CHARACTER_TYPE.MURDERER,
    );
  }

  static get Ghost() {
    return game.actors.find(
      (actor) => actor.type === HauntedActor.CHARACTER_TYPE.GHOST,
    );
  }

  static async _spendHelpDice(helpers) {
    const updates = [];

    for (const helper of helpers) {
      if (helper.count === 0) continue;

      const actor = game.actors.get(helper.id);
      if (!actor) continue;

      if (actor.isGhost) {
        const conflict = game.combat;
        // Awaited, not the `ghostHelped` setter: applyVictories reads this flag
        // moments later, so it has to have landed before the roll is submitted.
        if (conflict?.started) await conflict.setGhostHelped(true);
        updates.push({
          _id: actor.id,
          "system.presence.value": actor.system.presence.value - helper.count,
        });
      } else {
        updates.push({
          _id: actor.id,
          "system.effort":
            actor.system.effort - Math.min(actor.system.effort, helper.count),
        });
      }
    }

    // One round-trip and one re-render pass, rather than one per helper.
    if (updates.length) await Actor.updateDocuments(updates);
  }

  get isGhost() {
    const result = this.type === HauntedActor.CHARACTER_TYPE.GHOST;
    return result;
  }

  get isMurderer() {
    return this.type === HauntedActor.CHARACTER_TYPE.MURDERER;
  }

  get isSupport() {
    return this.type in HauntedActor.CHARACTER_TYPE.SUPPORT;
  }

  get inConflict() {
    const conflict = game.combat;

    if (conflict?.started) {
      const characters = conflict.combatants;
      if (characters.find((character) => character.actorId === this.id))
        return true;
    }

    return false;
  }

  async showInfluenceRollDialog() {
    const dialog = new InfluenceRollDialog();
    dialog.init(this);
    dialog.render(true);
  }

  async rollAttribute(attribute, effortSpent = 0, helpers = []) {
    effortSpent = effortSpent <= 0 ? 0 : await this.spendEffort(effortSpent);
    const helpDice = this.totalHelpDice(helpers);
    await this.spendHelpDice(helpers);

    let value = this.system[attribute];
    if (typeof value !== "number") value = value.value;

    const totalDice = value + effortSpent + helpDice;
    const diceFormula = `${totalDice}d10`;
    const roll = new Roll(diceFormula);

    await roll.evaluate();

    if (game.dice3d) {
      game.dice3d.showForRoll(roll, game.user, true);
    }

    const dice = DiceFormater.sortDice(roll.terms[0].results);

    if (this.inConflict) await game.combat.addRoll(this, dice);
    else await this.reportAttributeRoll(attribute, dice);
  }

  async reportAttributeRoll(attribute, dice) {
    const chatData = {
      attribute: attribute,
      roll: dice,
    };

    const html = await foundry.applications.handlebars.renderTemplate(
      "systems/haunted/templates/chat/attribute-roll-single.hbs",
      chatData,
    );

    const message = await ChatMessage.create({
      content: html,
      sound: CONFIG.sounds.dice, //TODO: Support Dice So Nice?
      speaker: ChatMessage.getSpeaker({ actor: this }),
    });
  }

  async spendEffort(effortSpent) {
    effortSpent =
      effortSpent <= this.system.effort ? effortSpent : this.system.effort;
    const newEffort = this.system.effort - effortSpent;
    await this.update({ "system.effort": newEffort });
    return effortSpent;
  }

  async increaseEffort(addedEffort) {
    const newEffort = this.system.effort + addedEffort;
    await this.update({ "system.effort": newEffort });
  }

  async spendHelpDice(helpers) {
    if (UserUtils.isSourceOfTruth()) await HauntedActor._spendHelpDice(helpers);
    else SocketEvents.spendHelpDice(helpers);
  }

  totalHelpDice(helpers) {
    return helpers.reduce((accumulator, helper) => {
      if (helper.count === 0) return accumulator;

      const actor = game.actors.get(helper.id);
      if (actor.type === HauntedActor.CHARACTER_TYPE.GHOST)
        return accumulator + helper.count;
      return accumulator + Math.min(helper.count, actor.system.effort);
    }, 0);
  }

  async adjustDisposition(delta) {
    let newDisposition = (this.system.disposition += delta);
    if (newDisposition <= HauntedActor.DISPOSITION.UNKNOWN)
      newDisposition = HauntedActor.DISPOSITION.ADVOCATE;
    else if (newDisposition > HauntedActor.DISPOSITION.ADVOCATE)
      newDisposition = HauntedActor.DISPOSITION.ADVERSARY;
    this.update({ "system.disposition": newDisposition });
  }

  async increaseSupportInfluence() {
    const currentInfluence = this.system.influence;
    const currentEffort = this.system.effort;
    const cost = (currentInfluence + 1) * 2;

    if (currentEffort >= cost) {
      this.update({
        "system.influence": currentInfluence + 1,
        "system.effort": currentEffort - cost,
      });
    }
  }

  async adjustPresence(amount, adjustMax) {
    let value = this.system.presence.value;
    const max = this.system.presence.max;

    value = Math.min(value + amount, max);

    let adjustments = { "system.presence.value": value };
    if (adjustMax)
      adjustments = {
        ...adjustments,
        "system.presence.max": max + amount,
      };

    await this.update(adjustments);
  }

  async increaseMurdererInfluence() {
    const ghost = HauntedActor.getCharacterType(
      HauntedActor.CHARACTER_TYPE.GHOST,
    )[0];
    const currentMaxPresence = ghost.system.presence.max;
    const currentInfluence = this.system.influence;

    if (currentMaxPresence > 0) {
      this.update({
        "system.influence": currentInfluence + 1,
      });

      if (UserUtils.isSourceOfTruth()) ghost.adjustPresence(-1, true);
      else SocketEvents.decreasePresence(ghost.id);
    }
  }

  static async ShowCreationError(error) {
    DialogV2.prompt({
      content: game.i18n.localize(error),
      modal: true,
      window: {
        title: "HAUNTED.Dialogs.CharacterErrorTitle",
      },
    });
  }
}

Hooks.on("preCreateActor", (actor, data, options, userId) => {
  if (!UserUtils.hasSourceOfTruth) {
    HauntedActor.ShowCreationError("HAUNTED.Dialogs.NoSourceOfTruthError");
    return false;
  }
  if (actor.isMurderer && HauntedActor.Murderer) {
    HauntedActor.ShowCreationError("HAUNTED.Dialogs.SecondMurdererError");
    return false;
  }
  if (actor.isGhost && HauntedActor.Ghost) {
    HauntedActor.ShowCreationError("HAUNTED.Dialogs.SecondGhostError");
    return false;
  }
});

Hooks.on("createActor", (actor, options, userID) => {
  HauntedToken.placeToken(actor.id);
});

Hooks.on("preUpdateActor", (document, changes, options, userID) => {});

// Every client holds the actor data, so each redraws its own copy of the card.
Hooks.on("updateActor", (actor, changes, options, userID) => {
  HauntedToken.refreshCard(actor);
  // The tracker prints influence/effort and presence, but core only re-renders
  // it for combat updates -- effort spent on help dice would otherwise leave
  // stale numbers on screen until the next roll.
  if (actor.inCombat) game.combat.debounceSetup();
});

Hooks.on("deleteActor", (actor, options, userID) => {
  if (UserUtils.isSourceOfTruth()) {
    const scene = SocialDiagram.instance;
    const token = scene?.tokens.find((token) => token.actorId === actor.id);
    if (token) scene.deleteEmbeddedDocuments("Token", [token.id]);
  }
});
