
import * as menuHelpers from "@web/webclient/menus/menu_helpers";
import { patch } from "@web/core/utils/patch";


patch(menuHelpers, {

    computeAppsAndMenuItems(menuTree) {
        console.log("COMPUTEE");
        const apps = [];
        const menuItems = [];
        traverseMenuTree(menuTree, (menuItem, parents) => {
            if (!menuItem.id || !menuItem.actionID) {
                return;
            }
            const isApp = menuItem.id === menuItem.appID;
            let href = `/sigil/${menuItem.actionPath || "action-" + menuItem.actionID}`;
            if (odoo.debug) {
                href += "?debug=" + odoo.debug;
            }
            console.log("HREFF", href);
            const item = {
                parents: parents
                    .slice(1)
                    .map((p) => p.name)
                    .join(" / "),
                label: menuItem.name,
                id: menuItem.id,
                xmlid: menuItem.xmlid,
                actionID: menuItem.actionID,
                href,
                appID: menuItem.appID,
            };
            if (isApp) {
                if (menuItem.webIconData) {
                    item.webIconData = menuItem.webIconData;
                } else {
                    const [icon, color, backgroundColor] = (menuItem.webIcon || "").split(",");
                    if (backgroundColor !== undefined) {
                        // Could split in three parts?
                        item.webIcon = { icon, color, backgroundColor };
                    } else {
                        item.webIconData = "/web/static/img/default_icon_app.png";
                    }
                }
            } else {
                item.menuID = parents[1].id;
            }
            if (isApp) {
                apps.push(item);
            } else {
                menuItems.push(item);
            }
        });
        return { apps, menuItems };
    }
});
