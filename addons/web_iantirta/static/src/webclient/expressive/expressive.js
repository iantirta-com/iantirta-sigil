import { user } from "@web/core/user";
import { utils as uiUtils } from "@web/core/ui/ui_utils";

/** True when the user's "Expressive Layout" preference is on. Patches must check this before changing behavior. */
export function isExpressive() {
    return document.body.classList.contains("o_m3_expressive") && user.settings?.m3_expressive_layout !== false;
}

// Phone content (< md, Odoo's isSmall). Every patch falls back to Odoo when the
// Expressive layout is off or the screen is wider.
export const isPhone = () => isExpressive() && uiUtils.isSmall();

// A tap fires an emulated mouseenter, on which Odoo's tooltip service opens its hover tooltip
// (it then stays up after a tap on a stat button). Drop that event for touch pointers before
// the service's body listener sees it; touch hold-to-show (touchstart) is untouched.
let m3PointerType = "";
document.addEventListener("pointerover", (ev) => (m3PointerType = ev.pointerType), { capture: true, passive: true });
window.addEventListener(
    "mouseenter",
    (ev) => {
        if (m3PointerType === "touch" && ev.target.closest?.("[data-tooltip], [data-tooltip-template], [title]") && isExpressive()) {
            ev.stopPropagation();
        }
    },
    { capture: true }
);

// Odoo disables every button of a view while one of them runs its RPC
// (executeButtonCallback), so CSS can't tell which one was clicked: mark it.
// micro.scss shows the loading indicator in `.o_m3_clicked:disabled`.
let clicked;
document.addEventListener(
    "click",
    (ev) => {
        const btn = ev.target.closest?.(".btn");
        if (btn && btn !== clicked && isExpressive()) {
            clicked?.classList.remove("o_m3_clicked");
            clicked = btn;
            btn.classList.add("o_m3_clicked");
        }
    },
    true
);
