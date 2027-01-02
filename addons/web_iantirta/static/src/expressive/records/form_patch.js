import { browser } from "@web/core/browser/browser";
import { _t } from "@web/core/l10n/translation";
import { patch } from "@web/core/utils/patch";
import { FormController } from "@web/views/form/form_controller";
import { isExpressive } from "@web_iantirta/expressive/core/expressive";

patch(FormController.prototype, {
    setup() {
        super.setup(...arguments);
        this.mdRecords = this.env.services.md_records;
    },
    /** Record is pinnable (and tracked as recent): an existing record in a page, not in a dialog. */
    get mdCanPin() {
        return isExpressive() && !this.env.inDialog && !this.model.root.isNew && Boolean(this.model.root.resId);
    },
    get mdPinned() {
        return this.mdRecords.isPinned(this.model.root.resModel, this.model.root.resId);
    },
    get mdPinLabel() {
        return _t("Pin to home and rail");
    },
    /** Item for the record on screen. The path is read from the URL, which the router updates a tick after the load. */
    mdItem() {
        const { resModel, resId } = this.model.root;
        return {
            path: browser.location.pathname,
            model: resModel,
            id: resId,
            name: this.model.root.data.display_name || "",
            app: this.env.services.menu.getCurrentApp()?.xmlid || false,
            ts: Date.now(),
        };
    },
    mdTogglePin() {
        const item = this.mdItem();
        if (item.path.startsWith("/sigil/")) {
            return this.mdRecords.togglePin(item);
        }
    },
    async onRootLoaded() {
        const result = await super.onRootLoaded(...arguments);
        if (this.mdCanPin && this.mdRecords.showRecent) {
            const { resId } = this.model.root;
            // pushState is debounced by a timeout: the URL is right after it.
            browser.setTimeout(() => {
                const item = this.mdItem();
                if (this.model.root.resId === resId && item.path.endsWith(`/${resId}`)) {
                    this.mdRecords.visit(item);
                }
            }, 100);
        }
        return result;
    },
});
