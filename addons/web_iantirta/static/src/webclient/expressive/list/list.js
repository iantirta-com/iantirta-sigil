import { onMounted, onWillUnmount } from "@odoo/owl";
import { patch } from "@web/core/utils/patch";
import { isPhone } from "../expressive";
import { ListRenderer } from "@web/views/list/list_renderer";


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
            if (value !== (el.dataset.m3Overflow || "")) {
                if (value) {
                    el.dataset.m3Overflow = value;
                } else {
                    delete el.dataset.m3Overflow;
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
