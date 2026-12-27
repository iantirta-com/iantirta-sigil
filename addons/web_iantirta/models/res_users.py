
from odoo import fields, models


class ResUsers(models.Model):
    _inherit = 'res.users'

    m3_color_scheme = fields.Selection(
        related='res_users_settings_id.m3_color_scheme',
        readonly=False,
        user_writeable=True
    )
