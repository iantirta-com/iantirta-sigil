/** @odoo-module **/
import { useProps, useState } from "@odoo/owl";
import { useService, saas_version_check } from "@saas_trial/owl/saas_compat";

const { Component } = owl;

export class MailLimitPanel extends Component {
    static template = "saas_trial.MailLimitPanel";
    props = saas_version_check(19, 4) ? useProps() : /* owl2 */ this.props;

    setup() {
        this.saas_meta = useService("saas_meta");

        this.state = useState({
            display: this.saas_meta.email_daily_count >= this.saas_meta.email_daily_limit,
        });
    }
}
if (!saas_version_check(19, 4)) {
    MailLimitPanel.props = {};
}
