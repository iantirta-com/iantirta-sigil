import { Component, onMounted, onWillUnmount, proxy, signal, useEffect, useProps } from "@odoo/owl";
import { _t } from "@web/core/l10n/translation";
import { registry } from "@web/core/registry";
import { useService } from "@web/core/utils/hooks";
import { fuzzyLookup } from "@web/core/utils/search";

/** Shared state: the screen is a main component, the home's search entries only flip this. */
export const menuSearch = proxy({ open: false, query: "", restoring: false });

export function openMenuSearch(query = "") {
    menuSearch.query = query;
    menuSearch.open = true;
}

/**
 * Home screens call this: typing a printable key while the keyboard is not in a field opens the menu
 * search with that key as the query (Ctrl/Cmd+K stays Odoo's palette). Capture phase on window, ahead
 * of the home's own keydown handling (EE's HomeMenu); skipped in the settings' preview frames and
 * while the home is being designed. Only homes call it, so elsewhere typing is untouched.
 */
export function useTypeToSearch() {
    const onKeydown = (ev) => {
        if (ev.key.length !== 1 || ev.ctrlKey || ev.metaKey || ev.altKey || ev.isComposing || menuSearch.open) {
            return;
        }
        if (
            window.frameElement?.classList.contains("o_md_home_preview_frame") ||
            document.body.classList.contains("o_md_home_design")
        ) {
            return;
        }
        // EE's hidden home input only collects the typing we take over here: not a field.
        const el = ev.target;
        const editable = el.closest?.("input, textarea, select, [contenteditable]") && !el.closest(".o_home_menu_search_input");
        if (editable || document.querySelector(".modal, .o_dialog, .o-overlay-container .o_popover")) {
            return;
        }
        ev.preventDefault();
        ev.stopImmediatePropagation();
        openMenuSearch(ev.key);
    };
    onMounted(() => window.addEventListener("keydown", onKeydown, true));
    onWillUnmount(() => window.removeEventListener("keydown", onKeydown, true));
}

const escapeRegExp = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const SHAPES = 10; // icon shapes cycle (scss)
const TONES = 3; // primary / secondary / tertiary containers

/**
 * The board: one card per app (header = the app), its menus below grouped by section. Cards that
 * don't match the query collapse away (they stay in the DOM so the collapse can animate).
 */
export class MenuSearch extends Component {
    static template = "web_iantirta.MenuSearch";
    props = useProps({});
    inputRef = signal.ref();
    rootRef = signal.ref();
    cards = signal([]);

    setup() {
        this.menuService = useService("menu");
        this.state = proxy({ active: null, closing: false, entering: false });
        this.search = menuSearch;
        this.title = _t("Search apps and menus");
        this.byId = new Map();
        this.hiddenBefore = new Map(); // items of collapsing cards keep their last visibility
        let opener;
        useEffect(() => {
            if (this.search.open) {
                opener = document.activeElement;
                this.cards.set(this.buildCards());
                this.state.active = null;
                // The staggered card entrance only plays on open (re-ordering cards must not replay it).
                this.state.entering = true;
                setTimeout(() => (this.state.entering = false), 1200);
                this.inputRef()?.focus();
            }
        });
        useEffect(() => {
            this.view; // eslint-disable-line no-unused-expressions -- re-run when the active item moves
            this.state.active;
            this.rootRef()?.querySelector("[role=option][aria-selected=true]")?.scrollIntoView({ block: "nearest" });
        });
        this.restoreFocus = () => {
            // The launcher's bar opens the screen on focus: don't reopen it when handing focus back.
            this.search.restoring = true;
            opener?.isConnected && opener.focus();
            this.search.restoring = false;
        };
    }

    /** [{ id, app, header, sections: [{ name, items }], shape, tone }] in menu order. */
    buildCards() {
        this.byId.clear();
        const entry = (menu, app, label, sub, section) => {
            const e = { id: "m" + menu.id, menu, app, label, sub, section, isApp: menu === app };
            this.byId.set(e.id, e);
            return e;
        };
        const getMenu = (id) => this.menuService.getMenu(id);
        return this.menuService.getApps().map((app, index) => {
            const header = entry(app, app, app.name, "", "");
            const sections = [];
            // Leaves with an action; the app's own children are the sections, deeper nesting is `sub`.
            const walk = (menu, section, subs) => {
                for (const child of menu.children.map(getMenu)) {
                    if (child.children.length) {
                        walk(child, section, [...subs, child.name]);
                    } else if (child.actionID) {
                        let group = sections.find((s) => s.name === section);
                        if (!group) {
                            sections.push((group = { name: section, items: [] }));
                        }
                        const e = entry(child, app, child.name, subs.slice(1).join(" › "), section);
                        group.items.push(e);
                    }
                }
            };
            for (const child of app.children.map(getMenu)) {
                if (child.children.length) {
                    walk(child, child.name, [child.name]);
                } else if (child.actionID) {
                    let group = sections.find((s) => !s.name);
                    if (!group) {
                        sections.unshift((group = { name: "", items: [] }));
                    }
                    group.items.push(entry(child, app, child.name, "", ""));
                }
            }
            return { id: "c" + app.id, app, header, sections, shape: index % SHAPES, tone: index % TONES };
        });
    }

    get query() {
        return this.search.query.trim();
    }

