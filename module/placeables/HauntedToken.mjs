import { HauntedActor } from "../documents/haunted-actor.mjs";
import { DebugUtils } from "../utlis/debug-utils.mjs";
import { UserUtils } from "../utlis/user-utils.mjs";
import { SocialDiagram } from "../documents/haunted-diagram.mjs";

const { PreciseText } = foundry.canvas.containers;

export class HauntedToken extends foundry.canvas.placeables.Token {
  static INDEX_CARD_SIZES = {
    SMALL: { x: 5, y: 3 },
    MEDIUM: { x: 6, y: 4 },
    LARGE: { x: 8, y: 5 },
    XLARGE: { x: 9, y: 6 },
  };

  static _currentSize = HauntedToken.INDEX_CARD_SIZES.SMALL;
  static get IndexCardSize() {
    return HauntedToken._currentSize;
  }

  /** The blank index card art. Character data is drawn over it at runtime. */
  static CARD_TEXTURE = "systems/haunted/assets/tokens/index-card.svg";

  /**
   * Card text metrics, expressed against the authored size of CARD_TEXTURE.
   * They are scaled to the token's actual pixel size in _refreshCard.
   */
  static CARD_WIDTH = 500;
  static CARD_MARGIN = 12;
  static CARD_FONT = "Permanent Marker";
  static CARD_FONT_SIZE = 24;
  static CARD_LEADING = 12;
  static CARD_COLOR = 0x8b0000;

  static CARD_PROPERTIES = [
    { label: "HAUNTED.Character.Ambition", field: "ambition" },
    { label: "HAUNTED.Character.Problem", field: "problem" },
    {
      label: "HAUNTED.Character.UnfinishedBusiness",
      field: "unfinishedBusiness",
    },
    { label: "HAUNTED.Character.Disposition", field: "disposition" },
    { label: "HAUNTED.Character.Influence", field: "influence" },
    { label: "HAUNTED.Character.Effort", field: "effort" },
    { label: "HAUNTED.Character.Presence", field: "presence" },
  ];

  static RENDER_FLAGS = {
    ...super.RENDER_FLAGS,
    refreshCard: {},
    refreshSize: {
      propagate: [...super.RENDER_FLAGS.refreshSize.propagate, "refreshCard"],
    },
  };

  static #cardLabels = null;

  /**
   * The card's fixed labels, localized once. Localization cannot change after
   * i18nInit, and these were previously re-resolved on every single redraw.
   */
  static get cardLabels() {
    if (!HauntedToken.#cardLabels) {
      HauntedToken.#cardLabels = {
        name: game.i18n.localize("HAUNTED.Character.Name"),
        fields: HauntedToken.CARD_PROPERTIES.map((property) => ({
          field: property.field,
          label: game.i18n.localize(property.label),
        })),
      };
    }
    return HauntedToken.#cardLabels;
  }

  /** What the card last rendered, so an update that changes nothing does no work. */
  #cardKey = null;

  /** Reused across redraws; only the token's size affects it. */
  #cardStyle = null;

  /**
   * Place a token for an actor on the social diagram, if one is not there already.
   * Only the source of truth may write to the scene.
   */
  static placeToken(actorId) {
    if (!UserUtils.isSourceOfTruth()) return;

    const scene = SocialDiagram.instance;
    if (!scene) return;
    if (scene.tokens.some((token) => token.actorId === actorId)) return;

    const actor = game.actors.get(actorId);
    if (!actor) return;

    const tokenData = actor.prototypeToken.toObject();
    tokenData.actorId = actorId;
    scene.createEmbeddedDocuments("Token", [tokenData]);
  }

  /**
   * Redraw the index card for an actor on this client. Every client derives the
   * card from replicated actor data, so this needs no GM privileges and no socket.
   */
  static refreshCard(actor) {
    for (const token of actor.getActiveTokens()) {
      token.renderFlags.set({ refreshCard: true });
    }
  }

  async _draw(options) {
    await super._draw(options);
    this.card ||= this.addChild(new PIXI.Container());
    // A fresh draw may have discarded the text objects, so nothing cached about
    // the previous card can be trusted to still be on screen.
    this.#cardKey = null;
    this.renderFlags.set({ refreshCard: true });
  }

  _applyRenderFlags(flags) {
    super._applyRenderFlags(flags);
    if (flags.refreshCard) this._refreshCard();
  }

  /** Draw the actor's stats onto the card as text children of the token. */
  _refreshCard() {
    if (!this.card) return;

    const lines = this._getCardLines();
    const { width } = this.document.getSize();

    // updateActor fires for notes, ownership and prototype-token edits too, none
    // of which reach the card. Bail before touching PIXI when nothing changed.
    const key = [width, ...lines].join("\n");
    if (key === this.#cardKey) return;
    this.#cardKey = key;

    const scale = width / HauntedToken.CARD_WIDTH;
    const margin = HauntedToken.CARD_MARGIN * scale;
    const wordWrapWidth = width - margin * 2;

    if (this.#cardStyle?.wordWrapWidth !== wordWrapWidth) {
      this.#cardStyle = new PIXI.TextStyle({
        fontFamily: HauntedToken.CARD_FONT,
        fontSize: HauntedToken.CARD_FONT_SIZE * scale,
        fill: HauntedToken.CARD_COLOR,
        wordWrap: true,
        wordWrapWidth: wordWrapWidth,
      });
    }

    // Reuse the text objects rather than destroying and rebuilding them: each
    // PreciseText owns a canvas and a GPU texture, and assigning `.text`
    // repaints in place where a rebuild churns both.
    const children = this.card.children;
    while (children.length > lines.length) {
      this.card.removeChildAt(children.length - 1).destroy();
    }
    while (children.length < lines.length) {
      this.card.addChild(new PreciseText("", this.#cardStyle));
    }

    let y = margin;
    for (let i = 0; i < lines.length; i++) {
      const text = children[i];
      // Both setters are no-ops when the value is unchanged; assigning the style
      // unconditionally would dirty every line whenever one of them moved.
      if (text.style !== this.#cardStyle) text.style = this.#cardStyle;
      text.text = lines[i];
      text.position.set(margin, y);
      y += text.height + HauntedToken.CARD_LEADING * scale;
    }
  }

  /** The lines of text shown on the card, in order. */
  _getCardLines() {
    const actor = this.actor;
    if (!actor) return [];

    const { name, fields } = HauntedToken.cardLabels;
    const lines = [`${name}: ${actor.name}`];

    for (const { field, label } of fields) {
      let value = actor.system[field];
      if (value === undefined) continue;

      if (field === "disposition")
        value = HauntedActor.DISPOSITION.getLocalString(value);
      if (field === "presence") value = `${value.value} / ${value.max}`;

      lines.push(`${label}: ${value}`);
    }

    return lines;
  }
}
