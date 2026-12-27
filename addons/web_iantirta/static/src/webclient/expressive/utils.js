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
