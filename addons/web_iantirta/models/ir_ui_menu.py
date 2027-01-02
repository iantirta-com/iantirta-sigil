
from odoo import models, api
from odoo.http import request

from .icon_utils import patch_icon_data

class IrUiMenu(models.Model):
    _inherit = "ir.ui.menu"

    def load_web_menus(self, debug):
        menus = super().load_web_menus(debug)
        for menu in menus.values():
            if menu['id'] != menu['appID']:
                continue

            if menu['webIconData'] == '/web/static/img/default_icon_app.png':
                menu['webIconData'] = '/web_iantirta/static/img/default_icon_app.png'
                continue

            data = menu['webIconData'] or ''
            new_icon = patch_icon_data(menu['webIcon'])
            if new_icon:
                menu['webIconData'] = new_icon

        return menus

    @api.model
    def md_app_icons_list(self):
        """Apps with an image icon, for the App Icons screen (static/src/components/app_icons)."""
        self.check_access('write')
        apps = self.with_context(**{'ir.ui.menu.full_list': True}).search([('parent_id', '=', False)])
        result = []
        for app in apps:
            if len((app.web_icon or '').split(',')) != 2:
                continue  # no icon, or a font icon ("icon,color,background")
            data = app.web_icon_data
            new_icon = patch_icon_data(app.web_icon)
            result.append({
                'id': app.id,
                'name': app.name,
                # 'image': f'/web/image/ir.ui.menu/{app.id}/web_icon_data?unique={data.checksum[:12] if data else 0}',
                'image': new_icon if new_icon else f'/web/image/ir.ui.menu/{app.id}/web_icon_data?unique={data.checksum[:12] if data else 0}',
            })
        return result
