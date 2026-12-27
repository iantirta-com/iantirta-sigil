from urllib.parse import unquote, urlencode

from odoo.addons.web.controllers.webmanifest import WebManifest
from odoo.http import request, route
from odoo.tools import file_open, BinaryBytes


class WebManifest(WebManifest):
    def _get_shortcuts(self):
        shortcuts = super()._get_shortcuts()
        for shortcut in shortcuts:
            if shortcut.get('url'):
                shortcut.update({
                    'url': shortcut.get('url').replace('odoo', 'sigil')
                })
        return shortcuts

    def _get_webmanifest(self):
        manifest = super()._get_webmanifest()
        web_app_name = manifest["name"] == "Odoo" and "Sigil" or manifest["name"]
        manifest.update({
            'name': web_app_name,
            'scope': '/sigil',
            'start_url': '/sigil',
            'theme_color': "#475d91",
            'background_color': "#475d91",
            'icons': [
                {
                    **icon,
                    'src': icon.get('src').replace('odoo', 'sigil').replace('web/', 'web_iantirta/')
                }
                for icon in manifest.get("icons")
            ]
        })
        if manifest.get('share_target'):
            manifest['share_target']['action'] = '/sigil?share_target=trigger'
        return manifest

    @route()
    def service_worker(self):
        response = request.make_response(
            self._get_service_worker_content(),
            [
                ('Content-Type', 'text/javascript'),
                ('Service-Worker-Allowed', '/sigil'),
            ]
        )
        return response

    def _get_service_worker_content(self):
        """ Returns a ServiceWorker javascript file scoped for the backend (aka. '/sigil')
        """
        with file_open('web_iantirta/static/src/service_worker.js') as f:
            body = f.read()
            return body

    def _icon_path(self):
        return 'web_iantirta/static/img/sigil-icon-192x192.png'

    @route('/sigil/offline')
    def offline(self):
        """ Returns the offline page delivered by the service worker """
        with file_open(self._icon_path(), 'rb') as f:
            icon = BinaryBytes(f.read())
        return request.render('web.webclient_offline', {
            'sigil_icon': icon,
        })

    @route()
    def scoped_app(self, app_id, path='', app_name=''):
        """ Returns the app shortcut page to install the app given in parameters """
        app_name = unquote(app_name) if app_name else self._get_scoped_app_name(app_id)
        path = f"/{unquote(path)}"
        scoped_app_values = {
            'app_id': app_id,
            'apple_touch_icon': '/web/static/img/sigil-icon-ios.png',
            'app_name': app_name,
            'path': path,
            'safe_manifest_url': "/web/manifest.scoped_app_manifest?" + urlencode({
                'app_id': app_id,
                'path': path,
                'app_name': app_name
            })
        }
        return request.render('web.webclient_scoped_app', scoped_app_values)
