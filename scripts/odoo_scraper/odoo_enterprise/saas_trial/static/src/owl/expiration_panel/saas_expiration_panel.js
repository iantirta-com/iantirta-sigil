/** @odoo-module **/
import { useState, useRef, signal } from "@odoo/owl";
import { useBus, useService } from "@web/core/utils/hooks";
import { deserializeDateTime, parseDate, formatDate } from "@web/core/l10n/dates";
import { ExpirationPanel } from "@web_enterprise/webclient/home_menu/expiration_panel";
import { session } from "@web/session";
import {
    ResendActivationEmailModal
} from "@saas_trial/owl/resend_activation_email_modal/resend_activation_email_modal";
import { computeTimeLeft } from '@saas_trial/dates';
import { rpc } from "@saas_trial/owl/saas_compat";

const { DateTime } = luxon;

const useOwl3Signal = useRef === undefined;


export class SaasExpirationPanel extends ExpirationPanel {
    static template = useOwl3Signal ? "saas_trial.SaasExpirationPanelOwl3" : "saas_trial.SaasExpirationPanel";

    setup() {
        this.saas_meta = useService("saas_meta");
        this.dialog = useService("dialog");

        this.inputRef = useOwl3Signal ? signal.ref() : useRef("input");

        this.state = useState({
            displayRegisterForm: false,
            message: false,
            display: false,
            isSendFail: false,
            timer: false,
            expirationDate: false,
            eduEndOfLifeDate: false,
            alreadyLinkedSendMailUrl: false,
            mailDeliveryStatus: false,
            mailDeliveryStatusError: false,
        });

        this._computeState();

        // Refresh the banner when the session got refreshed (e.g. when the connection is restored)
        // Only the session based service (>= 20.0) has a bus to refresh from.
        if (this.saas_meta.bus) {
            useBus(this.saas_meta.bus, "SAAS_SESSION:REFRESHED", () => this._computeState());
        }
    }

    _computeState() {

        // Reinit
        clearTimeout(this.state.timer);
        this.state.display = false;

        let expirationDate = false;
        if (this.saas_meta.expiry_oe) {
            expirationDate = deserializeDateTime(this.saas_meta.expiry_oe);
        } else if (this.saas_meta.expiry) {
            expirationDate = DateTime.fromISO(this.saas_meta.expiry, {zone: "utc"});
        }
        this.state.expirationDate = expirationDate;

        if (this.saas_meta.edu_eol_date) {
            this.state.eduEndOfLifeDate = parseDate(this.saas_meta.edu_eol_date);
        }

        // Ignore init if 1-App free
        if (['to_activate', 'pending'].includes(this.saas_meta.status) || this.saas_meta.extra_apps) {
            // If no expirationDate, assume no expiration
            if (expirationDate) {
                [this.state.timeLeft, this.state.alertType, this.state.display] = this._computeTimeLeft(expirationDate);

                // We ignore the expiration date if the subscription is paid and open
                this.state.display = (this.saas_meta.status === 'pending' && (this.saas_meta.expiry || this.saas_meta.expiry_oe)) ||
                                     this.saas_meta.mode !== 'paid';
            }
        }
        // for edu, start displaying a warning at least 2 months before expiration
        else if (this.saas_meta.is_edu && this.saas_meta.mode == "trial" && this.saas_meta.status == "activated") {
            if (expirationDate) {
                [this.state.timeLeft, this.state.alertType, this.state.display] = this._computeTimeLeft(expirationDate);
                if (this.state.eduEndOfLifeDate && this.state.eduEndOfLifeDate < expirationDate) {
                    // if version will be EOL before the database expires, do not display
                    // the database expiration warning
                    this.state.display = false;
                }
            }
        }

        if (this.state.display) {
            this._launchTimer();
        }
    }

    // Prevent "Standard" ExpirationPanel to block the UI
    mounted() {}

    // Disable this method for the SaaS, the user shouldn't be able to close the panel
    _onHide() {}

    // Disable this standard method as it's fully replaced on our saas by `_computeTimeLeft()`
    _computeDiffDays(date) {}


