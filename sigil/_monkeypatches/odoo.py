
import io
import os
import sys
import functools

from pathlib import Path
from lxml import etree

import odoo
import odoo.release
import odoo.tools

from odoo.tools import convert, config
from odoo.tools import misc as odoo_misc_lib
import odoo.http.router as http_router


ROOT = Path(__file__).parents[2].resolve()


def patch_etree_parse_rng():
    """
    Patch `import_xml` lxml tree
    """
    custom_rng = Path(__file__).with_name("import_xml.rng").resolve()
    orig_rng = os.path.join(odoo.tools.config.root_path, "import_xml.rng")

    patched_rng = custom_rng.read_text(encoding="utf-8").replace("ORIGINAL_IMPORT_XML", Path(orig_rng).as_uri())

    orig_parse = etree.parse
    def patch_etree_parse(schema, *args, **kwargs):
        if schema == orig_rng:
            return orig_parse(io.BytesIO(patched_rng.encode()), *args, **kwargs)
        return orig_parse(schema)

    etree.parse = patch_etree_parse


def patch_http_application():
    orig_app_cls = http_router.Application
    def patched_call(self, environ, start_response):
        if http_router.config['proxy_mode'] and environ.get("HTTP_X_FORWARDED_HOST"):
            # It is done in our wsgi server already, but people might be
            # using another wsgi server.
            # The ProxyFix middleware has a side effect of updating the
            # environ, see https://github.com/pallets/werkzeug/pull/2184
            def fake_app(environ, start_response):
                return []
            def fake_start_response(status, headers):  # noqa: E301, E306
                return
            http_router.ProxyFix(fake_app)(environ, fake_start_response)

        with http_router.HTTPRequest(environ) as httprequest:
            request = http_router.Request(httprequest)
            request_reset = http_router.request_var.set(request)
            try:
                http_router._set_session_and_dbname(request)
                http_router.threading.current_thread().url = httprequest.url

                if self.get_static_file(httprequest.path):
                    response = http_router.serve_static(request)
                elif request.db:
                    try:
                        with http_router._get_profiler_context_manager(request):
                            response = http_router.serve_db(request)
                    except http_router.RegistryError as e:
                        http_router._logger.warning("Database or registry unusable, trying without", exc_info=e.__cause__)
                        # TODO: move those bits in a dedicated function
                        request.db = None
                        http_router.logout(request.session)
                        if (
                            httprequest.path.startswith('/sigil/')
                            or httprequest.path.startswith('/odoo/')
                            or httprequest.path in (
                                '/sigil', '/odoo', '/web', '/web/login', '/test_http/ensure_db',
                            )
                        ):
                            # ensure_db() protected routes, remove ?db= from the query string
                            args_nodb = request.httprequest.args.copy()
                            args_nodb.pop('db', None)
                            request.reroute(httprequest.path, http_router.url_encode(args_nodb))
                        response = http_router.serve_nodb(request)
                else:
                    response = http_router.serve_nodb(request)
                return response(environ, start_response)

            except Exception as exc:
                # Logs the error here so the traceback starts with ``__call__``.
                if hasattr(exc, 'loglevel'):
                    http_router._logger.log(exc.loglevel, exc, exc_info=getattr(exc, 'exc_info', None))
                elif isinstance(exc, http_router.HTTPException):
                    pass
                elif isinstance(exc, http_router.SessionExpiredException):
                    http_router._logger.info(exc)
                elif isinstance(exc, http_router.AccessError):
                    http_router._logger.warning(exc, exc_info='access' in http_router.config['dev_mode'])
                elif isinstance(exc, http_router.UserError):
                    http_router._logger.warning(exc)
                else:
                    http_router._logger.exception("Exception during request handling.")

                # Ensure there is always a WSGI handler attached to the exception.
                if not hasattr(exc, 'error_response'):
                    exc.error_response = request.dispatcher.handle_error(
                        http_router.conceal_debug_traceback.without_traceback_if_concealed(exc))

                return exc.error_response(environ, start_response)

            finally:
                http_router.request_var.reset(request_reset)
    orig_app_cls.__call__ = patched_call


