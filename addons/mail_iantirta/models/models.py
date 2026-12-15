# from odoo import models, fields, api


# class mail_iantirta(models.Model):
#     _name = 'mail_iantirta.mail_iantirta'
#     _description = 'mail_iantirta.mail_iantirta'

#     name = fields.Char()
#     value = fields.Integer()
#     value2 = fields.Float(compute="_value_pc", store=True)
#     description = fields.Text()
#
#     @api.depends('value')
#     def _value_pc(self):
#         for record in self:
#             record.value2 = float(record.value) / 100

