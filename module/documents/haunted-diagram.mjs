export class SocialDiagram extends Scene {
  static FLAG_SCOPE = "haunted";
  static FLAG_KEY = "socialDiagram";

  /**
   * The name and id this scene carried in the retired v10 compendium. Used only
   * to adopt copies already imported into existing worlds so that they are not
   * duplicated by a fresh creation.
   */
  static LEGACY_ID = "TuXjJkCG9Pz7eUuv";
  static LEGACY_NAME = "The Social Diagram";

  /**
   * The scene is built from this data the first time a world runs the system.
   *
   * `background` and `backgroundColor` are the pre-v14 shape. Scene#_preCreate
   * still converts them into the default Level, so this one definition works
   * across the whole supported range rather than only on the newest core.
   */
  static SCENE_DATA = {
    name: "The Social Diagram",
    navigation: true,
    navOrder: 0,
    background: {
      src: "systems/haunted/assets/maps/HauntedSocialMap.webp",
    },
    backgroundColor: "#999999",
    thumb: "systems/haunted/assets/maps/diagram-thumb.webp",
    width: 3300,
    height: 2550,
    padding: 0,
    initial: { x: 2147, y: 1302, scale: 0.25 },
    grid: {
      type: CONST.GRID_TYPES.GRIDLESS,
      size: 100,
      color: "#000000",
      alpha: 0.2,
      distance: 1,
      units: "",
    },
    tokenVision: false,
    flags: {
      [SocialDiagram.FLAG_SCOPE]: { [SocialDiagram.FLAG_KEY]: true },
    },
  };

  /**
   * The diagram is found by flag rather than cached, so every client resolves it
   * correctly no matter when the scene was created relative to their own load.
   */
  static get instance() {
    return game.scenes.find((scene) =>
      scene.getFlag(SocialDiagram.FLAG_SCOPE, SocialDiagram.FLAG_KEY),
    );
  }

  /** A copy imported from the retired compendium, before it carried our flag. */
  static get legacyInstance() {
    return game.scenes.find(
      (scene) =>
        scene.id === SocialDiagram.LEGACY_ID ||
        scene.name === SocialDiagram.LEGACY_NAME,
    );
  }

  static async adopt(scene) {
    await scene.setFlag(
      SocialDiagram.FLAG_SCOPE,
      SocialDiagram.FLAG_KEY,
      true,
    );
    return scene;
  }

  static async createScene() {
    return Scene.create(SocialDiagram.SCENE_DATA);
  }
}
