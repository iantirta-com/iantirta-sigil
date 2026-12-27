
from odoo import fields, models


class ResUsers(models.Model):
    _inherit = 'res.users'

    m3_color_scheme = fields.Selection(
        related='res_users_settings_id.m3_color_scheme',
        readonly=False,
        user_writeable=True
    )
    m3_expressive_layout = fields.Boolean(
        related='res_users_settings_id.m3_expressive_layout',
        readonly=False, user_writeable=True
    )
    m3_motion = fields.Selection(
        related='res_users_settings_id.m3_motion',
        readonly=False, user_writeable=True
    )
    