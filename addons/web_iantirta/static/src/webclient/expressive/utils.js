import { registerTemplateExtension } from "@web/core/templates";

/**
 * Extends a template of an optional module (sale_management, project) only when that module's
 * code is in the bundle: a static XML extension of a missing parent logs "Missing (extension)
 * parent templates" on every page. The parent's JS module may start after ours, so wait for it.
 */
export function extendOptionalTemplate(jsModule, template, url, xml) {
    const { modules, bus } = odoo.loader;
    if (modules.has(jsModule)) {
        return registerTemplateExtension(template, url, xml);
    }
    const onStarted = (ev) => {
        if (ev.detail.moduleName === jsModule) {
            bus.removeEventListener("module-started", onStarted);
            registerTemplateExtension(template, url, xml);
        }
    };
    bus.addEventListener("module-started", onStarted);
}

/** Width covered by a side chatter at the end of the view, as a CSS length ("" when none). */
export function chatterInset(view) {
    const chatter = view?.querySelector(".o-mail-Form-chatter.o-aside");
    return chatter ? `${Math.max(0, window.innerWidth - chatter.getBoundingClientRect().left)}px` : "";
}

export function setInsetEnd(el, inset) {
    if (el.style.getPropertyValue("--m3-actions-inset-end") !== inset) {
        el.style.setProperty("--m3-actions-inset-end", inset);
    }
}
