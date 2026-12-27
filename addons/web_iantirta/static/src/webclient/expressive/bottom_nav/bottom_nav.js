import { Component, onMounted, onPatched, onWillUnmount, proxy, signal, useListener } from "@odoo/owl";
import { _t } from "@web/core/l10n/translation";
import { useService } from "@web/core/utils/hooks";
import { render } from "@web/owl2/utils";
import { openHome } from "../home_menu/home_menu";


const TINT_ROLES = ["surface", "surface-container", "surface-container-high", "secondary-container", "on-secondary-container", "on-surface", "on-surface-variant"];
const ACTIVITIES = "mail.mail_activity_action_my";


// Material Symbols Rounded (Apache-2.0, google/material-design-icons), 400 weight, opsz 24,
// viewBox 0 -960 960 960: [outlined, filled]. Inlined so the bar needs no icon font.
const NAV_ICONS = {
    home: [
        "M240 -200H360V-400Q360 -417 371.5 -428.5Q383 -440 400 -440H560Q577 -440 588.5 -428.5Q600 -417 600 -400V-200H720V-560Q720 -560 720 -560Q720 -560 720 -560L480 -740Q480 -740 480 -740Q480 -740 480 -740L240 -560Q240 -560 240 -560Q240 -560 240 -560ZM160 -200V-560Q160 -579 168.5 -596Q177 -613 192 -624L432 -804Q453 -820 480 -820Q507 -820 528 -804L768 -624Q783 -613 791.5 -596Q800 -579 800 -560V-200Q800 -167 776.5 -143.5Q753 -120 720 -120H560Q543 -120 531.5 -131.5Q520 -143 520 -160V-360Q520 -360 520 -360Q520 -360 520 -360H440Q440 -360 440 -360Q440 -360 440 -360V-160Q440 -143 428.5 -131.5Q417 -120 400 -120H240Q207 -120 183.5 -143.5Q160 -167 160 -200ZM480 -470Q480 -470 480 -470Q480 -470 480 -470Q480 -470 480 -470Q480 -470 480 -470Q480 -470 480 -470Q480 -470 480 -470Z",
        "M160 -200V-560Q160 -579 168.5 -596Q177 -613 192 -624L432 -804Q453 -820 480 -820Q507 -820 528 -804L768 -624Q783 -613 791.5 -596Q800 -579 800 -560V-200Q800 -167 776.5 -143.5Q753 -120 720 -120H600Q583 -120 571.5 -131.5Q560 -143 560 -160V-360Q560 -377 548.5 -388.5Q537 -400 520 -400H440Q423 -400 411.5 -388.5Q400 -377 400 -360V-160Q400 -143 388.5 -131.5Q377 -120 360 -120H240Q207 -120 183.5 -143.5Q160 -167 160 -200Z",
    ],
    search: [
        "M380 -320Q271 -320 195.5 -395.5Q120 -471 120 -580Q120 -689 195.5 -764.5Q271 -840 380 -840Q489 -840 564.5 -764.5Q640 -689 640 -580Q640 -536 626 -497Q612 -458 588 -428L812 -204Q823 -193 823 -176Q823 -159 812 -148Q801 -137 784 -137Q767 -137 756 -148L532 -372Q502 -348 463 -334Q424 -320 380 -320ZM380 -400Q455 -400 507.5 -452.5Q560 -505 560 -580Q560 -655 507.5 -707.5Q455 -760 380 -760Q305 -760 252.5 -707.5Q200 -655 200 -580Q200 -505 252.5 -452.5Q305 -400 380 -400Z",
        "M380 -320Q271 -320 195.5 -395.5Q120 -471 120 -580Q120 -689 195.5 -764.5Q271 -840 380 -840Q489 -840 564.5 -764.5Q640 -689 640 -580Q640 -536 626 -497Q612 -458 588 -428L812 -204Q823 -193 823 -176Q823 -159 812 -148Q801 -137 784 -137Q767 -137 756 -148L532 -372Q502 -348 463 -334Q424 -320 380 -320ZM380 -400Q455 -400 507.5 -452.5Q560 -505 560 -580Q560 -655 507.5 -707.5Q455 -760 380 -760Q305 -760 252.5 -707.5Q200 -655 200 -580Q200 -505 252.5 -452.5Q305 -400 380 -400Z",
    ],
    forum: [
        "M840 -136Q832 -136 825 -139Q818 -142 812 -148L720 -240H320Q287 -240 263.5 -263.5Q240 -287 240 -320V-360H680Q713 -360 736.5 -383.5Q760 -407 760 -440V-720H800Q833 -720 856.5 -696.5Q880 -673 880 -640V-177Q880 -159 868 -147.5Q856 -136 840 -136ZM160 -473 207 -520H600Q600 -520 600 -520Q600 -520 600 -520V-800Q600 -800 600 -800Q600 -800 600 -800H160Q160 -800 160 -800Q160 -800 160 -800ZM120 -336Q104 -336 92 -347.5Q80 -359 80 -377V-800Q80 -833 103.5 -856.5Q127 -880 160 -880H600Q633 -880 656.5 -856.5Q680 -833 680 -800V-520Q680 -487 656.5 -463.5Q633 -440 600 -440H240L148 -348Q142 -342 135 -339Q128 -336 120 -336ZM160 -520V-800Q160 -800 160 -800Q160 -800 160 -800Q160 -800 160 -800Q160 -800 160 -800V-520Q160 -520 160 -520Q160 -520 160 -520Z",
        "M840 -136Q832 -136 825 -139Q818 -142 812 -148L720 -240H320Q287 -240 263.5 -263.5Q240 -287 240 -320V-360H680Q713 -360 736.5 -383.5Q760 -407 760 -440V-720H800Q833 -720 856.5 -696.5Q880 -673 880 -640V-177Q880 -159 868 -147.5Q856 -136 840 -136ZM120 -336Q104 -336 92 -347.5Q80 -359 80 -377V-800Q80 -833 103.5 -856.5Q127 -880 160 -880H600Q633 -880 656.5 -856.5Q680 -833 680 -800V-520Q680 -487 656.5 -463.5Q633 -440 600 -440H240L148 -348Q142 -342 135 -339Q128 -336 120 -336Z",
    ],
    schedule: [
        "M520 -496V-640Q520 -657 508.5 -668.5Q497 -680 480 -680Q463 -680 451.5 -668.5Q440 -657 440 -640V-481Q440 -473 443 -465.5Q446 -458 452 -452L584 -320Q595 -309 612 -309Q629 -309 640 -320Q651 -331 651 -348Q651 -365 640 -376ZM480 -80Q397 -80 324 -111.5Q251 -143 197 -197Q143 -251 111.5 -324Q80 -397 80 -480Q80 -563 111.5 -636Q143 -709 197 -763Q251 -817 324 -848.5Q397 -880 480 -880Q563 -880 636 -848.5Q709 -817 763 -763Q817 -709 848.5 -636Q880 -563 880 -480Q880 -397 848.5 -324Q817 -251 763 -197Q709 -143 636 -111.5Q563 -80 480 -80ZM480 -480Q480 -480 480 -480Q480 -480 480 -480Q480 -480 480 -480Q480 -480 480 -480Q480 -480 480 -480Q480 -480 480 -480Q480 -480 480 -480Q480 -480 480 -480ZM480 -160Q613 -160 706.5 -253.5Q800 -347 800 -480Q800 -613 706.5 -706.5Q613 -800 480 -800Q347 -800 253.5 -706.5Q160 -613 160 -480Q160 -347 253.5 -253.5Q347 -160 480 -160Z",
        "M520 -496V-640Q520 -657 508.5 -668.5Q497 -680 480 -680Q463 -680 451.5 -668.5Q440 -657 440 -640V-481Q440 -473 443 -465.5Q446 -458 452 -452L584 -320Q595 -309 612 -309Q629 -309 640 -320Q651 -331 651 -348Q651 -365 640 -376ZM480 -80Q397 -80 324 -111.5Q251 -143 197 -197Q143 -251 111.5 -324Q80 -397 80 -480Q80 -563 111.5 -636Q143 -709 197 -763Q251 -817 324 -848.5Q397 -880 480 -880Q563 -880 636 -848.5Q709 -817 763 -763Q817 -709 848.5 -636Q880 -563 880 -480Q880 -397 848.5 -324Q817 -251 763 -197Q709 -143 636 -111.5Q563 -80 480 -80Z",
    ],
    menu: [
        "M160 -240Q143 -240 131.5 -251.5Q120 -263 120 -280Q120 -297 131.5 -308.5Q143 -320 160 -320H800Q817 -320 828.5 -308.5Q840 -297 840 -280Q840 -263 828.5 -251.5Q817 -240 800 -240ZM160 -440Q143 -440 131.5 -451.5Q120 -463 120 -480Q120 -497 131.5 -508.5Q143 -520 160 -520H800Q817 -520 828.5 -508.5Q840 -497 840 -480Q840 -463 828.5 -451.5Q817 -440 800 -440ZM160 -640Q143 -640 131.5 -651.5Q120 -663 120 -680Q120 -697 131.5 -708.5Q143 -720 160 -720H800Q817 -720 828.5 -708.5Q840 -697 840 -680Q840 -663 828.5 -651.5Q817 -640 800 -640Z",
        "M160 -240Q143 -240 131.5 -251.5Q120 -263 120 -280Q120 -297 131.5 -308.5Q143 -320 160 -320H800Q817 -320 828.5 -308.5Q840 -297 840 -280Q840 -263 828.5 -251.5Q817 -240 800 -240ZM160 -440Q143 -440 131.5 -451.5Q120 -463 120 -480Q120 -497 131.5 -508.5Q143 -520 160 -520H800Q817 -520 828.5 -508.5Q840 -497 840 -480Q840 -463 828.5 -451.5Q817 -440 800 -440ZM160 -640Q143 -640 131.5 -651.5Q120 -663 120 -680Q120 -697 131.5 -708.5Q143 -720 160 -720H800Q817 -720 828.5 -708.5Q840 -697 840 -680Q840 -663 828.5 -651.5Q817 -640 800 -640Z",
    ],
};


