import { useListener } from "@odoo/owl";
import { router } from "@web/core/browser/router";
import { patch } from "@web/core/utils/patch";
import { onWillRender } from "@web/owl2/utils";
import { ActionContainer } from "@web/webclient/actions/action_container";
import { ActionPlugin } from "@web/webclient/actions/action_plugin";
import { KanbanRecord } from "@web/views/kanban/kanban_record";
import { ListRenderer } from "@web/views/list/list_renderer";
import { isExpressive } from "../expressive";

// Page transitions (View Transitions API, same-document) around action container updates.
// The new action is rendered off-DOM by Owl as usual; only the final DOM patch (the root
// fiber's complete()) is deferred into startViewTransition's update callback, so the old
// snapshot is the old page and the new one is the fully rendered new page.
// Each transition costs two full-page snapshots (old and new) before the new page shows, so the frequent
// hops (app switch, a record and its list/kanban, the view switcher) get a compositor-only fade of the
// new content instead; the full transition is kept for breadcrumb moves between models and the home.
// With the "Expressive" motion preference (body.o_m3_motion_expressive, server-side) every navigation gets
// the full M3 transition: app switch fade-through, row/card <-> form container transform, view switches.

const MULTI_RECORD = ["list", "kanban"];
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const html = document.documentElement;
let active = null; // running ViewTransition
let named = [];
let clearing = false; // the pending action update comes from a clearBreadcrumbs doAction (app switch)
let motion; // "expressive" or "fast", read once: changing the preference reloads the page

function expressiveMotion() {
    if (motion === undefined) {
        motion = document.body.classList.contains("o_m3_motion_expressive") ? "expressive" : "fast";
        if (motion === "expressive") {
            // Set once, before the first transition; the slower springs in transitions.scss key on it.
            html.dataset.m3Motion = motion;
        }
    }
    return motion === "expressive";
}

function canTransition() {
    return (
        isExpressive() &&
        document.startViewTransition &&
        !reducedMotion.matches &&
        !document.hidden &&
        // automated tours click fast and only check the DOM: keep them deterministic
        !odoo.loader.modules.has("@web_tour/tour_automatic/tour_automatic")
    );
}

function setName(el, name) {
    el.style.viewTransitionName = name;
    named.push(el);
}

function cleanup() {
    for (const el of named) {
        el.style.viewTransitionName = "";
    }
    named = [];
    delete html.dataset.m3Vt;
}

// Snapshots cost a full style + paint of the old and the new page, inside the click's frame budget:
// on very large pages (big lists/kanbans) swap without the transition.
const HEAVY_PAGE = 3000; // ponytail: element count proxy; measure snapshot cost if it misfires
const isHeavy = () => document.querySelector(".o_action_manager")?.getElementsByTagName("*").length > HEAVY_PAGE;

// Router state of the page on screen. router.current can't be used as "before": on browser
// back/forward it already holds the target state when the action updates.
let committed = router.current;

const recordEl = (resId) =>
    resId && document.querySelector(`.o_action_manager [data-m3-res-id="${CSS.escape(String(resId))}"]`);
const sheetEl = () => document.querySelector(".o_action_manager .o_form_sheet_bg");

/** Record id shown by the old form, following its pager (same source as Odoo's restore()). */
function shownResId(container) {
    const controller = Object.values(container.__owl__.children)[0]?.component;
    const exports = controller?.__getLocalState__?.callbacks || [];
    return Object.assign({}, ...exports.map((fn) => fn())).resId;
}

// A click on the transition overlay targets <html>: end the animation so the next click lands.
document.addEventListener("pointerdown", () => active?.skipTransition(), true);

/** Snapshot what's needed to classify the navigation, before Owl patches the DOM. */
function prepare(container, prevInfo, info) {
    if (!prevInfo.Component || !info.Component || !canTransition() || isHeavy()) {
        return null;
    }
    const prev = prevInfo.componentProps || {};
    const next = info.componentProps || {};
    const sameModel = next.resModel && next.resModel === prev.resModel;
    if (!expressiveMotion() && (clearing || (sameModel && next.type !== prev.type))) {
        return { fade: true }; // app switch, or same model in another view (record <-> list, view switcher)
    }
    const stack = committed.actionStack || [];
    const plan = {
        // clearBreadcrumbs (app switch, expressive motion): a fade-through whatever the stack depths
        clear: clearing,
        // Odoo's blank component (app switch without our noEmptyTransition, controller errors)
        blank: info.Component.name === "BlankComponent",
        afterBlank: prevInfo.Component.name === "BlankComponent",
        // EE home menu is a client action pushed on the stack: fade, don't slide
        home: Boolean(document.querySelector(".o_action_manager .o_home_menu")),
        toHome: next.action?.tag === "menu",
        stack: JSON.stringify(stack),
        depth: stack.length,
        from: null,
        backResId: null,
    };
    if (sameModel && expressiveMotion()) {
        if (next.type === "form" && MULTI_RECORD.includes(prev.type)) {
            plan.from = recordEl(next.resId); // card/row -> form
        } else if (prev.type === "form" && MULTI_RECORD.includes(next.type)) {
            plan.from = sheetEl(); // form -> card/row
            plan.backResId = plan.from && shownResId(container);
        }
    }
    return plan;
}

/** Runs after the patch (router state is pushed in the controller's onMounted). */
function classify(plan) {
    if (plan.clear || plan.blank || plan.afterBlank || plan.home || document.querySelector(".o_action_manager .o_home_menu")) {
        return "fade";
    }
    const stack = router.current.actionStack || [];
    if (!plan.from && JSON.stringify(stack) === plan.stack) {
        return null; // same view reloaded
    }
    if (plan.from) {
        const to = plan.backResId ? recordEl(plan.backResId) : sheetEl();
        if (to) {
            setName(to, "m3-container");
            return "container";
        }
    }
    const delta = stack.length - plan.depth;
    return delta > 0 ? "forward" : delta < 0 ? "back" : "fade";
}

