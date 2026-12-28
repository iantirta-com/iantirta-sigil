import { onMounted, onWillUnmount, signal } from "@odoo/owl";
import { patch } from "@web/core/utils/patch";
import { isPhone, isExpressive } from "../../expressive";
import { StatusBarField } from "@web/views/fields/statusbar/statusbar_field";
import { StatusBarButtons } from "@web/views/form/status_bar_buttons/status_bar_buttons";
import { setInsetEnd, chatterInset } from "../../utils";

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

// Form header buttons float as a toolbar once the form is scrolled. Odoo's statusbar is
// sticky from md up, so "scrolled out of view" means the content scrolled under it.
patch(StatusBarButtons.prototype, {
    setup() {
        super.setup(...arguments);
        this.m3Root = signal.ref();
        if (!isExpressive() || this.env.inDialog || this.uiService.isSmall) {
            return;
        }
        const onScroll = (ev) => {
            const el = this.m3Root();
            const bar = el?.parentElement;
            if (!bar || !(ev.target instanceof Element) || !ev.target.contains(bar)) {
                return;
            }
            const float = ev.target.scrollTop > bar.offsetHeight;
            if (float !== el.classList.contains("o_m3_floating")) {
                // Keep the header's height so the content doesn't jump.
                bar.style.minHeight = float ? `${bar.offsetHeight}px` : "";
                if (float) {
                    setInsetEnd(el, chatterInset(el.closest(".o_form_view")));
                }
                el.classList.toggle("o_m3_floating", float);
            }
        };
        onMounted(() => document.addEventListener("scroll", onScroll, true));
        onWillUnmount(() => document.removeEventListener("scroll", onScroll, true));
    },
});
