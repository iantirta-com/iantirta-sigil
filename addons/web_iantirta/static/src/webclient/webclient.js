import { WebClient } from "@web/webclient/webclient";
import { patch } from "@web/core/utils/patch";
import { rpcBus } from "@web/core/network/rpc";
import { registry } from "@web/core/registry";
import { HomeMenu } from "./home_menu/home_menu";


patch(WebClient.prototype, {
    setup() {
        super.setup(...arguments);
        // The "menu" tag (URL /odoo/action-menu, used by the settings' home preview) before the
        // router resolves it. Services have started by now: on EE the home_menu service owns it.
        const actions = registry.category("actions");
        console.debug("Ok", actions)
        if (!actions.contains("menu")) {
            actions.add("menu", HomeMenu);
        }
    },

    registerServiceWorker() {
        if (navigator.serviceWorker) {
            navigator.serviceWorker
                .register("/web/service-worker.js", { scope: "/sigil" })
                .then((registration) => {
                    if (registration.active && registration.active.state === "activated") {
                        this.serviceWorkerActivationResolvers.resolve();
                    } else {
                        const sw =
                            registration.installing || registration.waiting || registration.active;
                        sw.addEventListener("statechange", (e) => {
                            if (e.target.state === "activated") {
                                this.serviceWorkerActivationResolvers.resolve();
                            }
                        });
                    }
                    navigator.serviceWorker.ready.then(() => {
                        if (!navigator.serviceWorker.controller) {
                            // https://stackoverflow.com/questions/51597231/register-service-worker-after-hard-refresh
                            rpcBus.trigger("CLEAR-CACHES");
                        }
                    });
                })
                .catch((error) => {
                    console.error("Service worker registration failed, error:", error);
                });
        }
    }
});
