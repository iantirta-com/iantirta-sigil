import { patch } from "@web/core/utils/patch";
import { FormCompiler } from "@web/views/form/form_compiler";
import { FormRenderer } from "@web/views/form/form_renderer";
import { isExpressive } from "@web_iantirta/expressive/core/expressive";

// Odoo disables every button of a view while one of them runs its RPC
// (executeButtonCallback), so CSS can't tell which one was clicked: mark it.
// micro.scss shows the loading indicator in `.o_md_clicked:disabled`.
let clicked;
document.addEventListener(
    "click",
    (ev) => {
        const btn = ev.target.closest?.(".btn");
        if (btn && btn !== clicked && isExpressive()) {
            clicked?.classList.remove("o_md_clicked");
            clicked = btn;
            btn.classList.add("o_md_clicked");
        }
    },
    true
);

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
            head.setAttribute("t-att-class", "{ o_md_hero: __comp__.mdHero }");
        }
        return sheetBG;
    },
});

patch(FormRenderer.prototype, {
    get mdHero() {
        return isExpressive() && !this.env.inDialog;
    },
});
