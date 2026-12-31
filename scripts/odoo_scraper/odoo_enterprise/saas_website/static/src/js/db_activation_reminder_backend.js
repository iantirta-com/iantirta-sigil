(function () {
    /* >= 16.0
    NavBar is now a proper owl component and
    the website builder is run from an iframe, so we just need to add
    the default DbExpirationTag to the proper systray.
    */
    const db_activation_website_deps = [
        '@saas_trial/owl/db_expiration_tag/db_expiration_tag',
        '@web/core/registry',
    ];
    odoo.define('saas_website.db_activation_website', db_activation_website_deps, function (require) {
        'use strict';

        var { registry } = require('@web/core/registry');
        var { DbExpirationTag } = require('@saas_trial/owl/db_expiration_tag/db_expiration_tag');

        registry.category("website_systray").add(
            'saas_trial.db_expiration_tag',
            { Component: DbExpirationTag },
            { sequence: 200 }
        );

    });

})();
