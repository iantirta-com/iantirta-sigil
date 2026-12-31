(function() {
if (odoo && odoo.__DEBUG__ === undefined) {
    // skip if >= 17.0
    return;
}

const resend_activation_email_modal_frontend_deps = [
    'web.ajax',
    'web.core',
    'web.session',
    'web.Widget',
];
odoo.define('saas_trial.resend_activation_email_modal_frontend',
            resend_activation_email_modal_frontend_deps,
            function (require) {
    'use strict';
    var core = require('web.core');
    var _t = core._t;
    var ajax = require('web.ajax');
    var session = require('web.session');
    var Widget = require('web.Widget');

    var ResendActivationEmailModal = Widget.extend({
        template: 'SaasTrial.ResendEmailModal',
        events: {
            'submit form': '_send_email',
        },
        init: function(parent, usedEmail, email, expire_time) {
            this._super(parent);
            this.usedEmail = usedEmail;
            this.email = email;
            this.isAdmin = session.is_admin || session.is_system;
            this.expire_time = expire_time;
            this.time_left = moment().utc().from(expire_time, true);
            this._refresh_time_left();
        },
        start: function() {
            this.$el.find('.modal').modal('show');
        },
        _send_email: function(e) {
            e.preventDefault();
            e.stopPropagation();
            var self = this;
            var email = $(e.target).find('input[name="email"]').val();
            var send_btn = $(e.target).find('input[type="submit"]');
            send_btn.val(_t('Sending...'));
            send_btn.prop('disabled', true);
            var params = {
                'activation_email': email,
            };
            ajax.jsonRpc('/saas_worker/send_activation_email', 'call', params).then(function(result) {
                if(result.success) {
                    self.$el.find('.modal-body').text(result.success);
                }
                else {
                    self.$el.find('.modal-body').text(result.error);
                }
            });
        },
        _refresh_time_left: function() {
            var self = this;
            setTimeout(function() {
                if (self.isDestroyed()) {
                    return;
                }
                self.time_left = moment().utc().from(self.expire_time, true);
                self._refresh_time_left();
                self.$el.find('.oe_time_left').text(self.time_left);
            }, 60000);
        },
    });
    return ResendActivationEmailModal;
});
var deps = [
    'saas_trial.resend_activation_email_modal_frontend',
    'saas_trial.trial_info_frontend',
    'web.core',
    'web.session',
    'web.Widget',
];
// >= saas-11: web_enterprise.Menu was introduced in saas-11
// if backend
if (Object.prototype.hasOwnProperty.call(odoo.__DEBUG__.services, 'web_enterprise.Menu')) {
    deps.push('web.SystrayMenu');
}
odoo.define('saas_trial.db_expiration_tag_frontend', deps, function (require) {
    'use strict';
    var core = require('web.core');
    var Widget = require('web.Widget');
    var ResendActivationEmailModal = require('saas_trial.resend_activation_email_modal_frontend');
    var session = require('web.session');
    const get_trial_info = require('saas_trial.trial_info_frontend');
    var ExpirationTag = Widget.extend({
        xmlDependencies: ['/saas_trial/static/xml/trial.xml'],
        template: 'saas_trial.db_expiration_tag',
        events: {
            'click a': '_open_modal',
        },
        init: function(parent) {
            this._super(parent);
            core.bus.on('db_activation_requested', this, this._on_db_activation_requested);
        },
        willStart: async function() {
            await this._super.apply(this, arguments);

            const trial_info = await get_trial_info();
            this.usedEmail = trial_info.activation_email;
            this.email = trial_info.user_email;
            this.expire_time = moment.utc(trial_info.expiry_oe || trial_info.expiry);
            this.visible = trial_info.status === 'to_activate' && session.is_admin;
        },
        _open_modal: function(e) {
            if (e) {
                e.preventDefault();
            }
            var modal = new ResendActivationEmailModal(this, this.usedEmail, this.email, this.expire_time);
            modal.appendTo($('body'));
        },
        _on_db_activation_requested: function() {
            this._open_modal(undefined);
        },
    });
    if (Object.prototype.hasOwnProperty.call(odoo.__DEBUG__.services, 'web_enterprise.Menu')) {
        var SystrayMenu = require('web.SystrayMenu');
        SystrayMenu.Items.push(ExpirationTag);
    }
    return ExpirationTag;
});
const trial_info_frontend_deps = [
    'web.session',
];
odoo.define('saas_trial.trial_info_frontend', trial_info_frontend_deps, function (require) {
    'use strict';
    var session = require('web.session');
    let trial_info_promise = null;
    async function get_trial_info() {
        if (trial_info_promise === null) {
            trial_info_promise = session.rpc('/saas_worker/trial_info', {});
        }
        return await trial_info_promise;
    }
    return get_trial_info;
});
});
