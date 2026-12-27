import { Pager } from "@web/core/pager/pager";
import { patch } from "@web/core/utils/patch";
import { isExpressive } from "../expressive";


patch(Pager.prototype, {
    get m3Counter() {
        return isExpressive() && this.uiService.isSmall;
    },
});
