import { Component, onWillStart, proxy, t, useProps } from "@odoo/owl";
import { _t } from "@web/core/l10n/translation";
import { user } from "@web/core/user";
import { useService } from "@web/core/utils/hooks";
import { homeSettings } from "@web_iantirta/expressive/personalize/home_settings";


// The user's two icon preferences, shared by the switches and the grid (also used by the home designer).
const prefs = proxy({ material: true, custom: true });
const syncPrefs = () => {
    prefs.material = user.settings?.md_app_icons !== false;
    prefs.custom = user.settings?.md_custom_icons !== false;
};

const ICON_SETTINGS = { material: "md_app_icons", custom: "md_custom_icons" };

/** The user's icon preferences now: the designer keeps them to restore on Cancel. */
export const iconPrefs = () => {
    syncPrefs();
    return { ...prefs };
};

export const iconPrefsChanged = (orig) => Object.keys(ICON_SETTINGS).some((k) => prefs[k] !== orig[k]);

/** Write the original preferences back (Cancel). */
export async function restoreIconPrefs(orig, menu) {
    const changed = Object.keys(ICON_SETTINGS).filter((k) => prefs[k] !== orig[k]);
    for (const k of changed) {
        await user.setUserSettings(ICON_SETTINGS[k], orig[k]);
        prefs[k] = orig[k];
    }
    if (changed.length) {
        await menu.reload();
    }
}

/** The user's own icon preferences (also in My Preferences and Ctrl+K); load_web_menus applies them. */
export class AppIconsSwitches extends Component {

}

/**
 * Every app's icon as users see it, with Upload (the admin's own icon, kept over the Material one)
 * and Restore (back to the icon the app ships). Icons are ir.ui.menu.web_icon_data, so this is
 * Odoo's own mechanism.
 */
export class AppIconsGrid extends Component {
    static template = "web_iantirta.AppIconsGrid";
    props = useProps({});

    setup() {
        this.orm = useService("orm");
        this.home = homeSettings; // the chosen icon shape (reactive: the designer edits it live)
        this.state = proxy({ apps: []});
        onWillStart(() => this.load());
    }

    async load() {
        this.state.apps = await this.orm.call("ir.ui.menu", "md_app_icons_list", []);
    }

    badge() {
        return _t("Original");
    }
}
