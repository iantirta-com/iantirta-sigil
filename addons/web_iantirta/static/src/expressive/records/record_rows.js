import { Component, signal, t, useProps } from "@odoo/owl";
import { _t } from "@web/core/l10n/translation";
import { Dialog } from "@web/core/dialog/dialog";
import { Dropdown } from "@web/core/dropdown/dropdown";
import { DropdownItem } from "@web/core/dropdown/dropdown_item";
import { useBus, useService } from "@web/core/utils/hooks";
import { useSortable } from "@web/core/utils/sortable_owl";
import { render } from "@web/owl2/utils";
import { isExpressive } from "@web_iantirta/expressive/core/expressive";
import { NumberCards } from "@web_iantirta/expressive/records/numbers";
import { arrangement, panelSide, sectionOrder, sectionPosition, shownNumbers } from "@web_iantirta/expressive/personalize/home_settings";

const { DateTime } = luxon;

/** The icon of the app a record was opened from (shaped like the app grid's, via .o_app). */
export class RecordIcon extends Component {
    static template = "web_iantirta.RecordIcon";
    props = useProps({ item: t.object() });

    setup() {
        this.records = useService("md_records");
    }

    get app() {
        return this.records.appOf(this.props.item);
    }

    get parts() {
        const [icon, color, background] = (this.app?.webIcon || "").split(",");
        return { icon, style: `color: ${color}; background-color: ${background}` };
    }
}

// RecordRows place -> the section position it shows (see sectionPosition).
const PLACES = { top: "above", side: "side", bottom: "below" };

// Cards a section shows where they stack (side panel, side by side): sharing the place with others, or alone.
// Past it, the last one is "View all", which opens the section in a dialog.
const CAP_SHARED = 4;
const CAP_ALONE = 8;

// Model labels (ir.model.display_name_for), fetched once per model and kept in localStorage.
const LABELS = "md_model_labels";

/**
 * "Numbers" (numbers.js), "Today", "Pinned" and "Recent" rows of cards on the home screens (CE launcher, EE home menu): one instance per
 * place (top, side, bottom), each showing the sections set there. Compact: the phone drawer's pins. section: that
 * one section, every card (the "View all" dialog; close: its close).
 */
export class RecordRows extends Component {
    static template = "web_iantirta.RecordRows";
    static components = { RecordIcon, Dropdown, DropdownItem, NumberCards };
    props = useProps({
        compact: t.boolean().optional(),
        place: t.string().optional(),
        section: t.string().optional(),
        close: t.function().optional(),
    });

    setup() {
        this.records = useService("md_records");
        this.orm = useService("orm");
        this.menus = useService("menu");
        this.dialog = useService("dialog");
        this.notification = useService("notification");
        // An activity marked done here or in another Today (the dialog, the home behind it): every Today reloads.
        useBus(this.env.bus, "MD:TODAY-CHANGED", () => this.todayRequested && this.loadToday());
        // Pins move by drag and drop (here, and in their View all dialog).
        this.rootRef = signal.ref();
        useSortable({
            ref: this.rootRef,
            elements: ".o_md_rec_row[data-key=pinned] .o_md_rec_card:not(.o_md_rec_view_all)",
            cursor: "grabbing",
            onDrop: ({ element, previous }) => this.records.movePin(element.dataset.key, previous?.dataset.key),
        });
        this.labels = this.loadLabels();
        this.fetching = false;
        this.today = [];
        this.todayCounts = {};
        this.todayRequested = false;
    }

    async loadToday() {
        const { items, counts } = await this.orm.call("res.users", "md_my_day", []);
        this.todayCounts = counts;
        const apps = Object.fromEntries(this.menus.getApps().map((a) => [a.id, a.xmlid]));
        this.today = items.map((i) => ({
            ...i,
            path: `/sigil/${i.model.includes(".") ? i.model : "m-" + i.model}/${i.id}`,
            app: apps[i.app_id] || false,
        }));
        render(this);
    }

    /** Today's Done: the activity is marked done (its feedback-less "Done"), then every Today reloads. */
    async markDone(item) {
        await this.orm.call("mail.activity", "action_feedback", [[item.activity_id]]);
        this.notification.add(_t("“%s” marked as done", item.what || item.name), { type: "success" });
        this.env.bus.trigger("MD:TODAY-CHANGED");
    }

    get show() {
        return isExpressive();
    }

    /** This place's sections, the non-empty ones (compact, i.e. the phone drawer: Pinned only). */
    get rows() {
        const here = (key) => (this.props.section ? key === this.props.section
            : this.props.compact ? key === "pinned" && sectionPosition(key) !== "hidden"
            : sectionPosition(key) === PLACES[this.props.place || "top"]);
        // Fetched once the row is wanted (not awaited: the home shows at once, the row follows).
        if (!this.todayRequested && here("today")) {
            this.todayRequested = true;
            this.loadToday();
        }
        const rows = {
            numbers: { key: "numbers", title: _t("At a glance"), items: shownNumbers() },
            today: { key: "today", title: _t("Today"), items: this.today },
            pinned: { key: "pinned", title: _t("Pinned"), pinned: true, items: this.pinned },
            recent: { key: "recent", title: _t("Recent"), items: this.recent },
        };
        return sectionOrder().map((key) => rows[key]).filter((row) => row.items.length && here(row.key));
    }

