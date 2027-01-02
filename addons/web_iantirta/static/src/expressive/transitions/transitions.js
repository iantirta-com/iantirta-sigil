import { useListener } from "@odoo/owl";
import { router } from "@web/core/browser/router";
import { patch } from "@web/core/utils/patch";
import { onWillRender } from "@web/owl2/utils";
import { ActionContainer } from "@web/webclient/actions/action_container";
import { ActionPlugin } from "@web/webclient/actions/action_plugin";
import { KanbanRecord } from "@web/views/kanban/kanban_record";
import { ListRenderer } from "@web/views/list/list_renderer";
import { isExpressive } from "@web_iantirta/expressive/core/expressive";

// Page motion. The new page is on screen, live and clickable, as soon as Odoo has rendered it; motion only
// plays on top of it. Nothing waits for an animation and nothing is snapshotted. Everything here animates
// transform and opacity through WAAPI, so it runs on the compositor: no style, layout or paint per frame.
// "Fast" motion: the new content fades in. "Expressive": it also grows out of what was clicked (an app's
// icon, a row, a card), slides back on the way out, and points out the record you come back from.

const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const ICONS = ".o_md_launcher_icon, .o_app_icon, .o_md_rail_item img, .o_md_rail_item .oi, .o_md_rec_icon";
const APPS = ".o_md_launcher_app a, .o_app, .o_md_rail_item";
const RECORDS = ".o_kanban_record, .o_data_row, .o_md_rec_card, .o_md_num_card";
const ORIGIN_TTL = 5000; // a slow server may answer long after the click
const PRESS = 1.3; // how far a clicked icon swells
export const spring = (name) => {
    const css = getComputedStyle(document.documentElement);
    const get = (k) => css.getPropertyValue(`--md-sys-motion-spring-${name}-${k}`).trim();
    return { duration: parseFloat(get("duration")) * (get("duration").endsWith("ms") ? 1 : 1000), easing: get("easing") };
};
let springs; // read once: the tokens never change after load
let origin = null; // what was clicked last
let running = [];
let press = null; // the clicked icon swelling until its app is ready

// Body classes, server-side (webclient_templates.xml) and live in the home designer.
export const expressiveMotion = () => document.body.classList.contains("o_md_motion_expressive");
/** The user's animation speed (body.o_md_speed_*; none: normal), as a factor on how long page motion plays. */
export const SPEEDS = { quick: 0.7, relaxed: 1.6, slow: 2.5 };
export const pace = () => SPEEDS[Object.keys(SPEEDS).find((speed) => document.body.classList.contains(`o_md_speed_${speed}`))] || 1;
const readSprings = () => (springs ||= { effects: spring("fast-effects"), spatial: spring("slow-spatial"), content: spring("default-spatial") });

export function canAnimate() {
    return (
        isExpressive() &&
        !reducedMotion.matches &&
        !document.hidden &&
        // automated tours click fast and only check the DOM: keep them deterministic
        !odoo.loader.modules.has("@web_tour/tour_automatic/tour_automatic")
    );
}

function play(el, keyframes, options) {
    const animation = el.animate(keyframes, { fill: "backwards", ...options });
    running.push(animation);
    return animation;
}

/** The icon's own shape: its clip-path is in %, so the same value fits it at any size. */
function clipOf(el) {
    const clip = getComputedStyle(el).clipPath;
    return clip.startsWith("polygon") ? clip : ""; // else transitions.scss' cookie
}

/** Remember the clicked app or record: its box, measured while the page is still (layout is clean). */
document.addEventListener(
    "click",
    (ev) => {
        origin = null;
        const app = ev.target.closest?.(APPS);
        const el = app ? app.querySelector(ICONS) || app : ev.target.closest?.(RECORDS);
        const page = el && expressiveMotion() && document.querySelector(".o_action_manager");
        if (page) {
            origin = { app: Boolean(app), clip: app && clipOf(el), box: el.getBoundingClientRect(), page: page.getBoundingClientRect(), at: performance.now() };
            press?.cancel();
            if (app && canAnimate()) {
                // Answers the click at once; ends by itself if the click opens nothing.
                press = el.animate({ scale: [1, PRESS, PRESS, 1], offset: [0, 0.2, 0.9, 1] }, { duration: 1500, easing: "ease-out" });
            }
        }
    },
    true
);

