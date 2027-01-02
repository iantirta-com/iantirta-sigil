import { Component, onWillStart, proxy, t, useProps } from "@odoo/owl";
import { _t } from "@web/core/l10n/translation";
import { useService } from "@web/core/utils/hooks";
import { buildPalette } from "@web_iantirta/expressive/color/palette_builder";
import { pageIsDark, wallpaperArt } from "@web_iantirta/expressive/color/palette_preview";
import { chooseColour, loadCurrentColour, pickedSeed, seedsFor } from "@web_iantirta/expressive/personalize/colour_panel";

// Ready-made looks: a whole design in one click, to keep or to tweak in the other tabs. They set how things look;
// what an administrator wrote, uploaded or arranged (headline, images, home sections) is never touched.
// seed: as the Colours presets (null: Odoo's colours).
const look = (name, seed, bg, shape, size, extra = {}) => ({
    name,
    seed,
    values: {
        md_home_bg: bg,
        md_home_bg_color_1: false,
        md_home_bg_color_2: false,
        md_home_icon_shape: shape,
        md_home_icon_size: size,
        md_home_show_names: true,
        md_home_greeting: true,
        md_home_show_date: true,
        md_home_show_clock: false,
        md_login_bg: "home",
        ...extra,
    },
});
export const LOOKS = [
    look(_t("Expressive"), null, "dynamic", "mix", "m", { md_login_bg: "dynamic" }), // the defaults
    look(_t("Calm"), "#5d6f5a", "hills", "circle", "m"),
    look(_t("Bold"), "#b33b15", "bloom", "cookie-9", "l", { md_home_show_clock: true }),
    look(_t("Ocean"), "#0061a4", "curves", "clover-4", "m"),
    look(_t("Playful"), "#8e4585", "pattern", "flower", "l"),
    look(_t("Minimal"), "#5f5e62", "none", "square", "s", { md_home_show_date: false }),
];

const ROLES = [
    "surface", "primary", "tertiary", "primary-container", "secondary-container", "tertiary-container", "on-surface", "outline-variant",
    "primary-fixed", "secondary-fixed", "tertiary-fixed", // the wallpapers' glows
];

/** The designer's "Ready-made looks" cards. Picking one fills the design and previews it live; Save applies it. */
export class LooksPanel extends Component {
    static template = "web_iantirta.LooksPanel";
    props = useProps({ record: t.any(), colour: t.any() });

    setup() {
        this.orm = useService("orm");
        this.state = proxy({ cards: [] });
        onWillStart(async () => {
            const scheme = pageIsDark() ? "dark" : "light";
            const [cards] = await Promise.all([
                Promise.all(
                    LOOKS.map(async (l) => {
                        const roles = (await buildPalette(seedsFor(l.seed)))[scheme];
                        // The drawn wallpapers have their colours baked in: this look's, for its thumbnail.
                        const art = wallpaperArt(roles, scheme === "dark").find(([sel]) => sel.includes(".o_md_tile_thumb") && sel.includes(`"${l.values.md_home_bg}"`));
                        return {
                            ...l,
                            style: ROLES.map((r) => `--md-sys-color-${r}: ${roles[r]}`).join("; "),
                            art: art && `background-image: ${art[1]}`,
                        };
                    })
                ),
                loadCurrentColour(this.props.colour, this.orm),
            ]);
            this.state.cards = cards;
        });
    }

    /** The look the design matches right now (none once something is tweaked). */
    isOn(card) {
        const data = this.props.record.data;
        return pickedSeed(this.props.colour) === card.seed && Object.entries(card.values).every(([name, value]) => (data[name] || false) === value);
    }

    async pick(card) {
        await chooseColour(this.props.colour, card.seed);
        await this.props.record.update({ ...card.values });
    }
}