    _redirect(url) {
        window.location.assign(url);
    }

    /**
     * @param {DateTime} date
     * @returns {string}
     */
    formatDate(date) {
        return formatDate(date, { format: "DDD", timezone: true });
    }

    _computeTimeLeft(expirationDate) {
        const now = DateTime.local().toUTC();
        const diff = expirationDate.diff(now, ["days", "hours", "minutes"]);

        const display = expirationDate < now.plus({months: this.saas_meta.is_edu ? 2 : 1});

        let alertType = "info";
        if (diff.days <= 1) {
            alertType = "danger";
        } else if (diff.days <= 15) {
            alertType = "warning";
        }

        const timeLeft = computeTimeLeft(expirationDate);

        return [timeLeft, alertType, display];
    }

    _launchTimer() {
        const expirationDateStr =  this.saas_meta.expiry_oe;
        const expirationDate = deserializeDateTime(expirationDateStr);
        this._refreshBanner(expirationDate);
    }

    _refreshBanner(expirationDate, timeout) {
        const self = this;

        if (self.state.display) {
            self.state.timer = setTimeout(function() {
                [self.state.timeLeft, self.state.alertType, self.state.display] = self._computeTimeLeft(expirationDate);
                self._refreshBanner(expirationDate, timeout || 60 * 1000 );
            }, timeout || 1);
        }
    }

    /**
     * @private
     */
    _getEducationLink() {
        return session.odoo_website_url + "/trial?edu";
    }

    /**
     * @private
     */
    async _onBuy() {
        this._redirect("/saas_trial/upgrade");
    }

    /**
    * @private
    */
    async _onRenew() {
        this._redirect(session.odoo_website_url + '/my/subscription/');
    }

    /**
    * @private
    */
    async _onResendActivationLink() {
        const props = {
            "activationEmail": this.saas_meta.activation_email,
            "userEmail": this.saas_meta.user_email,
            "timeLeft": this.state.timeLeft
        };
        this.dialog.add(ResendActivationEmailModal, props);
    }

    /**
     * Save the registration code then triggers a ping to submit it.
     * @private
     */
     async _onCodeSubmit() {
        const input = useOwl3Signal ? this.inputRef() : this.inputRef.el;
        const enterpriseCode = input.value;
        if (!enterpriseCode) {
            const inputTitle = input.getAttribute("title");
            input.setAttribute("placeholder", inputTitle);
            return;
        }

        const codeResponse = await rpc('/saas_worker/register_subscription_code',
            {
                code: enterpriseCode
            });

        const supportedErrors = [
            'db_not_found',
            'invalid_code',
            'code_already_used',
            'already_linked'
        ];

        if (codeResponse.success) {
            this.state.message = "success";
            this.state.displayRegisterForm = false;
            this.state.alertType = "success";

            // Stop the Expiration Timer
            if (this.state.timer) {
                clearTimeout(this.state.timer);
            }

            // Hide the banner completely after 5sec
            await new Promise(r => setTimeout(r, 5000));
            this.state.display = false;
        } else {
            if (supportedErrors.includes(codeResponse.error)) {
                this.state.message = codeResponse.error;
                if (codeResponse.error == 'code_already_used') {
                    this.state.alreadyLinkedSendMailUrl = codeResponse.database_already_linked_send_mail_url;
                }

            } else {
                this.state.message = "unknown_error";
            }
            this.state.alertType = "danger";
            this.state.isSendFail = true;
            this.state.displayRegisterForm = true;
        }
    }

    async sendUnlinkEmail() {
        const sendUnlinkInstructionsUrl = this.state.alreadyLinkedSendMailUrl;
        this.state.mailDeliveryStatus = "ongoing";
        const { result, reason } = await rpc(sendUnlinkInstructionsUrl);
        if (result) {
            this.state.mailDeliveryStatus = "success";
        } else {
            this.state.mailDeliveryStatus = "fail";
            this.state.mailDeliveryStatusError = reason;
        }
    }

}
