/** @odoo-module */
import { _t } from "@web/core/l10n/translation";
import { sprintf } from "@web/core/utils/strings";
const { DateTime } = luxon;

/**
 * Compute the human-readable duration before the expiration date of a database
 */
export function computeTimeLeft(expirationDate) {

    const now = DateTime.local().toUTC();
    const diff = expirationDate.diff(now, ["days", "hours", "minutes"]);

    let timeLeft = _t("a few moments");
    if (diff.days > 0) {
        timeLeft = sprintf(_t("%s days"), diff.toFormat("d"));
    } else if (diff.hours > 0) {
        timeLeft = sprintf(_t("%s hours"), diff.toFormat("h"));
    } else if (diff.minutes > 0) {
        timeLeft = sprintf(_t("%s minutes"), diff.toFormat("m"));
    }
    return timeLeft;
}
