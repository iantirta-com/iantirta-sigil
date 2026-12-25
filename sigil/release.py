
import sigil
from os.path import join, dirname

exec(open(join(sigil.ROOT, '.odoo/odoo/release.py'), 'rb').read())  # Load release variables


classifiers = """Development Status :: 5 - Production/Stable

Programming Language :: Python
"""
url = 'https://www.iantirta.com'
author = 'Iantirta.com'
author_email = 'ian@iantirta.com'

nt_service_name = "sigil-server-" + series.replace('~','-')
