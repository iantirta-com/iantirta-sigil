import { onMounted, onWillUnmount } from "@odoo/owl";
import { patch } from "@web/core/utils/patch";
import { ControlPanel } from "@web/search/control_panel/control_panel";
import { isExpressive } from "../expressive";
import { registerTemplateExtension } from "@web/core/templates";
import { setInsetEnd, chatterInset } from "../utils";

// Phones (m3AppBar): no second toolbar row. Main buttons/status and the navigation (search,
// view switcher, kebab, pager) move into the top app bar, next to the title Odoo already
// portals into .o_navbar_breadcrumbs (CE and EE navbars). The original markup stays first
// so other modules' xpaths keep hitting the desktop branch.
const CP_APPBAR = `<t>
    <xpath expr="//div[hasclass('o_control_panel')]" position="attributes">
        <attribute name="t-att-class">{ o_m3_appbar_cp: this.m3AppBar }</attribute>
    </xpath>
    <xpath expr="//div[hasclass('o_cp_pager')]" position="attributes">
        <attribute name="t-att-class">{ 'd-none': this.m3AppBar and this.pagerProps.total &lt;= this.pagerProps.limit }</attribute>
    </xpath>
    <xpath expr="//div[hasclass('o_control_panel_navigation')]" position="attributes">
        <attribute name="t-att-data-m3-view">this.m3AppBar and this.env.config.viewType</attribute>
    </xpath>
    <xpath expr="//div[hasclass('o_control_panel_breadcrumbs')]" position="replace">
        <t t-if="!this.m3AppBar">$0</t>
        <t t-else="" t-custom-portal="'.o_navbar_breadcrumbs'">$0</t>
    </xpath>
    <xpath expr="//div[hasclass('o_control_panel_navigation')]" position="replace">
        <t t-if="!this.m3AppBar">$0</t>
        <t t-else="" t-custom-portal="'.o_navbar_breadcrumbs'">$0</t>
    </xpath>
</t>`;
// Registered from JS rather than mobile.xml: module code runs before the bundle's XML
// blocks, so primary children of web.ControlPanel (project tasks, to-do, bank
// reconciliation...) inherit it too; an XML extension of ours lands after them.
registerTemplateExtension("web.ControlPanel", "/web_iantirta/static/src/webclient/expressive/control_panel/control_panel.js", CP_APPBAR);


// The control panel's own create buttons are restyled in place (CSS), never cloned,
// so their handlers, hotkeys and aria stay Odoo's. JS only decides the FAB mode.
const CREATE = ".o_list_button_add, .o-kanban-button-new, .o_form_button_create, .o_m3_split_lead, [data-hotkey='c']";
const EDITING = ".o_list_button_save, .o_form_button_save";
const OWN = ".o_m3_fab_toggle, .o_m3_fab_scrim, .o_m3_split_trail";


