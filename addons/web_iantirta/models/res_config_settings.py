import re

from odoo import api, fields, models, _
from odoo.exceptions import AccessError, UserError

from .types import MODULE


URL = f'/_custom/{MODULE}/md_palette.scss'
PARAM = f'{MODULE}.palette_seed'
TARGET = f'{MODULE}/static/src/scss/m3_palette.scss'
BUNDLE = 'web._assets_primary_variables'
MAX_SIZE = 64 * 1024

_SEED = re.compile(r'^#[0-9a-fA-F]{6}$')
# The only lines a palette file may hold: colour values, map structure, and the seeds lines.
_LINE = re.compile(r"""^\s*(
    ('[a-z-]+'|\d+):\ \#[0-9a-f]{6},
  | \$md-seeds:\ \(
  | \$md-palettes:\ \(
  | \)\ !default;
  | '[a-z-]+':\ \(
  | \),
  | '(community|enterprise)':\ \('primary':\ \#[0-9a-f]{6}(,\ 'tertiary':\ \#[0-9a-f]{6})?\),
  | )$""", re.X)


class ResConfigSettings(models.TransientModel):
    _inherit = 'res.config.settings'

    md_home_bg = fields.Selection(related='company_id.md_home_bg', readonly=False)
    md_home_bg_color_1 = fields.Char(related='company_id.md_home_bg_color_1', readonly=False)
    md_home_bg_color_2 = fields.Char(related='company_id.md_home_bg_color_2', readonly=False)
    md_home_bg_image = fields.Image(related='company_id.md_home_bg_image', readonly=False)
    md_home_bg_dim = fields.Integer(related='company_id.md_home_bg_dim', readonly=False)
    md_home_greeting = fields.Boolean(related='company_id.md_home_greeting', readonly=False)
    md_home_headline = fields.Char(related='company_id.md_home_headline', readonly=False)
    md_home_subtitle = fields.Char(related='company_id.md_home_subtitle', readonly=False)
    md_home_show_date = fields.Boolean(related='company_id.md_home_show_date', readonly=False)
    md_home_show_clock = fields.Boolean(related='company_id.md_home_show_clock', readonly=False)
    md_home_show_search = fields.Boolean(related='company_id.md_home_show_search', readonly=False)
    md_home_icon_shape = fields.Selection(related='company_id.md_home_icon_shape', readonly=False)
    md_home_icon_size = fields.Selection(related='company_id.md_home_icon_size', readonly=False)
    md_home_show_names = fields.Boolean(related='company_id.md_home_show_names', readonly=False)
    md_home_numbers_pos = fields.Selection(related='company_id.md_home_numbers_pos', readonly=False)
    md_home_today_pos = fields.Selection(related='company_id.md_home_today_pos', readonly=False)
    md_home_pinned_pos = fields.Selection(related='company_id.md_home_pinned_pos', readonly=False)
    md_home_recent_pos = fields.Selection(related='company_id.md_home_recent_pos', readonly=False)
    md_home_panel_side = fields.Selection(related='company_id.md_home_panel_side', readonly=False)
    md_home_arrange = fields.Selection(related='company_id.md_home_arrange', readonly=False)
    md_home_section_order = fields.Char(related='company_id.md_home_section_order', readonly=False)
    md_login_bg = fields.Selection(related='company_id.md_login_bg', readonly=False)
    md_login_bg_image = fields.Image(related='company_id.md_login_bg_image', readonly=False)
    md_login_bg_dim = fields.Integer(related='company_id.md_login_bg_dim', readonly=False)

    def _md_check_admin(self):
        if not self.env.user.has_group('base.group_system'):
            raise AccessError(self.env._("Only administrators can change the theme colours."))

    @api.model
    def md_save_palette(self, seed, scss):
        self._md_check_admin()
        if not isinstance(seed, str) or not _SEED.match(seed):
            raise UserError(self.env._("Invalid seed colour."))
        if not isinstance(scss, str) or len(scss.encode()) > MAX_SIZE:
            raise UserError(self.env._("Invalid palette."))
        if any(not _LINE.match(line) for line in scss.splitlines()):
            raise UserError(self.env._("Invalid palette."))
        self = self.sudo()
        values = {'name': 'md_palette.scss', 'url': URL, 'mimetype': 'text/scss',
                  'raw': scss.encode(), 'public': True}
        attachment = self.env['ir.attachment'].search([('url', '=', URL)], limit=1)
        if attachment:
            attachment.write(values)
        else:
            attachment = self.env['ir.attachment'].create(values)
        asset_values = {'name': 'MD custom palette', 'bundle': BUNDLE, 'directive': 'before',
                        'target': TARGET, 'path': URL}
        asset = self.env['ir.asset'].search([('path', '=', URL)], limit=1)
        if asset:
            asset.write(asset_values)
        else:
            self.env['ir.asset'].create(asset_values)
        self.env['ir.config_parameter'].set_str(PARAM, seed)
        return True

    @api.model
    def md_reset_palette(self):
        self._md_check_admin()
        self = self.sudo()
        self.env['ir.asset'].search([('path', '=', URL)]).unlink()
        self.env['ir.attachment'].search([('url', '=', URL)]).unlink()
        self.env['ir.config_parameter'].search([('key', '=', PARAM)]).unlink()
        return True

    @api.model
    def md_palette_seed(self):
        return self.env['ir.config_parameter'].sudo().get_str(PARAM) or False
