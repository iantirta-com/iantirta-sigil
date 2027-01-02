import { proxy } from "@odoo/owl";
import { browser } from "@web/core/browser/browser";
import { _t } from "@web/core/l10n/translation";
import { RPCError } from "@web/core/network/rpc";
import { registry } from "@web/core/registry";
import { user } from "@web/core/user";
import { session } from "@web/session";
import { sectionPosition } from "@web_iantirta/expressive/personalize/home_settings";

export const MAX_RECENT = 8;
export const MAX_PINS = 12;

const same = (a, b) => a.model === b.model && a.id === b.id;
const valid = (i) => i && typeof i.path === "string" && i.path.startsWith("/sigil/") && typeof i.model === "string" && Number.isInteger(i.id);

/** localStorage key of the recent list: per database and user, so lists never leak across either. */
export const recentKey = () => `md_recent:${session.db}:${user.userId}`;

/**
 * Recent (localStorage: navigation never writes to the server) and pinned (res.users.settings.md_pinned_records)
 * records. Item: {path, model, id, name, app (menu xmlid | false), ts}.
 */
export const recordsService = {
    dependencies: ["orm", "notification", "menu"],
    start(env, { orm, notification, menu }) {
        const key = recentKey();
        const load = () => {
            try {
                const items = JSON.parse(browser.localStorage.getItem(key));
                return Array.isArray(items) ? items.filter(valid).slice(0, MAX_RECENT) : [];
            } catch {
                return [];
            }
        };
        const state = proxy({ recent: load(), pinned: (user.settings?.md_pinned_records || []).filter(valid) });
        const saveRecent = () => browser.localStorage.setItem(key, JSON.stringify(state.recent));
        const gone = (model, id) => (i) => !(i.model === model && i.id === id);

        async function writePins(pins) {
            const before = state.pinned;
            state.pinned = pins;
            try {
                await user.setUserSettings("md_pinned_records", pins);
            } catch (e) {
                state.pinned = before;
                throw e;
            }
        }

        const records = {
            get recent() {
                return state.recent;
            },
            get pinned() {
                return state.pinned;
            },
            get showRecent() {
                return sectionPosition("recent") !== "hidden";
            },
            isPinned: (model, id) => state.pinned.some((i) => same(i, { model, id })),
            visit(item) {
                if (!records.showRecent) {
                    return;
                }
                state.recent = [item, ...state.recent.filter((i) => !same(i, item))].slice(0, MAX_RECENT);
                saveRecent();
            },
            async togglePin(item) {
                if (records.isPinned(item.model, item.id)) {
                    return writePins(state.pinned.filter(gone(item.model, item.id)));
                }
                if (state.pinned.length >= MAX_PINS) {
                    notification.add(_t("You can pin up to %s records.", MAX_PINS), { type: "warning" });
                    return;
                }
                return writePins([...state.pinned, item]);
            },
            async forget(model, id) {
                state.recent = state.recent.filter(gone(model, id));
                saveRecent();
                if (records.isPinned(model, id)) {
                    await writePins(state.pinned.filter(gone(model, id)));
                }
            },
            /** Drag and drop: the pin "model:id" goes right after the pin `after` (none: first). */
            movePin(key, after) {
                const k = (i) => `${i.model}:${i.id}`;
                const moved = state.pinned.find((i) => k(i) === key);
                if (!moved || key === after) {
                    return;
                }
                const pins = state.pinned.filter((i) => i !== moved);
                pins.splice(after ? pins.findIndex((i) => k(i) === after) + 1 : 0, 0, moved);
                return writePins(pins);
            },
            clearRecent() {
                state.recent = [];
                saveRecent();
            },
            /** The app (menu root) an item was opened from, for its icon; undefined when it is gone. */
            appOf: (item) => item.app && menu.getApps().find((a) => a.xmlid === item.app),
            /** Open an item from code (e.g. the command palette): through a link, so open() runs its checks. */
            async go(item) {
                const link = Object.assign(document.createElement("a"), { href: item.path });
                link.hidden = true;
                document.body.append(link);
                try {
                    await records.open({ currentTarget: link, preventDefault() {}, button: 0 }, item);
                } finally {
                    link.remove();
                }
            },
            /**
             * Click on an item's <a href>: check the record is still readable first. Missing or no longer
             * accessible: drop it with a toast. Otherwise re-click, so Odoo's own link handling (no reload) runs.
             */
            async open(ev, item) {
                const link = ev.currentTarget;
                if (link.dataset.mdChecked) {
                    delete link.dataset.mdChecked;
                    return;
                }
                if (ev.ctrlKey || ev.metaKey || ev.shiftKey || ev.button) {
                    return;
                }
                ev.preventDefault();
                let found = false;
                try {
                    found = (await orm.read(item.model, [item.id], ["display_name"])).length > 0;
                } catch (e) {
                    if (!(e instanceof RPCError)) {
                        throw e;
                    }
                }
                if (found) {
                    link.dataset.mdChecked = "1";
                    link.click();
                } else {
                    notification.add(_t("This record is no longer available"), { type: "warning" });
                    await records.forget(item.model, item.id);
                }
            },
        };
        return records;
    },
};

registry.category("services").add("md_records", recordsService);
