import { HauntedActor } from "./documents/haunted-actor.mjs";
import { MurdererSheet } from "./sheets/murderer-sheet.mjs";
import { GhostSheet } from "./sheets/ghost-sheet.mjs";
import { SupportSheet } from "./sheets/support-sheet.mjs";
import { configureHandlebars, preloadTemplates } from "./utlis/handlebars.js";
import { HauntedToken } from "./placeables/HauntedToken.mjs";
import { SocketHandler } from "./networking/socket-handler.mjs";
import { SceneLoader } from "./utlis/scene-loader.mjs";
import { HauntedConflict } from "./documents/haunted-conflict.mjs";
import {
  MurdererDataModel,
  GhostDataModel,
  SupportDataModel,
  VictimSupportDataModel,
} from "./data-models/actor-models.mjs";
import { HauntedUI } from "./ui/conflict-ui.mjs";
import { DebugUtils } from "./utlis/debug-utils.mjs";

Hooks.once("init", () => {
  CONFIG.debug.hooks = DebugUtils.enabled;

  CONFIG.Token.rulerClass = null;

  CONFIG.Actor.documentClass = HauntedActor;
  CONFIG.Token.objectClass = HauntedToken;
  CONFIG.Combat.documentClass = HauntedConflict;
  CONFIG.Combat.initiativeIcon.icon = "../systems/haunted/assets/icons/rolling-dices.svg"
  CONFIG.Combat.initiativeIcon.hover = "../systems/haunted/assets/icons/rolling-dices-highlight.svg"
  CONFIG.Combat.sidebarIcon = "fa-solid fa-person-harassing";

  // Without an explicit tooltip the sidebar tab falls back to Combat.metadata
  // .labelPlural. Setting it here retitles the tab itself rather than patching
  // the rendered button.
  foundry.applications.sidebar.Sidebar.TABS.combat.tooltip =
    "HAUNTED.UI.ConflictTab";

  const {Actors, CombatEncounters} = foundry.documents.collections;

  CONFIG.Actor.dataModels = {
    [HauntedActor.CHARACTER_TYPE.MURDERER]: MurdererDataModel,
    [HauntedActor.CHARACTER_TYPE.GHOST]: GhostDataModel,
    [HauntedActor.CHARACTER_TYPE.SUPPORT_MURDERER]: SupportDataModel,
    [HauntedActor.CHARACTER_TYPE.SUPPORT_VICTIM]: VictimSupportDataModel,
    [HauntedActor.CHARACTER_TYPE.SUPPORT_BOTH]: VictimSupportDataModel,
  };

  CONFIG.Actor.trackableAttributes = {
    [HauntedActor.CHARACTER_TYPE.MURDERER]: {
      bar: [],
      value: ["influence", "effort"],
    },
    [HauntedActor.CHARACTER_TYPE.GHOST]: {
      bar: ["presence"],
      value: [],
    },
    [HauntedActor.CHARACTER_TYPE.SUPPORT_MURDERER]: {
      value: ["influence", "effort"],
      bar: [],
    },
    [HauntedActor.CHARACTER_TYPE.SUPPORT_VICTIM]: {
      value: ["influence", "effort"],
      bar: [],
    },
    [HauntedActor.CHARACTER_TYPE.SUPPORT_BOTH]: {
      value: ["influence", "effort"],
      bar: [],
    },
  };

  //actors.unregisterSheet("core", foundry.appv1.sheets.ActorSheet);
  Actors.registerSheet("haunted", MurdererSheet, {
    types: [HauntedActor.CHARACTER_TYPE.MURDERER],
    makeDefault: true,
  });
  Actors.registerSheet("haunted", GhostSheet, {
    types: [HauntedActor.CHARACTER_TYPE.GHOST],
    makeDefault: true,
  });
  Actors.registerSheet("haunted", SupportSheet, {
    types: [...HauntedActor.CHARACTER_TYPE.SUPPORT],
    makeDefault: true,
  });

  // Registered so the canvas can render index card text, not just the DOM.
  CONFIG.fontDefinitions[HauntedToken.CARD_FONT] = {
    editor: false,
    fonts: [
      { urls: ["systems/haunted/assets/fonts/PermanentMarker-Regular.ttf"] },
    ],
  };

  preloadTemplates();
  configureHandlebars();

  game.socket.on(`system.haunted`, (data) => {
    SocketHandler.processEvent(data);
  });
});

Hooks.once("initializeCombatConfiguration", (config) => {
  config.turnMarker.enabled = false;
});

Hooks.once("ready", async () => {
  await SceneLoader.loadScene();

  game.settings.set("core", "tokenAutoRotate", false);
  /*foundry.applications.api.DialogV2.prompt({
    content: "Welcome To Haunted!",
    modal: true,
  });*/
});
