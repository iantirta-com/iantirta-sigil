import { browser } from "@web/core/browser/browser";
import { cookie } from "@web/core/browser/cookie";
import { registry } from "@web/core/registry";
import { isExpressive } from "@web_iantirta/expressive/core/expressive";
import { chartColorsFromSeed, schemeFromSeed, seedFromImage } from "./scheme";

/**
 * Per-app dynamic color (Android-wallpaper style): the current app's icon gives a seed, MCU turns it
 * into a TonalSpot scheme, written as --md-sys-color-* overrides on the app's content (plus anything
 * the rail's active indicator/item and anything marked .o_md_app_tinted). Odoo's compiled brand colors (filled
 * CTAs, links, focus) are untouched: only the CSS-var-driven M3 roles take the app tint.
 */
const SCOPE = [".o_action_manager", ".o_md_rail_indicator", ".o_md_rail_item[aria-current]", ".o_md_app_tinted", ".o_navbar", ".o_md_bottom_nav"]
    .map((s) => `.o_md_expressive ${s}`)
    .join(", ");
const CACHE = "o_md_app_color.v3"; // ponytail: bump on MCU/scheme changes; never pruned (a few KB per app)

let current = { roles: null, chart: null };
/** Target colors of the current app ({roles: {role: hex}|null, chart: hex[]}). Not mid-transition values. */
export function getAppColors() {
    return current;
}

// The cookie picks the served bundle (ir_http.color_scheme); the computed style can still be the
// previous scheme's while the new stylesheet loads (light roles on a dark page after a switch).
const isDark = () =>
    (cookie.get("color_scheme") || getComputedStyle(document.documentElement).colorScheme) === "dark";

/** Brand primary of the page (root tokens, never app-tinted), as hex for MCU. Read once: it forces a style recalc. */
let brandSeed;
function defaultSeed() {
    return (brandSeed ??= readBrandSeed());
}
function readBrandSeed() {
    const value = getComputedStyle(document.documentElement).getPropertyValue("--md-sys-color-primary").trim();
    const rgb = value.match(/\d+/g);
    return value.startsWith("#") || !rgb ? value : "#" + rgb.slice(0, 3).map((n) => (+n).toString(16).padStart(2, "0")).join("");
}

function cached(key, compute) {
    const k = `${CACHE}:${key}`;
    const hit = browser.localStorage.getItem(k);
    if (hit !== null) {
        return Promise.resolve(JSON.parse(hit));
    }
    return compute().then((value) => {
        browser.localStorage.setItem(k, JSON.stringify(value ?? null));
        return value ?? null;
    });
}

// Odoo's own normalization (menu_providers.js): raw base64, "P..." is an SVG.
// With Material app icons on, the seed is still Odoo's original icon (mdIconSource, ir_ui_menu).
function normalizedIcon(app) {
    const src = app.mdIconSource || app.webIconData;
    if (src && !src.startsWith("data:image") && !src.startsWith("/")) {
        return (src.startsWith("P") ? "data:image/svg+xml;base64," : "data:image/png;base64,") + src.replace(/\s/g, "");
    }
    return src;
}

