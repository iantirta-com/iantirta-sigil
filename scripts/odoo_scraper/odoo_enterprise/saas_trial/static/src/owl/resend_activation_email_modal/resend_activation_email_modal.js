/** @odoo-module */

import { useProps, useState, types as t } from "@odoo/owl";
import { ConfirmationDialog, confirmationDialogProps } from "@web/core/confirmation_dialog/confirmation_dialog";
import { _t } from "@web/core/l10n/translation";
import { saas_version_check, rpc, useService, userIsAdmin } from '@saas_trial/owl/saas_compat';


export class ResendActivationEmailModal extends ConfirmationDialog {
    static template = "saas_trial.ResendActivationEmailModal";

    props = saas_version_check(19, 4) ? useProps({
        ...confirmationDialogProps,
        title: t.string().optional(),
        body: t.string().optional(),
        activationEmail: t.string(),
        userEmail: t.string(),
        timeLeft: t.string(),
    }) : /* owl2 */ this.props;

    setup() {
        super.setup();

        this.saas_meta = useService("saas_meta");

        this.state = useState({
            timeLeft: this.props.timeLeft,
            activationEmail: this.props.activationEmail,
            buttonText: _t('Resend'),
            isAdmin: userIsAdmin(),
            isButtonDisabled: false,
            isSendingDone: false,
            resultMessage: '',
            userEmail: this.props.userEmail,
        });

        this.title = _t("Activation Pending!");
    }

    async _send_email () {

        this.state.buttonText = _t("Sending...");
        this.state.isButtonDisabled = true;
        const result = await rpc('/saas_worker/send_activation_email', {'activation_email': this.state.userEmail});

        if(result.success) {
            this.state.resultMessage = result.success;
        } else {
            this.state.resultMessage = result.error;
        }
        this.state.isSendingDone = true;
    }
}

if (!saas_version_check(19, 4)) {
    ResendActivationEmailModal.props = Object.assign(Object.create(ConfirmationDialog.props), {
        title: { type: String, optional: true },
        body: { type: String, optional: true },
        activationEmail: String,
        userEmail: String,
        timeLeft: String,
    });
}
