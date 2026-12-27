import { extendOptionalTemplate } from "./utils";

// Split buttons: "New ▾" (quotation / project / task templates) gets a leading "New" that
// creates directly, like the menu's first item; the original toggle becomes the trailing
// chevron. These components can't see isExpressive(), hence the body class.
extendOptionalTemplate("@sale_management/views/components/template_dropdown", "sale_management.SaleTemplateDropdown", "/web_iantirta/static/src/webclient/expressive/optional_templates.js", `<t>
    <xpath expr="//Dropdown" position="before">
        <button t-if="this.state.quotationTemplates.length and window.document.body.classList.contains('o_md_expressive') and window.innerWidth >= 992"
                type="button" t-att-class="this.props.newButtonClasses + ' o_md_split_lead'"
                t-att-disabled="this.props.isDisabled" t-att-data-hotkey="this.props.hotkey" t-on-click.stop="() => this.createQuotation()">
            New
        </button>
    </xpath>
    <!-- The lead goes between the t-if button and the t-else Dropdown, so un-chain them. -->
    <xpath expr="//Dropdown" position="attributes">
        <attribute name="t-else"/>
        <attribute name="t-if">this.state.quotationTemplates.length</attribute>
    </xpath>
    <xpath expr="//Dropdown/button" position="attributes">
        <attribute name="t-attf-class" add="{{ window.document.body.classList.contains('o_md_expressive') and window.innerWidth >= 992 ? 'o_md_split_trail' : '' }}" separator=" "/>
        <attribute name="t-att-data-hotkey">window.document.body.classList.contains('o_md_expressive') and window.innerWidth >= 992 ? null : this.props.hotkey</attribute>
    </xpath>
</t>`);

extendOptionalTemplate("@project/views/components/project_template_dropdown", "project.ProjectTemplateDropdown", "/web_iantirta/static/src/webclient/expressive/optional_templates.js", `<t>
    <xpath expr="//Dropdown" position="before">
        <button t-if="this.state.projectTemplates.length and window.document.body.classList.contains('o_md_expressive') and window.innerWidth >= 992"
                type="button" t-att-class="this.props.newButtonClasses + ' o_md_split_lead'"
                t-att-disabled="this.props.isDisabled" t-att-data-hotkey="this.props.hotkey" t-on-click.stop="this.props.onCreate">
            New
        </button>
    </xpath>
    <!-- The lead goes between the t-if button and the t-else Dropdown, so un-chain them. -->
    <xpath expr="//Dropdown" position="attributes">
        <attribute name="t-else"/>
        <attribute name="t-if">this.state.projectTemplates.length</attribute>
    </xpath>
    <xpath expr="//Dropdown/button" position="attributes">
        <attribute name="t-attf-class" add="{{ window.document.body.classList.contains('o_md_expressive') and window.innerWidth >= 992 ? 'o_md_split_trail' : '' }}" separator=" "/>
        <attribute name="t-att-data-hotkey">window.document.body.classList.contains('o_md_expressive') and window.innerWidth >= 992 ? null : this.props.hotkey</attribute>
    </xpath>
</t>`);

extendOptionalTemplate("@project/views/components/project_task_template_dropdown", "project.TemplateDropdown", "/web_iantirta/static/src/webclient/expressive/optional_templates.js", `<t>
    <xpath expr="//Dropdown" position="before">
        <button t-if="this.state.taskTemplates.length and !this.offlinePlugin.isOffline() and window.document.body.classList.contains('o_md_expressive') and window.innerWidth >= 992"
                type="button" t-att-class="this.props.newButtonClasses + ' o_md_split_lead'"
                t-att-data-hotkey="this.props.hotkey" t-on-click.stop="this.props.onCreate">
            New
        </button>
    </xpath>
    <xpath expr="//Dropdown" position="attributes">
        <attribute name="t-else"/>
        <attribute name="t-if">this.state.taskTemplates.length and !this.offlinePlugin.isOffline()</attribute>
    </xpath>
    <xpath expr="//Dropdown/button" position="attributes">
        <attribute name="t-attf-class" add="{{ window.document.body.classList.contains('o_md_expressive') and window.innerWidth >= 992 ? 'o_md_split_trail' : '' }}" separator=" "/>
        <attribute name="t-att-data-hotkey">window.document.body.classList.contains('o_md_expressive') and window.innerWidth >= 992 ? null : this.props.hotkey</attribute>
    </xpath>
</t>`);