// The browser's back / forward opens nothing out of the last click.
window.addEventListener("popstate", () => (origin = null));

/** One tonal shape, from the clicked box to the whole page, fading as the page shows through. */
function grow({ app, demo, clip, box, page }) {
    const stage = document.createElement("div");
    stage.className = demo ? "o_md_grow o_md_grow_demo" : "o_md_grow";
    stage.setAttribute("aria-hidden", "true");
    stage.style.cssText = `left:${page.left}px;top:${page.top}px;width:${page.width}px;height:${page.height}px`;
    const shape = stage.appendChild(document.createElement("div"));
    shape.className = app ? "o_md_grow_app" : "o_md_grow_record";
    shape.style.clipPath = clip || "";
    // Inside the action manager's colour scope, so it wears the new app's palette.
    stage.classList.add("o_md_app_tinted");
    document.body.append(stage);
    let from, to;
    if (app) {
        const size = 512; // the shape's own size (transitions.scss)
        const x = box.left + box.width / 2 - page.left - size / 2;
        const y = box.top + box.height / 2 - page.top - size / 2;
        const reach = Math.hypot(Math.max(x + size / 2, page.width - x - size / 2), Math.max(y + size / 2, page.height - y - size / 2));
        from = `translate(${x}px, ${y}px) scale(${(box.width * PRESS) / size}) rotate(0deg)`;
        to = `translate(${x}px, ${y}px) scale(${(reach * 3) / size}) rotate(60deg)`;
    } else {
        from = `translate(${box.left - page.left}px, ${box.top - page.top}px) scale(${box.width / page.width}, ${box.height / page.height})`;
        to = "none";
    }
    const duration = springs.spatial.duration * pace();
    const animation = play(shape, { transform: [from, to] }, { duration, easing: "cubic-bezier(.2, 0, 0, 1)", fill: "both" });
    // The page is readable under it halfway through; a record's own surface is only a hint.
    play(shape, { opacity: app ? [1, 0.8, 0] : [0.6, 0.35, 0], offset: [0, 0.3, 1] }, { duration: duration * 0.75, fill: "both" });
    animation.finished.catch(() => {}).finally(() => stage.remove());
}

/** Play an app's opening over the home (the designer's preview of a speed). */
export function demoMotion(home) {
    const icon = home?.querySelector(ICONS);
    if (icon && canAnimate()) {
        readSprings();
        document.querySelector(".o_md_grow_demo")?.remove();
        grow({ demo: true, app: true, clip: clipOf(icon), box: icon.getBoundingClientRect(), page: home.getBoundingClientRect() });
    }
}

function enter(kind, resId) {
    press?.cancel();
    press = null;
    const page = document.querySelector(".o_action_manager > .o_action");
    const content = page?.querySelector(".o_content") || page;
    if (!content || !kind) {
        return;
    }
    readSprings();
    play(content, { opacity: [0, 1] }, springs.effects);
    if (!expressiveMotion()) {
        return;
    }
    let from = origin && performance.now() - origin.at < ORIGIN_TTL ? origin : null;
    origin = null;
    if (from?.app && kind !== "home") {
        kind = "forward"; // opening an app clears the breadcrumbs: fewer of them, but not a way back
    } else if (kind === "back") {
        from = null;
    }
    if (from) {
        grow(from);
    }
    const start = { back: "translateX(-32px)", forward: "translateY(24px)", home: "scale(.94)" }[kind] || "translateY(24px)";
    play(content, { transform: [start, "none"] }, { ...springs.content, duration: springs.content.duration * pace() });
    if (kind === "back" && resId) {
        const record = page.querySelector(`[data-md-res-id="${CSS.escape(String(resId))}"]`);
        record && play(record, { opacity: [0.35, 1] }, { ...springs.spatial, delay: springs.effects.duration });
    }
}

