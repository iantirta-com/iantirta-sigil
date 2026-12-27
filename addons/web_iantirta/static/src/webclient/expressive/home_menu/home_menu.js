import { Component, onMounted, onWillUnmount, proxy, signal, useProps } from "@odoo/owl";
import { _t } from "@web/core/l10n/translation";
import { user } from "@web/core/user";
import { session } from "@web/session";
import { useService } from "@web/core/utils/hooks";
import { hasTouch } from "@web/core/browser/feature_detection";
import { fuzzyLookup } from "@web/core/utils/search";
import { standardActionServiceProps } from "@web/webclient/actions/action_plugin";

const { DateTime } = luxon;

/** Show the home: EE's home menu, or our launcher on CE. Toggles back to the previous action when already home. */
export async function openHome(env) {
    const homeMenu = env.services.home_menu;
    if (homeMenu) {
        return homeMenu.toggle();
    }
    const action = env.services.action;
    if (action.currentController?.action.tag === "menu") {
        if (action.currentController.config.breadcrumbs.length) {
            return action.restore();
        }
        return;
    }
    return action.doAction("menu");
}

/** Company home-screen settings (res.company m3_home_*), delivered in session_info. Reactive: the live preview updates them. */
export const homeSettings = proxy({
    m3_home_bg: "dynamic",
    m3_home_greeting: true,
    m3_home_show_date: true,
    m3_home_show_search: true,
    m3_home_icon_shape: "mix",
    m3_home_icon_size: "m",
    m3_home_show_names: true,
    m3_home_bg_dim: 30,
    ...session.m3_home,
});

/** data-* attributes for the home root (CE launcher / EE home menu); CSS in home_settings.scss. */
export function homeAttrs() {
    const s = homeSettings;
    const vars = [];
    // Free-text fields: only real colors reach the style attribute (no extra declarations).
    if (s.m3_home_bg_color_1 && CSS.supports("color", s.m3_home_bg_color_1)) {
        vars.push(`--m3-home-c1: ${s.m3_home_bg_color_1}`);
    }
    if (s.m3_home_bg_color_2 && CSS.supports("color", s.m3_home_bg_color_2)) {
        vars.push(`--m3-home-c2: ${s.m3_home_bg_color_2}`);
    }
    // Image mode without an uploaded image falls back to the dynamic background.
    const bg = s.m3_home_bg === "image" && !s.m3_home_bg_url ? "dynamic" : s.m3_home_bg;
    if (bg === "image") {
        vars.push(`--m3-home-img: url("${s.m3_home_bg_url}")`, `--m3-home-dim: ${s.m3_home_bg_dim / 100}`);
    }
    return {
        bg,
        shape: s.m3_home_icon_shape,
        size: s.m3_home_icon_size,
        names: s.m3_home_show_names ? "1" : "0",
        style: vars.join("; "),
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
        return s.m3_home_greeting || s.m3_home_headline || s.m3_home_subtitle || s.m3_home_show_date || s.m3_home_show_clock;
    }
}


/**
 * CE launcher home: a full-page app grid. Registered under the "menu" tag like
 * EE's home menu, so the router keeps the URL at /odoo and breadcrumbs skip it.
 */
export class HomeMenu extends Component {
    static template = "web_iantirta.HomeMenu";
    static displayName = _t("Home");
    static components = { HomeHeader };
    
    props = useProps(standardActionServiceProps);
    searchRef = signal.ref();

    setup() {
        this.menuService = useService("menu");
        this.state = proxy({ query: "" });
        onMounted(() => {
            document.body.classList.add("o_m3_launcher_open");
            // Touch: focusing would pop the on-screen keyboard over the grid.
            if (!hasTouch()) {
                this.searchRef()?.focus();
            }
        });
        onWillUnmount(() => document.body.classList.remove("o_m3_launcher_open"));
    }

    // Getters: the settings are reactive (live preview).
    get home() {
        return homeAttrs();
    }

    get showSearch() {
        return homeSettings.m3_home_show_search;
    }

    get apps() {
        const apps = this.menuService.getApps();
        const query = this.state.query.trim();
        return query ? fuzzyLookup(query, apps, (app) => app.name) : apps;
    }

    iconStyle(app) {
        const [, color, background] = (app.webIcon || "").split(",");
        return `color: ${color}; background-color: ${background}`;
    }

    onInput(ev) {
        this.state.query = ev.target.value;
    }

    onKeydown(ev) {
        if (ev.key === "Enter" && this.apps.length) {
            this.openApp(this.apps[0]);
        } else if (ev.key === "Escape" && this.state.query) {
            ev.stopPropagation();
            ev.target.value = this.state.query = "";
        }
    }

    openApp(app) {
        this.menuService.selectMenu(app);
    }
}
