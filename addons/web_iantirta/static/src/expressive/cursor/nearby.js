import { registry } from "@web/core/registry";
import { canAnimate } from "@web_iantirta/expressive/transitions/transitions";

// "Nearby items react to the cursor" (body.o_md_nearby): apps, cards and buttons near the mouse pointer lean a
// few pixels towards it and settle back when it leaves. Only the individual `translate` property moves (nothing
// else in the theme moves these elements with it): no layout. Each item leans towards the pointer, so what is
// under the pointer never moves away from it: clicks at the edge still land. Rects are measured in one batch
// (nothing is written in between) and cached.
// The value is set through one paused animation per item, never through style="": Odoo has many :has() rules,
// and a style attribute change makes the browser restyle the whole page for them (600+ elements, every frame).
// Listeners and the one animation frame loop only exist while the option is on; the loop stops when all rest.

// The text buttons only (not icon buttons, stars, activity chips). Not what opens a menu (Odoo measures it to
// place the menu), and not the joined buttons of a group.
const BUTTONS = ".btn:is(.btn-primary, .btn-secondary, .btn-outline-primary, .btn-outline-secondary):not(.dropdown-toggle, .o-dropdown, .o_md_tile, .btn-group > .btn, :disabled)";
// lean: px towards the pointer, reach: px it starts from, glow: the light under the pointer (nearby.scss).
// Kanban cards only get the light: a moving card restyles its many children with every step.
const KINDS = [
    { selector: ".o_md_launcher_app > a, a.o_app, .o_md_rail_item", lean: 7, reach: 130 },
    { selector: ".o_md_rec_card, .o_md_num_card", lean: 4, reach: 140, glow: true },
    { selector: ".o_kanban_record", lean: 0, reach: 0, glow: true },
    { selector: BUTTONS, lean: 3, reach: 90 },
];
const MEASURED = 400; // most elements looked at (document order)
const ACTIVE = 8; // most elements moving at once: the nearest
const CACHE_MS = 1000; // what a page change may leave stale (scroll, resize and click refresh it at once)
const GLOW = 300; // px: the size of the light on a card (nearby.scss)
const SETTLE = 90; // ms: how fast they follow
const DRAG = 8; // px: a press that moves this far is a drag (or a selection), not a click: let go

let items = []; // {el, kind, l, t, r, b, x, y (offset now), tx, ty (offset wanted)}
let measuredAt = 0;
let stale = true;
let pointer = null; // {x, y}, null: away
let press = null; // {x, y} while a button is down: nothing moves, so the click lands where it began
let frame = 0;
let last = 0;
let listening = null; // AbortController

function measure(now) {
    const previous = new Map(items.map((item) => [item.el, item]));
    const found = [];
    KINDS.forEach((kind) => {
        for (const el of document.querySelectorAll(kind.selector)) {
            found.push([el, kind]);
        }
    });
    found.length = Math.min(found.length, MEASURED);
    // reads only
    const next = [];
    for (const [el, kind] of found) {
        const rect = el.getBoundingClientRect();
        const item = previous.get(el) || { x: 0, y: 0, px: 0, py: 0, tx: 0, ty: 0, anim: null, glow: false };
        previous.delete(el);
        if (rect.width && rect.bottom > 0 && rect.top < innerHeight && rect.right > 0 && rect.left < innerWidth) {
            // the box where it rests: without the offset it has now
            Object.assign(item, { el, kind, l: rect.left - item.x, t: rect.top - item.y, r: rect.right - item.x, b: rect.bottom - item.y });
            next.push(item);
        } else {
            previous.set(el, item);
        }
    }
    for (const { anim } of previous.values()) {
        anim?.cancel(); // left the screen or the page
    }
    items = next;
    measuredAt = now;
    stale = false;
}

function aim() {
    const near = [];
    for (const item of items) {
        item.tx = item.ty = 0;
        if (!pointer || press) {
            continue;
        }
        const { l, t, r, b, kind } = item;
        if (!kind.lean) {
            continue;
        }
        const away = Math.hypot(Math.max(l - pointer.x, 0, pointer.x - r), Math.max(t - pointer.y, 0, pointer.y - b));
        const pull = away < kind.reach ? (1 - away / kind.reach) ** 2 : 0;
        if (pull) {
            const dx = pointer.x - (l + r) / 2;
            const dy = pointer.y - (t + b) / 2;
            const length = Math.hypot(dx, dy) || 1;
            // nothing right at the centre: the direction is not defined there
            const lean = (pull * kind.lean * Math.min(length / 24, 1)) / length;
            Object.assign(item, { tx: dx * lean, ty: dy * lean, pull });
            near.push(item);
        }
    }
    near.sort((a, b) => b.pull - a.pull).slice(ACTIVE).forEach((item) => (item.tx = item.ty = 0));
}

