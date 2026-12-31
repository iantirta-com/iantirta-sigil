// @odoo-module
import { useService } from "@web/core/utils/hooks";

import { patch } from "@web/core/utils/patch";
import { saas_version_check } from "@saas_trial/owl/saas_compat";
import { SaasConfirmationDialog } from "@saas_trial/owl/confirm_modal/confirm_modal";

// Since 19.3, the website_scraper is able to trigger the installation of modules.
// This hook add our ConfirmModal to the flow to prevent unwanted pricing change.
if (saas_version_check(19, 3)) {

    const importFormModule = odoo.loader.modules.get(
        "@website_generator/client_actions/import_form/import_form"
    );
    if (importFormModule?.WebsiteGeneratorForm) {
        patch(
            importFormModule.WebsiteGeneratorForm.prototype,
            {
                setup() {
                    super.setup(...arguments);
                    this.dialog = useService("dialog");
                },

                async makeWebsiteGeneratorRequest(ev) {

                    // Retrieve the form data to determine which modules are about to be installed
                    const formEl = ev.currentTarget;
                    const data = Object.fromEntries(new FormData(formEl).entries());
                    const moduleNames = [];
                    if (data.import_products) {
                        moduleNames.push("website_generator_sale");
                    }
                    if (data.import_blogs && this.state.blogPlatform) {
                        moduleNames.push("website_generator_blog");
                    }
                    if (!moduleNames.length) {
                        return super.makeWebsiteGeneratorRequest(ev);
                    }

                    // Hijack the flow with the ConfirmModal
                    ev.preventDefault();
                    const proceed = await new Promise((resolve) => {
                        this.dialog.add(SaasConfirmationDialog, {
                            moduleNames,
                            confirm: () => resolve(true),
                            cancel: () => resolve(false),
                        });
                    });
                    if (!proceed) {
                        return;
                    }
                    return super.makeWebsiteGeneratorRequest({
                        currentTarget: formEl,
                        preventDefault: () => {},
                    });
                },
            }
        );
    }
}
