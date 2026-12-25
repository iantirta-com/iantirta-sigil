{  # noqa: B018
    'name': "web_iantirta",
    'summary': "Short (1 phrase/line) summary of the module's purpose",
    'description': """
Long description of module's purpose
    """,
    'author': "iantirta.com",
    'website': "https://www.iantirta.com",
    'category': 'Hidden',
    'version': '0.1',
    "license": "Other OSI approved licence",
    'depends': ['web', 'base_setup'],
    'auto_install': True,
    'assets': {
        'web._assets_primary_variables': [
            ('before', 'web/static/src/scss/primary_variables.scss',
                'web_iantirta/static/src/scss/m3.variables.scss'),
            ('before', 'web/static/src/scss/primary_variables.scss',
                'web_iantirta/static/src/scss/primary_variables.scss'),
            ('after', 'web/static/src/scss/primary_variables.scss',
                'web_iantirta/static/src/**/*.variables.scss'),
        ],
        'web._assets_secondary_variables': [
            ('prepend', 'web_iantirta/static/src/scss/secondary_variables.scss'),
        ],
        'web._assets_backend_helpers': [
            ('prepend', 'web_iantirta/static/src/scss/bootstrap_overridden.scss'),
        ],
        'web.assets_backend': [
            'web_iantirta/static/src/webclient/**/*',
            'web_iantirta/static/src/search/**/*',
            'web_iantirta/static/src/views/**/*',
        ],
        'web._assets_core': [
            'web_iantirta/static/src/core/**/*',
        ],
        'web.assets_frontend': [
            'web_iantirta/static/src/core/**/*',
            "web_iantirta/static/src/login.scss",
            ("remove", "web_iantirta/static/src/core/notebook/*"),
        ],
    },
    'data': [
        'data/res_company_data.xml',
        'data/res_partner_data.xml',
        'views/webclient_templates.xml',
        "views/res_users_identitycheck_views.xml",
        'views/res_config_settings_views.xml',
    ],
    'demo': [
        'demo/res_users_demo.xml',
        'demo/res_currency_demo.xml',
        'demo/res_partner_demo.xml',
    ],
    # "pre_init_hook": "apply_hook",
    # "post_init_hook": "apply_hook",
}

