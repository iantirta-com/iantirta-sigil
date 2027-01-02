import { onMounted, onPatched, onWillUnmount } from "@odoo/owl";
import { patch } from "@web/core/utils/patch";
import { Dialog } from "@web/core/dialog/dialog";
import { DateTimePicker } from "@web/core/datetime/datetime_picker";
import { utils as uiUtils } from "@web/core/ui/ui_utils";
import { _t } from "@web/core/l10n/translation";
import { registerTemplateExtension } from "@web/core/templates";
import { ButtonBox } from "@web/views/form/button_box/button_box";
import { SelectCreateDialog } from "@web/views/view_dialogs/select_create_dialog";
import { FormController } from "@web/views/form/form_controller";
import { FormRenderer } from "@web/views/form/form_renderer";
import { KanbanRecordQuickCreate } from "@web/views/kanban/kanban_record_quick_create";
import { ListRenderer } from "@web/views/list/list_renderer";
import { StatusBarField } from "@web/views/fields/statusbar/statusbar_field";
import { isExpressive } from "@web_iantirta/expressive/core/expressive";

// Phone content (< md, Odoo's isSmall). Every patch falls back to Odoo when the
// Expressive layout is off or the screen is wider.
const isPhone = () => isExpressive() && uiUtils.isSmall();

// M3 full-screen dialog: close (X) instead of back (content.xml; the header template is also
// t-called by SelectCreateDialog, the phone many2one search).
const mdDialogHeader = {
    get mdPhone() {
        return isPhone();
    },
};
patch(Dialog.prototype, mdDialogHeader);
patch(SelectCreateDialog.prototype, mdDialogHeader);

// Hero title: the cell holding the h1 loses Odoo's field box (o_no_box) and its label.
patch(FormRenderer.prototype, {
    setup() {
        super.setup(...arguments);
        const mark = () => {
            const cell = isPhone() && this.rootRef()?.querySelector(".o_md_hero h1")?.closest(".o_cell");
            if (cell && !cell.classList.contains("o_md_title")) {
                cell.classList.add("o_md_title", "o_no_box");
            }
        };
        onMounted(mark);
        onPatched(mark);
    },
});

// Smart buttons: all of them in a horizontal card scroller above the form, instead of
// Odoo's "widgets" dropdown in the control panel. Registered from JS (not content.xml) so
// primary children loaded before this module (project task form via resource's
// FormViewWithHtmlExpander...) inherit it too; see CP_APPBAR in mobile.js.
const FORM_BUTTONBOX = `<t>
    <xpath expr="//t[@t-set-slot='control-panel-additional-actions']/t[@t-if='this.ui.isSmall and this.buttonBoxTemplate']" position="attributes">
        <attribute name="t-if">this.ui.isSmall and this.buttonBoxTemplate and !this.mdInlineButtonBox</attribute>
    </xpath>
    <xpath expr="//Layout/t[@t-component='this.props.Renderer']" position="before">
        <div t-if="this.mdInlineButtonBox" class="o_md_smart_scroller d-print-none">
            <t t-call="{{ this.buttonBoxTemplate }}" t-call-context="{ __comp__: Object.assign(Object.create(this), { this, props: { ...this.props, record: this.model.root } }) }"/>
        </div>
    </xpath>
</t>`;
registerTemplateExtension("web.FormView", "/web_iantirta/static/src/expressive/mobile/content.js", FORM_BUTTONBOX);

patch(FormController.prototype, {
    get mdInlineButtonBox() {
        return Boolean(this.buttonBoxTemplate) && !this.env.inDialog && this.ui.isSmall && isExpressive();
    },
});

patch(ButtonBox.prototype, {
    get mdAllButtons() {
        return Object.entries(this.props.slots)
            .filter(([, slot]) => this.isSlotVisible(slot))
            .map(([name]) => name);
    },
    get visibleButtons() {
        return isPhone() ? this.mdAllButtons : super.visibleButtons;
    },
    get additionalButtons() {
        return isPhone() ? [] : super.additionalButtons;
    },
});

