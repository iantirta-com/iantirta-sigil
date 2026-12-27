import re

from odoo import api, fields, models, release
from odoo.tools import SQL, BinaryBytes, file_open, html2plaintext, zeep

# Sign-in page wallpaper: the home's own modes (minus "solid", which needs a colour), or "same as home".
LOGIN_BGS = [
    ('home', "Same as home screen"), ('dynamic', "Tonal shapes"), ('curves', "Curves"), ('hills', "Hills"),
    ('bloom', "Bloom"), ('rings', "Rings"), ('gradient', "Gradient"), ('pattern', "M3 shapes pattern"),
    ('image', "Image"), ('none', "None"),
]
# Only plain colours reach a style attribute (the home does the same with CSS.supports).
_COLOR_RE = re.compile(r'^(#[0-9a-fA-F]{3,8}|(rgb|hsl)a?\([\d\s.,%/]+\)|[a-zA-Z]{3,20})$')


class ResCompany(models.CachedModel):
    _inherit = 'res.company'

    def _get_logo(self):
        with file_open('web_iantirta/static/img/res_company_logo.png', 'rb') as f:
            return BinaryBytes(f.read(), filename='logo.png')

    logo = fields.Binary(related='partner_id.image_1920', default=_get_logo, string="Company Logo", readonly=False)

    m3_home_bg = fields.Selection([
        ('dynamic', "Dynamic (tonal shapes)"), ('curves', "Curves"), ('hills', "Hills"), ('bloom', "Bloom"),
        ('rings', "Rings"), ('solid', "Solid tonal colour"), ('gradient', "Gradient"),
        ('pattern', "M3 shapes pattern"), ('image', "Image"), ('none', "None"),
    ], string="Home Background", default='dynamic', required=True)
    # Empty colours mean "from the palette" (tonal M3 roles).
    m3_home_bg_color_1 = fields.Char(string="Home Colour 1")
    m3_home_bg_color_2 = fields.Char(string="Home Colour 2")
    m3_home_bg_image = fields.Image(string="Home Image", max_width=2560, max_height=2560)
    m3_home_bg_dim = fields.Integer(string="Home Image Dim (%)", default=30)

    m3_login_bg = fields.Selection(LOGIN_BGS, string="Sign-in Background", default='dynamic', required=True)
    m3_login_bg_image = fields.Image(string="Sign-in Image", max_width=2560, max_height=2560)
    m3_login_bg_dim = fields.Integer(string="Sign-in Image Dim (%)", default=30)

    def _m3_login_settings(self):
        """
            What views/login_templates.xml paints
            behind the sign-in card: {'bg', 'style'}.
        """
        self.ensure_one()
        same = self.m3_login_bg == 'home'
        bg = (
            self.m3_home_bg if same
            else self.m3_login_bg
        )
        field = (
            'm3_home_bg_image' if same
            else 'm3_login_bg_image'
        )
    
        if bg == 'image' and not self[field]:
            bg = 'dynamic'
    
        style = []
        if same:
            for var, color in (
                ('c1', self.m3_home_bg_color_1),
                ('c2', self.m3_home_bg_color_2)
            ):
                if color and _COLOR_RE.match(color):
                    style.append('--m3-home-%s: %s' % (var, color))

        if bg == 'image':
            dim = self.m3_home_bg_dim if same else self.m3_login_bg_dim
            style.append('--m3-home-img: url(/web/image/res.company/%s/%s?unique=%s)' % (
                self.id, field, int(self.write_date.timestamp())))
            style.append('--m3-home-dim: %s' % (max(0, min(90, dim)) / 100.0))

        return {'bg': bg, 'style': '; '.join(style)}
