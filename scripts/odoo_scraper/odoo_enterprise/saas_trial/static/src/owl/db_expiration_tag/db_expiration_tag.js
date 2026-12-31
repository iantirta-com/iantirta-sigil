/** @odoo-module **/
import { useProps, useState } from "@odoo/owl";
import { computeTimeLeft } from '@saas_trial/dates';
import { ResendActivationEmailModal }
from "@saas_trial/owl/resend_activation_email_modal/resend_activation_email_modal";
import { useService, saas_version_check } from "@saas_trial/owl/saas_compat";


const { Component } = owl;
const { DateTime } = luxon;

export class DbExpirationTag extends Component {
    static template = "saas_trial.DbExpirationTagMilk";
    props = saas_version_check(19, 4) ? useProps() : /* owl2 */ this.props;

    setup() {
        this.saas_meta = useService("saas_meta");
        this.dialog = useService("dialog");

        let expirationDate;
        if (this.saas_meta.expiry_oe) {
            expirationDate = this._parseExpirationDate(this.saas_meta.expiry_oe);
        } else if (this.saas_meta.expiry) {
            expirationDate = DateTime.fromISO(this.saas_meta.expiry, {zone: "utc"});
        }

        this.state = useState({
            timeLeft: expirationDate ? computeTimeLeft(expirationDate) : '',
            display: this.saas_meta.status === 'to_activate'
        });

        if (this.state.display) {
            this._launchTimer();
        }
    }

    async openResendModal() {
        const props = {
            "activationEmail": this.saas_meta.activation_email,
            "userEmail": this.saas_meta.user_email,
            "timeLeft": this.state.timeLeft
        };
        this.dialog.add(ResendActivationEmailModal, props);
    }

    /**
    * @private
    * @param {string} date
    * @returns {luxon.DateTime}
    * SaaS expiration dates are always localized in UTC
    */
     _parseExpirationDate(date) {
        const fmt = "yyyy-MM-dd hh:mm:ss";
        return DateTime.fromFormat(date, fmt, {zone: "utc", numberingSystem: "latn"});
    }

    _launchTimer() {
        const expirationDateStr =  this.saas_meta.expiry_oe;
        const expirationDate = this._parseExpirationDate(expirationDateStr);
        this._refreshTimeLeft(expirationDate);
    }

    _refreshTimeLeft(expirationDate, timeout) {
        const self = this;

        if (this.state.display) {
            setTimeout(function() {
                self.state.timeLeft = computeTimeLeft(expirationDate);
                self._refreshTimeLeft(expirationDate, timeout || 60 * 1000 );
            }, timeout || 1);
        }
    }
}
if (!saas_version_check(19, 4)) {
    DbExpirationTag.props = {};
}
