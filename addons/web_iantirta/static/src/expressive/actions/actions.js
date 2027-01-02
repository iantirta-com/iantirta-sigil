import { onMounted, onWillUnmount, signal } from "@odoo/owl";
import { registerTemplateExtension } from "@web/core/templates";
import { patch } from "@web/core/utils/patch";
import { ControlPanel } from "@web/search/control_panel/control_panel";
import { StatusBarButtons } from "@web/views/form/status_bar_buttons/status_bar_buttons";
import { KanbanQuickCreateController } from "@web/views/kanban/kanban_record_quick_create";
import { isExpressive } from "@web_iantirta/expressive/core/expressive";

// The control panel's own create buttons are restyled in place (CSS), never cloned,
// so their handlers, hotkeys and aria stay Odoo's. JS only decides the FAB mode.
const CREATE = ".o_list_button_add, .o-kanban-button-new, .o_form_button_create, .o_md_split_lead, [data-hotkey='c']";
const EDITING = ".o_list_button_save, .o_form_button_save";
const OWN = ".o_md_fab_toggle, .o_md_fab_scrim, .o_md_split_trail";

/** Width covered by a side chatter at the end of the view, as a CSS length ("" when none). */
function chatterInset(view) {
    const chatter = view?.querySelector(".o-mail-Form-chatter.o-aside");
    return chatter ? `${Math.max(0, window.innerWidth - chatter.getBoundingClientRect().left)}px` : "";
}

function setInsetEnd(el, inset) {
    if (el.style.getPropertyValue("--md-actions-inset-end") !== inset) {
        el.style.setProperty("--md-actions-inset-end", inset);
    }
}

