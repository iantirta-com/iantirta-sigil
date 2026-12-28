import { onMounted, onWillUnmount } from "@odoo/owl";
import { patch } from "@web/core/utils/patch";
import { isPhone, isExpressive } from "../expressive";
import { KanbanRecordQuickCreate, KanbanQuickCreateController } from "@web/views/kanban/kanban_record_quick_create";


// The phone FAB lives in the app bar, outside the kanban view, so it can't see the quick create
// card with a cheap :has(). Flag it on <html> (data-* attribute, not a class) while one is open.
let m3QuickCreates = 0;
patch(KanbanRecordQuickCreate.prototype, {
    setup() {
        super.setup(...arguments);
        if (!isPhone()) {
            return;
        }
        onMounted(() => (document.documentElement.dataset.m3QuickCreate = ++m3QuickCreates));
        onWillUnmount(() => {
            if (!--m3QuickCreates) {
                delete document.documentElement.dataset.m3QuickCreate;
            }
        });
    },
});

// The FAB's "New" opens the quick create in the first column, which may be scrolled away
// (a user action, so the layout read here is fine). The FAB itself hides meanwhile (actions.scss).
patch(KanbanQuickCreateController.prototype, {
    setup() {
        super.setup(...arguments);
        if (isExpressive()) {
            onMounted(() => this.rootRef()?.scrollIntoView({ block: "nearest", inline: "nearest" }));
        }
    },
});
