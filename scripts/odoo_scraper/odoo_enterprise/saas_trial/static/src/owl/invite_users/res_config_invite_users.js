/** @odoo-module */

import { resConfigInviteUsers } from "@web/webclient/settings_form_view/widgets/res_config_invite_users";
import { ConfirmationDialog } from "@web/core/confirmation_dialog/confirmation_dialog";
import { useService, } from "@web/core/utils/hooks";
import { Dialog } from "@web/core/dialog/dialog";
import { registry } from "@web/core/registry";
import { _t } from "@web/core/l10n/translation";
import { patch } from "@web/core/utils/patch";
import { onWillStart } from "@odoo/owl";
import { saas_version_check } from "@saas_trial/owl/saas_compat";


const ResConfigInviteUsers =
    resConfigInviteUsers === undefined ?
        // >= saas-16.2: class is exported as "component"
        // >=16.0 && <= saas-16.1, did not export the class so get it from the registry instead
        registry.category("view_widgets").get("res_config_invite_users") : resConfigInviteUsers.component;


class WarnDialog extends Dialog {
    static template = "saas_trial.WarnDialog";
}

class WarnConfirmationDialog extends ConfirmationDialog {}
WarnConfirmationDialog.components = {Dialog: WarnDialog};

patch(ResConfigInviteUsers.prototype, {
    setup() {
        super.setup();
        this.saas_meta = useService("saas_meta");
        this.saas_user_seats_service = useService("saas_user_seats");
        this.dialogService = useService("dialog");

        onWillStart(async ({ abortSignal } = {}) => {
            saas_version_check(19, 4) && abortSignal.throwIfAborted();
            this.saas_user_seats = await this.saas_user_seats_service.fetch();
        });
    },

    async sendInvite() {
        const self = this;
        const is_free = (this.saas_meta.mode === "trial" && Boolean(this.saas_meta.extra_apps) === false)
                        || this.saas_user_seats.billed === 0
                        || this.saas_user_seats.remaining > 0;
        const confirm = async () => { await super.sendInvite(); };

        if (!is_free) {
            var dialogProps = {
                title: _t("Users Invitations"),
                body: _t(
                    "Inviting user(s) in your database will increase the amount of your subscription. " +
                    "Click on invite users to continue."
                ),
                confirmLabel: _t("Invite User(s)"),
                confirm: confirm,
                cancel: () => { },
            };
            return new Promise((resolve) => {
                self.dialogService.add(WarnConfirmationDialog, dialogProps, {
                    onClose: resolve.bind(null, false),
                });
            });
        } else {
            return await super.sendInvite();
        }
    }
});
