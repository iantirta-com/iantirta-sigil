(function() {

    const dns_menu_deps = [
        "@saas_website/owl/dns_menu/dns_menu",
        "@web_enterprise/webclient/navbar/navbar",
    ];

    odoo.define("saas_website.dns_menu", dns_menu_deps, function (require) {
        "use strict";

        const { EnterpriseNavBar } = require('@web_enterprise/webclient/navbar/navbar');
        const { DnsMenu: OwlDnsMenu } = require('@saas_website/owl/dns_menu/dns_menu');
        EnterpriseNavBar.components = Object.assign(EnterpriseNavBar.components || {}, { DnsMenu: OwlDnsMenu });
    });

})();
