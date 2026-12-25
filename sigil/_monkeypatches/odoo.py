
import io
import os
from pathlib import Path

import odoo
import odoo.release
from lxml import etree
from odoo.tools import convert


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


def patch_database_manager():
    ori_file_open = odoo.tools.misc.file_open

    database_manager_files = {
        "web/static/src/public/database_manager.qweb.html",
        "web/static/src/public/database_manager.master_input.qweb.html",
        "web/static/src/public/database_manager.create_form.qweb.html",
    }

    def patch_file_open(name: str, *args, **kwargs):
        if name in database_manager_files:
            name = name.replace('web/', 'web_iantirta/')
        return ori_file_open(name, *args, **kwargs)

    odoo.tools.misc.file_open = patch_file_open


def patch_module():
    odoo.release.author = "iantirta.com"
    # odoo.release.author_email = 'info@iantirta.com'
    convert.xml_import.DATA_ROOTS.append("sigil")
    patch_etree_parse_rng()
    patch_database_manager()
