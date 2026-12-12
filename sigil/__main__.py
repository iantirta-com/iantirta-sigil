import _monkeypatches

_monkeypatches.patch_init()

import odoo.cli as odoo_cli

if __name__ == "__main__":
    odoo_cli.main()
