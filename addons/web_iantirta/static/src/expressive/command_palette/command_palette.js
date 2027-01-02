import { browser } from "@web/core/browser/browser";
import { CommandPalette } from "@web/core/commands/command_palette";
import { _t } from "@web/core/l10n/translation";
import { registry } from "@web/core/registry";
import { session } from "@web/session";
import { user } from "@web/core/user";
import { highlightText } from "@web/core/utils/html";
import { useService } from "@web/core/utils/hooks";
import { fuzzyLookup } from "@web/core/utils/search";
import { computeAppsAndMenuItems } from "@web/webclient/menus/menu_helpers";
import { patch } from "@web/core/utils/patch";

const RECENT_KEY = "md_cmdk_recent_menus";
const RECENT_MAX = 6;
const HL = "fw-bolder text-primary";

const recentIds = () => {
    try {
        return JSON.parse(browser.localStorage.getItem(RECENT_KEY)) || [];
    } catch {
        return [];
    }
};

// Same normalization as web's menu provider (raw base64 from the server, svg starts with "P").
export function appIconSrc(app) {
    const data = app?.webIconData;
    if (!data) {
        return null;
    }
    if (data.startsWith("data:image") || data.startsWith("/")) {
        return data;
    }
    return (data.startsWith("P") ? "data:image/svg+xml;base64," : "data:image/png;base64,") + data.replace(/\s/g, "");
}

// ---- Remember visited menus (any selectMenu: navbar, home, palette) -------------------------
registry.category("services").add("md_cmdk_recent", {
    dependencies: ["menu"],
    start(env, { menu }) {
        patch(menu, {
            selectMenu(m) {
                const id = typeof m === "number" ? m : m?.id;
                if (menu.getMenu(id)?.actionID) {
                    const ids = [id, ...recentIds().filter((i) => i !== id)].slice(0, RECENT_MAX);
                    browser.localStorage.setItem(RECENT_KEY, JSON.stringify(ids));
                }
                return super.selectMenu(...arguments);
            },
        });
    },
});

// ---- Providers (default namespace) ----------------------------------------------------------
const categories = registry.category("command_categories");
categories.add("md_pinned", { name: _t("Pinned") }, { sequence: 0 });
categories.add("md_recent", { name: _t("Recent") }, { sequence: 1 });
categories.add("md_theme", { name: _t("Theme") }, { sequence: 300 });

const providers = registry.category("command_provider");
providers.add("md_recent", {
    provide({ searchValue }) {
        if (searchValue) {
            return [];
        }
        const menuService = useService("menu");
        return recentIds()
            .map((id) => menuService.getMenu(id))
            .filter((m) => m?.actionID)
            .map((m) => {
                const app = menuService.getMenu(m.appID);
                const name = m.id === m.appID ? m.name : `${app?.name} / ${m.name}`;
                return {
                    name,
                    category: "md_recent",
                    href: `#menu_id=${m.id}&action_id=${m.actionID}`,
                    action: () => menuService.selectMenu(m),
                    mdIcon: "history",
                };
            });
    },
});

// Pinned records: all of them on an empty search, else the matching ones. "App / Record" for the app icon.
providers.add("md_pinned", {
    provide({ searchValue }) {
        const records = useService("md_records");
        const named = records.pinned.map((item) => {
            const app = records.appOf(item);
            return { item, name: app ? `${app.name} / ${item.name}` : item.name };
        });
        const found = searchValue ? fuzzyLookup(searchValue, named, (n) => n.item.name) : named;
        return found.map(({ item, name }) => ({
            name,
            category: "md_pinned",
            href: item.path,
            action: () => records.go(item),
            mdIcon: "push_pin",
        }));
    },
});

// Typing in "All" also finds menus (Odoo only searches them under "/").
providers.add("md_menu_matches", {
    provide({ searchValue }) {
        if (!searchValue || searchValue.length < 2) {
            return [];
        }
        const menuService = useService("menu");
        const { menuItems } = computeAppsAndMenuItems(menuService.getMenuAsTree("root"));
        return fuzzyLookup(searchValue, menuItems, (m) => `${m.parents} / ${m.label}`)
            .slice(0, 8)
            .map((m) => ({
                name: `${m.parents} / ${m.label}`,
                category: "menu_items",
                href: m.href || `#menu_id=${m.id}&action_id=${m.actionID}`,
                action: () => menuService.selectMenu(m),
            }));
    },
});

const servedScheme = () =>
    document.querySelector('link[href*="web.assets_web_dark"]') ? "dark" : "light";

