
from odoo import models, api
from odoo.modules.module import Manifest
from odoo.tools import BinaryBytes
from odoo.tools.misc import file_open
from odoo.tools.business_data import get_flag

from .icon_utils import _app_icon as patch_icon_url

class IrModuleModule(models.Model):
    _inherit = 'ir.module.module'

    @classmethod
    def get_module_info(cls, name):
        manifest = super().get_module_info(name)
        if not manifest:
            return manifest

        cur_icon = manifest.get('icon')
        new_icon = None
        if cur_icon:
            cur_icon = cur_icon.lstrip('/')
            new_icon = patch_icon_url(cur_icon, '/')
            if new_icon:
                setattr(manifest, 'icon', new_icon)
        return manifest

    @api.depends('icon')
    def _get_icon_image(self):
        self.icon_image = ''
        self.icon_flag = ''
        for module in self:
            if not module.id:
                continue
            manifest = self.get_module_info(module.name)
            if module.icon:
                new_icon = patch_icon_url(module.icon.lstrip('/'), '/')
                if new_icon:
                    module.icon = new_icon
                path = module.icon or ''
            elif manifest:
                path = manifest.get('icon', '')
            else:
                path = Manifest.for_addon('base').icon
            path = path.removeprefix("/")
            if path:
                try:
                    with file_open(path, 'rb', filter_ext=('.png', '.svg', '.gif', '.jpeg', '.jpg')) as f:
                        module.icon_image = BinaryBytes(f.read())
                except OSError:
                    module.icon_image = False
            countries = manifest.get('countries', [])
            country_code = len(countries) == 1 and countries[0]
            module.icon_flag = get_flag(country_code.upper()) if country_code else ''