/** M3 navigation bar + modal navigation drawer for phones (< md). CSS hides them on wider screens. */
export class ExpressiveBottomNav extends Component {
    static template = "web_iantirta.BottomNav";

    drawerRef = signal.ref();

    setup() {
        this.action = useService("action");
        this.menu = useService("menu");
        // Discuss / activity counters (mail is optional: no store, no such destinations).
        this.store = this.env.services["mail.store"] && useService("mail.store");
        this.icons = NAV_ICONS;
        this.state = proxy({ drawer: false });
        const update = () => {
            this.resetScroll();
            render(this);
            requestAnimationFrame(() => this.syncTint());
        };
        useListener(this.env.bus, "ACTION_MANAGER:UI-UPDATED", update);
        useListener(this.env.bus, "HOME-MENU:TOGGLED", update);
        useListener(this.env.bus, "M3:OPEN-DRAWER", () => this.openDrawer());
        // One passive capture listener: only flips data-* on the two bars, once per change.
        const onScroll = (ev) => this.onScroll(ev);
        onMounted(() => {
            document.addEventListener("scroll", onScroll, { capture: true, passive: true });
            this.syncTint();
        });
        onWillUnmount(() => document.removeEventListener("scroll", onScroll, { capture: true }));
        onPatched(() => {
            const el = this.focusDrawer && this.drawerRef();
            if (el) {
                this.focusDrawer = false;
                (el.querySelector("[aria-current]") || el.querySelector("a"))?.focus({ preventScroll: true });
            }
        });
    }

