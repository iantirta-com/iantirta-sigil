/** @odoo-module **/

import { _t } from "@web/core/l10n/translation";
import { useProps, types as t } from "@odoo/owl";
import { ConfirmationDialog, confirmationDialogProps } from '@web/core/confirmation_dialog/confirmation_dialog';
import { saas_version_check } from '@saas_trial/owl/saas_compat';

const isValidTitle = (m) =>
    typeof m === "string" || (typeof m === "object" && typeof m.toString === "function");

const rollingReleaseDialogProps = saas_version_check(19, 4) ? {
    ...confirmationDialogProps,
    title: t.customValidator(t.any(), isValidTitle).optional(_t("Upgrade confirmation")),
    confirmLabel: t.string().optional(_t("Confirm Upgrade")),
    db_manager_btn: t.boolean().optional(false),
} : {
    ...ConfirmationDialog.props,
    db_manager_btn: { type: Boolean, optional: true },
};

export class RollingReleaseDialog extends ConfirmationDialog {
    static template = 'saas_trial.RollingReleaseDialog';
    props = saas_version_check(19, 4) ? useProps(rollingReleaseDialogProps) : /* owl2 */ this.props;
}

if (!saas_version_check(19, 4)) {  /* owl2 */
    RollingReleaseDialog.props = {...rollingReleaseDialogProps};
    RollingReleaseDialog.defaultProps = {
        ...ConfirmationDialog.defaultProps,
        title: _t("Upgrade confirmation"),
        confirmLabel: _t("Confirm Upgrade"),
        db_manager_btn: false,
    };
}

const rollingReleaseConfirmUpgradeDialogProps = {...rollingReleaseDialogProps};
delete rollingReleaseConfirmUpgradeDialogProps.body; // this is set in the template

export class RollingReleaseConfirmUpgradeDialog extends RollingReleaseDialog {
    static template = "saas_trial.RollingReleaseConfirmUpgradeDialog";
    props = saas_version_check(19, 4) ? useProps(rollingReleaseConfirmUpgradeDialogProps) : /* owl2 */ this.props;
}

if (!saas_version_check(19, 4)) {  /* owl2 */
    RollingReleaseConfirmUpgradeDialog.props = {...rollingReleaseConfirmUpgradeDialogProps};
    /* <= saas~19.3, owl2 */
    RollingReleaseConfirmUpgradeDialog.defaultProps = {
        ...RollingReleaseDialog.defaultProps,
        db_manager_btn: true,
    };
}
