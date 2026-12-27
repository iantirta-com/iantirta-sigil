import { patch } from "@web/core/utils/patch";
import { ControlPanel } from "@web/search/control_panel/control_panel";
import { isExpressive } from "../expressive";
import { registerTemplateExtension } from "@web/core/templates";

// Phones (m3AppBar): no second toolbar row. Main buttons/status and the navigation (search,
// view switcher, kebab, pager) move into the top app bar, next to the title Odoo already
// portals into .o_navbar_breadcrumbs (CE and EE navbars). The original markup stays first
// so other modules' xpaths keep hitting the desktop branch.
const CP_APPBAR = `<t>
    <xpath expr="//div[hasclass('o_control_panel')]" position="attributes">
        <attribute name="t-att-class">{ o_m3_appbar_cp: this.m3AppBar }</attribute>
    </xpath>
    <xpath expr="//div[hasclass('o_cp_pager')]" position="attributes">
        <attribute name="t-att-class">{ 'd-none': this.m3AppBar and this.pagerProps.total &lt;= this.pagerProps.limit }</attribute>
    </xpath>
    <xpath expr="//div[hasclass('o_control_panel_navigation')]" position="attributes">
        <attribute name="t-att-data-m3-view">this.m3AppBar and this.env.config.viewType</attribute>
    </xpath>
    <xpath expr="//div[hasclass('o_control_panel_breadcrumbs')]" position="replace">
        <t t-if="!this.m3AppBar">$0</t>
        <t t-else="" t-custom-portal="'.o_navbar_breadcrumbs'">$0</t>
    </xpath>
    <xpath expr="//div[hasclass('o_control_panel_navigation')]" position="replace">
        <t t-if="!this.m3AppBar">$0</t>
        <t t-else="" t-custom-portal="'.o_navbar_breadcrumbs'">$0</t>
    </xpath>
</t>`;
// Registered from JS rather than mobile.xml: module code runs before the bundle's XML
// blocks, so primary children of web.ControlPanel (project tasks, to-do, bank
// reconciliation...) inherit it too; an XML extension of ours lands after them.
registerTemplateExtension("web.ControlPanel", "/web_iantirta/static/src/webclient/expressive/control_panel/control_panel.js", CP_APPBAR);

patch(ControlPanel.prototype, {
    get m3AppBar() {
        return isExpressive() && this.uiService.isSmall && !this.env.inDialog && !this.env.config.noBreadcrumbs;
    },
});
