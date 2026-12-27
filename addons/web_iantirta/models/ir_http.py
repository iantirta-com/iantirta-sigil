
from odoo import api, fields, models, release
from odoo.http import request

# Mirrors the browser's prefers-color-scheme for the "System" choice (written by md_color_scheme_service.js).
OS_SCHEME_COOKIE = 'm3_color_scheme'
SCHEMES = ('light', 'dark')


class IrHttp(models.AbstractModel):
    _inherit = 'ir.http'

    def _m3_handles_color_scheme(self):
        # web_enterprise ships its own scheme switch: when its code is loaded in this
        # registry we stay out of the way entirely.
        return 'web_enterprise' not in self.env.registry._init_modules and not self.env.user._is_public()

    def color_scheme(self):
        if not request or not self._m3_handles_color_scheme():
            return super().color_scheme()
        choice = self.env.user.res_users_settings_id.m3_color_scheme
        if choice not in SCHEMES:
            choice = request.cookies.get(OS_SCHEME_COOKIE)
        return choice if choice in SCHEMES else super().color_scheme()

    def webclient_rendering_context(self):
        context = super().webclient_rendering_context()
        # user = self.env.user
        # context['md_expressive_layout'] = not user._is_public() and user.res_users_settings_id.md_expressive_layout
        # context['md_motion_expressive'] = not user._is_public() and user.res_users_settings_id.md_motion == 'expressive'
        if request and self._m3_handles_color_scheme():
            # Community's graph/ace/diff code reads this cookie to know the served scheme;
            # set it with the page so it is right before any JS module evaluates.
            request.future_response.set_cookie('color_scheme', context['color_scheme'], max_age=365 * 24 * 3600, samesite='Lax')
        return context