    get isHome() {
        const action = this.action.currentController?.action;
        return !action || action.tag === "menu";
    }

    get current() {
        if (this.state.drawer) {
            return "menu";
        }
        if (this.isHome) {
            return "home";
        }
        // Inside an app no destination is current (Menu only while its drawer is open).
        const action = this.action.currentController.action;
        if (action.tag === "mail.action_discuss") {
            return "discuss";
        }
        return action.xml_id === ACTIVITIES ? "activities" : null;
    }
    
    get items() {
        const items = [
            { id: "home", icon: "home", label: _t("Home"), onClick: () => openHome(this.env) },
            { id: "search", icon: "search", label: _t("Search"), onClick: () => this.openSearch() },
        ];
        if (this.store) {
            items.push(
                { id: "discuss", icon: "forum", label: _t("Discuss"), badge: this.store.messagingMenu?.globalCounter,
                    onClick: () => this.action.doAction("mail.action_discuss") },
                { id: "activities", icon: "schedule", label: _t("Activities"), badge: this.store.activityCounter,
                    onClick: () => this.action.doAction(ACTIVITIES, { clearBreadcrumbs: true }) },
            );
        }
        items.push({ id: "menu", icon: "menu", label: _t("Menu"), onClick: () => this.openDrawer() });
        return items;
    }

