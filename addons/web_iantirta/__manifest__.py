{  # noqa: B018
    'name': "web_iantirta",
    'summary': "Patch Odoo Framework.",
    'author': "iantirta.com",
    'website': "https://www.iantirta.com",
    'category': 'Hidden',
    'version': '0.1',
    'uninstall_hook': 'uninstall_hook',
    "license": "Other OSI approved licence",
    'depends': ['web', 'base_setup'],
    'auto_install': True,
    'assets': {
        'web._assets_primary_variables': [
            ('before', 'web/static/src/scss/primary_variables.scss',
                'web_iantirta/static/src/scss/m3_palette.scss'),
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
            'web_iantirta/static/src/scss/fonts.scss',
            'web_iantirta/static/src/scss/tokens.scss',
            'web_iantirta/static/src/scss/home_backgrounds.scss',
            'web_iantirta/static/src/scss/typography.scss',
            'web_iantirta/static/src/components/**/*',
            'web_iantirta/static/src/webclient/color_scheme/**/*',
            'web_iantirta/static/src/webclient/**/*',
            # 'web_iantirta/static/src/search/**/*',
            'web_iantirta/static/src/views/**/*',
            # Expressive layout (per-user toggle): everything scoped under body.o_md_expressive / isExpressive().
            'web_iantirta/static/src/expressive/**/*',
            # *.variables.scss are already in web._assets_primary_variables; append skips them here.
            # Point of Sale backend dashboard (pos.config kanban); harmless without point_of_sale.
            'web_iantirta/static/src/pos/backend/*.scss',
        ],
        # Sign-in pages (web.login_layout); scoped under body.o_md_login, website pages untouched.
        'web.assets_frontend': [
            'web_iantirta/static/src/scss/home_backgrounds.scss',
            'web_iantirta/static/src/login/login.scss',
            'web_iantirta/static/src/login/login_preview.js',
            "web_iantirta/static/src/public/**/*",
        ],
        # 'web.assets_frontend': [
        #     'web_iantirta/static/src/scss/home_backgrounds.scss',
        #     'web_iantirta/static/src/core/**/*',
        #     "web_iantirta/static/src/public/**/*",
        #     ("remove", "web_iantirta/static/src/core/notebook/*"),
        # ],
        'web._assets_core': [
            'web_iantirta/static/src/core/**/*',
        ],
        # Point of Sale UI: our primary variables already reach it via web._assets_helpers;
        # add the CSS tokens, Roboto and the POS skin (light only, POS has no dark mode).
        'point_of_sale._assets_pos': [
            'web_iantirta/static/src/scss/fonts.scss',
            'web_iantirta/static/src/scss/tokens.scss',
            'web_iantirta/static/src/components/motion/motion.scss',
            'web_iantirta/static/src/pos/*.scss',
        ],
        # ========= Dark Mode =========
        # Dark bundles recompile everything with $md-scheme: 'dark'. Community has
        # no dark variables at all (web.dark_mode_variables is web_enterprise's),
        # so community_dark/ ports the needed ones.
        'web_iantirta.dark_mode_variables': [
            # web._assets_primary_variables
            ('before', 'web_iantirta/static/src/scss/primary_variables.scss',
             'web_iantirta/static/src/scss/primary_variables.dark.scss'),
            ('after', 'web_iantirta/static/src/scss/primary_variables.scss',
             'web_iantirta/static/src/scss/community_dark/primary_variables.dark.scss'),
            # web._assets_secondary_variables
            ('before', 'web_iantirta/static/src/scss/secondary_variables.scss',
             'web_iantirta/static/src/scss/community_dark/secondary_variables.dark.scss'),
            # web._assets_helpers / web._assets_backend_helpers
            ('after', 'web/static/lib/bootstrap/scss/_functions.scss',
             'web_iantirta/static/src/scss/community_dark/bs_functions_overridden.dark.scss'),
            ('before', 'web_iantirta/static/src/scss/bootstrap_overridden.scss',
             'web_iantirta/static/src/scss/community_dark/bootstrap_overridden.dark.scss'),
        ],
        'web.assets_web_dark': [
            ('include', 'web_iantirta.dark_mode_variables'),
            # First components/<area>/<area>.dark.scss: add its glob here and a matching remove in web.assets_backend.
        ],
        'web.assets_backend_lazy_dark': [
            ('include', 'web_iantirta.dark_mode_variables'),
        ],
    },
    'data': [
        'data/res_company_data.xml',
        'data/res_partner_data.xml',
        'views/webclient_templates.xml',
        "views/res_users_identitycheck_views.xml",
        'views/res_config_settings_views.xml',
        'views/res_users_views.xml',
    ],
    'demo': [
        'demo/res_users_demo.xml',
        'demo/res_currency_demo.xml',
        'demo/res_partner_demo.xml',
    ],
}

