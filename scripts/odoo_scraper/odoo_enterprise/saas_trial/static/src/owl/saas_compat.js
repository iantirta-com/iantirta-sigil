/** @odoo-module */
import { session } from "@web/session";
import * as _coreHooks from "@web/core/utils/hooks";
import * as _owl from "@odoo/owl";


const MIN_SUPPORTED_VERSION = 17;

function Version(major, minor) {
    this.major = major;
    this.minor = minor;
}
Version.prototype.check = function check(major, minor) {
    if (major < MIN_SUPPORTED_VERSION || (major == MIN_SUPPORTED_VERSION && minor == 0)) {
        console.warn(`Checking version against ${major}.${minor} which is not supported any more.`);
    }
    return (this.major > major) ||
        (this.major === major && this.minor >= (minor || 0));
};

export function saas_version_check(major, minor) {
    const version_info = session.server_version_info;
    let version_major;
    if (typeof version_info[0] === "string" && version_info[0].includes("saas")) {
        version_major = parseInt(version_info[0].replace(/[^\d.]/g, ""));
    } else {
        version_major = version_info[0];
    }
    const version = new Version(version_major, version_info[1]);
    return version.check(major, minor);
}

// odoo/odoo@137c43d02a27 (saas~17.1) removed the `rpc` service and expose the
// `jsonrpc` method as `rpc`; add compat for 17.0
const rpc = (() => {
    if (odoo.loader.factories.get("@web/core/network/rpc_service") !== undefined) {  // <= 17.0
        return async function rpc(route, params = {}, settings = {}) {
            const rpcFunc = odoo.loader.modules.get("@web/core/network/rpc_service").jsonrpc;
            return await rpcFunc(route, params, { bus: odoo.__WOWL_DEBUG__?.root.env.bus, ...settings});
        };
    }
    // >=saas~17.1
    return odoo.loader.modules.get("@web/core/network/rpc").rpc;
})();
export { rpc };

const useService = (() => {
    if (odoo.loader.factories.get("@web/core/services")) {
        // >= saas~19.4: some services has been converted to OWL plugin, add
        // compat to use those plugins first (when available) or fallback to
        // the corresponding legacy service.
        const servicesToPluginId = {
            // we need to manually map legacy service name to plugin id for
            // plugins that set an `id` different than the legacy service name
            // or no `id` at all.
            "notification": "NotificationPlugin",
            "dialog": "DialogPlugin",
            "ui": "UIPlugin",
            "action": "ActionPlugin",
        };
        return function useService(serviceName) {
            const pluginId = servicesToPluginId[serviceName] || serviceName;
            const scope = _owl.useScope();
            const plugin = scope.pluginManager.getPluginById(pluginId);
            if (plugin) {
                return _owl.usePlugin(plugin.constructor);
            }
            // no plugin, fallback to the legacy service (for now)
            return _coreHooks.useService(serviceName);
        };
    }
    // <= saas~19.3
    return _coreHooks.useService;
})();

export { useService };

const userIsAdmin = (() => {
    // >= saas-17.1
    if (saas_version_check(17, 1)) {
        return function userIsAdmin() {
            const userModule = odoo.loader.modules.get("@web/core/user");
            const user = userModule.user;
            return user.isAdmin || user.isSystem;
        };
    }
    // < saas-17.1
    return function userIsAdmin() {
        return session.is_admin || session.is_system;
    };
})();

export { userIsAdmin };


// Some fields on helpdesk.team records trigger module installs
export async function getKnownModuleFields() {
    const moduleFields = await rpc('/web/dataset/call_kw', {
        model: 'ir.module.module',
        method: 'get_all_field_modules',
        args: [],
        kwargs: {},
    });
    return moduleFields;
}

export function userIsInternalUser(data) {
    if (saas_version_check(20, 0) && data.role) {
        // only internal user have a role
        return true;
    }
    if (saas_version_check(18, 2)) {
    // Since saas-18.2, the `sel_groups_` fields no longer exist on res.users,
    // but we can rely on the `share` field instead since it's only set to true
    // when the user is not an internal user.
        return !data.share;

    } else {
    // "Internal User" is the first group created during database bootstrap
    // and it's assigned id 1 (see odoo/addons/base/data/base_data.sql),
    // guess if user is an employee by checking if it's assigned to selection
    // group.
        for (const field in data) {
            if (field.startsWith("sel_groups_") && data[field] === 1) {
                return true;
            }
        }
        return false;
    }
}

export function getUserContext() {
    if (saas_version_check(17, 1)) {
        const user = odoo.loader.modules.get("@web/core/user").user;
        return user.context;
    } else { // <= 17.0
        return Object.assign({}, session.user_context);
    }
}

export function resConfigSettingsModuleNames(data) {
    // return list of modules that are checked to be installed
    const moduleNames = [];
    for (const field in data) {
        if (field.startsWith("module_") && data[field] === true) {
            moduleNames.push(field.slice(7));
        }
    }

    // Will trigger install of the `sign` module... Blame BIB
    if ('sign_invoice' in data && data.sign_invoice === true) {
        moduleNames.push('sign');
    }

    // Will trigger install of the `hr` module ... Blame PIM
    if ('pos_module_pos_hr' in data && data.pos_module_pos_hr === true) {
        moduleNames.push('hr');
    }
    return moduleNames;
}

export async function getKnownMagicFieldModuleNames(data) {
    // return list of helpdesk.team fields that may trigger install of new module(s)
    const moduleNames = [];
    const magicModuleFields = await getKnownModuleFields();
    for (const field in magicModuleFields) {
        if ( Object.hasOwn(data, field) && data[field] === true ) {
            moduleNames.push(magicModuleFields[field]);
        }
    }
    return moduleNames;
}
