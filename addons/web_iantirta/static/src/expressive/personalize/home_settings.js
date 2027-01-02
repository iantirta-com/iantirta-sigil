import { Component, onWillUnmount, proxy } from "@odoo/owl";
import { _t } from "@web/core/l10n/translation";
import { user } from "@web/core/user";
import { session } from "@web/session";
import { pageIsDark, previewPalette } from "@web_iantirta/expressive/color/palette_preview";

const { DateTime } = luxon;

/** Company home-screen settings (res.company md_home_*), delivered in session_info. Reactive: the live preview updates them. */
export const homeSettings = proxy({
    md_home_bg: "dynamic",
    md_home_greeting: true,
    md_home_show_date: true,
    md_home_show_search: true,
    md_home_icon_shape: "mix",
    md_home_icon_size: "m",
    md_home_show_names: true,
    md_home_bg_dim: 10,
    md_home_numbers_pos: "above",
    md_home_today_pos: "side",
    md_home_pinned_pos: "side",
    md_home_recent_pos: "side",
    md_home_panel_side: "right",
    md_home_arrange: "rows",
    md_home_section_order: "numbers,today,pinned,recent",
    ...session.md_home,
});

/**
 * The home's Numbers, Today, Pinned and Recent rows: "above" / "below" the apps, "side" (a panel beside them on wide
 * screens, above them on narrower ones) or "hidden". The user's own choice (res.users.settings md_*_pos,
 * empty = the company's), else the company's (md_home_*_pos).
 */
export const SECTIONS = ["numbers", "today", "pinned", "recent"];
// The designer's live preview of the user's choices ({numbers, today, pinned, recent, side, arrange, order, picks}: a value, or false for
// the company's), until Save or Cancel.
export const sectionPreview = proxy({});
const own = (key, field) => (key in sectionPreview ? sectionPreview[key] : user.settings?.[field]);
export const sectionPosition = (key) => own(key, `md_${key}_pos`) || homeSettings[`md_home_${key}_pos`] || "side";
export const panelSide = () => own("side", "md_panel_side") || homeSettings.md_home_panel_side || "right";
/** The Numbers cards this user can have ({key, label, menu}: home_numbers.py), then the ones shown: the picked ones, else the first. */
export const NUMBERS_MAX = 6;
export const availableNumbers = session.md_numbers || [];
export const shownNumbers = () => {
    const picks = (own("picks", "md_numbers") || "").split(",");
    const picked = availableNumbers.filter((n) => picks.includes(n.key));
    return picked.length ? picked : availableNumbers.slice(0, 4);
};
// Two or three sections above (or below) the apps: "rows" (one each) or "columns" (side by side in one row).
export const arrangement = () => own("arrange", "md_arrange") || homeSettings.md_home_arrange || "rows";
/** "today,pinned,recent" -> the section keys in that order (unknown keys dropped, missing ones appended). */
export const parseOrder = (value) => [...new Set([...(value || "").split(",").filter((k) => SECTIONS.includes(k)), ...SECTIONS])];
// The sections' order wherever they share a place.
export const sectionOrder = () => parseOrder(own("order", "md_section_order") || homeSettings.md_home_section_order);

// Light / dark preview: the scheme is a separate bundle (web.assets_web vs web.assets_web_dark, picked by the
// server). Load the other one ("_" redirects to its current version), then disable the served one.
const BUNDLE = /\/web\.assets_web(_dark)?\.(min\.)?css/;
const PREVIEW_ID = "o_md_scheme_preview";
// Code that copies colours out of the stylesheet (mobile bars) re-reads them on this event.
const announce = () => requestAnimationFrame(() => window.dispatchEvent(new CustomEvent("md-colors-changed")));
export function previewScheme(scheme) {
    const served = [...document.querySelectorAll("link[rel=stylesheet]")].find((l) => BUNDLE.test(l.getAttribute("href")) && l.id !== PREVIEW_ID);
    if (!served) {
        return;
    }
    const servedDark = BUNDLE.exec(served.getAttribute("href"))[1] === "_dark";
    const dark = scheme === "system" ? window.matchMedia("(prefers-color-scheme: dark)").matches : scheme === "dark";
    let preview = document.getElementById(PREVIEW_ID);
    if (!scheme || dark === servedDark) {
        if (preview || served.disabled) {
            preview?.remove();
            served.disabled = false;
            announce();
        }
        return;
    }
    if (!preview) {
        preview = Object.assign(document.createElement("link"), { id: PREVIEW_ID, rel: "stylesheet" });
        preview.addEventListener("load", () => {
            served.disabled = document.getElementById(PREVIEW_ID) === preview;
            announce();
        });
        preview.href = `/web/assets/_/web.assets_web${dark ? "_dark" : ""}.min.css`;
        served.after(preview);
    }
}

