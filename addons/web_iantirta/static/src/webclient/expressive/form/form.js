import { onMounted, onPatched } from "@odoo/owl";
import { patch } from "@web/core/utils/patch";
import { ButtonBox } from "@web/views/form/button_box/button_box";
import { FormController } from "@web/views/form/form_controller";
import { FormRenderer } from "@web/views/form/form_renderer";
import { FormCompiler } from "@web/views/form/form_compiler";
import { registerTemplateExtension } from "@web/core/templates";
import { isExpressive, isPhone } from "../expressive";


// Hero header (hero.scss): the sheet's header block, i.e. its first child (after a ribbon) holding
// the h1. Marked in the compiled template (not a CSS :has(h1), which re-ran :has invalidation up the
// whole form on every render, nor a class added after mount, which restyled the header once more).
patch(FormCompiler.prototype, {
    compileSheet() {
        const sheetBG = super.compileSheet(...arguments);
        const sheet = sheetBG.firstElementChild;
        // Skip a ribbon and conditional nodes (at runtime the header is the first rendered child).
        let head = sheet?.firstElementChild;
        while (head && !head.querySelector("h1") && (head.hasAttribute("t-if") || head.getAttribute("name") === "'web_ribbon'")) {
            head = head.nextElementSibling;
        }
        // Components (capitalised) render their own root: only plain arch elements are marked.
        if (head && head.nodeName === head.nodeName.toLowerCase() && head.querySelector("h1") && !head.hasAttribute("t-att-class")) {
            head.setAttribute("t-att-class", "{ o_m3_hero: __comp__.m3Hero }");
        }
        return sheetBG;
    },
});

// Hero title: the cell holding the h1 loses Odoo's field box (o_no_box) and its label.
patch(FormRenderer.prototype, {
    setup() {
        super.setup(...arguments);
        const mark = () => {
            const cell = isPhone() && this.rootRef()?.querySelector(".o_m3_hero h1")?.closest(".o_cell");
            if (cell && !cell.classList.contains("o_m3_title")) {
                cell.classList.add("o_m3_title", "o_no_box");
            }
        };
        onMounted(mark);
        onPatched(mark);
    },

    get m3Hero() {
        return isExpressive() && !this.env.inDialog;
    },
});

// Smart buttons: all of them in a horizontal card scroller above the form, instead of
// Odoo's "widgets" dropdown in the control panel. Registered from JS (not content.xml) so
// primary children loaded before this module (project task form via resource's
// FormViewWithHtmlExpander...) inherit it too; see CP_APPBAR in mobile.js.
const FORM_BUTTONBOX = `<t>
    <xpath expr="//t[@t-set-slot='control-panel-additional-actions']/t[@t-if='this.ui.isSmall and this.buttonBoxTemplate']" position="attributes">
        <attribute name="t-if">this.ui.isSmall and this.buttonBoxTemplate and !this.m3InlineButtonBox</attribute>
    </xpath>
    <xpath expr="//Layout/t[@t-component='this.props.Renderer']" position="before">
        <div t-if="this.m3InlineButtonBox" class="o_m3_smart_scroller d-print-none">
            <t t-call="{{ this.buttonBoxTemplate }}" t-call-context="{ __comp__: Object.assign(Object.create(this), { this, props: { ...this.props, record: this.model.root } }) }"/>
        </div>
    </xpath>
</t>`;
registerTemplateExtension("web.FormView", "/material_expressive_backend_theme/static/src/expressive/mobile/content.js", FORM_BUTTONBOX);

patch(FormController.prototype, {
    get m3InlineButtonBox() {
        return Boolean(this.buttonBoxTemplate) && !this.env.inDialog && this.ui.isSmall && isExpressive();
    },
});

patch(ButtonBox.prototype, {
    get m3AllButtons() {
        return Object.entries(this.props.slots)
            .filter(([, slot]) => this.isSlotVisible(slot))
            .map(([name]) => name);
    },
    get visibleButtons() {
        return isPhone() ? this.m3AllButtons : super.visibleButtons;
    },
    get additionalButtons() {
        return isPhone() ? [] : super.additionalButtons;
    },
});
