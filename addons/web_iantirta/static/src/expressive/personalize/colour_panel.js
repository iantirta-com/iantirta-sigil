import { Component, onWillStart, proxy, t, useProps } from "@odoo/owl";
import { _t } from "@web/core/l10n/translation";
import { user } from "@web/core/user";
import { useService } from "@web/core/utils/hooks";
import {
    DEFAULT_SEEDS,
    buildPalette,
    imageSeedChoices,
    paletteScss,
    randomSeed,
} from "@web_iantirta/expressive/color/palette_builder";
import { pageIsDark, previewPalette } from "@web_iantirta/expressive/color/palette_preview";
import { DEFAULT_IMAGES, homeSettings } from "@web_iantirta/expressive/personalize/home_settings";

const edition = () => (odoo.info?.isEnterprise ? "enterprise" : "community");

// seed null = Odoo's own colours (the edition default). Groups: the hue wheel, then calm and neutral ones.
export const PRESETS = [
    {
        title: _t("Colourful"),
        presets: [
            { name: _t("Sigil"), seed: null },
            { name: _t("Cherry"), seed: "#b3261e" },
            { name: _t("Sunset"), seed: "#b33b15" },
            { name: _t("Amber"), seed: "#8b5000" },
            { name: _t("Mustard"), seed: "#6d5e0f" },
            { name: _t("Lime"), seed: "#4c662b" },
            { name: _t("Forest"), seed: "#386a20" },
            { name: _t("Emerald"), seed: "#006d3b" },
            { name: _t("Teal"), seed: "#006a6a" },
            { name: _t("Lagoon"), seed: "#00658e" },
            { name: _t("Ocean"), seed: "#0061a4" },
            { name: _t("Indigo"), seed: "#4355b9" },
            { name: _t("Grape"), seed: "#6750a4" },
            { name: _t("Orchid"), seed: "#8e4585" },
            { name: _t("Rose"), seed: "#a8346a" },
        ],
    },
    {
        title: _t("Calm"),
        presets: [
            { name: _t("Sage"), seed: "#5d6f5a" },
            { name: _t("Mist"), seed: "#4f6875" },
            { name: _t("Lavender"), seed: "#6e6a86" },
            { name: _t("Clay"), seed: "#8a5a4a" },
            { name: _t("Sand"), seed: "#7a6a4f" },
            { name: _t("Cocoa"), seed: "#6b4f3f" },
        ],
    },
    {
        title: _t("Neutral"),
        presets: [
            { name: _t("Slate"), seed: "#535f70" },
            { name: _t("Graphite"), seed: "#5f5e62" },
            { name: _t("Mono"), seed: "#000000" },
        ],
    },
];

/** What the designer shares with the panel: the chosen palette, applied on its Save. */
export function newColourState() {
    return proxy({ changed: false, seed: null, scss: null, current: undefined });
}

/** The saved palette's seed (false: Odoo's colours), fetched once per design session. */
export async function loadCurrentColour(colour, orm) {
    if (colour.current === undefined) {
        colour.current = (await orm.call("res.config.settings", "md_palette_seed", [])) || false;
    }
}

/** The palette picked so far: the seed, null for Odoo's colours. */
export const pickedSeed = (colour) => (colour.changed ? colour.seed : colour.current || null);

/** Pick a palette (seed null: Odoo's colours) and show it on the page; saved with the design. */
export async function chooseColour(colour, seed) {
    const seeds = seedsFor(seed);
    const palette = await buildPalette(seeds);
    colour.seed = seed;
    colour.scss = seed ? paletteScss(seeds, palette) : null;
    colour.changed = (seed || false) !== colour.current;
    previewPalette(palette, pageIsDark(), seeds);
}

export const seedsFor = (seed) => (seed ? { primary: seed } : DEFAULT_SEEDS[edition()]);

/** Colours tab: presets, wallpaper colours, a custom colour, reset. Picking one previews it live. */
export class ColourPanel extends Component {
    static template = "web_iantirta.ColourPanel";
    props = useProps({ colour: t.any() });

    setup() {
        this.orm = useService("orm");
        this.home = homeSettings;
        this.state = proxy({ groups: [], wallpaper: [], logo: [], selected: null, custom: "#0F53BA" });
        this.wallpaperUrl = null;
        onWillStart(async () => {
            const colour = this.props.colour;
            await loadCurrentColour(colour, this.orm);
            this.state.groups = await Promise.all(
                PRESETS.map(async (g) => ({ title: g.title, cards: await Promise.all(g.presets.map((p) => this.card(p.name, p.seed))) }))
            );
            this.state.selected = pickedSeed(colour);
            await Promise.all([this.loadWallpaper(), this.loadLogo()]);
        });
    }

    /** A card: its three tones (light) for the swatch. */
    async card(name, seed) {
        const { light } = await buildPalette(seedsFor(seed));
        return { name, seed, tones: [light.primary, light.secondary, light.tertiary] };
    }

    get showWallpaper() {
        return this.home.md_home_bg === "image";
    }

    /** Wallpaper cards follow the home picture (the designer may swap it meanwhile). */
    async loadWallpaper() {
        const url = this.home.md_home_bg === "image" ? this.home.md_home_bg_url || DEFAULT_IMAGES.home : null;
        if (url === this.wallpaperUrl) {
            return;
        }
        this.wallpaperUrl = url;
        this.state.wallpaper = url ? await this.imageCards(url) : [];
    }

    /** Up to 3 colours of the active company's logo (none for a logo without usable colour). */
    async loadLogo() {
        const id = user.activeCompany?.id;
        this.state.logo = id ? await this.imageCards(`/web/image/res.company/${id}/logo`) : [];
    }

    /** Cards for an image's colours (plus Soft/Deep variants of its main colour when it has few). */
    async imageCards(url) {
        const labels = { Soft: _t("Soft"), Deep: _t("Deep") };
        const choices = await imageSeedChoices(url, 3).catch(() => []);
        return Promise.all(choices.map((c) => this.card(labels[c.name] || c.name, c.seed)));
    }

    async choose(seed) {
        this.state.selected = seed;
        await chooseColour(this.props.colour, seed);
    }

    /** A random palette, shown as the custom colour so it can be tweaked from there. */
    async surprise() {
        let seed;
        do {
            seed = await randomSeed();
        } while (seed === this.state.selected);
        this.state.custom = seed;
        return this.choose(seed);
    }

    onCustom(ev) {
        this.state.custom = ev.target.value;
        return this.choose(ev.target.value);
    }
}