/** The designer's "Personal" choices, on this page: {scheme, classes: {class: on}, sections: (see sectionPreview)}. */
export function previewPersonal({ scheme, classes, sections }) {
    previewScheme(scheme);
    let changed = false;
    for (const [cls, on] of Object.entries(classes)) {
        changed ||= document.body.classList.contains(cls) !== on;
        document.body.classList.toggle(cls, on);
    }
    if (changed) {
        announce();
    }
    Object.assign(sectionPreview, sections);
}

// Settings' live preview (settings_ui.js) runs the real home in an iframe and posts the unsaved
// settings here. Same origin and from the parent only; the image URL can only be an upload or ours.
if (window.frameElement?.classList.contains("o_md_home_preview_frame")) {
    // A picture of the home, not a second app: inert stops clicks, but the home's own focus() calls
    // (EE's home menu re-focuses its input on each render) would steal the keyboard from the form.
    HTMLElement.prototype.focus = () => {};
    window.addEventListener("message", (ev) => {
        const fromParent = ev.origin === location.origin && ev.source === window.parent;
        if (fromParent && ev.data && "mdPalette" in ev.data) {
            const shown = ev.data.mdPalette;
            previewPalette(shown && shown.palette, pageIsDark(), shown && shown.seeds);
        }
        const values = fromParent && ev.data?.mdHomePreview;
        if (values) {
            const { md_personal, ...company } = values;
            if (md_personal) {
                previewPersonal(md_personal);
            }
            const url = company.md_home_bg_url;
            if (url && !/^(data:image\/[\w.+-]+;base64,[\w+/=]+|blob:https?:\/\/[\w.:-]+\/[\w-]+|\/web\/image\/[\w./?=&-]+)$/.test(url)) {
                company.md_home_bg_url = false;
            }
            Object.assign(homeSettings, company);
        }
    });
    window.parent.postMessage({ mdHomePreviewReady: true }, location.origin);
}

/** Image mode with nothing uploaded shows the theme's own pictures (res.company._md_login_settings too). */
export const DEFAULT_IMAGES = {
    home: "/web_iantirta/static/img/backgrounds/home.webp",
    login: "/web_iantirta/static/img/backgrounds/login.webp",
};

export const HOME_FIELDS = [
    "md_home_bg", "md_home_bg_color_1", "md_home_bg_color_2", "md_home_bg_dim", "md_home_greeting",
    "md_home_headline", "md_home_subtitle", "md_home_show_date", "md_home_show_clock", "md_home_show_search",
    "md_home_icon_shape", "md_home_icon_size", "md_home_show_names",
    "md_home_numbers_pos", "md_home_today_pos", "md_home_pinned_pos", "md_home_recent_pos", "md_home_panel_side", "md_home_arrange", "md_home_section_order",
];
/** Char fields only commit on change: callers overlay what is being typed. */
export const TYPED_FIELDS = ["md_home_headline", "md_home_subtitle"];

/**
 * An unsaved upload's base64 -> blob: URL. A data: URL of a big picture (several MB) is too long for
 * Chrome to paint as a CSS background; a blob: URL is short and the same-origin preview frames load it.
 * ponytail: blobs live until the page unloads, a few per design session.
 */
const uploads = new Map();
function uploadUrl(content) {
    if (!uploads.has(content)) {
        const bytes = Uint8Array.from(atob(content), (c) => c.charCodeAt(0));
        uploads.set(content, URL.createObjectURL(new Blob([bytes]))); // browsers sniff the real type
    }
    return uploads.get(content);
}

