/** @odoo-module */

import { FormController } from "@web/views/form/form_controller";
import { registry } from "@web/core/registry";
import { patch } from "@web/core/utils/patch";
import {
    getKnownMagicFieldModuleNames,
    resConfigSettingsModuleNames,
    userIsInternalUser,
    useService,
} from "@saas_trial/owl/saas_compat";
import { SaasConfirmationDialog } from "@saas_trial/owl/confirm_modal/confirm_modal";
import { saas_version_check } from "../saas_compat";


// SERVICES
export class PricingService {
    constructor(env, services) {
        this.env = env;
    }

    willEnableCustomPlan(resId, resModel, data) {
        return (
            (!(resId) && (
                (resModel === "res.company") ||
                (resModel === "ir.model.fields" && data.compute) ||
                (resModel === "ir.actions.server" && data.state === "code") ||
                (resModel ==="ir.cron")
            )) || (
                !!(resId) && (
                    // Means a new child company is about to be created
                    (resModel === "res.company" && data.child_ids?.count > data.all_child_ids?.count)
                )
            )
        );
    }

    willInstallModules(resId, resModel, data) {
        const potentialHelpdeskModuleFields = Object.keys(data).filter(key => key.startsWith('use_'));
        const potentialPosModuleFields = Object.keys(data).filter(key => key.startsWith('module_'));
        return (
            !(resId) && (resModel === "res.config.settings")
        ) || (
            // check both on create and write
            (resModel === "helpdesk.team" && potentialHelpdeskModuleFields.some(field => data[field] === true)) ||
            (resModel === "pos.config" && potentialPosModuleFields.some(field => data[field] === true))
        );
    }

    willIncreasePrice(resId, resModel, data, changes) {
        if (resModel === "res.users" && userIsInternalUser(data)) {
            if (saas_version_check(20, 0) && 'role' in changes) {
                return changes.role === 'light_user'
                    ? 'light_user'
                    : 'regular_user' /* include admins as well */;
            }
            if (!(resId)) {
                // always warn about the pricing when creating a new user
                return 'regular_user';
            }
        }
        return false;
    }

    willUpsell(record, changes) {
        const { resId, resModel, data } = record;
        if (!(resId !== undefined && resModel !== undefined)) {
            return false;
        }
        return (
            this.willEnableCustomPlan(resId, resModel, data || {}) ||
            this.willInstallModules(resId, resModel, data || {}) ||
            this.willIncreasePrice(resId, resModel, data || {}, changes || {})
        );
    }
}

export const pricingService = {
    dependencies: [],
    start(env, services) {
        return new PricingService(env, services);
    },
};

registry.category("services").add("saas_trial.pricing", pricingService);


// PATCHES
patch(FormController.prototype, {
    setup() {
        super.setup(...arguments);
        this.pricing = useService("saas_trial.pricing");
        this.dialog = useService("dialog");
        this.saas_user_seats_service = useService("saas_user_seats");

        // Helpdesk form controller does not respect the standard API and will never interrupt the saving process
        // So we patch the hook directly from the setup method to ensure we are the first to be called
        this.model.hooks.onWillSaveRecord = this.saasOnWillSaveRecord.bind(this);
    },

    async saasOnWillSaveRecord(record, changes) {
        const upsellReason = await this.pricing.willUpsell(record, changes);
        if (upsellReason) {
            let moduleNames = [];
            if (record.resModel === "res.config.settings") {
                moduleNames = resConfigSettingsModuleNames(record.data);
            } else if (["helpdesk.team", "pos.config"].includes(record.resModel)) {
                moduleNames = await getKnownMagicFieldModuleNames(record.data);
            }

            // Pop the confirmation dialog and wait for user choice.
            const proceed = await new Promise((resolve) => {
                this.dialog.add(SaasConfirmationDialog, {
                    moduleNames: moduleNames,
                    paidFeature: record.resModel,
                    upsellReason: upsellReason,
                    confirm: () => resolve(true),
                    cancel: () => resolve(false),
                });
            });

            // User refused the upsell, discard data.
            if (!proceed) {
                return false;
            }
        }

        // Either there was no upsell or the user accepted the upsell.
        return this.onWillSaveRecord(...arguments);
    },

    async onRecordSaved(record, changes) {
        const upsellReason = await this.pricing.willUpsell(record, changes);
        if (['light_user', 'regular_user'].includes(upsellReason)) {
            await this.saas_user_seats_service.reload();
        }
        return super.onRecordSaved(...arguments);
    }
});
