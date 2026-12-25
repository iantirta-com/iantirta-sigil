
import base64
import functools

from odoo.tools.misc import file_open, file_path


MODULE = __name__.split('.')[2]


@functools.cache
def _app_icon(web_icon, separator=','):
    """
        URL of custom icon for an app's web_icon
        ("module,static/description/icon.png"), or None.
    """
    module, _, path = (web_icon or '').partition(separator)
    stem = path.rpartition('/')[2].removesuffix('.png')
    name = module if stem == 'icon' else f'{module}-{stem}'
    try:
        file_path(f'{MODULE}/static/img/apps/{name}.png')
    except (FileNotFoundError, ValueError):
        return None
    return f'/{MODULE}/static/img/apps/{name}.png'


@functools.cache
def patch_icon_data(web_icon, separator=','):
    """
        _patch_icon_data as a data URL, for webIconData:
        Odoo's JS (e.g. the command palette's apps) only
        passes it through as is when it starts with data:image.
        The md=1 parameter marks ours (shapes.scss).
    """
    if src := _app_icon(web_icon, separator):
        with file_open(src[1:], 'rb') as f:
            return 'data:image/png;md=1;base64,' + base64.b64encode(f.read()).decode()
    return None