/** Record shown by the old form, following its pager (same source as Odoo's restore()). */
function shownResId(container) {
    const controller = Object.values(container.__owl__.children)[0]?.component;
    const exports = controller?.__getLocalState__?.callbacks || [];
    return Object.assign({}, ...exports.map((fn) => fn())).resId;
}

/** The old page goes first, then the new palette lands with the new page: each is styled at most once. */
function patchOnce(container) {
    const fiber = container.__owl__.fiber?.root;
    if (!fiber || fiber.mdPatched) {
        return;
    }
    fiber.mdPatched = true;
    const complete = fiber.complete;
    fiber.complete = function () {
        const old = document.querySelector(".o_action_manager > .o_action");
        if (old) {
            old.style.display = "none";
        }
        try {
            container.env.bus.trigger("MD:VIEW-WILL-PATCH", { home: container.mdHome });
            return complete.call(fiber);
        } finally {
            if (old?.isConnected) {
                old.style.display = ""; // not replaced after all
            }
        }
    };
}

let depth = (router.current.actionStack || []).length;

patch(ActionContainer.prototype, {
    setup() {
        // Registered before the original listener so this.info is still the old action.
        useListener(this.env.bus, "ACTION_MANAGER:UPDATE", ({ detail: next }) => {
            for (const animation of running) {
                animation.cancel(); // a new navigation ends the running motion
            }
            running = [];
            this.mdPlan = null;
            const action = next?.componentProps?.action;
            this.mdHome = action && action.tag === "menu"; // undefined: Odoo's blank page
            const prev = this.info || {};
            if (!prev.Component || !next?.Component || !canAnimate()) {
                return;
            }
            const [a, b] = [prev.componentProps || {}, next.componentProps || {}];
            this.mdPlan = {
                home: this.mdHome,
                reload: Boolean(b.resModel) && b.resModel === a.resModel && b.type === a.type && b.resId === a.resId && b.action?.id === a.action?.id,
                resId: expressiveMotion() && a.type === "form" && b.resModel === a.resModel ? shownResId(this) : null,
            };
        });
        useListener(this.env.bus, "ACTION_MANAGER:UI-UPDATED", () => {
            const plan = this.mdPlan;
            const before = depth;
            depth = (router.current.actionStack || []).length;
            this.mdPlan = null;
            if (plan && !plan.reload) {
                enter(plan.home ? "home" : plan.resId || depth < before ? "back" : "forward", plan.resId);
            }
        });
        super.setup();
        onWillRender(() => {
            if (this.mdHome !== undefined) {
                patchOnce(this);
            }
        });
    },
});

// App switches (clearBreadcrumbs) mount Odoo's blank page while the app loads, which would cut the
// old page to empty before the entrance. Keep the old page up instead (Odoo's own noEmptyTransition, as
// Studio does) until the new one is ready.
patch(ActionPlugin.prototype, {
    setup() {
        super.setup(...arguments);
        const doAction = this.doAction;
        this.doAction = (actionRequest, options = {}) => {
            if (options.clearBreadcrumbs && canAnimate()) {
                options = { noEmptyTransition: true, ...options };
            }
            return doAction(actionRequest, options);
        };
    },
});

// data-md-res-id finds the card/row to point out when coming back from its form; expressive motion only.
patch(KanbanRecord.prototype, {
    get mdResId() {
        return isExpressive() && expressiveMotion() ? this.props.record.resId : undefined;
    },
});

patch(ListRenderer.prototype, {
    mdResId(record) {
        return isExpressive() && expressiveMotion() ? record.resId : undefined;
    },
});
