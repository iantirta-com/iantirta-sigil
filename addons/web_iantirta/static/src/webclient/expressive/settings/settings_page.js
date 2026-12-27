import { patch } from "@web/core/utils/patch";
import { SettingsPage } from "@web/webclient/settings_form_view/settings/settings_page";
import { isExpressive } from "../expressive";

// Phone settings: app chips instead of the app dropdown (screens.xml).
patch(SettingsPage.prototype, {
    get m3Expressive() {
        return isExpressive();
    },

    m3SelectApp(key, ev) {
        this.onSettingTabClick(key, true);
        ev.currentTarget.scrollIntoView({ block: "nearest", inline: "center" });
    },
});
