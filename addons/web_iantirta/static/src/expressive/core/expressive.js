import { user } from "@web/core/user";

/** True when the user's "Expressive Layout" preference is on. Patches must check this before changing behavior. */
export function isExpressive() {
    return document.body.classList.contains("o_md_expressive") && user.settings?.md_expressive_layout !== false;
}
