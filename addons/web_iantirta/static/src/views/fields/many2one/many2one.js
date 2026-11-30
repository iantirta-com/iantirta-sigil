
import { Many2One } from "@web/views/fields/many2one/many2one";
import { patch } from "@web/core/utils/patch";


patch(Many2One.prototype, {
    get linkHref() {
        let res = super.linkHref;
        if (res) {
            res = res.replace("odoo", "sigil");
        }
        return res;
    }
});