patch(ControlPanel.prototype, {
    setup() {
        super.setup(...arguments);
        this.mdFab = isExpressive() && !this.env.inDialog && !this.uiService.isSmall;
        if (!this.mdFab) {
            return;
        }
        // Batched to the next frame: mutations arrive mid-patch (Owl), and reading computed
        // styles there would force a style recalc of a half-updated page.
        let frame = 0;
        const sync = () => {
            frame ||= requestAnimationFrame(() => {
                frame = 0;
                this.mdFabSync();
            });
        };
        const onScroll = (ev) => {
            const root = this.root();
            const target = ev.target;
            if (root && target instanceof Element && root.parentElement.contains(target)) {
                root.classList.toggle("o_md_fab_collapsed", target.scrollTop > 24);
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
                    this.mdToggleFab(false);
                }
            });
            box.addEventListener("keydown", (ev) => {
                if (ev.key === "Escape" && this.root().classList.contains("o_md_fab_open")) {
                    ev.stopPropagation();
                    this.mdToggleFab(false);
                    box.querySelector(".o_md_fab_toggle").focus();
                }
            });
            document.addEventListener("scroll", onScroll, true);
            window.addEventListener("resize", sync);
            this.mdFabSync(); // before the first paint: no flash of the in-bar buttons
        });
        onWillUnmount(() => {
            cancelAnimationFrame(frame);
            observer?.disconnect();
            document.removeEventListener("scroll", onScroll, true);
            window.removeEventListener("resize", sync);
        });
    },

    mdFabItems() {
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

    mdFabSync() {
        const root = this.root();
        if (!root) {
            return;
        }
        // M3: a create FAB belongs on collections, not on a record page (there "New" stays in the bar).
        // Forms don't even look at the buttons: a computed-style read there styles the half-mounted
        // form once before its own mounted hooks (hero header) restyle part of it again.
        const items = this.env.config?.viewType === "form" ? [] : this.mdFabItems();
        const fab = items.some((el) => el.matches(CREATE)) && !items.some((el) => el.matches(EDITING));
        const menu = fab && items.length > 1;
        root.classList.toggle("o_md_fab_host", fab);
        root.classList.toggle("o_md_fab_menu", menu);
        if (!menu) {
            this.mdToggleFab(false);
        } else {
            // M3 FAB menu: "New" is the primary item, right above the FAB (CSS order), the others
            // stack above it in DOM order. Stagger: the item closest to the FAB springs out first.
            const primary = items.find((el) => el.matches(CREATE));
            const others = items.filter((el) => el !== primary);
            items.forEach((el) => {
                el.classList.toggle("o_md_fab_primary", el === primary);
                const order = String(el === primary ? 0 : others.length - others.indexOf(el));
                if (el.style.getPropertyValue("--md-fab-i") !== order) {
                    el.style.setProperty("--md-fab-i", order);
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

    mdToggleFab(open) {
        const root = this.root();
        if (!root) {
            return;
        }
        open ??= !root.classList.contains("o_md_fab_open");
        root.classList.toggle("o_md_fab_open", open);
        root.querySelector(".o_md_fab_toggle")?.setAttribute("aria-expanded", String(open));
        if (open) {
            const items = this.mdFabItems();
            (items.find((el) => el.matches(CREATE)) || items[0])?.focus();
        }
    },
});

// Form header buttons float as a toolbar once the form is scrolled. Odoo's statusbar is
// sticky from md up, so "scrolled out of view" means the content scrolled under it.
patch(StatusBarButtons.prototype, {
    setup() {
        super.setup(...arguments);
        this.mdRoot = signal.ref();
        if (!isExpressive() || this.env.inDialog || this.uiService.isSmall) {
            return;
        }
        const onScroll = (ev) => {
            const el = this.mdRoot();
            const bar = el?.parentElement;
            if (!bar || !(ev.target instanceof Element) || !ev.target.contains(bar)) {
                return;
            }
            const float = ev.target.scrollTop > bar.offsetHeight;
            if (float !== el.classList.contains("o_md_floating")) {
                // Keep the header's height so the content doesn't jump.
                bar.style.minHeight = float ? `${bar.offsetHeight}px` : "";
                if (float) {
                    setInsetEnd(el, chatterInset(el.closest(".o_form_view")));
                }
                el.classList.toggle("o_md_floating", float);
            }
        };
        onMounted(() => document.addEventListener("scroll", onScroll, true));
        onWillUnmount(() => document.removeEventListener("scroll", onScroll, true));
    },
});

// The FAB's "New" opens the quick create in the first column, which may be scrolled away
// (a user action, so the layout read here is fine). The FAB itself hides meanwhile (actions.scss).
patch(KanbanQuickCreateController.prototype, {
    setup() {
        super.setup(...arguments);
        if (isExpressive()) {
            onMounted(() => this.rootRef()?.scrollIntoView({ block: "nearest", inline: "nearest" }));
        }
    },
});

/**
 * Extends a template of an optional module (sale_management, project) only when that module's
 * code is in the bundle: a static XML extension of a missing parent logs "Missing (extension)
 * parent templates" on every page. The parent's JS module may start after ours, so wait for it.
 */
export function extendOptionalTemplate(jsModule, template, url, xml) {
    const { modules, bus } = odoo.loader;
    if (modules.has(jsModule)) {
        return registerTemplateExtension(template, url, xml);
    }
    const onStarted = (ev) => {
        if (ev.detail.moduleName === jsModule) {
            bus.removeEventListener("module-started", onStarted);
            registerTemplateExtension(template, url, xml);
        }
    };
    bus.addEventListener("module-started", onStarted);
}

// Split buttons: "New ▾" (quotation / project / task templates) gets a leading "New" that
// creates directly, like the menu's first item; the original toggle becomes the trailing
// chevron. These components can't see isExpressive(), hence the body class.
extendOptionalTemplate("@sale_management/views/components/template_dropdown", "sale_management.SaleTemplateDropdown", "/web_iantirta/static/src/expressive/actions/actions.js", `<t>
    <xpath expr="//Dropdown" position="before">
        <button t-if="this.state.quotationTemplates.length and window.document.body.classList.contains('o_md_expressive') and window.innerWidth >= 992"
                type="button" t-att-class="this.props.newButtonClasses + ' o_md_split_lead'"
                t-att-disabled="this.props.isDisabled" t-att-data-hotkey="this.props.hotkey" t-on-click.stop="() => this.createQuotation()">
            New
        </button>
    </xpath>
    <!-- The lead goes between the t-if button and the t-else Dropdown, so un-chain them. -->
    <xpath expr="//Dropdown" position="attributes">
        <attribute name="t-else"/>
        <attribute name="t-if">this.state.quotationTemplates.length</attribute>
    </xpath>
    <xpath expr="//Dropdown/button" position="attributes">
        <attribute name="t-attf-class" add="{{ window.document.body.classList.contains('o_md_expressive') and window.innerWidth >= 992 ? 'o_md_split_trail' : '' }}" separator=" "/>
        <attribute name="t-att-data-hotkey">window.document.body.classList.contains('o_md_expressive') and window.innerWidth >= 992 ? null : this.props.hotkey</attribute>
    </xpath>
</t>`);

extendOptionalTemplate("@project/views/components/project_template_dropdown", "project.ProjectTemplateDropdown", "/web_iantirta/static/src/expressive/actions/actions.js", `<t>
    <xpath expr="//Dropdown" position="before">
        <button t-if="this.state.projectTemplates.length and window.document.body.classList.contains('o_md_expressive') and window.innerWidth >= 992"
                type="button" t-att-class="this.props.newButtonClasses + ' o_md_split_lead'"
                t-att-disabled="this.props.isDisabled" t-att-data-hotkey="this.props.hotkey" t-on-click.stop="this.props.onCreate">
            New
        </button>
    </xpath>
    <!-- The lead goes between the t-if button and the t-else Dropdown, so un-chain them. -->
    <xpath expr="//Dropdown" position="attributes">
        <attribute name="t-else"/>
        <attribute name="t-if">this.state.projectTemplates.length</attribute>
    </xpath>
    <xpath expr="//Dropdown/button" position="attributes">
        <attribute name="t-attf-class" add="{{ window.document.body.classList.contains('o_md_expressive') and window.innerWidth >= 992 ? 'o_md_split_trail' : '' }}" separator=" "/>
        <attribute name="t-att-data-hotkey">window.document.body.classList.contains('o_md_expressive') and window.innerWidth >= 992 ? null : this.props.hotkey</attribute>
    </xpath>
</t>`);

extendOptionalTemplate("@project/views/components/project_task_template_dropdown", "project.TemplateDropdown", "/web_iantirta/static/src/expressive/actions/actions.js", `<t>
    <xpath expr="//Dropdown" position="before">
        <button t-if="this.state.taskTemplates.length and !this.offlinePlugin.isOffline() and window.document.body.classList.contains('o_md_expressive') and window.innerWidth >= 992"
                type="button" t-att-class="this.props.newButtonClasses + ' o_md_split_lead'"
                t-att-data-hotkey="this.props.hotkey" t-on-click.stop="this.props.onCreate">
            New
        </button>
    </xpath>
    <xpath expr="//Dropdown" position="attributes">
        <attribute name="t-else"/>
        <attribute name="t-if">this.state.taskTemplates.length and !this.offlinePlugin.isOffline()</attribute>
    </xpath>
    <xpath expr="//Dropdown/button" position="attributes">
        <attribute name="t-attf-class" add="{{ window.document.body.classList.contains('o_md_expressive') and window.innerWidth >= 992 ? 'o_md_split_trail' : '' }}" separator=" "/>
        <attribute name="t-att-data-hotkey">window.document.body.classList.contains('o_md_expressive') and window.innerWidth >= 992 ? null : this.props.hotkey</attribute>
    </xpath>
</t>`);
