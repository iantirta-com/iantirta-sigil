from urllib.parse import urlsplit

from odoo.addons.web.controllers.utils import _logger, get_action_triples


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
