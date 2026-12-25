from urllib.parse import urlsplit

import werkzeug

from odoo.http import request
from odoo.addons.web.controllers.utils import _logger, get_action_triples, is_user_internal


def og_title_from_path(env, path):
    if not path:
        return "Sigil"
    odoo_path = urlsplit(path).path.removeprefix('/sigil')
    if not odoo_path or odoo_path == '/':
        return "Sigil"
    try:
        triples = list(get_action_triples(env(su=True), odoo_path))
        if not triples:
            return "Sigil"
        _, action, _ = triples[-1]
        return action.name or "Sigil"
    except ValueError:
        _logger.debug("og_title_from_path failed for path %r", path, exc_info=True)
        return "Sigil"
    except Exception:
        _logger.warning("og_title_from_path failed for path %r", path, exc_info=True)
        return "Sigil"


def _get_login_redirect_url(uid, redirect=None):
    """ Decide if user requires a specific post-login redirect, e.g. for 2FA, or if they are
    fully logged and can proceed to the requested URL
    """
    if request.session.uid:  # fully logged
        return redirect or ('/sigil' if is_user_internal(request.session.uid)
                            else '/web/login_successful')

    # partial session (MFA)
    url = request.env(user=uid)['res.users'].browse(uid)._mfa_url()
    if not redirect:
        return url

    parsed = werkzeug.urls.url_parse(url)
    qs = parsed.decode_query()
    qs['redirect'] = redirect
    return parsed.replace(query=werkzeug.urls.url_encode(qs)).to_url()
