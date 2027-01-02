import { Component, proxy, useEffect } from "@odoo/owl";
import { formatCurrency } from "@web/core/currency";
import { _t } from "@web/core/l10n/translation";
import { useService } from "@web/core/utils/hooks";
import { formatInteger } from "@web/views/fields/formatters";
import { shownNumbers } from "@web_iantirta/expressive/personalize/home_settings";

// The last figures, kept while the page lives: coming back home shows them at once, then the fresh ones.
const figures = proxy({});

/** The home's "Numbers": the user's cards (home_numbers.py), each opening the list behind its figure. */
export class NumberCards extends Component {
    static template = "web_iantirta.NumberCards";

    setup() {
        this.orm = useService("orm");
        this.menus = useService("menu");
        this.action = useService("action");
        this.figures = figures;
        // After the home is on screen, never before: the cards wait for their figures, the home doesn't.
        useEffect(() => {
            this.load(shownNumbers().map((n) => n.key));
        });
    }

    async load(keys) {
        try {
            Object.assign(figures, await this.orm.silent.call("res.users", "md_home_numbers", [keys]));
        } catch (e) {
            // A figure that can't be computed must not put an error over the home: its card stays a link.
            console.warn("Home numbers:", e);
            for (const key of keys) {
                figures[key] ||= { failed: true };
            }
        }
    }

    get cards() {
        return shownNumbers().map((number) => {
            const app = this.menus.getApps().find((a) => a.xmlid === number.menu);
            const data = this.figures[number.key];
            return { ...number, app, wait: !data, ...(data && !data.failed ? this.describe(data, app) : { value: data && "–" }) };
        });
    }

    money({ value, currency_id }, short = true) {
        return formatCurrency(value, currency_id, { humanReadable: short && Math.abs(value) >= 10000 });
    }

    /** What a card says: the figure and one line about it (the tooltip: the exact figure, and the line in full). */
    describe(data, app) {
        const { value, currency_id, month, trend, late, amount, text, alert } = data;
        const figure = currency_id ? this.money(data) : formatInteger(value);
        const exact = currency_id ? this.money(data, false) : figure;
        let line = text || app?.name || "";
        let tone = alert ? "bad" : "";
        if (late) {
            line = _t("%s late", formatInteger(late));
            tone = "bad";
        } else if (month) {
            tone = trend > 0 ? "good" : "";
            line = trend === null ? (value ? _t("None last month") : _t("None yet"))
                : trend === 0 ? _t("Same as last month")
                : trend > 0 ? _t("↑ %s vs last month", `${formatInteger(trend)}%`)
                : _t("↓ %s vs last month", `${formatInteger(-trend)}%`);
        } else if (amount && !currency_id && value) {
            line = this.money(amount);
        }
        return { value: figure, hint: [exact, line].filter(Boolean).join(" · "), line, tone };
    }

    /** Odoo's own list, the card's condition as a filter that shows in the search bar. */
    async open(card) {
        const link = await this.orm.call("res.users", "md_home_number_action", [card.key]);
        if (link) {
            await this.action.doAction(link.action, {
                clearBreadcrumbs: true,
                props: { dynamicFilters: [link.filter], activateFavorite: false },
                onActionReady: () => card.app && this.menus.setCurrentMenu(card.app),
            });
        }
    }
}
