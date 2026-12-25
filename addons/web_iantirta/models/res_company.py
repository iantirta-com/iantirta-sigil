
from odoo import api, fields, models, release
from odoo.tools import SQL, BinaryBytes, file_open, html2plaintext, zeep

class ResCompany(models.CachedModel):
    _inherit = 'res.company'

    def _get_logo(self):
        with file_open('web_iantirta/static/img/res_company_logo.png', 'rb') as f:
            return BinaryBytes(f.read(), filename='logo.png')

    logo = fields.Binary(related='partner_id.image_1920', default=_get_logo, string="Company Logo", readonly=False)
