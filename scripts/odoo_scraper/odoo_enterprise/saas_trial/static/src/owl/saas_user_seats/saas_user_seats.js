/** @odoo-module **/

import { Component, onWillStart, useProps, useScope, useState, status, types as t } from "@odoo/owl";
import { session } from "@web/session";
import { registry } from "@web/core/registry";
import { standardWidgetProps } from "@web/views/widgets/standard_widget_props";
import { useBus } from "@web/core/utils/hooks";
import { useService, saas_version_check, userIsAdmin } from "@saas_trial/owl/saas_compat";


export class SaasUserSeats extends Component {
    static template = "saas_trial.SaasUserSeats";
    props = saas_version_check(19, 4) ? useProps({
        modal: t.string().optional(),
    }) : /* owl2 */ this.props;

    setup() {
        super.setup();
        const scope = saas_version_check(20, 0) ? useScope() : null;

        const model = this.props.model || this.props.record?.resModel;

        this.state = useState({
            displaySeats: undefined,
            hasError: false,
            hasLightUser: saas_version_check(20, 0),
            nbRegularSeatsRemaining: 0,
            nbLightSeatsRemaining: 0,
            nbTotalSeatsRemaining: 0,
            odoo_website_url: session.odoo_website_url,
            resModel: model,
            isAdmin: userIsAdmin(),
        });

        this.saas_user_seats_service = useService("saas_user_seats");
        useBus(this.saas_user_seats_service.bus, "SAAS_USER_SEATS:RELOADED", async (ev) => {
            // no abortSignal available here :'( manually check if component is still alive
            if ((saas_version_check(20, 0) ? scope.isDestroyed() : status(this) === "destroyed")) {
                return;
            }
            this.saas_user_seats = await this.saas_user_seats_service.fetch();
            this._computeSeats();
        });

        onWillStart(async ({ abortSignal } = {}) => {
            saas_version_check(19, 4) && abortSignal.throwIfAborted();
            this.saas_user_seats = await this.saas_user_seats_service.fetch();
            this._computeSeats();
        });
    }

    _computeSeats() {
        // Means service is down or odoo.com is unreachable
        if (!this.saas_user_seats || !('billed' in this.saas_user_seats) || !('remaining' in this.saas_user_seats)) {
            this.state.hasError = true;
            return;
        }

        // 0 seats billed means 1-App Free or Trial
        if (this.saas_user_seats.billed === 0) {
            return;
        }

        if (this.saas_user_seats.billed > 0 && this.state.isAdmin && this.saas_user_seats.plan_type !== "monthly") {
            let nbRegularSeatsRemaining = this.saas_user_seats.remaining || 0;
            let nbLightSeatsRemaining = this.saas_user_seats.remaining_light || 0;
            if (nbLightSeatsRemaining < 0 && nbRegularSeatsRemaining > 0) {
                // deduce unused regular user seats that are used by light
                // users from available regular seats count.
                const nbLightUsersUsingRegularSeats = Math.min(Math.abs(nbLightSeatsRemaining),
                                                               nbRegularSeatsRemaining);
                nbRegularSeatsRemaining -= nbLightUsersUsingRegularSeats;
                nbLightSeatsRemaining += nbLightUsersUsingRegularSeats;
            }
            this.state.nbRegularSeatsRemaining = Math.max(nbRegularSeatsRemaining, 0);
            this.state.nbLightSeatsRemaining = Math.max(nbLightSeatsRemaining, 0);
            this.state.nbTotalSeatsRemaining = this.state.nbRegularSeatsRemaining + this.state.nbLightSeatsRemaining;
            this.state.displaySeats = true;
        }
    }
}

if (!saas_version_check(19, 4)) {
    SaasUserSeats.props = {
        model: { type: String, optional: true },
    };
}

class SettingsUserSeatsWidget extends SaasUserSeats {
    props = saas_version_check(19, 4) ? useProps({...standardWidgetProps}) : /* owl2 */ this.props;
}

if (!saas_version_check(19, 4)) {
    SettingsUserSeatsWidget.props = {...standardWidgetProps};
}

const settingsUserSeatsWidget = {
    component: SettingsUserSeatsWidget,
};

registry.category("view_widgets").add("settings_user_seats", settingsUserSeatsWidget);
