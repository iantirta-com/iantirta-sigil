import { Component, onMounted, onWillUnmount, signal, useProps } from "@odoo/owl";
import { _t } from "@web/core/l10n/translation";
import { registry } from "@web/core/registry";
import { useService } from "@web/core/utils/hooks";
import { patch } from "@web/core/utils/patch";
import { standardActionServiceProps } from "@web/webclient/actions/action_plugin";
import { WebClient } from "@web/webclient/webclient";
import { isExpressive } from "@web_iantirta/expressive/core/expressive";
import { menuSearch, openMenuSearch, useTypeToSearch } from "@web_iantirta/expressive/home/menu_search";
import { useHomeDesigner } from "@web_iantirta/expressive/personalize/home_designer";
import { RecordRows } from "@web_iantirta/expressive/records/record_rows";
import { HomeHeader, homeAttrs, homeSettings } from "@web_iantirta/expressive/personalize/home_settings";

/**
 * CE launcher home: a full-page app grid. Registered under the "menu" tag like
 * EE's home menu, so the router keeps the URL at /odoo and breadcrumbs skip it.
 */
export class Launcher extends Component {
    static template = "web_iantirta.Launcher";
    static displayName = _t("Home");
    static components = { HomeHeader, RecordRows };

    props = useProps(standardActionServiceProps);
    searchRef = signal.ref();
    designRef = signal.ref();

    setup() {
        this.menuService = useService("menu");
        useTypeToSearch();
        this.designer = useHomeDesigner(this.designRef);
        onMounted(() => document.body.classList.add("o_md_launcher_open"));
        onWillUnmount(() => document.body.classList.remove("o_md_launcher_open"));
    }

    // Getters: the settings are reactive (live preview).
    get home() {
        return homeAttrs();
    }

    get showSearch() {
        return homeSettings.md_home_show_search;
    }

    get apps() {
        return this.menuService.getApps();
    }

    iconStyle(app) {
        const [, color, background] = (app.webIcon || "").split(",");
        return `color: ${color}; background-color: ${background}`;
    }

    // The bar only opens the full-screen search (focus, click, or a first keystroke carried over).
    openSearch(ev) {
        const input = ev.target;
        if (!menuSearch.restoring) {
            openMenuSearch(input.value);
            input.value = "";
        }
    }

    openApp(app) {
        this.menuService.selectMenu(app);
    }
}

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

// EE's WebClientEnterprise overrides _loadDefaultApp (home menu), so this only runs on CE.
patch(WebClient.prototype, {
    setup() {
        super.setup(...arguments);
        // The "menu" tag (URL /odoo/action-menu, used by the settings' home preview) before the
        // router resolves it. Services have started by now: on EE the home_menu service owns it.
        const actions = registry.category("actions");
        if (!actions.contains("menu")) {
            actions.add("menu", Launcher);
        }
    },
    _loadDefaultApp() {
        // Only reached when the user has no home action (action_plugin tries it first).
        if (isExpressive()) {
            return openHome(this.env);
        }
        return super._loadDefaultApp(...arguments);
    },
});
