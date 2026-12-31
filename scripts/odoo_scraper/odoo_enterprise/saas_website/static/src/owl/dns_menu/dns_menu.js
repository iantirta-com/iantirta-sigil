
/** @odoo-module **/
import { useState } from "@odoo/owl";
import { _t } from '@web/core/l10n/translation';
import { computeTimeLeft } from '@saas_trial/dates';
import { ResendActivationEmailModal }
from "@saas_trial/owl/resend_activation_email_modal/resend_activation_email_modal";
import { DnsConfirmModal } from "@saas_website/owl/dns_confirm_modal/dns_confirm_modal";
import { useService, rpc } from '@saas_trial/owl/saas_compat';


const { Component } = owl;
const { DateTime } = luxon;

export class DnsMenu extends Component {
    static template = "saas_website.DnsMenu";

    setup() {
        this.saas_meta = useService("saas_meta");
        this.dialog = useService("dialog");
        this.website = useService('website');

        this.title = _t("Domain Name");

        let expirationDate;
        if (this.saas_meta.expiry_oe) {
            expirationDate = this._parseExpirationDate(this.saas_meta.expiry_oe);
        } else if (this.saas_meta.expiry) {
            expirationDate = DateTime.fromISO(this.saas_meta.expiry, {zone: "utc"});
        }

        this.state = useState({
            timeLeft: expirationDate ? computeTimeLeft(expirationDate) : '',
            checkConfirmModal: true,
        });

        if (this.saas_meta.status === 'to_activate') {
            this._launchTimer();
        }
    }

    async onClickDnsMenuItem() {

        if (this.saas_meta.status === "to_activate") {

            const props = {
                "activationEmail": this.saas_meta.activation_email,
                "userEmail": this.saas_meta.user_email,
                "timeLeft": this.state.timeLeft,
            };
            this.dialog.add(ResendActivationEmailModal, props);

        } else if (this.saas_meta.mode === "trial" && this.state.checkConfirmModal) {

            const result = await rpc('/saas_trial/domain_info', {});

            if (!result.fqdn) {
                this.dialog.add(DnsConfirmModal, {});
            } else {
                this.state.checkConfirmModal = false;
                this._redirect('/saas_trial/my_dns');
            }
        } else if (this.saas_meta.mode === "paid") {
            // No need to show the Warning Dialog in this case because
            // a domain name is offered with the subscription without needing
            // a review from the support team.
            this._redirect('/saas_trial/my_dns');
        }

    }

    /**
    * @private
    * @param {string} date
    * @returns {luxon.DateTime}
    * SaaS expiration dates are always localized in UTC
    */
    _parseExpirationDate(date) {
        const fmt = "yyyy-MM-dd hh:mm:ss";
        return DateTime.fromFormat(date, fmt, { zone: "utc", numberingSystem: "latn" });
    }

    _launchTimer() {
        const expirationDateStr = this.saas_meta.expiry_oe;
        const expirationDate = this._parseExpirationDate(expirationDateStr);
        this._refreshTimeLeft(expirationDate);
    }

    _refreshTimeLeft(expirationDate, timeout) {
        const self = this;

        if (this.state.display) {
            setTimeout(function () {
                self.state.timeLeft = computeTimeLeft(expirationDate);
                self._refreshTimeLeft(expirationDate, timeout || 60 * 1000);
            }, timeout || 1);
        }
    }

    _redirect(url) {
        window.location.assign(url);
    }
}
