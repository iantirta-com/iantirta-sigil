/** @odoo-module **/

import { registry } from "@web/core/registry";
import { Component, onWillStart, onMounted, useState } from  "@odoo/owl";
import { useService } from "@web/core/utils/hooks";
import { session } from "@web/session";
import { saas_version_check, getUserContext } from "@saas_trial/owl/saas_compat";


class MyDatabase extends Component {
    static template = "MyDatabase";

    setup() {
        this.orm = useService("orm");
        this.state = useState({
            db_uuid: false,
            token: false,
            url: session.odoo_website_url,
            lang: getUserContext().lang || '',
        });
        onWillStart(async ({ abortSignal } = {}) => {
          await this._get_info({ abortSignal });
        });

        onMounted(() => {
          window.addEventListener("message", (event) => {
            if (event.origin !== this.state.url) {return;}

            const { action, url } = event.data;

            if (action === "redirect" && url) {
              window.location.href = url;
            } else if (action === "reload") {
              window.location.reload();
            }
          });
        });
    }

    async _get_info({ abortSignal} = {}) {
        const options = {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({}),
        };
        if (saas_version_check(19, 4) && abortSignal) {
            options.signal = abortSignal;
        }
        const response = await fetch('/saas_worker/db/info/json', options);
        this.state.token = (await response.json()).result;
    }
}

registry.category("actions").add("saas_trial.MyDatabase", MyDatabase);
// also override standard "mysubscription" dashboard action by our own
registry.category("actions").add("mysubscription.dashboard", MyDatabase, {force: true});
