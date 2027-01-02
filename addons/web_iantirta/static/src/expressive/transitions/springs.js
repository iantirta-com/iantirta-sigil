import { onMounted } from "@odoo/owl";
import { Dialog } from "@web/core/dialog/dialog";
import { Popover } from "@web/core/popover/popover";
import { patch } from "@web/core/utils/patch";
import { canAnimate, expressiveMotion, spring } from "@web_iantirta/expressive/transitions/transitions";

// Springs of the "Expressive" motion that CSS alone can't do (the rest: springs.scss): a clicked button pops
// back, and a dialog opens from the point that was clicked. One scale animation each, on the compositor.

// Not what opens a menu: Odoo measures it to place the menu.
const BUTTONS = ".btn:not(.dropdown-toggle, .o-dropdown), .o_md_tile, .o_md_rec_done, .o_md_pin_btn";
const RECENT = 3000; // ms: a dialog that needs the server still opens from the click
let pop; // the token, read once
let point = null; // the last click {x, y, at}

document.addEventListener(
    "click",
    (ev) => {
        // A keyboard "click" has no position (detail 0): dialogs then open from their centre.
        point = ev.detail ? { x: ev.clientX, y: ev.clientY, at: performance.now() } : null;
        const button = ev.target.closest?.(BUTTONS);
        // After the click, never while pressed: a button that shrinks under the pointer loses clicks on its edge.
        if (button && expressiveMotion() && canAnimate()) {
            button.animate({ scale: [0.92, 1] }, (pop ||= spring("fast-spatial")));
        }
    },
    true
);

// A dialog opened with a shortcut has nothing to do with the click before it.
document.addEventListener("keydown", () => (point = null), true);

patch(Dialog.prototype, {
    setup() {
        super.setup();
        onMounted(() => {
            if (!point || performance.now() - point.at > RECENT || !expressiveMotion() || !canAnimate()) {
                return;
            }
            const content = document.querySelector(`#${this.id} .modal-content`);
            if (content) {
                const box = content.getBoundingClientRect(); // unscaled: the animation starts after the first layout
                content.style.transformOrigin = `${point.x - box.left}px ${point.y - box.top}px`;
            }
        });
    },
});

// Odoo only marks the side of popovers with an arrow. Menus have none: overlays.scss needs it to unfold a
// menu upwards when it opens above its button.
patch(Popover.prototype, {
    onPositioned({ direction }) {
        super.onPositioned(...arguments);
        this.ref().dataset.mdSide = direction;
    },
});
