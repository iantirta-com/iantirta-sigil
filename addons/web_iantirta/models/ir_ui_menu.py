
from odoo import models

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