function paint(item, glow) {
    const frame = {};
    if (item.x || item.y) {
        frame.translate = `${item.x.toFixed(2)}px ${item.y.toFixed(2)}px`;
    }
    if (glow) {
        // The light is a background layer moved under the pointer: a paint property, so nothing restyles the
        // card's children (a custom property would).
        frame.backgroundPosition = `${pointer.x - item.l - GLOW / 2}px ${pointer.y - item.t - GLOW / 2}px, 0 0`;
    }
    if (!Object.keys(frame).length) {
        item.anim?.cancel();
        item.anim = null;
    } else if (item.anim) {
        item.anim.effect.setKeyframes([frame, frame]);
    } else {
        // two equal keyframes: a constant, held while paused
        item.anim = item.el.animate([frame, frame], { duration: 1e9, fill: "both" });
        item.anim.pause();
    }
}

function step(now) {
    frame = 0;
    // all reads first (nothing to aim at while the pointer is away)
    if (pointer && (stale || now - measuredAt > CACHE_MS)) {
        measure(now);
    }
    const ease = 1 - Math.exp(-Math.min(now - last, 50) / SETTLE);
    last = now;
    if (!press) {
        aim();
    }
    let moving = false;
    // the light on a card follows the pointer (nearby.scss)
    const lit = pointer && items.find((item) => item.kind.glow && pointer.x >= item.l && pointer.x <= item.r && pointer.y >= item.t && pointer.y <= item.b);
    for (const item of items) {
        const glow = item === lit;
        if (item.x === item.tx && item.y === item.ty && !glow && !item.glow) {
            continue;
        }
        item.x += (item.tx - item.x) * ease;
        item.y += (item.ty - item.y) * ease;
        if (Math.abs(item.tx - item.x) < 0.04 && Math.abs(item.ty - item.y) < 0.04) {
            item.x = item.tx;
            item.y = item.ty;
        }
        const resting = item.x === item.tx && item.y === item.ty;
        // a change of less than a sixth of a pixel is not worth a restyle
        if (glow || item.glow || resting || Math.hypot(item.x - item.px, item.y - item.py) > 0.15) {
            paint(item, glow);
            item.px = item.x;
            item.py = item.y;
        }
        item.glow = glow;
        moving ||= !resting;
    }
    if (moving) {
        frame = requestAnimationFrame(step);
    }
}

function kick() {
    frame ||= requestAnimationFrame(step);
}

/** Everything goes back (the pointer left, the page scrolled, the option is off...). */
function release() {
    pointer = null;
    kick();
}

function enable() {
    const { signal } = (listening = new AbortController());
    const on = (target, type, fn, capture = false) => target.addEventListener(type, fn, { passive: true, capture, signal });
    on(document, "pointermove", (ev) => {
        if (ev.pointerType !== "mouse" || !canAnimate()) {
            return release();
        }
        if (press && !ev.buttons) {
            press = null;
        }
        if (press && Math.hypot(ev.clientX - press.x, ev.clientY - press.y) > DRAG) {
            press = null;
            return release();
        }
        pointer = press ? pointer : { x: ev.clientX, y: ev.clientY };
        kick();
    });
    on(document, "pointerdown", (ev) => (press = ev.pointerType === "mouse" ? { x: ev.clientX, y: ev.clientY } : null), true);
    const letGo = () => {
        press = null;
        kick();
    };
    on(document, "pointerup", letGo, true);
    on(document, "pointercancel", letGo, true);
    on(document.documentElement, "pointerleave", release);
    // The page moves under a still pointer: forget the boxes, and let go until the pointer moves again.
    const moved = () => {
        stale = true;
        release();
    };
    on(document, "scroll", moved, true);
    on(window, "resize", moved);
    on(document, "click", () => (stale = true), true); // a click may change the page
    on(document, "visibilitychange", release);
}

function disable() {
    listening?.abort();
    listening = null;
    cancelAnimationFrame(frame);
    frame = 0;
    for (const { anim } of items) {
        anim?.cancel();
    }
    items = [];
    pointer = press = null;
    stale = true;
}

registry.category("services").add("md_nearby", {
    start() {
        const fine = window.matchMedia("(any-pointer: fine)");
        const sync = () => {
            const on = fine.matches && document.body.classList.contains("o_md_nearby");
            if (on && !listening) {
                enable();
            } else if (!on && listening) {
                disable();
            }
        };
        // The designer previews the choice by toggling the class.
        new MutationObserver(sync).observe(document.body, { attributes: true, attributeFilter: ["class"] });
        sync();
    },
});
