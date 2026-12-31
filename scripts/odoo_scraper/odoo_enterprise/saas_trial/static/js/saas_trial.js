(function(){

function saas_version() {
    // [9, 0] for 9.0
    // [9, 11] for 9.saas~11
    var server_version;
    if (odoo.db_info) {
        server_version = odoo.db_info.server_version;
    } else if (odoo.session_info) {
        server_version = odoo.session_info.server_version;
    } else if (odoo.info) {
        // Since 14.5, those data are now stored in odoo.info
        server_version = odoo.info.server_version;
    } else {
        // Sometimes odoo.info is populated too late
        let session = odoo.__session_info__;
        if (!session && odoo.__DEBUG__ && odoo.__DEBUG__.services["@web/session"]) {
            session = odoo.__DEBUG__.services["@web/session"].session;
        } else if (!session && odoo.loader) {
            session = odoo.loader.modules.get("@web/session").session;
        }
        if (session) {
            server_version = session.server_version;
        }
    }
    if (server_version) {
        var parsed = server_version.replace(/[^\d.]/g, '').split('.').map(function(x) {return parseInt(x);});
        return new Version(parsed[0], parsed[1]);
    }
    return new Version(0, 0);
}
function Version(major, minor) {
    this.major = major;
    this.minor = minor;
}
const MIN_SUPPORTED_VERSION = 17;
Version.prototype.check = function check(major, minor) {
    if (major < MIN_SUPPORTED_VERSION || (major == MIN_SUPPORTED_VERSION && minor == 0)) {
        console.warn(`Checking version against ${major}.${minor} which is not supported any more.`);
    }
    return (this.major > major) ||
        (this.major === major && this.minor >= (minor || 0));
};

var s_version = saas_version();

    /* We're forced to be explicit due to boot.js parsing the function code
    * with a regex to enumerate and validate dependencies prior to loading them
    */
    var deps;

    deps = {
        HomeMenu: '@web_enterprise/webclient/home_menu/home_menu',
        SaasExpirationPanel: '@saas_trial/owl/expiration_panel/saas_expiration_panel',
        DatabaseTooLargePanel: '@saas_trial/owl/database_too_large/database_too_large',
        MailLimitPanel: '@saas_trial/owl/mail_limit_panel/mail_limit_panel',
        Registry: "@web/core/registry",
    };

    odoo.define('saas_trial.AppSwitcher', Object.values(deps), function(require) {
        const { HomeMenu } = require(deps.HomeMenu);
        const { SaasExpirationPanel } = require(deps.SaasExpirationPanel);
        HomeMenu.components.ExpirationPanel = SaasExpirationPanel;

        /* the enterpriseSubscriptionService introduced in saas-15.3 is able
        to block the UI based on the expiration date set in the ICPs, a behaviour we do not want.
        Since we don't rely on that service for managing expiration warning we can remove it
        completely */
        const { registry } = require(deps.Registry);

        // We have to create a dummy service to prevent HomeMenu crashing
        const enterpriseSubscriptionService = {
            name: "enterprise_subscription",
            start() {return {};},
        };
        registry.category('services').remove('enterprise_subscription');
        registry.category('services').add('enterprise_subscription', enterpriseSubscriptionService);

        const { MailLimitPanel } = require(deps.MailLimitPanel);
        HomeMenu.components.MailLimitPanel = MailLimitPanel;

        const { DatabaseTooLargePanel } = require(deps.DatabaseTooLargePanel);
        HomeMenu.components.DatabaseTooLargePanel = DatabaseTooLargePanel;
    });

    const ViewButtonConfirmModalHookDeps = [
        '@web/core/l10n/translation',
        '@saas_trial/owl/confirm_modal/confirm_modal',
        '@web/core/utils/hooks',
        '@web/core/utils/patch',
        '@web/views/view_button/view_button',
    ];
    odoo.define('saas_trial.ViewButtonConfirmModalHook', ViewButtonConfirmModalHookDeps, function (require) {
        "use strict";

        const { patch } = require('@web/core/utils/patch');
        const { ViewButton } = require('@web/views/view_button/view_button');
        const { SaasConfirmationDialog } = require('@saas_trial/owl/confirm_modal/confirm_modal');
        const { _t } = require('@web/core/l10n/translation');
        const { useService } = require('@web/core/utils/hooks');


        // Props no longer used, but older DBs still have them, so we keep them to avoid
        // a client crash in debug.
        if (!s_version.check(19, 4)) {
            ViewButton.props.push('data-application?', 'data-id?', 'data-paid-feature?');
        }

        patch(ViewButton.prototype, {
            setup() {
                super.setup(...arguments);
                this.dialogService = useService('dialog');
                this.action = useService("action");
                this.orm = useService("orm");
            },

            // As we remove the "name" attribute from the button, it gets disabled by default
            // We therefore need to override the disabled() getter to still enable them.
            get disabled() {
                if ((this.props.record && this.props.record.resModel === "ir.module.module") ||
                    (this.props.list && this.props.resModel === "ir.module.module")) {
                    return undefined;
                } else {
                    const { name, type, special } = this.clickParams;
                    return (!name && !type && !special) || this.props.disabled;
                }
            },
            onClick(ev) {
                // Module Installation
                var self = this;
                if (this.props.record && this.props.record.resModel === "ir.module.module" &&
                    (!this.clickParams.name || this.clickParams.name == 'button_immediate_install') &&
                    this.props.className.split(' ').includes('button_immediate_install')) {
                    const installBtns = document.getElementsByClassName("button_immediate_install");
                    Array.from(installBtns).forEach(e => {
                        e.setAttribute("disabled", "disabled");
                    });
                    ev.target.textContent = _t('Checking...');

                    const install = () => {
                        ev.target.textContent = _t('Installing...');
                        self.orm.call(
                            "ir.module.module",
                            "button_immediate_install",
                            [[self.props.record.resId],]
                        ).then(function (nextAction) {
                            ev.target.textContent = _t('Installed');
                            self.action.doAction(nextAction);
                        });
                    };
                    this.dialogService.add(SaasConfirmationDialog, {
                        btnEl: ev.target,
                        appId: this.props.record.resId,
                        moduleNames: [this.props.record.data.name],
                        confirm: install,
                    });
                    return;
                }
                if (this.props.record && this.props.record.resModel === "base.import.module" &&
                    this.clickParams.name == 'import_module' && self.props.record.resId) {
                    const importBtn = ev.currentTarget;
                    importBtn.setAttribute("disabled", "disabled");
                    const install = () => {
                        self.orm.call("base.import.module",
                            "write",
                            [
                                [self.props.record.resId],
                                {
                                    'with_demo': self.props.record.data.with_demo ? true: false,
                                    'force': self.props.record.data.force ? true: false,
                                }
                            ]
                        ).then(function(){
                            self.orm.call(
                                "base.import.module",
                                "import_module", [[self.props.record.resId],]
                            ).then(function (nextAction) {
                                self.action.doAction(nextAction);
                            });
                        });
                    };
                    const cancel = () => {
                        importBtn.removeAttribute("disabled");
                    };
                    self.orm.call(
                        "base.import.module",
                        "get_dependencies_to_install_names",
                        [self.props.record.resId],
                    ).then(function (module_names){
                        if (module_names.length){
                            self.dialogService.add(SaasConfirmationDialog, {
                                btnEl: ev.target,
                                moduleNames: module_names,
                                confirm: install,
                                cancel: cancel,
                            });
                        }
                        else{
                            install();
                        }
                    });
                    return;
                    }
                if (this._super) {
                    return this._super(...arguments);
                }
                return super.onClick(...arguments);
            }
        });
    });

    // Hook on "Install Odoo Studio" promotion dialog
    const PromoteStudioDialogModule  = odoo.loader.factories.get("@web_enterprise/webclient/promote_studio/promote_studio_dialog")
                                       ? "@web_enterprise/webclient/promote_studio/promote_studio_dialog"  // >= saas~18.3
                                       : "@web_enterprise/webclient/promote_studio_dialog/promote_studio_dialog";  // <= saas~18.2
    const PromoteStudioDialogOwlHookDeps = [
        '@web/core/browser/browser',
        '@saas_trial/owl/confirm_modal/confirm_modal',
        PromoteStudioDialogModule,
        '@web/core/utils/hooks',
        '@web/core/utils/patch',
    ];
    odoo.define('saas_trial.PromoteStudioDialogOwlHook', PromoteStudioDialogOwlHookDeps, function (require) {
        "use strict";

        const { browser } = require("@web/core/browser/browser");
        const { SaasConfirmationDialog } = require('@saas_trial/owl/confirm_modal/confirm_modal');
        const { PromoteStudioDialog } = require(PromoteStudioDialogModule);
        const { patch } = require('@web/core/utils/patch');
        const { useService } = require('@web/core/utils/hooks');

        patch(PromoteStudioDialog.prototype, {
            setup() {
                super.setup(...arguments);
                this.dialogService = useService('dialog');
                this.orm = useService('orm');
                this.ui = useService('ui');
            },
            async onClickInstallStudio() {
                var studioDialog = this;

                // check and set disableClick to prevent the user from
                // triggering the confirmation modal multiple times and
                // to avoid closing the underlying "promote dialog" when
                // the user clicks on the confirmation dialog itself
                if (studioDialog.disableClick) {
                    return; // already waiting for the confirmation modal
                }
                studioDialog.disableClick = true;

                const modules = await this.orm.searchRead(
                    "ir.module.module",
                    [["name", "=", "web_studio"]],
                    ["id"]
                );
                this.dialogService.add(SaasConfirmationDialog, {
                    appId: modules[0].id,
                    moduleNames: ["web_studio"],
                    confirm: () => {
                        studioDialog.ui.block();
                        studioDialog.orm.call(
                            "ir.module.module",
                            "button_immediate_install",
                            [[modules[0].id],]
                        ).then(function (nextAction) {
                            studioDialog.ui.unblock();
                            browser.localStorage.setItem("openStudioOnReload", "main");
                            browser.location.reload();
                            studioDialog.disableClick = false;
                        });
                     },
                     cancel: () => {
                        studioDialog.disableClick = false;
                     },
                });
            },
        });

    });

    const saas_trial_requirements = [
        '@web/webclient/webclient',
        '@web/core/l10n/dates',
        '@web/core/registry',
        '@saas_trial/owl/db_expiration_tag/db_expiration_tag',
        '@web/session',
        '@web/core/browser/browser',
        '@saas_trial/owl/saas_compat',
        '@saas_trial/owl/confirm_modal/confirm_modal',
        '@saas_trial/owl/rolling_release/rolling_release',
        '@web/core/l10n/translation',
        '@saas_trial/owl/resend_activation_email_modal/resend_activation_email_modal',
        '@saas_trial/dates',
    ];
    odoo.define('saas_trial.saas_trial', saas_trial_requirements, function(require) {
        'use strict';
        var { WebClient } = require('@web/webclient/webclient');
        const { deserializeDateTime } = require("@web/core/l10n/dates");
        const { useService } = require("@saas_trial/owl/saas_compat");
        var { registry } = require('@web/core/registry');
        var { DbExpirationTag } = require('@saas_trial/owl/db_expiration_tag/db_expiration_tag');
        const { ResendActivationEmailModal } = require('@saas_trial/owl/resend_activation_email_modal/resend_activation_email_modal');
        const { computeTimeLeft } = require('@saas_trial/dates');
        var { session } = require("@web/session");
        var { browser } = require("@web/core/browser/browser");

        var { _t } = require("@web/core/l10n/translation");

        // use same method as userIsAdmin() saas_compat helper.
        if (!s_version.check(17, 1)) {
            session.isAdmin = session.is_admin || session.is_system;
        } else {
            const userModule = odoo.loader.modules.get("@web/core/user");
            const user = userModule.user;
            session.isAdmin = user.isAdmin || user.isSystem;
            session.uid = user.userId;
        }

        var community_setup = WebClient.prototype.setup;
        WebClient.prototype.setup = function() {
            community_setup.call(this);

            // Pending Activation button
            registry.category("systray").add(
                'saas_trial.db_expiration_tag_backend',
                { Component: DbExpirationTag },
                { sequence: 100 }
            );

            // Rolling Release button
            var { RollingReleaseSystray } = require("@saas_trial/owl/rolling_release/rolling_release");
            registry.category("systray").add(
                'saas_trial.rolling_release_systray',
                { Component: RollingReleaseSystray },
                { sequence: 99 }
            );

            let extraUserMenuItemAdded = false;
            // >= 20.0: odoo_account is not added anymore in standard, always load our own.
            // <= saas~19.4: On mobile, odoo_account is removed from registry to avoid to leave the apps
            // we we don't need to rename it, and we don't add a new link that go out the application
            if (s_version.check(20, 0) || 'odoo_account' in registry.category("user_menuitems").content) {
                // Change /my -> /my/databases
                const superOdooAccount = s_version.check(20, 0)
                                         ? () => { return {id: "account", type: "item", sequence: 60}; }
                                         : registry.category("user_menuitems").get('odoo_account'); // <= saas~19.4

                const myDatabases = function (env) {
                    // <= 20.0 passes `env`, and <= saas~19.4 calls the item during the
                    // rendering, outside of any scope: hooks cannot be used there
                    const getService = env ? (name) => env.services[name] : useService;
                    const trial_info = getService("saas_meta");
                    const dialog = getService("dialog");

                    const res = superOdooAccount(env);
                    res.description = _t('My databases');
                    res.callback = async function () {
                        if (trial_info.status === 'to_activate') {
                            const expirationDate = trial_info.expiry_oe ? deserializeDateTime(trial_info.expiry_oe)
                                : luxon.DateTime.fromISO(trial_info.expiry, {zone: 'utc'});
                            dialog.add(ResendActivationEmailModal, {
                                "activationEmail": trial_info.activation_email,
                                "userEmail": trial_info.user_email,
                                "timeLeft": computeTimeLeft(expirationDate),
                            });
                        } else {
                            st_exports.assign_location("/saas_trial/link_oauth_uid");
                        }
                    };
                    return res;
                };
                registry.category("user_menuitems").add('odoo_account', myDatabases, {force: true});
                extraUserMenuItemAdded = true;
            }

            if (session.isAdmin) {
                // add my subscription submenu
                const mySubscriptionItem = function (env) {
                    // <= 20.0 passes `env`, and <= saas~19.4 calls the item during the
                    // rendering, outside of any scope: hooks cannot be used there
                    const getService = env ? (name) => env.services[name] : useService;
                    const trial_info = getService("saas_meta");
                    const action = getService("action");
                    const dialog = getService("dialog");

                    const res = {
                        type: "item",
                        id: "mysubscription_user_menu",
                        description: _t("My Subscription"),
                        // odoo_account (<= saas~19.4) has a sequence of 60, so display it just after
                        sequence: 61,
                        callback: () => {
                            if (trial_info.status === 'to_activate') {
                                const expirationDate = trial_info.expiry_oe ? deserializeDateTime(trial_info.expiry_oe)
                                    : luxon.DateTime.fromISO(trial_info.expiry, {zone: 'utc'});
                                dialog.add(ResendActivationEmailModal, {
                                    "activationEmail": trial_info.activation_email,
                                    "userEmail": trial_info.user_email,
                                    "timeLeft": computeTimeLeft(expirationDate),
                                });
                            }
                            else{
                                action.doAction({
                                    type: 'ir.actions.client',
                                    name: _t('My Subscription'),
                                    tag: 'saas_trial.MyDatabase',
                                    path: 'my-subscription',
                                });
                            }
                        }
                    };
                    return res;
                };
                // Note: on >= 20.0, we will replace `mysubscription_user_menu`
                // usermenu when `mysubscription` module is installed.
                registry.category("user_menuitems").add('mysubscription_user_menu', mySubscriptionItem, {force: true});
                extraUserMenuItemAdded = true;
            }

            if (extraUserMenuItemAdded) {
                const separator = function (seq) {
                    return function () {
                        return {
                            type: "separator",
                            sequence: seq,
                        };
                    };
                };
                registry.category("user_menuitems").add("separator3", separator(62));
            }
        };

        const st_exports = {
            assign_location(href) {
                browser.location.href = href;
            }
        };

        return st_exports;
    });

    if (s_version.check(20, 0)) {
        const saas_trial_web_module_depends = [
            '@web/core/utils/patch',
            '@web_mobile/js/mobile_plugin',
            '@web_mobile/js/services/core',
            '@web/core/registry',
        ];
        odoo.define('saas_trial.web_mobile', saas_trial_web_module_depends, function (require) {
            const { patch } = require('@web/core/utils/patch');
            const { MobilePlugin } = require('@web_mobile/js/mobile_plugin');
            const mobile = require('@web_mobile/js/services/core');
            const { registry } = require('@web/core/registry');

            const userMenuRegistry = registry.category("user_menuitems");

            patch(MobilePlugin.prototype, {
                setup() {
                    super.setup();
                    if (mobile.methods.switchAccount) {
                        // remove `odoo_account` usermenu in mobile app
                        // (to keep same behavior as previous versions)
                        userMenuRegistry.remove('odoo_account');
                    }
                }
            });
        });
    }

// 'web_tour.tour' was removed in saas-16.3 when tours were converted to
// owl, re-add a compat module so that legacy `register()` calls keep
// working across all supported versions.
odoo.define('web_tour.tour', ["@web/core/registry"], function (require) {
    const { registry } = require("@web/core/registry");
    class TourManager {
        register() {
            const args = Array.prototype.slice.call(arguments);
            const last_arg = args[args.length - 1];
            const tour_name = args[0];
            if (registry.category("web_tour.tours").get(tour_name, undefined) !== undefined) {
                console.warn("Tour " + tour_name + " is already defined");
                return;
            }
            const options = args.length === 2 ? {} : args[1];
            const steps = last_arg instanceof Array ? last_arg : [last_arg];
            if (s_version.check(17, 4)) {
                // only standard TourStep keys are now accepted, so we need
                // remove incompatible/custom keys that were used for
                // multi-versions tours.
                const incompatibleTourStepOptions = ['isCheck', 'plan'];
                if (!s_version.check(18, 4)) {
                    incompatibleTourStepOptions.push('expectUnloadPage');
                }
                if (s_version.check(18, 0)) {
                    incompatibleTourStepOptions.push('allowDisabled');
                    const validTourOptions = [
                        "name",
                        "saveAs",
                        "steps",
                        "wait_for",
                    ];
                    if (!s_version.check(18, 1)) {
                        // checkDelay is only used in version <=18.0
                        validTourOptions.push("checkDelay");
                    }
                    if (!s_version.check(19, 3)) {
                        // url is only allowed in version <= 19.3
                        validTourOptions.push("url");
                    }
                    for (const key in options) {
                        if (!validTourOptions.includes(key)) {
                            delete options[key];
                        }
                    }
                }
                steps.map(step => {
                    for (const key of incompatibleTourStepOptions) {
                        if (key == 'isCheck' && step.isCheck === true) {
                            // remove legacy empty 'run' method for check
                            delete step.run;
                        }
                        delete step[key];
                    }
                });
            }
            if (!s_version.check(18, 0) && options.checkDelay === undefined) {
                // lower default checkDelay for versions before 18.0
                options.checkDelay = 250;
            }
            const tourOptionsWithSteps = Object.assign({}, options, {
                // steps have to be a function that return a list (see odoo/odoo@8bfa76a84)
                steps: () => steps,
            });
            registry.category("web_tour.tours").add(tour_name, tourOptionsWithSteps);
        }
    }
    return new TourManager();
});

if (s_version.check(17, 3) && !s_version.check(19, 0)) {
    // Commit https://github.com/odoo/odoo/commit/29bd1ddbd4fd introduce
    // a refactoring of tour action helpers, this re-add actions that were
    // removed to keep compat with existing cross-versions tours
    var tour_helpers_dep = '@web_tour/tour_service/tour_utils';
    var tour_helpers_class = 'RunningTourActionHelper';
    if (s_version.check(17, 4)) {
        tour_helpers_dep = '@web_tour/tour_service/tour_helpers';
        tour_helpers_class = 'TourHelpers';
    }
    odoo.define('saas_trial.web_tour_step_action_compat', [tour_helpers_dep], function (require) {
        const TourHelpers = require(tour_helpers_dep)[tour_helpers_class];

        TourHelpers.prototype.text = function(value, selector) {
            const element = this._get_action_element(selector);
            if (element.tagName === "SELECT") {
                // try matching selection option by value, then by label
                try {
                    return this.select(value, selector);
                } catch {
                    return this.selectByLabel(value, selector);
                }
            } else {
                // TODO: try autodetecting Odoo WYSIWYG editor and call "editor()" instead
                return this.edit(value, selector);
            }
        };
        TourHelpers.prototype.text_blur = function(value, selector) {
            const prom = this.text(value, selector);
            this.anchor.dispatchEvent(new Event('focusout'));
            this.anchor.dispatchEvent(new Event('blur'));
            return prom;
        };
        TourHelpers.prototype.remove_text = function (value, selector) {
            return this.clear(value, selector);
        };
    });
}

})();