/**
 * Rendering (and so requestAnimationFrame, which drives Owl's scheduler) is paused while a
 * view transition's update callback runs: flush Owl by hand until found() or ~300ms.
 */
async function renderUntil(container, found) {
    const scheduler = container.__owl__.app.scheduler;
    for (let i = 0; i < 20 && !found(); i++) {
        await new Promise((resolve) => setTimeout(resolve, 16));
        scheduler.processTasks();
    }
}

/** Defers the root fiber's DOM patch into a view transition, once per fiber. */
function deferPatch(container) {
    const fiber = container.__owl__.fiber?.root;
    if (!fiber || fiber.m3Deferred) {
        return;
    }
    const complete = fiber.complete;
    let pending = false;
    fiber.m3Deferred = true;
    fiber.complete = function () {
        // Owl's scheduler retries complete() every frame until the patch is applied.
        if (pending || fiber.node.fiber !== fiber) {
            return;
        }
        // The plan stays on the container until a patch actually runs in a transition: a
        // re-render while this one is pending (e.g. the app's menus updating on an app switch)
        // supersedes this fiber, and the newer fiber picks the plan up again in onWillRender.
        const plan = container.m3Plan;
        if (!plan || plan.fade) {
            if (plan) {
                // The new app's palette lands in the same style pass as the new page (app_color_service).
                container.env.bus.trigger("MD:VIEW-WILL-PATCH", { home: false });
            }
            return complete.call(fiber);
        }
        pending = true;
        // A data attribute, not a class: Odoo's [class*=…] selectors turn any class change on
        // <html> into a restyle of the whole page; this one only touches the m3-vt rules.
        html.dataset.m3Vt = "";
        if (plan.from) {
            setName(plan.from, "m3-container");
        }
        const vt = document.startViewTransition(async () => {
            pending = false;
            // Re-rendered by a newer navigation meanwhile: the scheduler completes it later.
            if (fiber.node.fiber !== fiber || fiber.counter || !fiber.bdom) {
                return vt.skipTransition();
            }
            if (container.m3Plan === plan) {
                container.m3Plan = null;
            }
            const t0 = performance.now();
            // Lets the app color land in the same style pass as the new page (app_color_service).
            container.env.bus.trigger("MD:VIEW-WILL-PATCH", { home: plan.toHome });
            complete.call(fiber);
            if (plan.backResId) {
                // Lists/kanbans restored from the breadcrumb load their records after mounting.
                await renderUntil(container, () => recordEl(plan.backResId));
            }
            if (active !== vt) {
                // Superseded by a newer navigation (which already cleaned up): don't mark <html>
                // or name elements again, nothing would clear them.
                return;
            }
            const kind = classify(plan);
            if (kind) {
                html.dataset.m3Vt = kind;
            } else {
                vt.skipTransition();
            }
            if (odoo.debug) {
                console.debug(`[m3-vt] ${kind || "skip"} in ${(performance.now() - t0).toFixed(1)}ms`);
            }
        });
        active = vt;
        vt.finished.finally(() => {
            if (active === vt) {
                active = null;
                cleanup();
            }
        });
    };
}

patch(ActionContainer.prototype, {
    setup() {
        expressiveMotion(); // reads the preference (and marks <html>) once, before any navigation
        // Registered before the original listener so this.info is still the old action.
        useListener(this.env.bus, "ACTION_MANAGER:UPDATE", ({ detail }) => {
            active?.skipTransition(); // a new navigation cancels the running transition
            active = null;
            cleanup();
            try {
                this.m3Plan = prepare(this, this.info || {}, detail || {});
                clearing = false;
            } catch (e) {
                this.m3Plan = null; // never let a transition break navigation
                console.warn("[m3-vt] skipped:", e);
            }
        });
        useListener(this.env.bus, "ACTION_MANAGER:UI-UPDATED", () => {
            committed = router.current;
            if (this.m3Plan?.fade) {
                this.m3Plan = null;
                // Mounted, not painted yet: opacity runs on the compositor, nothing restyles per frame.
                document.querySelector(".o_action_manager > .o_action .o_content")?.animate(
                    { opacity: [0, 1] },
                    { duration: 137, easing: "cubic-bezier(.2, 0, 0, 1)" } // fast-effects spring
                );
            }
        });
        super.setup();
        onWillRender(() => {
            if (this.m3Plan) {
                deferPatch(this);
            }
        });
    },
});

// App switches (clearBreadcrumbs) mount Odoo's blank page while the app loads, which would cut the
// old page to empty before the fade-in. With a transition to come, keep the old page up instead
// (Odoo's own noEmptyTransition, as Studio does): the old app stays until the new one fades in
// (expressive motion: one fade-through from the old app to the new one).
patch(ActionPlugin.prototype, {
    setup() {
        super.setup(...arguments);
        const doAction = this.doAction;
        this.doAction = (actionRequest, options = {}) => {
            if (options.clearBreadcrumbs && canTransition()) {
                clearing = true;
                options = { noEmptyTransition: true, ...options };
            }
            return doAction(actionRequest, options);
        };
    },
});

// data-m3-res-id lets a card/row and its form find each other; only with expressive motion.
patch(KanbanRecord.prototype, {
    get m3ResId() {
        return isExpressive() && expressiveMotion() ? this.props.record.resId : undefined;
    },
});

patch(ListRenderer.prototype, {
    m3ResId(record) {
        return isExpressive() && expressiveMotion() ? record.resId : undefined;
    },
});