providers.add("md_theme", {
    provide() {
        const action = useService("action");
        const orm = useService("orm");
        const commands = [];
        // web_enterprise ships its own scheme switch; ours only drives the CE stylesheet.
        if (session.server_version_info?.slice(-1)[0] !== "e" && "md_color_scheme" in (user.settings || {})) {
            const dark = servedScheme() === "dark";
            commands.push({
                name: dark ? _t("Switch to light mode") : _t("Switch to dark mode"),
                category: "md_theme",
                mdIcon: dark ? "light_mode" : "dark_mode",
                async action() {
                    await user.setUserSettings("md_color_scheme", dark ? "light" : "dark");
                    browser.location.reload();
                },
            });
        }
        if ("md_expressive_layout" in (user.settings || {})) {
            const on = user.settings.md_expressive_layout !== false;
            commands.push({
                name: on ? _t("Turn off expressive layout") : _t("Turn on expressive layout"),
                category: "md_theme",
                mdIcon: "wand_stars",
                async action() {
                    await user.setUserSettings("md_expressive_layout", !on);
                    browser.location.reload();
                },
            });
        }
        if ("md_motion" in (user.settings || {})) {
            const expressive = user.settings.md_motion === "expressive";
            commands.push({
                name: expressive ? _t("Switch to fast motion") : _t("Switch to expressive motion"),
                category: "md_theme",
                mdIcon: expressive ? "speed" : "animated_images", // the icon font is a subset: no animation
                async action() {
                    await user.setUserSettings("md_motion", expressive ? "fast" : "expressive");
                    browser.location.reload();
                },
            });
        }
        if ("md_density" in (user.settings || {})) {
            const compact = user.settings.md_density === "compact";
            commands.push({
                name: compact ? _t("Switch to comfortable density") : _t("Switch to compact density"),
                category: "md_theme",
                mdIcon: "table_rows",
                async action() {
                    await user.setUserSettings("md_density", compact ? "comfortable" : "compact");
                    browser.location.reload();
                },
            });
        }
        if ("md_contrast" in (user.settings || {})) {
            const levels = { standard: _t("Standard"), medium: _t("Medium"), high: _t("High") };
            const now = user.settings.md_contrast in levels ? user.settings.md_contrast : "standard";
            for (const level of Object.keys(levels).filter((l) => l !== now)) {
                commands.push({
                    name: _t("Switch to %s contrast", levels[level]),
                    category: "md_theme",
                    mdIcon: "contrast",
                    async action() {
                        await user.setUserSettings("md_contrast", level);
                        browser.location.reload();
                    },
                });
            }
        }
        commands.push({
            name: _t("Theme settings"),
            category: "md_theme",
            mdIcon: "palette",
            async action() {
                const prefs = await orm.call("res.users", "action_get");
                action.doAction({ ...prefs, res_id: user.userId });
            },
        });
        return commands;
    },
});

// ---- Palette: namespace chips + two-line menu items -----------------------------------------
const NS_LABELS = { default: _t("All"), "/": _t("Menus"), "@": _t("Users"), "#": _t("Channels"), "?": _t("Help") };

patch(CommandPalette.prototype, {
    setup() {
        super.setup();
        this.mdMenu = useService("menu");
        this.mdApps = null;
        this.mdItems = new WeakMap();
    },

    get mdNamespaces() {
        const setup = registry.category("command_setup");
        return Object.keys(this.providersByNamespace || {}).map((ns) => ({
            ns,
            prefix: ns === "default" ? "" : ns,
            label: NS_LABELS[ns] || setup.get(ns, {}).name || ns,
        }));
    },

    mdSwitchNamespace(ns) {
        this.switchNamespace(ns);
        this.searchValuePromise = this.lastDebounceSearch(this.state.searchValue).catch(() => {
            this.searchValuePromise = null;
        });
    },

    /** Headline/supporting text and leading app icon for "App / Menu / Item" names. Cached per item. */
    mdItem(command) {
        let item = this.mdItems.get(command);
        if (item) {
            return item;
        }
        item = {};
        const parts = ["menu_items", "md_recent", "md_pinned"].includes(command.category)
            ? command.name.split(" / ")
            : [];
        if (parts.length > 1) {
            if (!this.mdApps) {
                this.mdApps = new Map(this.mdMenu.getApps().map((a) => [a.name, appIconSrc(a)]));
            }
            const search = this.state.searchValue;
            item.headline = highlightText(search, parts.at(-1), HL);
            item.support = highlightText(search, parts.slice(0, -1).join(" / "), HL);
            item.icon = this.mdApps.get(parts[0]);
        }
        item.symbol = command.mdIcon || (!item.icon && command.category === "menu_items" && "menu");
        this.mdItems.set(command, item);
        return item;
    },
});
