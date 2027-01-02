import { useBus } from "@web/core/utils/hooks";
import { patch } from "@web/core/utils/patch";
import { CalendarController } from "@web/views/calendar/calendar_controller";
import { CalendarSidePanel } from "@web/views/calendar/calendar_side_panel/calendar_side_panel";
import { SettingsPage } from "@web/webclient/settings_form_view/settings/settings_page";
import { isExpressive } from "@web_iantirta/expressive/core/expressive";

// Phone settings: app chips instead of the app dropdown (screens.xml).
patch(SettingsPage.prototype, {
    get mdExpressive() {
        return isExpressive();
    },

    mdSelectApp(key, ev) {
        this.onSettingTabClick(key, true);
        ev.currentTarget.scrollIntoView({ block: "nearest", inline: "center" });
    },
});

// Phone calendar: Odoo drops the mini calendar on phones; show it (M3 date picker) at the
// top of the filter panel, and close the panel once a date is picked (Google Calendar).
patch(CalendarSidePanel.prototype, {
    get showDatePicker() {
        return super.showDatePicker || (isExpressive() && this.props.model.showDatePicker);
    },
});

patch(CalendarController.prototype, {
    setup() {
        super.setup(...arguments);
        if (!isExpressive()) {
            return;
        }
        let date = this.model.date;
        useBus(this.model.bus, "update", () => {
            if (this.uiService.isSmall && this.state.mobilePanelOpen && date && !this.model.date.equals(date)) {
                this.state.mobilePanelOpen = false;
            }
            date = this.model.date;
        });
    },
});
