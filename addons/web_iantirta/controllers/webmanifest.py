
from odoo.addons.web.controllers.webmanifest import WebManifest
from odoo.http import request, route
from odoo.tools import file_open


class WebManifest(WebManifest):
    def _get_webmanifest(self):
        manifest = super()._get_webmanifest()
        web_app_name = manifest["name"] == "Odoo" and "Sigil" or manifest["name"]
        manifest.update({
            'name': web_app_name,
            'scope': '/sigil',
            'start_url': '/sigil',
            'theme_color': "#475d91",
            'background_color': "#475d91",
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
