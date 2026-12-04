
import { patch } from "@web/core/utils/patch";
import { router, parseSearchQuery, parseHash } from "@web/core/browser/router";
import { isNumeric } from "@web/core/utils/strings";
import { isDisplayStandalone } from "@web/core/browser/feature_detection";
import { omit } from "@web/core/utils/objects";
import { location, browser } from "@web/core/browser/browser";


patch(router, {
    stateToUrl(state) {
        console.log("STATE TO URL PATCHED", state);
        return super.stateToUrl(state).replace("odoo", "sigil");
    },

    urlToState(urlObj) {
        console.log("URL TO STATE PATCHED", urlObj);
        const { pathname, hash, search } = urlObj;
        const state = parseSearchQuery(search);

        // ** url-retrocompatibility **
        // If the url contains a hash, it can be for two motives:
        // 1. It is an anchor link, in that case, we ignore it, as it will not have a keys/values format
        //    the sanitizeHash function will remove it from the hash object.
        // 2. It has one or more keys/values, in that case, we merge it with the search.
        if (pathname === "/web") {
            const sanitizedHash = sanitizeHash(parseHash(hash));
            // Old urls used "id", it is now resId for clarity. Remap to the new name.
            if (sanitizedHash.id) {
                sanitizedHash.resId = sanitizedHash.id;
                delete sanitizedHash.id;
                delete sanitizedHash.view_type;
            } else if (sanitizedHash.view_type === "form") {
                sanitizedHash.resId = "new";
                delete sanitizedHash.view_type;
            }
            Object.assign(state, sanitizedHash);
            const url = location.origin + router.stateToUrl(state);
            urlObj.href = url;
        }

        const [prefix, ...splitPath] = urlObj.pathname.split("/").filter(Boolean);

        if (["sigil", "odoo", "scoped_app"].includes(prefix)) {
            const actionParts = [...splitPath.entries()].filter(
                ([_, part]) => !isNumeric(part) && part !== "new"
            );
            const actions = [];
            for (const [i, part] of actionParts) {
                const action = {};
                const [left, right] = [splitPath[i - 1], splitPath[i + 1]];
                if (isNumeric(left)) {
                    action.active_id = parseInt(left);
                }

                if (right === "new") {
                    action.resId = "new";
                } else if (isNumeric(right)) {
                    action.resId = parseInt(right);
                }

                if (part.startsWith("action-")) {
                    // numeric id or xml_id
                    const actionId = part.slice(7);
                    action.action = isNumeric(actionId) ? parseInt(actionId) : actionId;
                } else if (part.startsWith("m-")) {
                    action.model = part.slice(2);
                } else if (part.includes(".")) {
                    action.model = part;
                } else {
                    // action tag or path
                    action.action = part;
                }

                if (action.resId && action.action) {
                    actions.push(omit(action, "resId"));
                }
                // Don't create actions for models without resId unless they're the last one.
                // If the last one is a model but doesn't have a view_type, the action service will not mount it anyway.
                if (action.action || action.resId || i === splitPath.length - 1) {
                    actions.push(action);
                }
            }
            const activeAction = actions.at(-1);
            if (activeAction) {
                Object.assign(state, activeAction);
                state.actionStack = actions;
            }
            if (prefix === "scoped_app" && !isDisplayStandalone()) {
                // make sure /scoped_app are redirected to /odoo when using the browser instead of the PWA
                const url = location.origin + router.stateToUrl(state);
                urlObj.href = url;
            }
        }
        return state;
    },
});

if (router.shareUrl) {
    patch(router, {
        async shareUrl() {
            // avoid exposing /scoped_app urls to the user and replace them with /odoo when possible
            const url = location.href.replace("/scoped_app", "/sigil");
            await browser.navigator
                .share({
                    url,
                    title: document.title,
                })
                .catch((e) => {
                    if (!(e instanceof DOMException && e.name === "AbortError")) {
                        throw e;
                    }
                });
        }
    });
}

// Since the patch for `stateToUrl` and `urlToState` is executed
// after the router state was already initialized, it has to be replaced.
router.replaceState(router.urlToState(new URL(location)));
