import { user } from "@web/core/user";

/** True when the user's "Expressive Layout" preference is on. Patches must check this before changing behavior. */
export function isExpressive() {
    return document.body.classList.contains("o_m3_expressive") && user.settings?.m3_expressive_layout !== false;
}
