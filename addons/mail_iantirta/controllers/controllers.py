# from odoo import http


# class MailIantirta(http.Controller):
#     @http.route('/mail_iantirta/mail_iantirta', auth='public')
#     def index(self, **kw):
#         return "Hello, world"

#     @http.route('/mail_iantirta/mail_iantirta/objects', auth='public')
#     def list(self, **kw):
#         return http.request.render('mail_iantirta.listing', {
#             'root': '/mail_iantirta/mail_iantirta',
#             'objects': http.request.env['mail_iantirta.mail_iantirta'].search([]),
#         })

#     @http.route('/mail_iantirta/mail_iantirta/objects/<model("mail_iantirta.mail_iantirta"):obj>', auth='public')
#     def object(self, obj, **kw):
#         return http.request.render('mail_iantirta.object', {
#             'object': obj
#         })

