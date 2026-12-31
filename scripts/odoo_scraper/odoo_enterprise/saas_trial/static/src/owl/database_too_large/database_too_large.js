/** @odoo-module **/
import { useState } from "@odoo/owl";
import { useService } from "@saas_trial/owl/saas_compat";

const { Component } = owl;

export class DatabaseTooLargePanel extends Component {
    static template = "saas_trial.DatabaseTooLargePanel";

    setup() {
        this.saas_meta = useService("saas_meta");

        this.state = useState({
            display: this.saas_meta.storage_total >= 100 * 1024 ** 3,
            storageTotalGB: Math.round(this.saas_meta.storage_total / (1024 ** 3)),
        });
    }
}
