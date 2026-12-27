
from odoo import fields, models


class ResUsersSettings(models.Model):
    _inherit = 'res.users.settings'

    m3_color_scheme = fields.Selection(
        [('system', "System"), ('light', "Light"), ('dark', "Dark")],
        string="Theme", default='system',
    )
