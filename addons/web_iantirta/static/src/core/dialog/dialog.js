import { t } from "@odoo/owl";
import { patch } from "@web/core/utils/patch";
import { Dialog, dialogProps } from "@web/core/dialog/dialog";

patch(dialogProps, {
    ...dialogProps,
    title: t.string().optional("Sigil"),
});

// patch(Dialog, {
//     propsSchema: {
//         ...Dialog.propsSchema,
//         title: t.string().optional("Sigil"),
//     },
// });