    get bars() {
        return [document.querySelector(".o_m3_bottom_nav"), document.querySelector(".o_navbar")].filter(Boolean);
    }

    /** Copy the app tint (written by app_color_service on .o_action_manager) onto the bars. */
    syncTint() {
        const source = document.querySelector(".o_action_manager");
        if (!source) {
            return;
        }
        const style = getComputedStyle(source);
        const key = TINT_ROLES.map((role) => style.getPropertyValue(`--m3-sys-color-${role}`)).join("|");
        if (key === this.tintKey) {
            return;
        }
        this.tintKey = key;
        const values = key.split("|");
        for (const bar of this.bars) {
            TINT_ROLES.forEach((role, i) => bar.style.setProperty(`--m3-sys-color-${role}`, values[i]));
        }
    }

    /** Every screen starts with both bars shown; the next scroll event only sets the baseline. */
    resetScroll() {
        this.scrollTarget = null;
        this.setBars(false, "");
    }

    setBars(scrolled, hidden) {
        if (scrolled === this.scrolled && hidden === this.hidden) {
            return;
        }
        this.scrolled = scrolled;
        this.hidden = hidden;
        for (const bar of this.bars) {
            bar.toggleAttribute("data-m3-scrolled", scrolled);
            bar.toggleAttribute("data-m3-hidden", Boolean(hidden));
        }
    }

    onScroll(ev) {
        const target = ev.target === document ? document.scrollingElement : ev.target;
        if (!target?.closest?.(".o_action_manager") && target !== document.scrollingElement) {
            return;
        }
        const top = target.scrollTop;
        if (target !== this.scrollTarget) {
            // New scroller (screen switch, autofocus scroll-into-view): never hide on its first event.
            this.scrollTarget = target;
            this.lastTop = top;
            return;
        }
        const scrolled = top > 4;
        const down = top > this.lastTop + 2;
        const up = top < this.lastTop - 2;
        this.lastTop = top;
        this.setBars(scrolled, down && scrolled ? "1" : up || !scrolled ? "" : this.hidden);
    }

    badgeText(count) {
        return count > 999 ? "999+" : String(count);
    }

    onItemClick(item) {
        navigator.vibrate?.(10);
        item.onClick();
    }

    openSearch() {
        // Odoo's mobile search toggle (now in the top app bar), else the visible input, else the palette.
        const toggle = document.querySelector(".o_navbar_breadcrumbs [data-icon=search]")?.closest("button");
        const input = document.querySelector(".o_control_panel .o_searchview_input");
        if (input) {
            input.focus();
        } else if (toggle) {
            toggle.click();
        } else {
            this.env.services.command.openMainPalette();
        }
    }

    // --- Modal navigation drawer -------------------------------------------------------

