
from odoo import fields, models


class ResUsersSettings(models.Model):
    _inherit = 'res.users.settings'

    m3_color_scheme = fields.Selection(
        [('system', "System"), ('light', "Light"), ('dark', "Dark")],
        string="Theme", default='system',
    )
    m3_expressive_layout = fields.Boolean(string="Expressive Layout", default=True)
    m3_motion = fields.Selection(
        [('fast', "Fast"), ('expressive', "Expressive")],
        string="Motion", default='fast', required=True,
        help="Expressive: full Material page transitions (app fade-through, record container transform). Fast: quick fades.",
    )
    