import { Component, onMounted, onWillUnmount, proxy, signal, t, useEffect, useListener, useProps } from "@odoo/owl";
import { _t } from "@web/core/l10n/translation";
import { registry } from "@web/core/registry";
import { browser } from "@web/core/browser/browser";
import { user } from "@web/core/user";
import { useService } from "@web/core/utils/hooks";
import { useSortable } from "@web/core/utils/sortable_owl";
import { Record } from "@web/model/record";
import { Field } from "@web/views/fields/field";
import { AppIconsGrid, AppIconsSwitches, iconPrefs, iconPrefsChanged, restoreIconPrefs } from "@web_iantirta/components/app_icons/app_icons";
import { previewPalette } from "@web_iantirta/expressive/color/palette_preview";
import { ColourPanel, newColourState } from "@web_iantirta/expressive/personalize/colour_panel";
import { HomeFrame } from "@web_iantirta/expressive/personalize/settings_ui";
import { SPEEDS, demoMotion } from "@web_iantirta/expressive/transitions/transitions";
import { LooksPanel } from "@web_iantirta/expressive/personalize/looks";
import { LoginPreviewFrame } from "@web_iantirta/expressive/personalize/login_preview";
import {
    NUMBERS_MAX,
    availableNumbers,
    HOME_FIELDS,
    LOGIN_FIELDS,
    SECTIONS,
    TYPED_FIELDS,
    homeSettings,
    homeValues,
    loginValues,
    parseOrder,
    previewPersonal,
    previewScheme,
    sectionPreview,
} from "@web_iantirta/expressive/personalize/home_settings";

/**
 * Design mode for the home screen (CE launcher / EE home menu): the real home shrinks into a preview
 * card, a side sheet edits the company's md_home_* fields and every change shows on that card.
 * CSS (home_designer.scss) animates everything from the `o_md_home_design` body class.
 */

const OPEN_FLAG = "md_open_designer"; // Settings > "Open designer" asks the home to open design mode
const BODY_CLASS = "o_md_home_design";
const STAGE_CLASS = "o_md_design_stage"; // the stage (App Icons grid, sign-in or phone preview) takes the card's place
// The company's look (administrators), then the user's own settings ("Personal", everyone).
const COMPANY_TABS = [
    { id: "background", label: _t("Background"), icon: "image" },
    { id: "icons", label: _t("Icons"), icon: "apps" },
    { id: "text", label: _t("Text"), icon: "title" },
    { id: "login", label: _t("Sign-in"), icon: "login" },
    { id: "colours", label: _t("Colours"), icon: "palette" },
];
const YOU = "you"; // the "Personal" scope (a tab id in ui.tab, without a tab of its own)
// The user's settings edited in "Personal" (res.users, user_writeable). Enterprise has its own light/dark.
const schemeField = () => ("color_scheme" in (user.settings || {}) ? "color_scheme" : "md_color_scheme");
// Home sections: empty = the company's (md_home_*_pos / md_home_panel_side / md_home_arrange / md_home_section_order).
const LAYOUT_FIELDS = ["md_numbers_pos", "md_today_pos", "md_pinned_pos", "md_recent_pos", "md_panel_side", "md_arrange", "md_section_order"];
const USER_FIELDS = ["md_contrast", "md_text_size", "md_density", "md_motion", "md_motion_speed", "md_cursor", "md_nearby", "md_expressive_layout", "md_today_show", "md_numbers", ...LAYOUT_FIELDS];
// Body classes the "Personal" choices preview live (the rest shows after Save, which reloads).
const previewClasses = (data) => ({
    o_md_contrast_medium: data.md_contrast === "medium",
    o_md_contrast_high: data.md_contrast === "high",
    o_md_text_small: data.md_text_size === "small",
    o_md_text_large: data.md_text_size === "large",
    o_md_density_compact: data.md_density === "compact",
    o_md_motion_expressive: data.md_motion === "expressive",
    o_md_cursor: data.md_cursor === "material",
    o_md_nearby: data.md_nearby === "on",
    ...Object.fromEntries(Object.keys(SPEEDS).map((speed) => [`o_md_speed_${speed}`, data.md_motion_speed === speed])),
});
const HOME_ROOT = ".o_md_launcher, .o_home_menu";
const PANEL_WIDTH = 400;
const GUTTER = 24;
const DEVICE_BAR = 64; // under the preview (desktop): the Desktop / Phone switch
const SHEET_BREAKPOINT = 768; // the rail (and so the side layout) starts at md
const SHEET_HEIGHT = 0.6; // bottom sheet, share of the viewport
const EXIT_MS = 650; // longer than the slow spring (567ms) the transitions use

