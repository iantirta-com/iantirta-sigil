import { loadJS } from "@web/core/assets";

// Minimal IIFE build of @material/material-color-utilities (Apache-2.0), loaded on demand only:
// computed schemes are cached, so most page loads never fetch it. Reused by P4 (custom brand color).
const MCU_URL =
    "/web_iantirta/static/lib/material_color_utilities/material_color_utilities.min.js";

// Same role list as tools/gen_palette.mjs (keys of the --md-sys-color-* tokens).
export const ROLES = [
    "primary", "on-primary", "primary-container", "on-primary-container",
    "primary-fixed", "primary-fixed-dim", "on-primary-fixed", "on-primary-fixed-variant",
    "secondary", "on-secondary", "secondary-container", "on-secondary-container",
    "secondary-fixed", "secondary-fixed-dim", "on-secondary-fixed", "on-secondary-fixed-variant",
    "tertiary", "on-tertiary", "tertiary-container", "on-tertiary-container",
    "tertiary-fixed", "tertiary-fixed-dim", "on-tertiary-fixed", "on-tertiary-fixed-variant",
    "error", "on-error", "error-container", "on-error-container",
    "surface", "on-surface", "surface-variant", "on-surface-variant",
    "surface-container-lowest", "surface-container-low", "surface-container",
    "surface-container-high", "surface-container-highest", "surface-dim", "surface-bright", "surface-tint",
    "inverse-surface", "inverse-on-surface", "inverse-primary", "outline", "outline-variant", "shadow", "scrim",
];
// Categorical chart hues, harmonized toward the seed so every app's charts feel of a piece.
// Yellow last: at one mid tone it turns olive.
const CHART_HUES = ["#4285f4", "#fa7b17", "#a142f4", "#34a853", "#ea4335", "#24c1e0", "#f538a0", "#fbbc04"];

const camel = (s) => s.replace(/-(\w)/g, (_, c) => c.toUpperCase());

export async function loadMcu() {
    await loadJS(MCU_URL);
    return window.MaterialColorUtilities;
}

/**
 * Full M3 scheme (contrast 0) for a seed color.
 * @param {string} hex seed, e.g. "#00a09d"
 * @param {boolean} isDark
 * @param {"tonalSpot"|"fidelity"} [variant]
 * @param {number} [contrastLevel] 0 standard, 0.5 medium, 1 high
 * @returns {Promise<Record<string, string>>} role (e.g. "secondary-container") -> "#rrggbb"
 */
export async function schemeFromSeed(hex, isDark, variant = "tonalSpot", contrastLevel = 0) {
    const M = await loadMcu();
    const Scheme = variant === "fidelity" ? M.SchemeFidelity : M.SchemeTonalSpot;
    const scheme = new Scheme(M.Hct.fromInt(M.argbFromHex(hex)), isDark, contrastLevel);
    const dyn = new M.MaterialDynamicColors();
    return Object.fromEntries(ROLES.map((r) => [r, M.hexFromArgb(dyn[camel(r)]().getArgb(scheme))]));
}

/**
 * Chart series colors: the seed first, then harmonized hues (skipping ones too close to the seed),
 * all at one tone so they read as a set (tone 55 light / 75 dark).
 */
export async function chartColorsFromSeed(hex, isDark) {
    const M = await loadMcu();
    const seed = M.argbFromHex(hex);
    const seedHue = M.Hct.fromInt(seed).hue;
    const tone = isDark ? 75 : 55;
    const toTone = (argb) => {
        const hct = M.Hct.fromInt(argb);
        return M.hexFromArgb(M.Hct.from(hct.hue, Math.max(hct.chroma, 48), tone).toInt());
    };
    const others = CHART_HUES.map((h) => M.Blend.harmonize(M.argbFromHex(h), seed)).filter((argb) => {
        const d = Math.abs(M.Hct.fromInt(argb).hue - seedHue) % 360;
        return Math.min(d, 360 - d) > 25;
    });
    return [seed, ...others].map(toTone);
}

/**
 * Wallpaper-style source color of an image (app icon): quantize + score, like Android.
 * @returns {Promise<string|null>} "#rrggbb", or null when the image has no usable color
 */
export async function seedFromImage(src) {
    const M = await loadMcu();
    const img = new Image();
    img.src = src;
    await img.decode();
    const size = 64;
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
    const [seed] = M.Score.score(M.QuantizerCelebi.quantize(pixels, 128), {
        desired: 1,
        fallbackColorArgb: 0,
        filter: true,
    });
    return seed ? M.hexFromArgb(seed) : null;
}
