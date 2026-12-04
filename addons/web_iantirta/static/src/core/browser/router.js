
import * as routerJs from "@web/core/browser/router";
import { patch } from "@web/core/utils/patch";
import { router } from "@web/core/browser/router";

patch(router, {
    stateToUrl(state) {
        let res = super.stateToUrl(state);
        res = res.replace("odoo", "sigil");
        return res;
    }
});
