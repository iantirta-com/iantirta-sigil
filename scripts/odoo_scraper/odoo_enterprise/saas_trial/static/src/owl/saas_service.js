/** @odoo-module **/
import { registry } from "@web/core/registry";
import { browser } from "@web/core/browser/browser";
import { EventBus, useEffect, usePlugin } from "@odoo/owl";
import { session } from "@web/session";
import { saas_version_check, rpc } from "@saas_trial/owl/saas_compat";


function defineUrlService(url) {
    const service = {
        async start(env) {
            // Since 18.0 RPC uses its own bus to listen to RPC events
            const rpcBus = (saas_version_check(18, 0)) ? odoo.loader.modules.get("@web/core/network/rpc").rpcBus : env.bus;

            // need to pass rpc "bus" explicitly for 17.0, as it may not be
            // determined automatically from odoo.__WOWL_DEBUG__.root.env.
            // (for ex. it's not set yet during services startup)
            const rpcSettings = saas_version_check(17, 1) ? {} : {bus: rpcBus};

            // dont't prevent offline loading
            try {
                return await rpc(url, {}, rpcSettings);
            } catch (error) {
                console.error(`Failed to fetch ${url}`, error);
                return {};
            }
        },
    };
    return service;
}

// 20.0+ only
function defineSessionService(key, url) {
    // Store the session data in a service so that it can be used offline.
    // The service is refreshed when the user is online and the RPC returns a new value.

    const service = {
        start() {

            const {OfflinePlugin} = odoo.loader.modules.get("@web/core/offline/offline_plugin");
            const offlinePlugin = usePlugin(OfflinePlugin);

            const session_data = {
                ...(session[key] || {}),
                bus: new EventBus(),
                get isOffline() {
                    return offlinePlugin.isOffline();
                },
            };

            let seenOffline = false;
            let reloading = false;

            const reload = async () => {
                reloading = true;
                seenOffline = false;
                try {
                    Object.assign(session_data, await rpc(url, {}));
                    session_data.bus.trigger("SAAS_SESSION:REFRESHED");
                } catch (error) {
                    console.warn(`Could not refresh ${key}`, error);
                } finally {
                    reloading = false;
                }
            };

            useEffect(() => {
                if (offlinePlugin.isOffline()) {
                    seenOffline = true;
                } else if (seenOffline && !reloading) {
                    reload();
                }
            });

            return session_data;
        },
    };
    return service;
}

function cacheSaasUserSeats() {

    const url = '/saas_trial/user_seats';
    const storage_key = 'saas_user_seats';
    const expiration = 300; // 5 minutes
    let rpcPromise = null;

    return {
        async fetch() {
            if (rpcPromise) {
                return rpcPromise;
            }
            const localStoredItem = browser.localStorage.getItem(storage_key);
            let parsedItem;
            if (localStoredItem) {
                parsedItem = JSON.parse(localStoredItem);
            }

            if (parsedItem && parsedItem.expiration > Date.now()) {
                return parsedItem;
            } else {
                rpcPromise = rpc(url, {});
                const result = await rpcPromise;
                result.expiration = Date.now() + expiration * 1000;
                browser.localStorage.setItem(storage_key, JSON.stringify(result));
                rpcPromise = null;
                return result;
            }
        },
        async reload() {
            const result = await rpc(url, {});
            result.expiration = Date.now() + expiration * 1000;
            browser.localStorage.setItem(storage_key, JSON.stringify(result));
        },
    };
}


function defineSaasUserService() {

    const service = {
        async start(env) {

            const bus = new EventBus();
            const cache = cacheSaasUserSeats(rpc);

            const reload = async () => {
                await cache.reload();
                bus.trigger("SAAS_USER_SEATS:RELOADED");
            };

            // Since 18.0 RPC uses its own bus to listen to RPC events
            const rpcBus = (saas_version_check(18, 0)) ? odoo.loader.modules.get("@web/core/network/rpc").rpcBus : env.bus;
            rpcBus.addEventListener("RPC:RESPONSE", async (ev) => {
                if (Object.hasOwn(ev.detail, 'data') && !ev.detail.data.error) {  // successfull response
                    const { model, method } = ev.detail.data.params;
                    if ((model === 'res.config.settings' && method === 'web_create_users') ||
                        (model === 'hr.employee' && ['unlink', 'action_archive', 'action_unarchive'].includes(method)) ||
                        (model === 'res.users' && ['unlink', 'action_archive', 'action_unarchive'].includes(method))) {
                        reload();
                    }
                }
            });

            return {
                bus,
                fetch: cache.fetch,
                reload: reload,
            };
        },
    };
    return service;
}

const getRRInfo = (() => {
    let _cachedRRInfo = null;
    return async function getRRInfo({ abortSignal } = {}) {
        if (_cachedRRInfo === null) {
            _cachedRRInfo = await rpc("/saas_trial/rr/info", {signal: abortSignal});
            return _cachedRRInfo;
        }
        return _cachedRRInfo;
    };
})();
export { getRRInfo };

const saas_meta_url = "/saas_worker/trial_info";
const saas_meta_service = saas_version_check(20, 0) ? defineSessionService("trial_info", saas_meta_url) : defineUrlService(saas_meta_url);

registry.category("services").add("saas_meta", saas_meta_service);
registry.category("services").add("saas_user_seats", defineSaasUserService());
