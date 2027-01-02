
from odoo import fields, models, api, _
from odoo.exceptions import ValidationError

from .types import SECTION_POSITIONS, PANEL_SIDES, ARRANGEMENTS, NUMBERS_MAX

PINS_MAX = 12
# "app" is the app's menu xmlid (or false), only used for the icon.
PIN_TYPES = {'path': str, 'model': str, 'id': int, 'name': str, 'app': (str, bool), 'ts': int}


class ResUsersSettings(models.Model):
    _inherit = 'res.users.settings'

    md_color_scheme = fields.Selection(
        [('system', "System"), ('light', "Light"), ('dark', "Dark")],
        string="Theme", default='system',
    )
    md_expressive_layout = fields.Boolean(string="Expressive Layout", default=True)
    md_motion = fields.Selection(
        [('fast', "Fast"), ('expressive', "Expressive")],
        string="Motion", default='fast', required=True,
        help="Expressive: full Material page transitions (app fade-through, record container transform). Fast: quick fades.",
    )
    md_motion_speed = fields.Selection(
        [('quick', "Quick"), ('normal', "Normal"), ('relaxed', "Relaxed"), ('slow', "Slow")],
        string="Animation Speed", default='normal', required=True,
        help="How long the page transitions of Expressive motion play. Pages open just as fast at any speed.",
    )
    md_cursor = fields.Selection(
        [('standard', "Standard"), ('material', "Material")],
        string="Cursor", default='standard', required=True,
        help="Material: the pointer, hand, text and grab cursors in the theme's colour. Desktop only.",
    )
    md_nearby = fields.Selection(
        [('off', "Off"), ('on', "On")],
        string="Nearby Items React", default='off', required=True,
        help="Apps, cards and buttons lean gently towards the mouse pointer. Desktop only.",
    )
    md_density = fields.Selection(
        [('comfortable', "Comfortable"), ('compact', "Compact")],
        string="Density", default='comfortable', required=True,
        help="Compact: shorter list rows and tighter forms and kanban cards, to see more at once. Desktop only.",
    )
    md_contrast = fields.Selection(
        [('standard', "Standard"), ('medium', "Medium"), ('high', "High")],
        string="Contrast", default='standard', required=True,
        help="Medium and High darken text, outlines and colours (lighten them in dark mode) for easier reading.",
    )
    md_text_size = fields.Selection(
        [('small', "Small"), ('default', "Default"), ('large', "Large")],
        string="Text Size", default='default', required=True,
        help="Scales text (and the spacing set in rem) across the backend.",
    )
    # Empty: the company's choice (res.company md_home_*_pos / md_home_panel_side / md_home_arrange / md_home_section_order).
    md_numbers_pos = fields.Selection(SECTION_POSITIONS, string="Numbers on home")
    md_today_pos = fields.Selection(SECTION_POSITIONS, string="Today on home",
                                    help="Overdue and today's activities and today's meetings.")
    md_pinned_pos = fields.Selection(SECTION_POSITIONS, string="Pinned records on home")
    md_recent_pos = fields.Selection(SECTION_POSITIONS, string="Recent records on home",
                                     help="Hidden also stops remembering recent records.")
    md_panel_side = fields.Selection(PANEL_SIDES, string="Home side panel")
    md_arrange = fields.Selection(ARRANGEMENTS, string="Home sections side by side")
    md_section_order = fields.Char(string="Home sections order")
    md_today_show = fields.Selection(
        [('all', "Both"), ('activities', "Activities"), ('meetings', "Meetings")],
        string="Today shows", default='all', required=True,
        help="What the home's Today section lists: activities due (and overdue), today's meetings, or both.",
    )
    md_pinned_records = fields.Json(string="Pinned records", default=list)

    @api.constrains('md_pinned_records')
    def _check_md_pinned_records(self):
        for settings in self:
            pins = settings.md_pinned_records
            if pins in (None, False):
                continue
            if not isinstance(pins, list) or len(pins) > PINS_MAX:
                raise ValidationError(_("Pinned records must be a list of at most %s items.", PINS_MAX))
            for pin in pins:
                if not (isinstance(pin, dict) and set(pin) == set(PIN_TYPES)
                        and all(isinstance(pin[k], t) and not (t is int and isinstance(pin[k], bool))
                                for k, t in PIN_TYPES.items())
                        and pin['path'].startswith('/sigil/') and len(pin['name']) <= 200):
                    raise ValidationError(_("Invalid pinned record."))

    # Comma-separated keys of NUMBERS; empty: the first ones the user can read.
    md_numbers = fields.Char(string="Numbers shown")

    @api.constrains('md_numbers')
    def _check_md_numbers(self):
        for settings in self:
            if settings.md_numbers and len(settings.md_numbers.split(',')) > NUMBERS_MAX:
                raise ValidationError(_("You can show up to %s numbers.", NUMBERS_MAX))
