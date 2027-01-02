from urllib.parse import urlsplit

import odoo.exceptions
from odoo.addons.web.controllers.home import CREDENTIAL_PARAMS, SIGN_UP_REQUEST_PARAMS
from odoo.addons.web.controllers.home import Home as HomeController
from odoo.addons.web.controllers.utils import ensure_db, is_user_internal
from odoo.http import request, route
from odoo.http.router import db_list
from odoo.http.session import authenticate
from odoo.tools import _
from odoo.tools.urls import urljoin

from .utils import og_title_from_path, _get_login_redirect_url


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
        response = super().web_client(s_action=s_action, **kw)
        # Settings' live home preview frames the web client from the same origin. Odoo sends DENY;
        # SAMEORIGIN (as Odoo does for its own framed pages) still blocks every other site.
        if kw.get('md_home_preview') and response.headers.get('X-Frame-Options') == 'DENY':
            response.headers['X-Frame-Options'] = 'SAMEORIGIN'
            response.headers['Content-Security-Policy'] = "frame-ancestors 'self'"
        return response

    def _login_redirect(self, uid, redirect=None):
        return _get_login_redirect_url(uid, redirect)

    @route()
    def web_login(self, redirect=None, **kw):
        ensure_db()
        request.params['login_success'] = False
        if request.httprequest.method == 'GET' and redirect and request.session.uid:
            return request.redirect(redirect)

        # simulate hybrid auth=user/auth=public, despite using auth=none to be able
        # to redirect users when no db is selected - cfr ensure_db()
        if request.env.uid is None:
            if request.session.uid is None:
                # no user -> auth=public with specific website public user
                request.env["ir.http"]._auth_method_public({})
            else:
                # auth=user
                request.update_env(user=request.session.uid)

        values = {k: v for k, v in request.params.items() if k in SIGN_UP_REQUEST_PARAMS}
        try:
            values['databases'] = db_list()
        except odoo.exceptions.AccessDenied:
            values['databases'] = None

        if request.httprequest.method == 'POST':
            try:
                credential = {key: value for key, value in request.params.items() if key in CREDENTIAL_PARAMS and value}
                credential.setdefault('type', 'password')
                if 'login' in credential:
                    credential['login'] = credential['login'].strip()
                if request.env['res.users']._should_captcha_login(credential):
                    request.env['ir.http']._verify_request_recaptcha_token('login')
                auth_info = authenticate(request.session, request.env, credential)
                request.params['login_success'] = True
                return request.redirect(self._login_redirect(auth_info['uid'], redirect=redirect))
            except odoo.exceptions.AccessDenied as e:
                if e.args == odoo.exceptions.AccessDenied().args:
                    values['error'] = _("Wrong login/password")
                else:
                    values['error'] = e.args[0]
        else:
            if 'error' in request.params and request.params.get('error') == 'access':
                values['error'] = _('Only employees can access this database. Please contact the administrator.')

        if 'login' not in values and request.session.get('auth_login'):
            values['login'] = request.session.get('auth_login')

        if not odoo.tools.config['list_db']:
            values['disable_database_manager'] = True

        safe_redirect = redirect if (redirect and redirect.startswith('/') and not redirect.startswith('//')) else None
        values['disable_opengraph'] = bool(safe_redirect and safe_redirect.startswith('/sigil'))
        if values['disable_opengraph']:
            url_root = request.httprequest.url_root
            try:
                values['og_url'] = urljoin(url_root, safe_redirect)
            except ValueError:
                values['og_url'] = request.httprequest.url
            values['og_title'] = og_title_from_path(request.env, safe_redirect)
            values['og_image_url'] = urljoin(url_root, '/web/static/img/og_image.png')
            values['og_domain'] = urlsplit(url_root).hostname

        response = request.render('web.login', values)
        response.headers['Cache-Control'] = 'no-cache'
        response.headers['X-Frame-Options'] = 'SAMEORIGIN'
        response.headers['Content-Security-Policy'] = "frame-ancestors 'self'"
        return response
