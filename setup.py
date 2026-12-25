#!/usr/bin/env python
# -*- coding: utf-8 -*-
# ruff: noqa: F821
# (ruff don't see read variables from release.py)

from setuptools import find_namespace_packages, setup
from os.path import join, dirname


exec(open(join(dirname(__file__), 'sigil/release.py'), 'rb').read())  # Load release variables
lib_name = 'sigil'

setup(
    name='sigil',
    version=version,
    description=description,
    long_description=long_desc,
    url=url,
    author=author,
    author_email=author_email,
    classifiers=[c for c in classifiers.split('\n') if c],
    license=license,
    scripts=['setup/sigil'],
    packages=find_namespace_packages(),
    package_dir={'%s' % lib_name: 'sigil'},
    include_package_data=True,
    python_requires='>=' + ".".join(map(str, MIN_PY_VERSION)),
)