// Status bar: every stage as a scrolling chip row (Odoo collapses it to one dropdown on phones).
patch(StatusBarField.prototype, {
    adjustVisibleItems() {
        if (!isPhone()) {
            return super.adjustVisibleItems();
        }
        const root = this.rootRef();
        root.querySelectorAll(".o_arrow_button_wrap").forEach((el) => el.classList.remove("d-none"));
        this.dropdownRef().classList.add("d-none");
        this.beforeRef().classList.add("d-none");
        this.afterRef().classList.toggle("d-none", !this.items.folded.length);
        this.items.before = [];
        this.items.after = [...this.items.folded];
        // Center the current stage, horizontally only (scrollIntoView could move the page).
        requestAnimationFrame(() => {
            const current = root.querySelector(".o_arrow_button_current");
            if (current) {
                const r = root.getBoundingClientRect();
                const c = current.getBoundingClientRect();
                root.scrollBy({ left: c.left + c.width / 2 - (r.left + r.width / 2) });
            }
        });
    },
});

// M3 modal date picker header: supporting text + the selected date in headline size.
patch(DateTimePicker.prototype, {
    get mdHeadline() {
        if (!isPhone()) {
            return "";
        }
        const value = this.values()[0];
        return value ? value.toLocaleString({ weekday: "short", month: "short", day: "numeric" }) : _t("Select date");
    },
});

// The phone FAB lives in the app bar, outside the kanban view, so it can't see the quick create
// card with a cheap :has(). Flag it on <html> (data-* attribute, not a class) while one is open.
let mdQuickCreates = 0;
patch(KanbanRecordQuickCreate.prototype, {
    setup() {
        super.setup(...arguments);
        if (!isPhone()) {
            return;
        }
        onMounted(() => (document.documentElement.dataset.mdQuickCreate = ++mdQuickCreates));
        onWillUnmount(() => {
            if (!--mdQuickCreates) {
                delete document.documentElement.dataset.mdQuickCreate;
            }
        });
    },
});

// A tap fires an emulated mouseenter, on which Odoo's tooltip service opens its hover tooltip
// (it then stays up after a tap on a stat button). Drop that event for touch pointers before
// the service's body listener sees it; touch hold-to-show (touchstart) is untouched.
let mdPointerType = "";
document.addEventListener("pointerover", (ev) => (mdPointerType = ev.pointerType), { capture: true, passive: true });
window.addEventListener(
    "mouseenter",
    (ev) => {
        if (mdPointerType === "touch" && ev.target.closest?.("[data-tooltip], [data-tooltip-template], [title]") && isExpressive()) {
            ev.stopPropagation();
        }
    },
    { capture: true }
);

// x2many tables that scroll sideways get no cue. Flag the wrapper itself (start / end / both,
// only written on change) so content.scss fades the clipped edge. ResizeObserver callbacks run
// after layout, so reading the scroll sizes there is free.
patch(ListRenderer.prototype, {
    setup() {
        super.setup(...arguments);
        if (!this.isX2Many || !isPhone()) {
            return;
        }
        let observer;
        const update = () => {
            const el = this.rootRef();
            const max = el.scrollWidth - el.clientWidth;
            // LTR only: in RTL scrollLeft goes negative, so it keeps the "end" fade.
            const value = max < 2 ? "" : el.scrollLeft < 2 ? "end" : el.scrollLeft > max - 2 ? "start" : "both";
            if (value !== (el.dataset.mdOverflow || "")) {
                if (value) {
                    el.dataset.mdOverflow = value;
                } else {
                    delete el.dataset.mdOverflow;
                }
            }
        };
        onMounted(() => {
            const el = this.rootRef();
            observer = new ResizeObserver(update);
            observer.observe(el);
            if (this.tableRef()) {
                observer.observe(this.tableRef());
            }
            el.addEventListener("scroll", update, { passive: true });
        });
        onWillUnmount(() => {
            observer?.disconnect();
            this.rootRef()?.removeEventListener("scroll", update);
        });
    },
});