    /**
     * One pass per render: which cards/items show, in what order, and the arrow-key order `nav`.
     * Query: apps and menus ranked by fuzzyLookup; a card matches by its app name or any item, best first.
     */
    get view() {
        const cards = this.cards();
        const query = this.query;
        const visible = new Set();
        const on = new Set();
        let ordered = cards;
        let first = cards[0]?.header.id;
        if (query) {
            const items = cards.flatMap((c) => c.sections.flatMap((s) => s.items));
            const apps = fuzzyLookup(query, cards, (c) => c.app.name);
            const found = fuzzyLookup(query, items, (e) => [e.label, [e.app.name, e.section, e.sub, e.label].join(" / ")]);
            found.forEach((e) => visible.add(e.id));
            const rank = [...apps.map((c) => c.id), ...found.map((e) => "c" + e.app.id)];
            const rankedIds = [...new Set(rank)];
            rankedIds.forEach((id) => on.add(id));
            const byId = new Map(cards.map((c) => [c.id, c]));
            ordered = [...rankedIds.map((id) => byId.get(id)), ...cards.filter((c) => !on.has(c.id))];
            // App matched by name only: its whole menu is shown.
            for (const c of apps) {
                if (!c.sections.some((s) => s.items.some((e) => visible.has(e.id)))) {
                    c.sections.forEach((s) => s.items.forEach((e) => visible.add(e.id)));
                }
            }
            const top = rank[0];
            first = apps.length && top === apps[0].id ? apps[0].header.id : found[0]?.id ?? "r";
        } else {
            cards.forEach((c) => {
                on.add(c.id);
                c.sections.forEach((s) => s.items.forEach((e) => visible.add(e.id)));
            });
        }
        const nav = query ? ["r"] : [];
        for (const c of ordered) {
            if (on.has(c.id)) {
                nav.push(c.header.id);
                c.sections.forEach((s) => s.items.forEach((e) => visible.has(e.id) && nav.push(e.id)));
            }
        }
        const active = nav.includes(this.state.active) ? this.state.active : first;
        // Items of cards that just collapsed keep how they looked.
        for (const c of cards) {
            c.sections.forEach((s) => s.items.forEach((e) => {
                if (on.has(c.id)) {
                    this.hiddenBefore.set(e.id, !visible.has(e.id));
                }
            }));
        }
        return { ordered, on, visible, nav, active, empty: Boolean(query) && !on.size };
    }

    itemHidden(view, card, item) {
        return view.on.has(card.id) ? !view.visible.has(item.id) : this.hiddenBefore.get(item.id) ?? false;
    }

    get recordsLabel() {
        return _t("Search records for “%s”", this.query);
    }

    /** [text, matched?] pieces: the query's words, emphasised. */
    pieces(text) {
        const words = this.query.split(/\s+/).filter(Boolean).map(escapeRegExp);
        if (!words.length) {
            return [[text, false]];
        }
        return text
            .split(new RegExp(`(${words.join("|")})`, "i"))
            .map((part, i) => [part, i % 2 === 1])
            .filter(([part]) => part);
    }

    iconStyle(app) {
        const [, color, background] = (app.webIcon || "").split(",");
        return `color: ${color}; background-color: ${background}`;
    }

    onInput(ev) {
        this.search.query = ev.target.value;
        this.state.active = null;
    }

    close() {
        this.search.open = false;
        // Exit animation, then unmount (the query stays meanwhile so the board doesn't change).
        if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
            this.state.closing = true;
            setTimeout(() => (this.state.closing = false), 400); // fallback if animationend never comes
        }
        this.restoreFocus();
    }

    onAnimationend(ev) {
        if (ev.target === ev.currentTarget && !this.search.open) {
            this.state.closing = false;
        }
    }

    choose(id) {
        if (id === "r") {
            const searchValue = this.query;
            this.close();
            this.env.services.command.openMainPalette({ searchValue });
        } else {
            const { menu } = this.byId.get(id);
            this.close();
            this.menuService.selectMenu(menu);
        }
    }

    /** Left/Right: the nearest option in the neighbouring column, on about the same line. */
    sideways(view, dir) {
        const root = this.rootRef();
        const from = root.querySelector(`#o_md_ms_${view.active}`)?.getBoundingClientRect();
        if (!from) {
            return null;
        }
        let best = null;
        for (const id of view.nav) {
            const r = root.querySelector(`#o_md_ms_${id}`)?.getBoundingClientRect();
            const dx = (r.left - from.left) * dir;
            if (r && dx > 24) {
                const score = Math.abs(r.top - from.top) * 3 + dx;
                if (!best || score < best.score) {
                    best = { id, score };
                }
            }
        }
        return best?.id ?? null;
    }

    onKeydown(ev) {
        const view = this.view;
        const key = ev.key;
        // Nothing here may reach the home's own hotkeys (EE leaves the home on Escape).
        ev.stopPropagation();
        const at = view.nav.indexOf(view.active);
        if (key === "Escape") {
            this.close();
        } else if (key === "ArrowDown" || key === "ArrowUp") {
            const n = view.nav.length;
            this.state.active = view.nav[(at + (key === "ArrowDown" ? 1 : -1) + n) % n];
        } else if (key === "ArrowRight" || key === "ArrowLeft") {
            const id = this.sideways(view, key === "ArrowRight" ? 1 : -1);
            if (!id) {
                return; // caret moves in the field
            }
            this.state.active = id;
        } else if (key === "Enter" && view.active) {
            this.choose(view.active);
        } else if (key === "Tab") {
            this.inputRef()?.focus();
        } else {
            return;
        }
        ev.preventDefault();
    }

    onClear() {
        this.search.query = "";
        this.state.active = null;
        this.inputRef()?.focus();
    }
}

registry.category("main_components").add("web_iantirta.MenuSearch", { Component: MenuSearch });