// /= Mobile View
// Phone "New ▾": the desktop split (actions.js, lg) also on phones, so the FAB creates on tap.
// Odoo's phone control panel moves the trailing toggle into the "More" (add_circle) sheet, where
// it reads "<Model> Templates ▸". Tablet widths keep Odoo's button. Importing actions.js keeps
// its extensions (whose lead button these xpaths target) registered first.
extendOptionalTemplate("@sale_management/views/components/template_dropdown", "sale_management.SaleTemplateDropdown", "/web_iantirta/static/src/webclient/expressive/optional_templates.js", `<t>
    <xpath expr="//button[contains(@t-att-class, 'o_md_split_lead')]" position="attributes">
        <attribute name="t-if">this.state.quotationTemplates.length and window.document.body.classList.contains('o_md_expressive') and (window.innerWidth >= 992 or window.innerWidth &lt; 768)</attribute>
    </xpath>
    <xpath expr="//Dropdown/button" position="attributes">
        <attribute name="t-attf-class" add="{{ window.document.body.classList.contains('o_md_expressive') and window.innerWidth &lt; 768 ? 'o_md_split_trail' : '' }}" separator=" "/>
        <attribute name="t-att-data-hotkey">window.document.body.classList.contains('o_md_expressive') and (window.innerWidth >= 992 or window.innerWidth &lt; 768) ? null : this.props.hotkey</attribute>
    </xpath>
    <xpath expr="//Dropdown/button" position="inside">
        <span t-if="window.document.body.classList.contains('o_md_expressive') and window.innerWidth &lt; 768" class="o_md_split_trail_label">Quotation Templates</span>
    </xpath>
</t>`);

extendOptionalTemplate("@project/views/components/project_template_dropdown", "project.ProjectTemplateDropdown", "/web_iantirta/static/src/webclient/expressive/optional_templates.js", `<t>
    <xpath expr="//button[contains(@t-att-class, 'o_md_split_lead')]" position="attributes">
        <attribute name="t-if">this.state.projectTemplates.length and window.document.body.classList.contains('o_md_expressive') and (window.innerWidth >= 992 or window.innerWidth &lt; 768)</attribute>
    </xpath>
    <xpath expr="//Dropdown/button" position="attributes">
        <attribute name="t-attf-class" add="{{ window.document.body.classList.contains('o_md_expressive') and window.innerWidth &lt; 768 ? 'o_md_split_trail' : '' }}" separator=" "/>
        <attribute name="t-att-data-hotkey">window.document.body.classList.contains('o_md_expressive') and (window.innerWidth >= 992 or window.innerWidth &lt; 768) ? null : this.props.hotkey</attribute>
    </xpath>
    <xpath expr="//Dropdown/button" position="inside">
        <span t-if="window.document.body.classList.contains('o_md_expressive') and window.innerWidth &lt; 768" class="o_md_split_trail_label">Project Templates</span>
    </xpath>
</t>`);

extendOptionalTemplate("@project/views/components/project_task_template_dropdown", "project.TemplateDropdown", "/web_iantirta/static/src/webclient/expressive/optional_templates.js", `<t>
    <xpath expr="//button[contains(@t-att-class, 'o_md_split_lead')]" position="attributes">
        <attribute name="t-if">this.state.taskTemplates.length and !this.offlinePlugin.isOffline() and window.document.body.classList.contains('o_md_expressive') and (window.innerWidth >= 992 or window.innerWidth &lt; 768)</attribute>
    </xpath>
    <xpath expr="//Dropdown/button" position="attributes">
        <attribute name="t-attf-class" add="{{ window.document.body.classList.contains('o_md_expressive') and window.innerWidth &lt; 768 ? 'o_md_split_trail' : '' }}" separator=" "/>
        <attribute name="t-att-data-hotkey">window.document.body.classList.contains('o_md_expressive') and (window.innerWidth >= 992 or window.innerWidth &lt; 768) ? null : this.props.hotkey</attribute>
    </xpath>
    <xpath expr="//Dropdown/button" position="inside">
        <span t-if="window.document.body.classList.contains('o_md_expressive') and window.innerWidth &lt; 768" class="o_md_split_trail_label">Task Templates</span>
    </xpath>
</t>`);
