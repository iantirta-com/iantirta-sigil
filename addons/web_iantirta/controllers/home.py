from odoo.addons.web.controllers.home import Home as HomeController
from odoo.addons.web.controllers.utils import is_user_internal
from odoo.http import request, route


class Home(HomeController):

    @route('/', type='http', auth="none")
    def index(self, s_action=None, db=None, **kw):
        if request.db and request.session.uid and not is_user_internal(request.session.uid):
            return request.redirect_query('/web/login_successful', query=request.params)
        return request.redirect_query('/sigil', query=request.params)

    @route(route=[
        '/web', '/sigil', '/sigil/<path:subpath>',
        '/odoo', '/odoo/<path:subpath>',
        '/scoped_app/<path:subpath>'
    ])
    def web_client(self, s_action=None, **kw):
        return super().web_client(s_action=s_action, **kw)