// Settings' "Open designer": go to the home (a "menu" action on CE and EE), where useHomeDesigner opens it.
registry.category("actions").add("md_open_designer", () => {
    sessionStorage.setItem(OPEN_FLAG, "1");
    return "menu";
});

/** What the "Personal" choices preview (here and in the phone frame, see previewPersonal). */
const personalValues = (data) => ({
    scheme: data[schemeField()],
    classes: previewClasses(data),
    sections: { ...Object.fromEntries(SECTIONS.map((key) => [key, data[`md_${key}_pos`]])), side: data.md_panel_side, arrange: data.md_arrange, order: data.md_section_order, picks: data.md_numbers },
});

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Scale/offset that fit the home's layout box into the room left of (or above) the sheet. */
function fitHome() {
    const root = document.querySelector(HOME_ROOT);
    if (!root) {
        return;
    }
    // The parent is not transformed: its corner is where the home sits untouched.
    const origin = root.parentElement.getBoundingClientRect();
    const [vw, vh] = [window.innerWidth, window.innerHeight];
    const sheet = vw < SHEET_BREAKPOINT;
    const box = sheet
        ? { x: 16, y: 16, w: vw - 32, h: vh * (1 - SHEET_HEIGHT) - 24 }
        : { x: GUTTER, y: GUTTER, w: vw - PANEL_WIDTH - GUTTER * 3, h: vh - GUTTER * 2 - DEVICE_BAR };
    const scale = Math.min(box.w / root.offsetWidth, box.h / root.offsetHeight);
    const style = document.body.style;
    style.setProperty("--md-design-scale", scale);
    // The card's size on screen, and the box it sits in (the icons grid fills the same box).
    style.setProperty("--md-design-w", `${root.offsetWidth * scale}px`);
    style.setProperty("--md-design-h", `${root.offsetHeight * scale}px`);
    for (const [k, v] of Object.entries(box)) {
        style.setProperty(`--md-design-box-${k}`, `${v}px`);
    }
    style.setProperty("--md-design-x", `${box.x + (box.w - root.offsetWidth * scale) / 2 - origin.left}px`);
    style.setProperty("--md-design-y", `${box.y + (box.h - root.offsetHeight * scale) / 2 - origin.top}px`);
}

/**
 * For a home component: `designer.canEdit` (show the Edit button) and `designer.open()`.
 * Pass the Edit button's ref so focus returns to it.
 */
export function useHomeDesigner(buttonRef) {
    const overlay = useService("overlay");
    const menu = useService("menu");
    let session = null; // {snapshot, remove, timer} while the designer is shown
    const onResize = () => fitHome();

    const finish = () => {
        session.remove();
        session = null;
        buttonRef()?.focus({ preventScroll: true });
    };
    const close = (saved, immediate = false) => {
        if (!session || session.closing) {
            return;
        }
        session.closing = true;
        if (!saved) {
            for (const [cls, on] of Object.entries(session.classes)) {
                document.body.classList.toggle(cls, on);
            }
            previewScheme(null);
            for (const key of [...SECTIONS, "side", "arrange", "order", "picks"]) {
                delete sectionPreview[key];
            }
            Object.assign(homeSettings, session.snapshot);
            restoreIconPrefs(session.icons, menu);
            previewPalette(null);
        }
        document.body.classList.remove(BODY_CLASS);
        window.removeEventListener("resize", onResize);
        if (immediate || reducedMotion()) {
            finish();
        } else {
            session.timer = setTimeout(finish, EXIT_MS);
        }
    };

    // The home can go away while designing (navigation): leave nothing behind.
    onWillUnmount(() => {
        if (session) {
            clearTimeout(session.timer);
            session.closing = false;
            close(false, true);
        }
    });

    const open = () => {
        if (session) {
            return;
        }
        fitHome();
        window.addEventListener("resize", onResize);
        document.body.classList.add(BODY_CLASS);
        session = {
            snapshot: { ...homeSettings },
            classes: Object.fromEntries(Object.keys(previewClasses({})).map((c) => [c, document.body.classList.contains(c)])),
            icons: iconPrefs(),
            remove: overlay.add(HomeDesigner, { close, icons: iconPrefs() }),
        };
    };
    // Everyone: administrators design the company's home, every user has "Personal".
    // The settings preview iframe must stay a picture of the home.
    const canEdit = !window.frameElement?.classList.contains("o_md_home_preview_frame");
    onMounted(() => {
        // Only the real home consumes the flag (never a preview frame, which shares the tab's storage).
        if (canEdit && sessionStorage.getItem(OPEN_FLAG)) {
            sessionStorage.removeItem(OPEN_FLAG);
            open();
        }
    });

    return { canEdit, open };
}

