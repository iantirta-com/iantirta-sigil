
import { NavBar } from "@web/webclient/navbar/navbar";
import { patch } from "@web/core/utils/patch";

patch(NavBar.prototype, {
    getMenuItemHref(payload) {
        let res = super.getMenuItemHref(payload);
        if (res) {
            res = res.replace("odoo", "sigil");
        }
        return res;
    }
});
