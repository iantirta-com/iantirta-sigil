/** @odoo-module **/

import { SettingsFormCompiler } from "@web/webclient/settings_form_view/settings_form_compiler";
import { patch } from "@web/core/utils/patch";


patch(SettingsFormCompiler.prototype, {

    /** Dynamically add a new widget to the settings form, this way we don't have
    * to edit the views xml files.
    */
    compile(key, params = {}) {

        const compiled = super.compile(...arguments);

        // Get the existing user widget and clone it
        var userSeatsWidget = compiled.querySelector('Widget[name="\'res_config_invite_users\'"]').cloneNode(true);

        // Change the name attribute so it will be automatically bonded thanks to the registry
        userSeatsWidget.setAttribute('name', "'settings_user_seats'");

        // Remove the not needed widgetInfo
        userSeatsWidget.removeAttribute("widgetInfo");

        // Insert the new widget into the compiled DOM
        compiled.querySelector(
            'Widget[name="\'res_config_invite_users\'"]'
        ).insertAdjacentElement('beforebegin', userSeatsWidget);
        return compiled;
    }
});
