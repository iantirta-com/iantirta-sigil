/** @odoo-module */

import { useProps } from "@odoo/owl";
import { ConfirmationDialog, confirmationDialogProps } from "@web/core/confirmation_dialog/confirmation_dialog";
import { _t } from '@web/core/l10n/translation';
import { saas_version_check } from '@saas_trial/owl/saas_compat';

const dnsConfimModalProps = {
    ...(saas_version_check(19, 4) ? confirmationDialogProps : ConfirmationDialog.props),
};
delete dnsConfimModalProps.body;

export class DnsConfirmModal extends ConfirmationDialog {
    static template = "saas_website.DnsConfirmModal";
    props = saas_version_check(19, 4) ? useProps(dnsConfimModalProps) : /* owl2 */ this.props;

    setup() {
        super.setup();
        this.title = _t("Want a free domain name ?");
    }
}

if (!saas_version_check(19, 4)) {
    DnsConfirmModal.props = {...dnsConfimModalProps};
}