/**
 * The side sheet: edits the company record (administrators) and the user's own settings ("Personal");
 * company changes flow into homeSettings, so the real home follows.
 */
class DesignerPanel extends Component {
    static template = "web_iantirta.DesignerPanel";
    static components = { Field, AppIconsSwitches, ColourPanel, LooksPanel };
    props = useProps({ record: t.any(), me: t.any(), close: t.function(), ui: t.any(), typing: t.any(), icons: t.any(), colour: t.any() });
    rootRef = signal.ref();
    // Administrators switch between the company's design (tabs) and their own; others only have their own.
    isAdmin = user.isSystem;
    tabs = COMPANY_TABS;
    scopes = [["company", _t("Company"), "business"], [YOU, _t("Personal"), "person"]];
    schemeField = schemeField();
    devices = [["desktop", _t("Desktop"), "desktop_windows"], ["phone", _t("Phone"), "smartphone"]];
    numbers = availableNumbers;
    numbersMax = NUMBERS_MAX;
    sectionTitles = { numbers: _t("Numbers"), today: _t("Today"), pinned: _t("Pinned"), recent: _t("Recent") };
    orderRef = signal.ref(); // the Home sections pickers (Personal or company Text tab), dragged by their handle

    setup() {
        this.state = proxy({ saving: false, open: false });
        this.orm = useService("orm");
        this.typing = this.props.typing; // text fields commit on blur: this is what is being typed meanwhile
        this.title = _t("Design home");
        this.ui = this.props.ui;
        useSortable({
            ref: this.orderRef,
            elements: ".o_md_section_pick",
            handle: ".o_md_section_handle",
            cursor: "grabbing",
            onDrop: ({ element, previous }) => {
                const key = element.dataset.key;
                const order = this.sections(this.scope).filter((k) => k !== key);
                order.splice(previous ? order.indexOf(previous.dataset.key) + 1 : 0, 0, key);
                this.setOrder(order);
            },
        });
        this.companyName = user.activeCompany.name;
        this.finePointer = window.matchMedia("(any-pointer: fine)").matches; // a cursor and hover need a mouse
        useEffect(() => {
            Object.assign(homeSettings, homeValues(this.props.record.data, this.typing));
        });
        useEffect(() => {
            previewPersonal(personalValues(this.props.me.data));
        });
        // Picking Expressive or a speed plays it once, on the home behind the sheet.
        let shown;
        useEffect(() => {
            const { md_motion, md_motion_speed } = this.props.me.data;
            const picked = md_motion === "expressive" && md_motion_speed;
            if (shown !== undefined && picked && picked !== shown) {
                requestAnimationFrame(() => demoMotion(document.querySelector(HOME_ROOT)));
            }
            shown = picked;
        });
        // Escape cancels, ahead of the home's own Escape (EE: leaves the home menu).
        useListener(
            window,
            "keydown",
            (ev) => {
                if (ev.key === "Escape" && !ev.defaultPrevented) {
                    ev.stopPropagation();
                    this.props.close(false);
                }
            },
            { capture: true }
        );
        onMounted(() => {
            // Two frames: the closed position must be painted for the slide-in to transition.
            requestAnimationFrame(() =>
                requestAnimationFrame(() => {
                    this.state.open = true;
                    this.rootRef()?.focus({ preventScroll: true });
                })
            );
        });
    }

