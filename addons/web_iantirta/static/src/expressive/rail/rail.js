import { Component, onMounted, onPatched, onWillUnmount, proxy, signal, useListener } from "@odoo/owl";
import { browser } from "@web/core/browser/browser";
import { router } from "@web/core/browser/router";
import { SIZES } from "@web/core/ui/ui_utils";
import { localization } from "@web/core/l10n/localization";
import { _t } from "@web/core/l10n/translation";
import { useService } from "@web/core/utils/hooks";
import { patch } from "@web/core/utils/patch";
import { render } from "@web/owl2/utils";
import { WebClient } from "@web/webclient/webclient";
import { isExpressive } from "@web_iantirta/expressive/core/expressive";
import { openHome } from "@web_iantirta/expressive/home/launcher";
import { RecordIcon } from "@web_iantirta/expressive/records/record_rows";
import { canAnimate, expressiveMotion, pace, spring } from "@web_iantirta/expressive/transitions/transitions";

const STORAGE_KEY = "md_rail_expanded";

/** M3 Expressive navigation rail. See README.md for the DOM / CSS contract. */
export class ExpressiveRail extends Component {
    static template = "web_iantirta.Rail";
    static components = { RecordIcon };

    root = signal.ref();
    list = signal.ref();

    setup() {
        this.menuService = useService("menu");
        this.actionService = useService("action");
        this.records = useService("md_records");
        this.state = proxy({ expanded: browser.localStorage.getItem(STORAGE_KEY) === "1" });
        const rerender = () => render(this);
        useListener(this.env.bus, "MENUS:APP-CHANGED", rerender);
        useListener(this.env.bus, "ACTION_MANAGER:UI-UPDATED", () => {
            this.setAtHome(this.isHome);
            rerender();
        });
        // Just before the page changes (transitions.js): the new page is laid out once, at its own width.
        useListener(this.env.bus, "MD:VIEW-WILL-PATCH", ({ detail }) => detail.home !== undefined && this.setAtHome(detail.home));
        useListener(this.env.bus, "HOME-MENU:TOGGLED", rerender);
        // Medium windows (md) always get the collapsed rail.
        this.ui = useService("ui");
        useListener(this.env.bus, "resize", rerender);

        const body = document.body.classList;
        onMounted(() => {
            body.add("o_md_rail_on");
            body.toggle("o_md_at_home", !router.current.actionStack?.length); // until the first page says
            body.toggle("o_md_rail_expanded", this.expanded);
            this.schedulePlaceIndicator();
        });
        onPatched(() => {
            body.toggle("o_md_rail_expanded", this.expanded);
            this.schedulePlaceIndicator();
        });
        onWillUnmount(() => {
            cancelAnimationFrame(this.indicatorFrame);
            body.remove("o_md_rail_on", "o_md_rail_expanded", "o_md_rail_resizing", "o_md_at_home");
        });
    }

    get expanded() {
        return this.state.expanded && this.ui.size >= SIZES.LG;
    }

    get apps() {
        return this.menuService.getApps();
    }

    get isHome() {
        return this.actionService.currentController?.action.tag === "menu";
    }

    get currentApp() {
        return this.isHome ? null : this.menuService.getCurrentApp();
    }

    get toggleLabel() {
        return this.expanded ? _t("Collapse navigation") : _t("Expand navigation");
    }

    iconParts(app) {
        const [icon, color, background] = (app.webIcon || "").split(",");
        return { icon, style: `color: ${color}; background-color: ${background}` };
    }

    href(app) {
        return `/sigil/${app.actionPath || "action-" + app.actionID}`;
    }

    /** Layout reads never run inside the patch (it's in the view-transition callback): next frame. */
    schedulePlaceIndicator() {
        cancelAnimationFrame(this.indicatorFrame);
        this.indicatorFrame = requestAnimationFrame(() => this.placeIndicator());
    }

    /** The pill springs to the active item: only its y is measured, size comes from CSS. */
    placeIndicator() {
        const list = this.list();
        const indicator = list?.querySelector(".o_md_rail_indicator");
        const item = list?.querySelector(".o_md_rail_item[aria-current]");
        // Collapsed: the pill sits behind the icon; expanded: behind the whole row.
        const active = this.expanded ? item : item?.querySelector(".o_md_rail_target");
        if (!indicator || !list.offsetParent) {
            return; // hidden rail (phones): nothing to measure
        }
        const travels = !indicator.classList.contains("d-none"); // back from the home: already in place
        if (!active) {
            indicator.classList.add("d-none");
            return;
        }
        const y = active.getBoundingClientRect().top - list.getBoundingClientRect().top + list.scrollTop;
        const previous = parseFloat(indicator.style.getPropertyValue("--md-rail-indicator-y"));
        indicator.style.setProperty("--md-rail-indicator-y", `${y}px`);
        indicator.classList.remove("d-none");
        if (travels && !isNaN(previous) && previous !== y) {
            // Squash while travelling, then spring back to the pill.
            indicator.classList.add("o_md_rail_indicator_moving");
            clearTimeout(this.movingTimeout);
            this.movingTimeout = setTimeout(() => indicator.classList.remove("o_md_rail_indicator_moving"), 140);
        }
    }

    /**
     * The home already shows every app: the rail leaves through the window's edge there, and comes back
     * with an app. The page takes its final width at once; only the rail moves (transform, compositor).
     */
    setAtHome(home) {
        const body = document.body.classList;
        const rail = this.root();
        if (home === body.contains("o_md_at_home") || !rail) {
            return;
        }
        body.remove("o_md_rail_resizing");
        body.toggle("o_md_at_home", home);
        this.slide?.cancel();
        if (!canAnimate()) {
            return;
        }
        const out = `translateX(${localization.direction === "rtl" ? "" : "-"}100%)`;
        const { duration } = spring(expressiveMotion() ? "default-spatial" : "default-effects");
        this.slide = rail.animate(
            // Visible while it leaves: at home it's hidden (rail.scss), out of the keyboard's way too.
            { transform: home ? ["none", out] : [out, "none"], visibility: ["visible", "visible"] },
            { duration: duration * (expressiveMotion() ? pace() : 1), easing: home ? "cubic-bezier(.2, 0, 0, 1)" : "cubic-bezier(.05, .7, .1, 1)" }
        );
    }

    toggleExpanded() {
        document.body.classList.add("o_md_rail_resizing"); // the width only animates here
        this.state.expanded = !this.state.expanded;
        browser.localStorage.setItem(STORAGE_KEY, this.state.expanded ? "1" : "0");
    }

    onHomeClick() {
        openHome(this.env);
    }

    onAppClick(app) {
        this.menuService.selectMenu(app);
    }
}

patch(WebClient.prototype, {
    /** Rendered by the WebClient template extension (rail.xml); undefined = stock DOM. */
    get mdRail() {
        return isExpressive() ? ExpressiveRail : undefined;
    },
});
