# from odoo import http


# class WebsiteIantirta(http.Controller):
#     @http.route('/website_iantirta/website_iantirta', auth='public')
#     def index(self, **kw):
#         return "Hello, world"

#     @http.route('/website_iantirta/website_iantirta/objects', auth='public')
#     def list(self, **kw):
#         return http.request.render('website_iantirta.listing', {
#             'root': '/website_iantirta/website_iantirta',
#             'objects': http.request.env['website_iantirta.website_iantirta'].search([]),
#         })

#     @http.route('/website_iantirta/website_iantirta/objects/<model("website_iantirta.website_iantirta"):obj>', auth='public')
#     def object(self, obj, **kw):
#         return http.request.render('website_iantirta.object', {
#             'object': obj
#         })