    /** Two or three sections above or below the apps, side by side (a column each). */
    get columns() {
        return !this.props.section && !this.props.compact && this.props.place !== "side" && arrangement() === "columns" && this.rows.length > 1;
    }

    /** Cards stack under their section's title: the side panel, the side-by-side columns. */
    get stacked() {
        return this.props.place === "side" || this.columns;
    }

    /** The rows as shown: where cards stack, at most a cap of them, the last slot "View all" (more: the count). */
    get shownRows() {
        const rows = this.rows;
        if (!this.stacked) {
            return rows;
        }
        const cap = rows.length > 1 ? CAP_SHARED : CAP_ALONE;
        return rows.map((row) => (row.key !== "numbers" && row.items.length > cap ? { ...row, items: row.items.slice(0, cap - 1), more: row.items.length } : row));
    }

    /** Today's totals beside its title: [{text, overdue}], e.g. "3 overdue", "2 meetings", "1 due today". */
    get todaySummary() {
        const { overdue, event, today } = this.todayCounts;
        return [
            overdue && { text: _t("%s overdue", overdue), overdue: true },
            event && { text: event === 1 ? _t("1 meeting") : _t("%s meetings", event) },
            today && { text: _t("%s due today", today) },
        ].filter(Boolean);
    }

    get classes() {
        const side = this.props.place === "side";
        return {
            o_md_rec_side: side,
            o_md_rec_side_left: side && panelSide() === "left",
            o_md_rec_below: this.props.place === "bottom",
            o_md_rec_columns: this.columns,
            o_md_rec_all: Boolean(this.props.section),
        };
    }

    clearRecent() {
        this.records.clearRecent();
        this.props.close?.();
    }

    viewAll(row) {
        this.dialog.add(RecordsDialog, { section: row.key, title: row.title });
    }

    get pinned() {
        return this.records.pinned;
    }

    get recent() {
        return this.records.showRecent ? this.records.recent : [];
    }

    loadLabels() {
        try {
            return JSON.parse(localStorage.getItem(LABELS)) || {};
        } catch {
            return {};
        }
    }

    /** Model label of an item: the cached one; the missing ones are fetched in one call, then the rows render again. */
    label(item) {
        if (!(item.model in this.labels)) {
            this.fetchLabels();
        }
        return this.labels[item.model] || "";
    }

    async fetchLabels() {
        if (this.fetching) {
            return;
        }
        this.fetching = true;
        const models = [...new Set([...this.today, ...this.pinned, ...this.recent].map((i) => i.model))].filter((m) => !(m in this.labels));
        try {
            const result = await this.orm.call("ir.model", "display_name_for", [models]);
            const labels = { ...this.loadLabels(), ...Object.fromEntries(models.map((m) => [m, ""])) };
            for (const { model, display_name } of result) {
                labels[model] = display_name;
            }
            localStorage.setItem(LABELS, JSON.stringify(labels));
            this.labels = labels;
            render(this);
        } finally {
            this.fetching = false;
        }
    }

    /** Today: "Overdue · Call", "10:00 · Meeting", "Today · Email". Others: "Lead · 5 minutes ago" (the time only in
     *  Recent; under a minute: "just now"). */
    meta(item, row) {
        const pinned = row.pinned;
        if (row.key === "today") {
            const when = item.kind === "overdue" ? _t("Overdue")
                : item.kind === "today" ? _t("Today")
                : item.allday ? _t("All day")
                : DateTime.fromSQL(item.start, { zone: "utc" }).toLocal().toLocaleString(DateTime.TIME_SIMPLE);
            return [when, item.what || (item.kind === "event" ? _t("Meeting") : this.label(item))].filter(Boolean).join(" · ");
        }
        const when = Date.now() - item.ts < 60000 ? _t("just now") : DateTime.fromMillis(item.ts).toRelative();
        return [this.label(item), !pinned && when].filter(Boolean).join(" · ");
    }

    async open(ev, item) {
        // The check re-clicks the link (open() returns at once then): close the dialog after the first click.
        const recheck = ev.currentTarget.dataset.mdChecked;
        await this.records.open(ev, item);
        if (this.props.close && !recheck && !(ev.ctrlKey || ev.metaKey || ev.shiftKey || ev.button)) {
            this.props.close();
        }
    }
}

/** "View all": one section's every card. */
export class RecordsDialog extends Component {
    static template = "web_iantirta.RecordsDialog";
    static components = { Dialog, RecordRows };
    props = useProps({ section: t.string(), title: t.string(), close: t.function() });
}
