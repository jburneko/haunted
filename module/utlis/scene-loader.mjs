import { DebugUtils } from "./debug-utils.mjs";
import { UserUtils } from "./user-utils.mjs";
import { SocialDiagram } from "../documents/haunted-diagram.mjs";

export class SceneLoader {
  /**
   * Ensure the world has a Social Diagram and that it is the active scene.
   * Runs on the active GM only: Scene#activate refuses to run for anyone else,
   * and only one client should be creating the scene.
   */
  static async loadScene() {
    if (!UserUtils.isActiveGM) return;

    let scene = SocialDiagram.instance;

    // Worlds that imported the old compendium keep the scene they already have.
    if (!scene) {
      const legacy = SocialDiagram.legacyInstance;
      if (legacy) scene = await SocialDiagram.adopt(legacy);
    }

    if (!scene) scene = await SocialDiagram.createScene();
    if (!scene) return;

    if (!scene.active) await scene.activate();
  }
}
