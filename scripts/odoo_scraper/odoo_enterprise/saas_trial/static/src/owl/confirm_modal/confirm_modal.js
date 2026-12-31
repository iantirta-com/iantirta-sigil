/** @odoo-module */

import { ConfirmationDialog, confirmationDialogProps} from "@web/core/confirmation_dialog/confirmation_dialog";
import { onWillStart, useProps, useState, types as t } from "@odoo/owl";
import { useService } from "@web/core/utils/hooks";
import { _t } from "@web/core/l10n/translation";
import { saas_version_check, getHelpDeskModuleFields } from '@saas_trial/owl/saas_compat';

export class SaasConfirmationDialog extends ConfirmationDialog {
    static template = "saas_trial.SaasConfirmationDialog";
    props = saas_version_check(19, 4) ? useProps({
        ...confirmationDialogProps,
        title: t.string().optional(),
        body: t.string().optional(),
        btnEl: t.instanceOf(HTMLElement).optional(),
        appId: t.number().optional(),
        moduleNames: t.array(t.string()).optional(),
        paidFeature: t.string().optional(),
        upsellReason: t.or([t.boolean(), t.string()]).optional(),
        is_setting: t.boolean().optional(),
    }) : /* owl2 */ this.props;

    setup() {
        super.setup();
        this.orm = useService("orm");
        this.saas_meta = useService("saas_meta");
        this.saas_user_seats_service = useService("saas_user_seats");
        this.state = useState({
            title: _t("You are about to modify your pricing plan"),
            moduleNames: this.props.moduleNames || [],
            appId: this.props.appId,
            paidFeature: this.props.paidFeature,
            is_setting: this.props.is_setting,
            is_free: this.saas_meta.mode === 'trial' && Boolean(this.saas_meta.extra_apps) === false,
            is_edu: this.saas_meta.is_edu,
            has_errors: false,
            is_paid_standard_plan: this.saas_meta.mode === 'paid',  // Custom Plan dont need any confirmation check
            has_seats: true,
        });

        var self = this;

        onWillStart(async ({ abortSignal } = {}) => {

            saas_version_check(19, 4) && abortSignal.throwIfAborted();
            this.saas_user_seats = await this.saas_user_seats_service.fetch();
            const seatType = (this.state.paidFeature === 'res.users' && this.props.upsellReason === 'light_user')
                             ? 'light_user' : 'regular_user';
            const totalRemainingSeats = (this.saas_user_seats.remaining_light || 0) + this.saas_user_seats.remaining;
            this.state.has_seats = (
                // Free/Trial mode (unlimited)
                this.saas_user_seats.billed === 0 ||
                // Paid mode with seats available (Light User are permitted to use any
                // available seat slot, while "Regular User" can only use "Regular" seat slot)
                (totalRemainingSeats > 0 &&
                 (seatType == 'light_user' || (seatType == 'regular_user' && this.saas_user_seats.remaining > 0)))
            );

            if (!this.state.appId && !this.state.moduleNames.length && !this.state.paidFeature) {
                const magicHelpdeskModuleFields = await getHelpDeskModuleFields();
                // No app id, module names nor paid features provided, try to guess
                // it from the target element
                // Note: in case of helpdesk.team, $button will actually target a
                //  form field, not a button
                var name = this.props.btnEl.attr('name') || this.props.btnEl.parent().attr('name');
                var isMagic = Object.hasOwn(magicHelpdeskModuleFields, name);
                if (name) {
                    name = isMagic ? magicHelpdeskModuleFields[name] : name.replace('module_', '');
                    this.state.moduleNames = [name];
                }
            }

            this.state.is_setting = this.state.moduleNames.length && !this.state.appId && !this.state.paidFeature;

            var data = self.state.appId ? { module_ids: [self.state.appId] } : { module_names: self.state.moduleNames };
            if (self.state.paidFeature &&
                self.state.paidFeature !== 'res.config.settings' &&
                self.state.paidFeature !== "helpdesk.team") {
                data.paid_feature = self.state.paidFeature;
            }

            if (self.state.paidFeature === "res.users") {

                if (this.saas_user_seats === null) {
                    // Couldn't reach accounts server
                    self.state.title = _t("Warning");
                    self.state.has_errors = true;
                    self.result = false;
                } else  {
                    self.state.title = _t("Users Invitations");
                }

            } else if ((self.state.is_paid_standard_plan) && (
                    (self.state.moduleNames.includes('web_studio')) ||
                    (self.state.paidFeature === "res.company") ||
                    (self.state.paidFeature === "ir.model.fields") ||
                    (self.state.paidFeature === "ir.actions.server") ||
                    (self.state.paidFeature === "ir.cron")
                )
            ) {
                self.state.title = _t("Pricing Upgrade");
            }

            saas_version_check(19, 4) && abortSignal.throwIfAborted();
            const result = await this.orm.call(
                "ir.module.module",
                "get_paying_deps",
                [],
                data,
            );

            if (result === false) {
                // Means we can't determine whether the plan will change or not
                self.state.title = _t("Warning");
                self.state.has_errors = true;

            } else if (
                // No paying dependencies, edu mode or user seats available
                (self.state.is_edu || (result && result.length == 0)) &&
                (self.state.paidFeature !== "res.users" || self.state.has_seats)
            ) {
                // Dont Render and resume app/feature installation
                saas_version_check(19, 4) && abortSignal.throwIfAborted();
                self.onConfirmAction();
            }
        });
    }

    async onConfirmAction() {
        if (this.props.btnEl && this.props.btnEl.disabled) {
            this.props.btnEl.textContent = _t("Installing...");
        }
        this.props.confirm();
        this.props.close();
    }

    async _cancel() {
        super._cancel();
        await this.onCancelAction();
    }

    // Needed for saas-17.2+
    async _dismiss() {
        super._dismiss();
        await this.onCancelAction();
    }

    async onCancelAction() {
        if (this.props.btnEl && this.props.btnEl.disabled) {
            this.props.btnEl.textContent = _t("Install");
        }
        const installBtns = document.getElementsByClassName("button_immediate_install");
        Array.from(installBtns).forEach(e => {
            e.removeAttribute("disabled");
        });

        // Call the cancel callback and close the modal.
        if (this.props.cancel) {
            this.props.cancel();
        }
        this.props.close();
    }
}

if (!saas_version_check(19, 4)) {
    SaasConfirmationDialog.props = {
        ...ConfirmationDialog.props,
        title: { type: String, optional: true },
        body: { type: String, optional: true },
        btnEl: { type: HTMLElement, optional: true },
        appId: { type: Number, optional: true },
        moduleNames: { type: Array, optional: true },
        paidFeature: { type: String, optional: true },
        upsellReason: { type: [Boolean, String], optional: true },
        is_setting: { type: Boolean, optional: true },
    };
}