    /** Arrow keys move between tabs (roving tabindex). */
    onTabKey(ev) {
        const step = { ArrowRight: 1, ArrowLeft: -1 }[ev.key] * (document.dir === "rtl" ? -1 : 1);
        if (!step && ev.key !== "Home" && ev.key !== "End") {
            return;
        }
        ev.preventDefault();
        const tabs = this.tabs;
        const i = tabs.findIndex((tab) => tab.id === this.ui.tab);
        const next = ev.key === "Home" ? 0 : ev.key === "End" ? tabs.length - 1 : (i + step + tabs.length) % tabs.length;
        this.ui.tab = tabs[next].id;
        ev.currentTarget.querySelector(`#o_md_design_tab_${tabs[next].id}`).focus();
    }

    get scope() {
        return this.ui.tab === YOU ? YOU : "company";
    }

    /** Company: back to the tab left last (Background at first). */
    setScope(scope) {
        if (scope === this.scope) {
            return;
        }
        if (scope === YOU) {
            this.ui.companyTab = this.ui.tab;
        }
        this.ui.tab = scope === YOU ? YOU : this.ui.companyTab || "background";
    }

    get data() {
        return this.props.record.data;
    }

    /** The company's home sections (live while an administrator designs them): the Personal choices' default. */
    companyValue(field) {
        return homeSettings[field];
    }

    /** The sections in their order: the user's own (else the company's) in Personal, the company's otherwise. */
    sections(scope) {
        const company = this.companyValue("md_home_section_order");
        const order = parseOrder(scope === YOU ? this.props.me.data.md_section_order || company : this.data.md_home_section_order);
        // No app with numbers for this user: nothing to place in Personal.
        return order.filter((key) => key !== "numbers" || scope !== YOU || this.numbers.length);
    }

    /** The Numbers cards shown, as picked so far (none picked: the first ones). */
    get pickedNumbers() {
        const picks = (this.props.me.data.md_numbers || "").split(",");
        const picked = this.numbers.filter((n) => picks.includes(n.key));
        return (picked.length ? picked : this.numbers.slice(0, 4)).map((n) => n.key);
    }

    /** At least one stays (Hidden hides them all), at most NUMBERS_MAX. */
    canToggleNumber(key) {
        const picked = this.pickedNumbers;
        return picked.includes(key) ? picked.length > 1 : picked.length < NUMBERS_MAX;
    }

    toggleNumber(key) {
        const picked = this.pickedNumbers;
        const picks = this.numbers.map((n) => n.key).filter((k) => (k === key ? !picked.includes(k) : picked.includes(k)));
        this.props.me.update({ md_numbers: picks.join(",") });
    }

    setOrder(order) {
        const [record, name] = this.scope === YOU ? [this.props.me, "md_section_order"] : [this.props.record, "md_home_section_order"];
        record.update({ [name]: order.join(",") });
    }

    handleLabel(key) {
        return _t("Move %s (Up / Down keys)", this.sectionTitles[key]);
    }

    /** The handle's keys: Up / Down move the section (dragging has a keyboard way too). */
    onHandleKey(ev, key) {
        const step = { ArrowUp: -1, ArrowDown: 1 }[ev.key];
        const order = this.sections(this.scope);
        const i = order.indexOf(key);
        if (!step || !order[i + step]) {
            return;
        }
        ev.preventDefault();
        [order[i], order[i + step]] = [order[i + step], order[i]];
        this.setOrder(order);
        // Keep the focus on the moved section's handle once the list has re-rendered (Owl renders on a frame).
        const list = ev.currentTarget.closest(".o_md_section_order");
        requestAnimationFrame(() => requestAnimationFrame(() => list.querySelector(`[data-key=${key}] .o_md_section_handle`)?.focus()));
    }

    get ownLayout() {
        return LAYOUT_FIELDS.some((name) => this.props.me.data[name]);
    }

