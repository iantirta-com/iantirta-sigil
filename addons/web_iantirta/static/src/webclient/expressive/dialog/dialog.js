import { patch } from "@web/core/utils/patch";
import { Dialog } from "@web/core/dialog/dialog";
import { SelectCreateDialog } from "@web/views/view_dialogs/select_create_dialog";
import { isExpressive, isPhone } from "../expressive";

// M3 full-screen dialog: close (X) instead of back (content.xml; the header template is also
// t-called by SelectCreateDialog, the phone many2one search).
const m3DialogHeader = {
    get m3Phone() {
        return isPhone();
    },
};
patch(Dialog.prototype, m3DialogHeader);
patch(SelectCreateDialog.prototype, m3DialogHeader);
