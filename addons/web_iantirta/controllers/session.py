
from odoo.http import route
from odoo.addons.web.controllers.session import Session as SessionController

class Session(SessionController):
    @route()
    def logout(self, redirect='/sigil'):
        return super().logout(redirect=redirect)
