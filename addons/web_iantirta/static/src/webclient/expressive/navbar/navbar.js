import { patch } from "@web/core/utils/patch";
import { NavBar } from "@web/webclient/navbar/navbar";
import { isExpressive } from "../expressive";
import { registerTemplateExtension } from "@web/core/templates";

// Client actions without a control panel (Discuss...): the app name as the app bar title; CSS
// hides it once a control panel portals its breadcrumbs in. From JS, like CP_APPBAR below, so
// EE's primary navbar child inherits it too.
registerTemplateExtension("web.NavBar", "/web_iantirta/static/src/webclient/expressive/navbar/navbar.js", `<t>
    <xpath expr="//div[hasclass('o_navbar_breadcrumbs')]" position="after">
        <span t-if="this.m3AppTitle" class="o_m3_app_title text-truncate" t-out="this.currentApp.name"/>
    </xpath>
</t>`);


patch(NavBar.prototype, {
    get m3AppTitle() {
        return isExpressive() && this.ui.isSmall && this.currentApp;
    },

    setup() {
        super.setup(...arguments);
        // The leading menu icon opens our drawer. Instance property so it also wins over
        // EE's override; EE's home menu keeps its own behaviour (back to the app).
        const open = this._openAppMenuSidebar;
        this._openAppMenuSidebar = (...args) => {
            if (isExpressive() && this.ui.isSmall && !this.hm?.hasHomeMenu) {
                return this.env.bus.trigger("M3:OPEN-DRAWER");
            }
            return open.call(this, ...args);
        };
    }
});
