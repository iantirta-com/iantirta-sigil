{
    'name': "Mail Iantirta",
    'summary': "Patch Discuss",
    'author': "iantirta.com",
    'website': "https://www.iantirta.com",
    'category': 'Hidden',
    'version': '0.1',
    "license": "Other OSI approved licence",
    'depends': ['base', 'mail'],
    'auto_install': True,
    'assets': {
        'web.assets_backend': [
            'mail_iantirta/static/src/core/common/**/*',
            'mail_iantirta/static/src/**/web/**/*',
        ],
        'web.assets_backend_lazy': [
            'mail_iantirta/static/src/views/web/activity/**',
        ],
    },
    'data': [
        # 'security/ir.model.access.csv',
        'data/res_partner_data.xml',
        'views/templates.xml',
    ],
    # only loaded in demonstration mode
    'demo': [
        'demo/demo.xml',
    ],
}