patch(ControlPanel.prototype, {
    setup() {
        super.setup(...arguments);
        this.m3Fab = isExpressive() && !this.env.inDialog && !this.uiService.isSmall;
        if (!this.m3Fab) {
            return;
        }
        // Batched to the next frame: mutations arrive mid-patch (Owl), and reading computed
        // styles there would force a style recalc of a half-updated page.
        let frame = 0;
        const sync = () => {
            frame ||= requestAnimationFrame(() => {
                frame = 0;
                this.m3FabSync();
            });
        };
        const onScroll = (ev) => {
            const root = this.root();
            const target = ev.target;
            if (root && target instanceof Element && root.parentElement.contains(target)) {
                root.classList.toggle("o_m3_fab_collapsed", target.scrollTop > 24);
            }
        };
        let observer;
        onMounted(() => {
            const box = this.root().querySelector(".o_control_panel_main_buttons");
            if (!box) {
                return; // a custom control panel template without Odoo's buttons area
            }
            observer = new MutationObserver(sync);
            observer.observe(box, { childList: true, subtree: true });
            box.addEventListener("click", (ev) => {
                const item = ev.target.closest(".btn");
                // Dropdown toggles keep the menu open: their popover is anchored to the item.
                if (item && !item.matches(OWN) && !item.hasAttribute("aria-expanded")) {
                    this.m3ToggleFab(false);
                }
            });
            box.addEventListener("keydown", (ev) => {
                if (ev.key === "Escape" && this.root().classList.contains("o_m3_fab_open")) {
                    ev.stopPropagation();
                    this.m3ToggleFab(false);
                    box.querySelector(".o_m3_fab_toggle").focus();
                }
            });
            document.addEventListener("scroll", onScroll, true);
            window.addEventListener("resize", sync);
            this.m3FabSync(); // before the first paint: no flash of the in-bar buttons
        });
        onWillUnmount(() => {
            cancelAnimationFrame(frame);
            observer?.disconnect();
            document.removeEventListener("scroll", onScroll, true);
            window.removeEventListener("resize", sync);
        });
    },

    get m3AppBar() {
        return isExpressive() && this.uiService.isSmall && !this.env.inDialog && !this.env.config.noBreadcrumbs;
    },

    m3FabItems() {
        const box = this.root().querySelector(".o_control_panel_main_buttons");
        return [...box.children].filter(
            // An empty d-contents wrapper (account's upload slot, e.g. on quotations) renders nothing:
            // counting it turned a lone "New" into a two-tap FAB menu.
            // Computed display only for elements a class can hide: reading it forces a style recalc of
            // the half-mounted page (before the app colors land, so the new page restyled twice).
            (el) =>
                !el.matches(OWN) &&
                !el.hidden &&
                !(el.classList.contains("d-contents") && !el.querySelector(".btn")) &&
                !(/\b(d-none|o_hidden|d-\w+-none)\b/.test(el.className) && getComputedStyle(el).display === "none")
        );
    },

    m3FabSync() {
        const root = this.root();
        if (!root) {
            return;
        }
        // M3: a create FAB belongs on collections, not on a record page (there "New" stays in the bar).
        // Forms don't even look at the buttons: a computed-style read there styles the half-mounted
        // form once before its own mounted hooks (hero header) restyle part of it again.
        const items = this.env.config?.viewType === "form" ? [] : this.m3FabItems();
        const fab = items.some((el) => el.matches(CREATE)) && !items.some((el) => el.matches(EDITING));
        const menu = fab && items.length > 1;
        root.classList.toggle("o_m3_fab_host", fab);
        root.classList.toggle("o_m3_fab_menu", menu);
        if (!menu) {
            this.m3ToggleFab(false);
        } else {
            // M3 FAB menu: "New" is the primary item, right above the FAB (CSS order), the others
            // stack above it in DOM order. Stagger: the item closest to the FAB springs out first.
            const primary = items.find((el) => el.matches(CREATE));
            const others = items.filter((el) => el !== primary);
            items.forEach((el) => {
                el.classList.toggle("o_m3_fab_primary", el === primary);
                const order = String(el === primary ? 0 : others.length - others.indexOf(el));
                if (el.style.getPropertyValue("--m3-fab-i") !== order) {
                    el.style.setProperty("--m3-fab-i", order);
                }
                // Closed menu items are visibility:hidden, so their innerText is empty and the command
                // palette would list them as "No description provided": give it the label (legacy key it reads).
                if (!el.title && !el.dataset.tooltip) {
                    el.dataset.bsOriginalTitle = el.textContent.trim();
                }
            });
        }
        // Keep the FAB and the selection toolbar clear of a side chatter. On the control panel (its
        // own small subtree), and only when it changes: an inherited custom property on the view root
        // restyled the whole view on every sync.
        setInsetEnd(root, fab ? chatterInset(root.parentElement) : "");
    },

    m3ToggleFab(open) {
        const root = this.root();
        if (!root) {
            return;
        }
        open ??= !root.classList.contains("o_m3_fab_open");
        root.classList.toggle("o_m3_fab_open", open);
        root.querySelector(".o_m3_fab_toggle")?.setAttribute("aria-expanded", String(open));
        if (open) {
            const items = this.m3FabItems();
            (items.find((el) => el.matches(CREATE)) || items[0])?.focus();
        }
    },
});