function seedOf(app) {
    const src = normalizedIcon(app);
    if (src) {
        return cached(`seed:${app.xmlid}:${src.length}`, () => seedFromImage(src).catch(() => null));
    }
    // Font-icon apps ("icon,color,background"): the background is the app color.
    const bg = (app.webIcon || "").split(",")[2];
    return Promise.resolve(/^#[0-9a-f]{6}$/i.test(bg || "") ? bg : null);
}

export const appColorService = {
    dependencies: ["action", "menu"],
    start(env, { action, menu }) {
        if (!isExpressive()) {
            return { getAppColors };
        }
        const style = document.head.appendChild(document.createElement("style"));
        style.id = "o_md_app_color";
        const dark = isDark();
        // The user's contrast level (body.o_md_contrast_*, server-side): the app tint follows it.
        const level = ["medium", "high"].find((l) => document.body.classList.contains(`o_md_contrast_${l}`));
        const mode = (dark ? "dark" : "light") + (level ? `-${level}` : "");
        let token = 0;
        let shown; // app on screen (null: home / no app), undefined before the first apply

        function write(roles, chart, seed) {
            current = { roles, chart, seed };
            const css = roles
                ? `${SCOPE} {${Object.entries(roles).map(([r, c]) => `--md-sys-color-${r}:${c};`).join("")}}`
                : "";
            // Each write restyles the whole action manager (inherited colors): only on change. The palette
            // snaps: page transitions fade it in; interpolating 47 inherited roles restyled the whole
            // page every frame (no transition on big pages).
            if (style.textContent !== css) {
                style.textContent = css;
            }
            document.body.dataset.mdAppSeed = seed || "";
        }

        /** Cached palette of `app`, synchronously, or undefined on a cache miss. */
        function cachedPalette(app) {
            const get = (k) => {
                const hit = browser.localStorage.getItem(`${CACHE}:${k}`);
                return hit === null ? undefined : JSON.parse(hit);
            };
            let seed = null;
            if (app) {
                const bg = (app.webIcon || "").split(",")[2];
                seed = normalizedIcon(app)
                    ? get(`seed:${app.xmlid}:${normalizedIcon(app).length}`)
                    : /^#[0-9a-f]{6}$/i.test(bg || "") ? bg : null;
            }
            if (seed === undefined) {
                return;
            }
            const chartSeed = seed || defaultSeed() || null;
            const roles = seed ? get(`scheme:${seed}:${mode}`) : null;
            const chart = chartSeed ? get(`chart:${chartSeed}:${mode}`) : null;
            return roles === undefined || chart === undefined ? undefined : [roles, chart, seed];
        }

        /** Palette of `app`, worked out on its first use and cached: [roles, chart, seed]. */
        async function buildFor(app) {
            const seed = (app && (await seedOf(app))) || null;
            const chartSeed = seed || defaultSeed() || null;
            const [roles, chart] = await Promise.all([
                seed ? cached(`scheme:${seed}:${mode}`, () => schemeFromSeed(seed, dark, "tonalSpot", { medium: 0.5, high: 1 }[level] || 0)) : null,
                chartSeed ? cached(`chart:${chartSeed}:${mode}`, () => chartColorsFromSeed(chartSeed, dark)) : null,
            ]);
            return [roles, chart, seed];
        }

        async function apply(home = action.currentController?.action.tag === "menu") {
            // Home (CE launcher / EE home menu, both the "menu" tag) shows the brand palette.
            const app = home ? null : menu.getCurrentApp() || null;
            if (app === shown) {
                return;
            }
            shown = app;
            const mine = ++token;
            // Cache hit: write synchronously, in the same style pass as the newly mounted view
            // (an async write landed after a forced layout and restyled the whole new page twice).
            const hit = cachedPalette(app);
            if (hit) {
                return write(...hit);
            }
            const palette = await buildFor(app);
            if (mine === token) {
                write(...palette);
            }
        }

        const run = () => apply().catch((e) => console.warn("Expressive app color:", e));
        // Re-tint once the new action is on screen, not when an app switch picks its menu (Odoo
        // sets the app right before mounting the action): the old page would re-tint, then fade out.
        // Some loads set the app only after mounting (action URLs): those apply on APP-CHANGED.
        let updating = false;
        env.bus.addEventListener("ACTION_MANAGER:UPDATE", () => (updating = true));
        env.bus.addEventListener("ACTION_MANAGER:UI-UPDATED", () => {
            updating = false;
            run();
        });
        // Page transitions (transitions.js) announce the patch: write the new palette just before it,
        // so the new page is styled once (not once with the old palette, then again after mount).
        env.bus.addEventListener("MD:VIEW-WILL-PATCH", ({ detail }) =>
            apply(detail.home).catch((e) => console.warn("Expressive app color:", e))
        );
        env.bus.addEventListener("MENUS:APP-CHANGED", () => queueMicrotask(() => !updating && run()));
        env.bus.addEventListener("HOME-MENU:TOGGLED", run);
        // An app's first opening: work its colours out from the click, while its page loads, or the page starts in the old ones.
        document.addEventListener(
            "click",
            (ev) => {
                const xmlid = ev.target.closest?.("[data-menu-xmlid]")?.dataset.menuXmlid;
                const app = xmlid && menu.getApps().find((a) => a.xmlid === xmlid);
                app && !cachedPalette(app) && buildFor(app).catch(() => {});
            },
            true
        );
        run();
        return { getAppColors };
    },
};

registry.category("services").add("md_app_color", appColorService);