def _rebind_everywhere(orig_fn, wrapped_fn) -> list[str]:
    """Replace every module-level reference to orig_fn across odoo.* modules."""
    updated = []
    for mod_name, mod in list(sys.modules.items()):
        if mod is None or mod_name == __name__:
            continue
        if mod_name != "odoo" and not mod_name.startswith("odoo."):
            continue
        mod_dict = getattr(mod, "__dict__", None)
        if not isinstance(mod_dict, dict):
            continue
        for attr, val in list(mod_dict.items()):
            if val is orig_fn:
                setattr(mod, attr, wrapped_fn)
                updated.append(f"{mod_name}.{attr}")
    return updated


def patch_module():
    odoo.release.author = "iantirta.com"
    # odoo.release.version_info = (20, 0, 0, "final", 0, 'e')
    # odoo.release.version = odoo.release.version + "+e"
    # odoo.release.author_email = 'info@iantirta.com'
    convert.xml_import.DATA_ROOTS.append("sigil")

    patch_etree_parse_rng()

    # =/ file open & path
    orig_file_path = odoo_misc_lib.file_path
    @functools.wraps(orig_file_path)
    def file_path(path: str, filter_ext: tuple[str, ...] = ('',), env = None, *, check_exists: bool = True) -> str:
        try:
            return orig_file_path(path, filter_ext, env, check_exists=check_exists)
        except FileNotFoundError:
            is_abs = os.path.isabs(path)
            normalized_path = os.path.normpath(os.path.normcase(path))
            normalized_path = normalized_path.removeprefix('addons' + os.sep)

            file_path_split = normalized_path.split(os.path.sep)
            if not is_abs and (module := sys.modules.get(f'odoo.addons.{file_path_split[0]}')):
                addons_paths = list(map(os.path.dirname, module.__path__))
            else:
                root_path = os.path.abspath(odoo_misc_lib.config.root_path)
                temporary_paths = env.transaction._Transaction__file_open_tmp_paths if env else []
                addons_paths = [*odoo.addons.__path__, root_path, *temporary_paths]

            parent_path = os.path.normpath(os.path.normcase(ROOT)) + os.sep
            if is_abs:
                fpath = normalized_path
            else:
                fpath = os.path.normpath(os.path.join(parent_path, normalized_path))
            if fpath.startswith(parent_path) and (
                # we check existence when asked or we have multiple paths to check
                # (there is one possibility for absolute paths)
                (not check_exists and (is_abs or len(addons_paths) == 1))
                or os.path.exists(fpath)
            ):
                return fpath
            raise
    _rebind_everywhere(orig_file_path, file_path)

    orig_file_open = odoo_misc_lib.file_open
    database_manager_files = {
        "web/static/src/public/database_manager.qweb.html",
        "web/static/src/public/database_manager.master_input.qweb.html",
        "web/static/src/public/database_manager.create_form.qweb.html",
    }
    @functools.wraps(orig_file_open)
    def file_open(name: str, *args, **kwargs):
        if name in database_manager_files:
            name = name.replace('web/', 'web_iantirta/')

        elif 'not_found_nodb.html' in name:
            name = f'{__file__}/../not_found_nodb.html'
            
        return orig_file_open(name, *args, **kwargs)
    _rebind_everywhere(orig_file_open, file_open)

    # =/ Router
    # orig_parse_config = config.parse_config
    # @functools.wraps(orig_parse_config)
    # def parse_config(*args, **kwargs):
    #     result = orig_parse_config(*args, **kwargs)
    #     swm = config["server_wide_modules"]
    #     if "web_iantirta" not in swm:
    #         swm.append("web_iantirta")
    #     return result
    # config.parse_config = parse_config

    patch_http_application()
