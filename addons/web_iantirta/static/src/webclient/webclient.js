import { WebClient } from "@web/webclient/webclient";
import { patch } from "@web/core/utils/patch";
import { rpcBus } from "@web/core/network/rpc";
import { registry } from "@web/core/registry";
import { HomeMenu, openHome } from "./expressive/home_menu/home_menu";
import { isExpressive } from "./expressive/expressive";
import { ExpressiveBottomNav } from "./expressive/bottom_nav/bottom_nav";


patch(WebClient.prototype, {
    setup() {
        super.setup(...arguments);
        // The "menu" tag (URL /odoo/action-menu, used by the settings' home preview) before the
        // router resolves it. Services have started by now: on EE the home_menu service owns it.
        const actions = registry.category("actions");
        if (!actions.contains("menu")) {
            actions.add("menu", HomeMenu);
        }
    },

    _loadDefaultApp() {
        // Only reached when the user has no home action (action_plugin tries it first).
        if (isExpressive()) {
            return openHome(this.env);
        }
        return super._loadDefaultApp(...arguments);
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
    },

    get m3BottomNav() {
        return isExpressive() ? ExpressiveBottomNav : undefined;
    },
});


// <meta name="theme-color"> follows the surface (the scheme switch reloads the page).
requestAnimationFrame(() => {
    const surface = getComputedStyle(document.body).getPropertyValue("--m3-sys-color-surface").trim();
    if (!surface) {
        return;
    }
    let meta = document.querySelector("meta[name=theme-color]");
    if (!meta) {
        meta = Object.assign(document.createElement("meta"), { name: "theme-color" });
        document.head.append(meta);
    }
    meta.content = surface;
});
