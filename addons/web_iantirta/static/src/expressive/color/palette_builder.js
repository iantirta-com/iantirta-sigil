import { ROLES, loadMcu } from "@web_iantirta/expressive/color/scheme";

// Browser port of tools/gen_palette.mjs (one edition): same variant (fidelity), role list and custom colors,
// so a palette built here has the shape of the shipped palette.scss and compiles through the same maps.
export const DEFAULT_SEEDS = {
    community: { primary: "#0F53BA", tertiary: '#1A4D2E' },
    enterprise: { primary: "#714b67", tertiary: "#017e84" },
};
export const CUSTOM_COLORS = {
    community: { success: "#28a745", warning: "#ffac00", info: "#17a2b8" },
    enterprise: { success: "#00a945", warning: "#f59e0b", info: "#17a2b8" },
};
// Contrast levels (per-user, body.o_md_contrast_*): MCU's contrastLevel, MCU roles only (as gen_palette).
export const CONTRASTS = { medium: 0.5, high: 1 };
const NEUTRAL_TONES = [0, 4, 6, 10, 12, 17, 20, 22, 24, 30, 40, 50, 60, 70, 80, 87, 90, 92, 94, 95, 96, 98, 99, 100];
const CUSTOM_ROLES = ["", "on-", "", "on-"].map((p, i) => (name) => p + name + ["", "", "-container", "-container"][i]);
const camel = (s) => s.replace(/-(\w)/g, (_, c) => c.toUpperCase());

/** The edition this module runs in: its palette is the one whose custom colors apply. */
const edition = () => (odoo.info?.isEnterprise ? "enterprise" : "community");

/** @returns {Promise<{light, dark, neutral, "neutral-variant"}>} */
export async function buildPalette(seeds) {
    const M = await loadMcu();
    const hex = (argb) => M.hexFromArgb(argb).toLowerCase();
    const dyn = new M.MaterialDynamicColors();
    const out = {};
    const makeScheme = (isDark, contrastLevel) =>
        new M.DynamicScheme({
            sourceColorHct: M.Hct.fromInt(M.argbFromHex(seeds.primary)),
            variant: M.Variant.FIDELITY,
            contrastLevel,
            isDark,
            specVersion: "2025",
            tertiaryPalette: seeds.tertiary ? M.TonalPalette.fromInt(M.argbFromHex(seeds.tertiary)) : undefined,
        });
    const rolesOf = (scheme) => Object.fromEntries(ROLES.map((r) => [r, hex(dyn[camel(r)]().getArgb(scheme))]));
    for (const mode of ["light", "dark"]) {
        const scheme = makeScheme(mode === "dark", 0);
        const roles = (out[mode] = rolesOf(scheme));
        for (const [level, c] of Object.entries(CONTRASTS)) {
            out[mode + "-" + level] = rolesOf(makeScheme(mode === "dark", c));
        }
        for (const [name, value] of Object.entries(CUSTOM_COLORS[edition()])) {
            const g = M.customColor(M.argbFromHex(seeds.primary), { name, value: M.argbFromHex(value), blend: true })[mode];
            [g.color, g.onColor, g.colorContainer, g.onColorContainer].forEach((argb, i) => {
                roles[CUSTOM_ROLES[i](name)] = hex(argb);
            });
        }
        if (mode === "light") {
            out.neutral = Object.fromEntries(NEUTRAL_TONES.map((t) => [t, hex(scheme.neutralPalette.tone(t))]));
            out["neutral-variant"] = Object.fromEntries(NEUTRAL_TONES.map((t) => [t, hex(scheme.neutralVariantPalette.tone(t))]));
        }
    }
    return out;
}

// Odoo's JS minifier (rjsmin) mangles ": " inside template literals, so the SCSS is built with plain strings.
const kv = (k, v) => k + ": " + v;

/** SCSS for $md-seeds / $md-palettes, the palette written under both edition keys so either module compiles. */
export function paletteScss(seeds, palette) {
    const quoted = (k) => "'" + k + "'";
    const map = (obj, quote) =>
        Object.entries(obj).map(([k, v]) => "            " + kv(quote ? quoted(k) : k, v) + ",").join("\n");
    // Enterprise reads a tertiary seed (its action colour): without one, take the palette's own.
    const full = { primary: seeds.primary, tertiary: seeds.tertiary || palette.light["tertiary-container"] };
    const seedLine = (n) =>
        "    " + kv(quoted(n), "(" + Object.entries(full).map(([k, v]) => kv(quoted(k), v)).join(", ") + "),");
    const block = (n) =>
        [
            "    " + kv(quoted(n), "("),
            ...["light", "dark", "light-medium", "light-high", "dark-medium", "dark-high", "neutral", "neutral-variant"].map(
                (k) => "        " + kv(quoted(k), "(") + "\n" + map(palette[k], !k.startsWith("neutral")) + "\n        ),"
            ),
            "    ),",
        ].join("\n");
    const names = ["community", "enterprise"];
    return (
        "$md-seeds" + kv("", "(\n") + names.map(seedLine).join("\n") + "\n) !default;\n\n" +
        "$md-palettes" + kv("", "(\n") + names.map(block).join("\n") + "\n) !default;\n"
    );
}

/**
 * Top `count` source colors of an image (quantize + score, like Android's wallpaper colors).
 * @returns {Promise<string[]>} "#rrggbb" list, possibly empty
 */
export async function seedsFromImage(src, count = 3) {
    const M = await loadMcu();
    const img = new Image();
    img.src = src;
    await img.decode();
    const size = 128; // thin logo strokes blur to grey at 64
    const canvas = Object.assign(document.createElement("canvas"), { width: size, height: size });
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, size, size);
    const data = ctx.getImageData(0, 0, size, size).data;
    const pixels = [];
    for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3] > 127) {
            pixels.push(M.argbFromRgb(data[i], data[i + 1], data[i + 2]));
        }
    }
    return M.Score.score(M.QuantizerCelebi.quantize(pixels, 128), { desired: count, fallbackColorArgb: 0, filter: true })
        .filter(Boolean)
        .map((argb) => M.hexFromArgb(argb));
}

/**
 * Up to `count` palette choices for an image: its distinct colours first, then (when it has fewer)
 * a Soft (half chroma) and a Deep (15 tones darker) variant of its main colour.
 * @returns {Promise<{seed: string, name: string}[]>} name: the hex, or "Soft"/"Deep"
 */
export async function imageSeedChoices(src, count = 3) {
    const M = await loadMcu();
    const seeds = await seedsFromImage(src, count);
    const choices = seeds.map((seed) => ({ seed, name: seed }));
    if (seeds.length && choices.length < count) {
        const main = M.Hct.fromInt(M.argbFromHex(seeds[0]));
        const variants = [
            ["Soft", M.Hct.from(main.hue, main.chroma / 2, main.tone)],
            ["Deep", M.Hct.from(main.hue, main.chroma, Math.max(main.tone - 15, 10))],
        ];
        for (const [name, hct] of variants) {
            const seed = M.hexFromArgb(hct.toInt());
            if (choices.length < count && !choices.some((c) => c.seed === seed)) {
                choices.push({ seed, name });
            }
        }
    }
    return choices;
}

/** A random seed that always makes a readable palette: any hue, mid chroma and tone (FIDELITY keeps them). */
export async function randomSeed(random = Math.random) {
    const M = await loadMcu();
    const hct = M.Hct.from(random() * 360, 36 + random() * 44, 32 + random() * 20);
    return M.hexFromArgb(hct.toInt()).toLowerCase();
}