    useCompanyLayout() {
        this.props.me.update(Object.fromEntries(LAYOUT_FIELDS.map((name) => [name, false])));
    }

    /** Desktop / Phone switch: not on real phones (the layout is already a phone), nor over the Icons grid. */
    get showDevices() {
        return window.innerWidth >= SHEET_BREAKPOINT && (this.ui.tab !== "icons" || this.ui.preview);
    }

    get canSave() {
        const { record, me, icons, colour } = this.props;
        return (record.dirty || me.dirty || iconPrefsChanged(icons) || colour.changed) && !this.state.saving;
    }

    onInput(ev) {
        const name = ev.target.closest(".o_field_widget")?.getAttribute("name");
        if (TYPED_FIELDS.includes(name)) {
            this.typing[name] = ev.target.value;
        }
    }

    onChange(ev) {
        delete this.typing[ev.target.closest(".o_field_widget")?.getAttribute("name")];
    }

    async save() {
        this.state.saving = true;
        try {
            const colour = this.props.colour;
            if (colour.changed) {
                // The palette is compiled into the stylesheets: the page reloads once it is saved.
                await (colour.seed
                    ? this.orm.call("res.config.settings", "md_save_palette", [colour.seed, colour.scss])
                    : this.orm.call("res.config.settings", "md_reset_palette", []));
            }
            // The user's settings are served with the page (body classes, light/dark assets): reload after.
            const mine = this.props.me.dirty;
            if ((!mine || (await this.props.me.save())) && (!this.props.record.dirty || (await this.props.record.save()))) {
                this.props.close(true);
                if (colour.changed || mine) {
                    browser.location.reload();
                }
            }
        } finally {
            this.state.saving = false;
        }
    }
}

/** Left of the sheet, in the card's box: the App Icons grid (Icons tab) or the sign-in page (Sign-in tab). */
class DesignerStage extends Component {
    static template = "web_iantirta.DesignerStage";
    static components = { AppIconsGrid, HomeFrame, LoginPreviewFrame };
    props = useProps({ ui: t.any(), record: t.any(), me: t.any(), typing: t.any() });

    setup() {
        // Mounted on the first visit and kept, so the stage animates out instead of vanishing.
        this.seen = proxy({ icons: false, login: false, phone: false });
        useEffect(() => {
            const ui = this.props.ui;
            const icons = ui.tab === "icons";
            // Leaving the tab resets the eye: coming back shows the grid.
            ui.preview &&= icons;
            this.seen.icons ||= this.showIcons;
            this.seen.login ||= this.showLogin;
            this.seen.phone ||= this.showPhone;
            document.body.classList.toggle(STAGE_CLASS, this.shown);
        });
        onWillUnmount(() => document.body.classList.remove(STAGE_CLASS));
    }

    get showIcons() {
        return this.props.ui.tab === "icons" && !this.props.ui.preview;
    }

    get showLogin() {
        return this.props.ui.tab === "login";
    }

    // The real home in a phone, instead of the scaled home card, whenever the home is what is shown.
    get showPhone() {
        return this.props.ui.device === "phone" && !this.showLogin && !this.showIcons;
    }

    get shown() {
        return this.showIcons || this.showLogin || this.showPhone;
    }

    getLoginValues = () => loginValues(this.props.record.data);

    getHomeValues = () => ({ ...homeValues(this.props.record.data, this.props.typing), md_personal: personalValues(this.props.me.data) });
}

/** Overlay root: loads the company record and the user's, and hands them to the panel. */
class HomeDesigner extends Component {
    static template = "web_iantirta.HomeDesigner";
    static components = { Record, DesignerPanel, DesignerStage };
    props = useProps({ close: t.function(), icons: t.any() });
    fieldNames = [...HOME_FIELDS, "md_home_bg_image", ...LOGIN_FIELDS, "md_login_bg_image"];
    companyId = user.activeCompany.id;
    userId = user.userId;
    userFieldNames = [schemeField(), ...USER_FIELDS];
    // preview: the Icons tab shows the home, not the grid. device: the screen of the home and sign-in previews.
    ui = proxy({ tab: user.isSystem ? "background" : YOU, preview: false, device: "desktop" });
    typing = proxy({});
    colour = newColourState();
}
