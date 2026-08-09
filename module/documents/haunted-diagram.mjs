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

  static MAP = "systems/haunted/assets/maps/HauntedSocialMap.webp";
  static MAP_THUMB = "systems/haunted/assets/maps/diagram-thumb.webp";
  static MAP_COLOR = "#999999";

  /**
   * The scene is built from this data the first time a world runs the system.
   *
   * A getter rather than a static field because the background's home depends on
   * the running core version, which is not known at module load.
   */
  static get SCENE_DATA() {
    const data = {
      name: "The Social Diagram",
      navigation: true,
      navOrder: 0,
      thumb: SocialDiagram.MAP_THUMB,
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

    // v14 moved the background off the Scene and onto an embedded Level.
    // Scene#_preCreate claims to convert the old shape, but the creation data is
    // run through cleanData first, which drops fields the schema no longer has,
    // so the legacy keys never survive to be converted. Write to whichever
    // location the running core actually has.
    if ("levels" in Scene.schema.fields) {
      const levelId = Scene.metadata.defaultLevelId;
      data.levels = [
        {
          _id: levelId,
          name: game.i18n.localize("HAUNTED.Scene.GroundLevel"),
          background: {
            src: SocialDiagram.MAP,
            color: SocialDiagram.MAP_COLOR,
          },
        },
      ];
      // Tokens default their `level` to this id, so it must be the canonical one.
      data.initialLevel = levelId;
    } else {
      data.background = { src: SocialDiagram.MAP };
      data.backgroundColor = SocialDiagram.MAP_COLOR;
    }

    return data;
  }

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