/** Binary value {content, checksum} -> URL: an unsaved upload has the content, a saved one its checksum. */
export function imageUrl(image, field, companyId) {
    return !image
        ? false
        : image.content
        ? uploadUrl(image.content)
        : `/web/image/res.company/${companyId || user.activeCompany.id}/${field}?unique=${image.checksum || ""}`;
}

/**
 * Company record data (settings form or the designer) -> homeSettings values.
 */
export function homeValues(data, typing = {}) {
    const values = Object.fromEntries(HOME_FIELDS.map((name) => [name, data[name]]));
    values.md_home_bg_url = imageUrl(data.md_home_bg_image, "md_home_bg_image", data.company_id?.id);
    return { ...values, ...typing };
}

/** data-* attributes for the home root (CE launcher / EE home menu); CSS in home_settings.scss. */
export function homeAttrs() {
    const s = homeSettings;
    const vars = [];
    // Free-text fields: only real colors reach the style attribute (no extra declarations).
    if (s.md_home_bg_color_1 && CSS.supports("color", s.md_home_bg_color_1)) {
        vars.push(`--md-home-c1: ${s.md_home_bg_color_1}`);
    }
    if (s.md_home_bg_color_2 && CSS.supports("color", s.md_home_bg_color_2)) {
        vars.push(`--md-home-c2: ${s.md_home_bg_color_2}`);
    }
    const bg = s.md_home_bg;
    if (bg === "image") {
        vars.push(`--md-home-img: url("${s.md_home_bg_url || DEFAULT_IMAGES.home}")`, `--md-home-dim: ${s.md_home_bg_dim / 100}`);
    }
    return {
        bg,
        // The built-in picture is light: keep the normal text colours on it (home_settings.scss).
        img: bg === "image" && !s.md_home_bg_url && "default",
        shape: s.md_home_icon_shape,
        size: s.md_home_icon_size,
        names: s.md_home_show_names ? "1" : "0",
        style: vars.join("; "),
    };
}

export const LOGIN_FIELDS = ["md_login_bg", "md_login_bg_dim"];

/**
 * Company record data -> what the sign-in preview frame applies. Mirrors res.company._md_login_settings:
 * "same as home" borrows the home's mode, image, dim and colours; image without a picture is the default one.
 */
export function loginValues(data) {
    const same = data.md_login_bg === "home";
    const img = same
        ? imageUrl(data.md_home_bg_image, "md_home_bg_image", data.company_id?.id)
        : imageUrl(data.md_login_bg_image, "md_login_bg_image", data.company_id?.id);
    const bg = same ? data.md_home_bg : data.md_login_bg;
    return {
        bg,
        img: img || DEFAULT_IMAGES[same ? "home" : "login"],
        dim: same ? data.md_home_bg_dim : data.md_login_bg_dim,
        c1: same && data.md_home_bg_color_1,
        c2: same && data.md_home_bg_color_2,
    };
}

export function greeting(hour = DateTime.now().hour) {
    const name = user.name.split(" ")[0];
    return hour < 12
        ? _t("Good morning, %s", name)
        : hour < 18
        ? _t("Good afternoon, %s", name)
        : _t("Good evening, %s", name);
}

/** Greeting, custom headline/subtitle, date and clock. The clock re-renders once a minute (text only). */
export class HomeHeader extends Component {
    static template = "web_iantirta.HomeHeader";

    setup() {
        this.s = homeSettings;
        this.greeting = greeting();
        this.state = proxy({ now: DateTime.now() });
        // Always ticking: the clock can be switched on live (preview).
        let timer = setTimeout(() => {
            this.state.now = DateTime.now();
            timer = setInterval(() => (this.state.now = DateTime.now()), 60000);
        }, (60 - this.state.now.second) * 1000);
        onWillUnmount(() => {
            clearTimeout(timer);
            clearInterval(timer);
        });
    }

    get date() {
        return this.state.now.toLocaleString(DateTime.DATE_HUGE);
    }

    get time() {
        return this.state.now.toLocaleString(DateTime.TIME_SIMPLE);
    }

    get hasContent() {
        const s = this.s;
        return s.md_home_greeting || s.md_home_headline || s.md_home_subtitle || s.md_home_show_date || s.md_home_show_clock;
    }
}
