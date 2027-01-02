const STYLE_ID = "o_md_palette_preview";
const FRAMES = "iframe.o_md_home_preview_frame, iframe.o_md_login_preview_frame";
let shown = null; // {palette, seeds} on show: preview frames that load later ask for it

// The page shows the dark bundle when its stylesheet is the dark one (md_color_scheme_service).
export const pageIsDark = () => !!document.querySelector('link[href*="web.assets_web_dark"]');

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const mix = (a, b, w) => a.map((x, i) => Math.round(x * w + b[i] * (1 - w)));
// The wallpaper tone of a role: md-home-fill in scss/home_backgrounds.scss (keep in step).
function fill(role, deep, roles, dark) {
    const i = role.indexOf("-fixed");
    if (i < 0) {
        return hex(roles[role]);
    }
    const container = hex(roles[`${role.slice(0, i)}-container`]);
    if (dark) {
        return mix(container, hex(roles.surface), deep);
    }
    return role.includes("-fixed-dim") ? mix(hex(roles[role]), container, 0.55) : hex(roles[role]);
}

/** The image of each comma-separated layer of a background value ("none" for a lone colour). */
function images(bg) {
    const out = [];
    let depth = 0, quote = "", layer = "", open = true;
    for (const ch of bg + ",") {
        if (!quote && !depth && ch === ",") {
            out.push(/^(url|[\w-]*gradient)\(/.test(layer) ? layer : "none");
            [layer, open] = ["", true];
            continue;
        }
        if (!quote && !depth && ch === " ") {
            open = !layer;
            continue;
        }
        if (quote) {
            quote = ch === quote ? "" : quote;
        } else if (ch === '"' || ch === "'") {
            quote = ch;
        } else if (ch === "(" || ch === ")") {
            depth += ch === "(" ? 1 : -1;
        }
        layer += open ? ch : "";
    }
    return out.join(", ");
}

/**
 * The wallpaper art of the loaded stylesheets in a palette's colours: [[selector, background-image]].
 * The art is SVG data URLs with the colours baked in at compile time (CSS variables don't reach
 * them), each tagged data-r='role role' (home_backgrounds.scss), so its colours are redone from roles.
 */
export function wallpaperArt(roles, dark) {
    const art = [];
    const walk = (list) => {
        for (const rule of list) {
            const bg = rule.selectorText?.includes("data-md-home-bg") ? rule.style.getPropertyValue("background") : "";
            if (bg.includes("data-r=")) {
                const css = images(bg).replace(/data-r='([\w -]+)'([^"]*)/g, (all, tags, rest) => {
                    const colours = tags.split(" ").map((r, i) => fill(r, [0.58, 0.3][i], roles, dark));
                    return `data-r='${tags}'` + rest.replace(/rgb\([^)]*\)/g, () => `rgb(${colours.shift()})`);
                });
                art.push([rule.selectorText, css]);
            } else if (rule.cssRules) {
                walk(rule.cssRules);
            }
        }
    };
    for (const sheet of document.styleSheets) {
        if (!sheet.disabled) {
            try {
                walk(sheet.cssRules);
            } catch {} // a stylesheet from another origin
        }
    }
    return art;
}

/**
 * Approximate live preview of a palette (from buildPalette) on the page behind the designer: the
 * --md-sys-color-* tokens, plus the compiled brand colors (primary and secondary buttons, checkboxes,
 * --bs-primary) and the wallpapers' drawn art (wallpaperArt) that CSS variables alone would leave unchanged.
 * Save gives the exact compiled result. The phone and sign-in previews get the same palette.
 * @param {object|null} palette null removes the preview
 * @param {boolean} isDark which of the palette's two schemes the page shows
 * @param {{primary: string}} [seeds] light brand = the seed (as the compiled $md-brand)
 */
export function previewPalette(palette, isDark, seeds) {
    let style = document.getElementById(STYLE_ID);
    shown = palette && { palette, seeds };
    document.querySelectorAll(FRAMES).forEach((frame) => sendPalette(frame.contentWindow));
    if (!palette) {
        style?.remove();
        return;
    }
    const roles = palette[isDark ? "dark" : "light"];
    const brand = isDark ? roles.primary : seeds?.primary || roles["primary-container"];
    const tokens = Object.entries(roles).map(([role, hex]) => `--md-sys-color-${role}: ${hex};`).join("");
    const hover = (c) => `color-mix(in srgb, ${c} 92%, ${roles["on-primary"]})`;
    const btn = (bg, fg) =>
        `--btn-bg: ${bg}; --btn-border-color: ${bg}; --btn-color: ${fg}; --btn-hover-bg: ${hover(bg)}; ` +
        `--btn-hover-border-color: ${hover(bg)}; --btn-hover-color: ${fg}; --btn-active-bg: ${hover(bg)}; ` +
        `--btn-active-border-color: ${hover(bg)}; --btn-active-color: ${fg};`;
    const css =
        `:root { ${tokens} --bs-primary: ${brand}; }` +
        `.btn-primary { ${btn(brand, roles["on-primary"])} }` +
        `.btn-secondary { ${btn(roles["secondary-container"], roles["on-secondary-container"])} }` +
        `.form-check-input:checked { background-color: ${brand}; border-color: ${brand}; }` +
        wallpaperArt(roles, isDark).map(([selector, image]) => `${selector} { background-image: ${image}; }`).join("");
    if (!style) {
        style = Object.assign(document.createElement("style"), { id: STYLE_ID });
        document.head.append(style);
    }
    style.textContent = css;
}

/** Tell a preview frame (phone, sign-in page) the palette on show, if any: its own page applies it. */
export function sendPalette(win) {
    win?.postMessage({ mdPalette: shown }, location.origin);
}
