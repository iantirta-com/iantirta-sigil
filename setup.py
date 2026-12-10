#!/usr/bin/env python
# -*- coding: utf-8 -*-
# ruff: noqa: F821
# (ruff don't see read variables from release.py)

from setuptools import find_namespace_packages, setup
from os.path import join, dirname


exec(open(join(dirname(__file__), 'sigil/.odoo', 'odoo', 'release.py'), 'rb').read())  # Load release variables
lib_name = 'sigil'

setup(
    name='sigil',
    version=version,
    long_description=long_desc,
    python_requires='>=' + ".".join(map(str, MIN_PY_VERSION)),
)
