/** @odoo-module */
import { _t } from "@web/core/l10n/translation";
import { registry } from "@web/core/registry";
import { odooExceptionTitleMap, WarningDialog } from "@web/core/errors/error_dialogs";

/* TemporaryMailDeliveryException is a UserError subclass but serializes as
odoo.addons.saas_trial.models.mail.TemporaryMailDeliveryException, which is unhandled by
the JS framework since it expects `odoo.exceptions.UserError`.

This means that as is, when raised this error type will be reported as a full traceback as an 'Odoo Server Error'.
To avoid this, we add a specific entry in the error_dialogs registry to handle this error type with the standard WarningDialog, just like any UserError.
*/

// Set a custom title while we're at it
odooExceptionTitleMap.set(
    "odoo.addons.saas_trial.models.mail.TemporaryMailDeliveryException",_t("Temporary Email Delivery Error")
);
registry.category("error_dialogs").add(
    "odoo.addons.saas_trial.models.mail.TemporaryMailDeliveryException", WarningDialog
);
