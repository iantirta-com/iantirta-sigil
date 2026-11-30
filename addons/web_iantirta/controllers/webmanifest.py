
from odoo.addons.web.controllers.webmanifest import WebManifest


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
        return manifest
