import { patch } from "@web/core/utils/patch";
import { isPhone } from "../../expressive";
import { _t } from "@web/core/l10n/translation";
import { DateTimePicker } from "@web/core/datetime/datetime_picker";


// M3 modal date picker header: supporting text + the selected date in headline size.
patch(DateTimePicker.prototype, {
    get m3Headline() {
        if (!isPhone()) {
            return "";
        }
        const value = this.values()[0];
        return value ? value.toLocaleString({ weekday: "short", month: "short", day: "numeric" }) : _t("Select date");
    },
});
