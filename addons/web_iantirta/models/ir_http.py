
from odoo import api, fields, models, release
from odoo.http import request

# Mirrors the browser's prefers-color-scheme for the "System" choice (written by m3_color_scheme_service.js).
OS_SCHEME_COOKIE = 'm3_color_scheme'
SCHEMES = ('light', 'dark')


class IrHttp(models.AbstractModel):
    _inherit = 'ir.http'

    def _md_handles_color_scheme(self):
        # web_enterprise ships its own scheme switch: when its code is loaded in this
        # registry we stay out of the way entirely.
        return 'web_enterprise' not in self.env.registry._init_modules and not self.env.user._is_public()

    def color_scheme(self):
        if not request or not self._md_handles_color_scheme():
            return super().color_scheme()
        choice = self.env.user.res_users_settings_id.md_color_scheme
        if choice not in SCHEMES:
            choice = request.cookies.get(OS_SCHEME_COOKIE)
        return choice if choice in SCHEMES else super().color_scheme()

    def webclient_rendering_context(self):
        context = super().webclient_rendering_context()
        user = self.env.user
        context['md_expressive_layout'] = not user._is_public() and user.res_users_settings_id.md_expressive_layout
        context['md_motion_expressive'] = not user._is_public() and user.res_users_settings_id.md_motion == 'expressive'
        context['md_motion_speed'] = 'normal' if user._is_public() else user.res_users_settings_id.md_motion_speed
        context['md_cursor_material'] = not user._is_public() and user.res_users_settings_id.md_cursor == 'material'
        context['md_nearby_on'] = not user._is_public() and user.res_users_settings_id.md_nearby == 'on'
        context['md_density_compact'] = not user._is_public() and user.res_users_settings_id.md_density == 'compact'
        context['md_contrast'] = 'standard' if user._is_public() else user.res_users_settings_id.md_contrast
        context['md_text_size'] = 'default' if user._is_public() else user.res_users_settings_id.md_text_size
        if request and self._md_handles_color_scheme():
            # Community's graph/ace/diff code reads this cookie to know the served scheme;
            # set it with the page so it is right before any JS module evaluates.
            request.future_response.set_cookie('color_scheme', context['color_scheme'], max_age=365 * 24 * 3600, samesite='Lax')
        return context

    def session_info(self):
        info = super().session_info()
        if self.env.user._is_internal():
            info['md_home'] = self._md_active_company().sudo()._md_home_settings()
            info['md_numbers'] = self.env['res.users']._md_numbers_available()
        return info

    def _md_active_company(self):
        # The page request carries no allowed_company_ids: the switcher's active company is the
        # first id of the cids cookie (env.company would be the user's default company).
        cids = (request.cookies.get('cids') or '') if request else ''
        first = cids.split('-')[0]
        if first.isdigit() and int(first) in self.env.user._get_company_ids():
            return self.env['res.company'].browse(int(first))
        return self.env.company