    /** Home: the apps. In an app: its menu tree (sections become headers). */
    get drawer() {
        const app = !this.isHome && this.menu.getCurrentApp();
        if (!app) {
            return { title: _t("Apps"), apps: this.menu.getApps(), items: [] };
        }
        return { title: app.name, app, apps: [], items: this.menu.getMenuAsTree(app.id).childrenTree };
    }

    iconParts(app) {
        const [icon, color, background] = (app.webIcon || "").split(",");
        return { icon, style: `color: ${color}; background-color: ${background}` };
    }

    openDrawer() {
        // Reopened during the exit animation: cancel it.
        const el = this.drawerRef();
        el?.removeAttribute("data-m3-closing");
        el?.previousElementSibling?.removeAttribute("data-m3-closing");
        this.state.drawer = true;
        this.focusDrawer = true; // once rendered (onPatched): a rAF can run before the render
    }

    /** Slides out (scrim fades), then unmounts. Reduced motion: unmounts at once. */
    closeDrawer() {
        const el = this.drawerRef();
        if (!el || matchMedia("(prefers-reduced-motion: reduce)").matches) {
            this.state.drawer = false;
            return;
        }
        if (el.hasAttribute("data-m3-closing")) {
            return;
        }
        el.toggleAttribute("data-m3-closing", true);
        el.previousElementSibling?.toggleAttribute("data-m3-closing", true); // scrim
        const done = () => {
            if (el.hasAttribute("data-m3-closing")) {
                this.state.drawer = false;
            }
        };
        el.addEventListener("animationend", done, { once: true });
        setTimeout(done, 600); // no animationend if the tab is hidden
    }

    isActive(menu) {
        const action = this.action.currentController?.action;
        if (menu.id === menu.appID) {
            return !this.isHome && this.menu.getCurrentApp()?.id === menu.id;
        }
        return Boolean(action && menu.actionID && menu.actionID === action.id);
    }

    href(menu) {
        return `/sigil/${menu.actionPath || "action-" + menu.actionID}`;
    }

    // Swipe to close: touch only. Horizontal drags toward the start edge move the sheet
    // (translate, transform-only); vertical ones are left to the list's scroll (pan-y).
    onDrawerPointerDown(ev) {
        this.swipe = ev.pointerType === "touch" && ev.isPrimary ? { x: ev.clientX, y: ev.clientY, t: ev.timeStamp, dx: 0 } : null;
    }

    onDrawerPointerMove(ev) {
        const swipe = this.swipe;
        if (!swipe) {
            return;
        }
        const el = ev.currentTarget;
        const rtl = getComputedStyle(el).direction === "rtl";
        // Distance toward the closing edge (positive = closing).
        const dx = (ev.clientX - swipe.x) * (rtl ? 1 : -1);
        if (!swipe.active) {
            if (Math.abs(ev.clientY - swipe.y) > 10 && Math.abs(ev.clientY - swipe.y) > dx) {
                this.swipe = null;
                return;
            }
            if (dx < 10) {
                return;
            }
            swipe.active = true;
            el.setPointerCapture(ev.pointerId);
            el.toggleAttribute("data-m3-dragging", true);
        }
        swipe.dx = Math.max(0, dx);
        swipe.v = swipe.dx / Math.max(1, ev.timeStamp - swipe.t);
        el.style.translate = `${rtl ? swipe.dx : -swipe.dx}px 0`;
    }

    onDrawerPointerUp(ev) {
        const swipe = this.swipe;
        this.swipe = null;
        if (!swipe?.active) {
            return;
        }
        const el = ev.currentTarget;
        el.removeAttribute("data-m3-dragging");
        if (ev.type === "pointerup" && (swipe.dx > el.offsetWidth / 3 || swipe.v > 0.5)) {
            this.closeDrawer();
        } else {
            el.style.translate = ""; // springs back (CSS transition)
        }
    }

    onDrawerKeydown(ev) {
        if (ev.key === "Escape") {
            ev.stopPropagation();
            this.closeDrawer();
        }
    }

    onSelect(menu) {
        this.closeDrawer();
        this.menu.selectMenu(menu);
    }
}
