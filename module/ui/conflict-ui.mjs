import { DiceFormater } from "../utlis/dice-formater.mjs";
import { UserUtils } from "../utlis/user-utils.mjs";

export class HauntedUI {
  /**
   * The conflict the tracker is currently displaying, which is not necessarily
   * `game.combat`. The popout's `viewed` defers to the docked tracker, so this
   * resolves the same either way.
   */
  static get viewedConflict() {
    return ui.combat?.viewed ?? null;
  }

  static getActorFromCombatantElement(combatantElement) {
    const combatantId = combatantElement.dataset.combatantId;
    return HauntedUI.viewedConflict?.combatants.get(combatantId)?.actor ?? null;
  }

  static getActorFromUI(token_name) {
    // Core locates rows the same way, so this survives changes to how deeply
    // the name is nested inside the combatant row.
    const combatantElement = token_name.closest("[data-combatant-id]");
    if (!combatantElement) return null;
    return HauntedUI.getActorFromCombatantElement(combatantElement);
  }

  static cleanByClass(element, className) {
    const resourceElements = [...element.getElementsByClassName(className)];
    for (const resourceElement of resourceElements) {
      resourceElement.remove();
    }
  }

  static cleanByAttribute(element, className, attributeName, attributeValues=[]){
    const controlElements = [
      ...element.getElementsByClassName(className),
    ];
    for (const controlElement of controlElements) {
      const action = controlElement.getAttribute(attributeName);
      if (attributeValues.includes(action))
        controlElement.remove();
    }

  }

  static cleanHeader(element) {
    // The header is a PART of the tracker application, so it renders inside the
    // application's own element -- no need to search the whole sidebar.
    const header = element.getElementsByClassName("combat-tracker-header")[0];
    if (!header) return;
    HauntedUI.cleanByAttribute(header, "combat-control", "data-action", ["rollAll", "rollNPC"]);
    header.getElementsByClassName("encounters tabbed")[0]?.remove();
  }

  static cleanTracker(element) {
    HauntedUI.cleanHeader(element);
    HauntedUI.cleanByClass(element, "token-effects");
    HauntedUI.cleanByAttribute(element, "combatant-control", "data-action", ["toggleHidden", "toggleDefeated"]);

    const combatantElements = element.getElementsByClassName("combatant");
    for (const combatantElement of combatantElements) {
      if (combatantElement.classList.contains("active")){
        combatantElement.classList.remove("active");
      }
    }
  }

  static replaceInitiativeButton(element) {
    const label = game.i18n.localize("HAUNTED.UI.RollConflict");
    const dice_buttons = element.getElementsByClassName(
      "combatant-control roll",
    );

    for (const dice_button of dice_buttons) {
      dice_button.setAttribute("data-tooltip", label);
      dice_button.setAttribute("aria-label", label);
    }
  }

  static addResources(element, conflictData) {
    HauntedUI.cleanByClass(element, "token-resource");

    const token_names = [...element.getElementsByClassName("token-name")];

    for (const token_name of token_names) {
      const actor = HauntedUI.getActorFromUI(token_name);
      if (!actor) continue;

      // A combatant that has rolled shows its dice in this slot instead.
      if (Array.isArray(conflictData?.[actor.id])) continue;

      const div = document.createElement("div");

      div.className = "token-resource";
      if (actor.isGhost) {
        div.innerHTML = `<span class="resource">${actor.system.presence.value}/${actor.system.presence.max}</span>`;
      } else {
        div.innerHTML = `<span class="resource">${actor.system.influence}/${actor.system.effort}</span>`;
      }
      token_name.after(div);
    }
  }

  static addDice(element, conflictData) {
    const combatants = [...element.getElementsByClassName("combatant")];
    for (const combatant of combatants) {
      const actor = HauntedUI.getActorFromCombatantElement(combatant);
      if (!actor) continue;

      const dice = conflictData[actor.id];
      if (!Array.isArray(dice)) continue;

      const nameElement = combatant.getElementsByClassName("name")[0];
      if (!nameElement) continue;

      const span = document.createElement("span");
      span.className = "haunted";
      span.innerHTML = `<div class="rolled-dice conflict-dice">${DiceFormater.diceToString(
        DiceFormater.highlightVictories(dice, 0),
      )}</div>`;
      nameElement.after(span);

      combatant.getElementsByClassName("token-initiative")[0]?.remove();
    }
  }
}

Hooks.on("createCombatant", (character, options, uuid) => {
  if (UserUtils.isSourceOfTruth()) {
    const actor = game.actors.get(character.actorId);
    character.update({ img: actor.img });
  }
});

Hooks.on("renderCombatTracker", (tracker, element, context, options) => {
  const conflict = tracker.viewed;
  // Dice take over the resource slot, so both passes work from one read of the
  // roll data rather than one of them undoing the other.
  const conflictData = conflict?.started ? conflict.conflictData : null;

  HauntedUI.cleanTracker(element);
  HauntedUI.replaceInitiativeButton(element);
  HauntedUI.addResources(element, conflictData);
  if (conflictData) HauntedUI.addDice(element, conflictData);
});
