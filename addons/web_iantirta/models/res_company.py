import re

from odoo import api, fields, models, release
from odoo.tools import SQL, BinaryBytes, file_open, html2plaintext, zeep

from .types import SECTION_POSITIONS, PANEL_SIDES, ARRANGEMENTS


HOME_ICON_SHAPES = [
    ('mix', "Expressive mix"), ('circle', "Circle"), ('square', "Squircle"), ('cookie-9', "Cookie"),
    ('clover-4', "Clover"), ('soft-burst', "Soft burst"), ('sunny', "Sunny"), ('flower', "Flower"),
    ('pentagon', "Pentagon"), ('gem', "Gem"), ('arch', "Arch"),
]
_HOME_FIELDS = (
    'md_home_bg', 'md_home_bg_color_1', 'md_home_bg_color_2', 'md_home_bg_dim',
    'md_home_greeting', 'md_home_headline', 'md_home_subtitle', 'md_home_show_date', 'md_home_show_clock',
    'md_home_show_search', 'md_home_icon_shape', 'md_home_icon_size', 'md_home_show_names',
    'md_home_numbers_pos', 'md_home_today_pos', 'md_home_pinned_pos', 'md_home_recent_pos', 'md_home_panel_side', 'md_home_arrange',
    'md_home_section_order',
)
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

    md_home_bg = fields.Selection([
        ('dynamic', "Dynamic (tonal shapes)"), ('curves', "Curves"), ('hills', "Hills"), ('bloom', "Bloom"),
        ('rings', "Rings"), ('solid', "Solid tonal colour"), ('gradient', "Gradient"),
        ('pattern', "M3 shapes pattern"), ('image', "Image"), ('none', "None"),
    ], string="Home Background", default='dynamic', required=True)
    # Empty colours mean "from the palette" (tonal M3 roles).
    md_home_bg_color_1 = fields.Char(string="Home Colour 1")
    md_home_bg_color_2 = fields.Char(string="Home Colour 2")
    md_home_bg_image = fields.Image(string="Home Image", max_width=2560, max_height=2560)
    md_home_bg_dim = fields.Integer(string="Home Image Dim (%)", default=10)
    md_home_greeting = fields.Boolean(string="Home Greeting", default=True)
    md_home_headline = fields.Char(string="Home Headline", translate=True)
    md_home_subtitle = fields.Char(string="Home Subtitle", translate=True)
    md_home_show_date = fields.Boolean(string="Home Date", default=True)
    md_home_show_clock = fields.Boolean(string="Home Clock")
    md_home_show_search = fields.Boolean(string="Home Search", default=True)
    md_home_icon_shape = fields.Selection(HOME_ICON_SHAPES, string="App Icon Shape", default='mix', required=True)
    md_home_icon_size = fields.Selection([('s', "Small"), ('m', "Medium"), ('l', "Large")],
                                         string="App Icon Size", default='m', required=True)
    md_home_show_names = fields.Boolean(string="App Names", default=True)
    md_home_numbers_pos = fields.Selection(SECTION_POSITIONS, string="Numbers on Home", default='above', required=True)
    md_home_pinned_pos = fields.Selection(SECTION_POSITIONS, string="Pinned on Home", default='side', required=True)
    md_home_today_pos = fields.Selection(SECTION_POSITIONS, string="Today on Home", default='side', required=True)
    md_home_recent_pos = fields.Selection(SECTION_POSITIONS, string="Recent on Home", default='side', required=True)
    md_home_panel_side = fields.Selection(PANEL_SIDES, string="Home Side Panel", default='right', required=True)
    md_home_arrange = fields.Selection(ARRANGEMENTS, string="Home Sections Side by Side", default='rows', required=True)
    # "numbers,today,pinned,recent": the sections' order wherever they share a place (the client ignores unknown keys).
    md_home_section_order = fields.Char(string="Home Sections Order", default='numbers,today,pinned,recent')
    md_login_bg = fields.Selection(LOGIN_BGS, string="Sign-in Background", default='dynamic', required=True)
    md_login_bg_image = fields.Image(string="Sign-in Image", max_width=2560, max_height=2560)
    md_login_bg_dim = fields.Integer(string="Sign-in Image Dim (%)", default=10)

    def _md_login_settings(self):
        """What views/login_templates.xml paints behind the sign-in card: {'bg', 'style'}."""
        self.ensure_one()
        same = self.md_login_bg == 'home'
        bg = self.md_home_bg if same else self.md_login_bg
        field = 'md_home_bg_image' if same else 'md_login_bg_image'
        style = []
        if same:
            for var, color in (('c1', self.md_home_bg_color_1), ('c2', self.md_home_bg_color_2)):
                if color and _COLOR_RE.match(color):
                    style.append('--md-home-%s: %s' % (var, color))
        if bg == 'image':
            dim = self.md_home_bg_dim if same else self.md_login_bg_dim
            # Nothing uploaded: the theme's own picture (DEFAULT_IMAGES in home_settings.js).
            url = '/web/image/res.company/%s/%s?unique=%s' % (self.id, field, int(self.write_date.timestamp())) \
                if self[field] else '/%s/static/img/backgrounds/%s.webp' % (__name__.split('.')[2], 'home' if same else 'login')
            style.append('--md-home-img: url(%s)' % url)
            style.append('--md-home-dim: %s' % (max(0, min(90, dim)) / 100.0))
        return {'bg': bg, 'style': '; '.join(style)}

    def _md_home_settings(self):
        self.ensure_one()
        values = {name: self[name] or False for name in _HOME_FIELDS}
        values['md_home_bg_dim'] = max(0, min(90, self.md_home_bg_dim))
        if self.md_home_bg == 'image' and self.md_home_bg_image:
            # write_date busts the browser cache when the image changes.
            values['md_home_bg_url'] = '/web/image/res.company/%s/md_home_bg_image?unique=%s' % (
                self.id, int(self.write_date.timestamp()))
        return values
