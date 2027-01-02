from datetime import datetime, time, timedelta, timezone
from zoneinfo import ZoneInfo

from dateutil.relativedelta import relativedelta

from odoo import fields, models, api
from odoo.tools import LazyTranslate

from .types import NUMBERS_MAX

_lt = LazyTranslate(__name__)

MY_DAY_MAX = 24  # the home caps what it shows; the rest is in its "View all"

# Enterprise's Accounting moves an app's menus into its own; the emptied one is hidden.
MOVED_MENUS = {'account.menu_finance': 'accountant.menu_accounting'}

UNPAID = [('state', '=', 'posted'), ('payment_state', 'in', ('not_paid', 'partial'))]

# The cards, in their order on the home. None of these apps is a dependency: a card exists when its model does and
# the user may read it. Figures go through the user's own access rights (no sudo), so everyone sees their share.
#   model, domain   what is counted. Domains take the strings below (_md_domain): 'today', 'week', 'tomorrow', 'uid'.
#   month           date field: only this month's records, compared with last month up to the same day.
#   amount          monetary field to sum (the big figure, or with 'count' the line under it).
#   by              what gives the amount's currency: a currency field, or 'company_id' (amounts in company currency).
#   late            extra domain for "n late" under the figure.  alert: any record is one too many (shown in red).
#   units           (one, many): the line under an amount.  zero: that line when there is none.
#   groups          besides read access, one of these groups.
#   where_exists    clauses for fields that not every Odoo version has.
#   menu            its app (the user must see it), for the icon and the navbar.  actions: the first that exists gives the list's
#                   views (plain: only its search view, when its own list is grouped).
NUMBERS = {
    'sales_month': {
        'label': _lt("Sales this month"), 'model': 'sale.order', 'domain': [('state', '=', 'sale')], 'month': 'date_order',
        'amount': 'amount_untaxed', 'by': 'currency_id', 'menu': 'sale.sale_menu_root', 'actions': ['sale.action_orders'],
    },
    'quotations': {
        'label': _lt("Open quotations"), 'model': 'sale.order', 'domain': [('state', 'in', ('draft', 'sent'))],
        'amount': 'amount_untaxed', 'by': 'currency_id', 'count': True,
        'menu': 'sale.sale_menu_root', 'actions': ['sale.action_quotations'],
    },
    'overdue': {
        'label': _lt("Overdue invoices"), 'model': 'account.move', 'alert': True,
        'units': (_lt("1 invoice"), _lt("%s invoices")), 'zero': _lt("All paid"),
        'domain': [('move_type', '=', 'out_invoice'), ('invoice_date_due', '<', 'today'), *UNPAID],
        'amount': 'amount_residual_signed', 'by': 'company_id', 'menu': 'account.menu_finance',
        'actions': ['account.action_move_out_invoice_type'], 'context': {'default_move_type': 'out_invoice'},
    },
    'pipeline': {
        'label': _lt("Open pipeline"), 'model': 'crm.lead', 'units': (_lt("1 opportunity"), _lt("%s opportunities")),
        'domain': [('type', '=', 'opportunity'), ('stage_id.is_won', '=', False)],
        'amount': 'expected_revenue', 'by': 'company_id', 'menu': 'crm.crm_menu_root', 'actions': ['crm.crm_lead_action_pipeline'],
        'context': {'default_type': 'opportunity'},
    },
    'to_invoice': {
        'label': _lt("Orders to invoice"), 'model': 'sale.order', 'domain': [('invoice_status', '=', 'to invoice')], 'count': True,
        'menu': 'sale.sale_menu_root', 'actions': ['sale.action_orders_to_invoice', 'sale.action_orders'],
    },
    'invoiced_month': {
        'label': _lt("Invoiced this month"), 'model': 'account.move', 'month': 'invoice_date',
        'domain': [('move_type', 'in', ('out_invoice', 'out_refund')), ('state', '=', 'posted')],
        'amount': 'amount_untaxed_signed', 'by': 'company_id', 'menu': 'account.menu_finance',
        'actions': ['account.action_move_out_invoice_type'], 'context': {'default_move_type': 'out_invoice'},
    },
    'bills_due': {
        'label': _lt("Bills due this week"), 'model': 'account.move',
        'units': (_lt("1 bill"), _lt("%s bills")), 'zero': _lt("None due"),
        'domain': [('move_type', '=', 'in_invoice'), ('invoice_date_due', '<', 'week'), *UNPAID],
        'late': [('invoice_date_due', '<', 'today')], 'amount': 'amount_residual_signed', 'by': 'company_id', 'negative': True,
        'menu': 'account.menu_finance', 'actions': ['account.action_move_in_invoice_type'],
        'context': {'default_move_type': 'in_invoice'},
    },
    'leads_month': {
        'label': _lt("New leads this month"), 'model': 'crm.lead', 'domain': [], 'month': 'create_date', 'count': True,
        'menu': 'crm.crm_menu_root', 'actions': ['crm.crm_lead_all_leads'],
    },
    'rfqs': {
        'label': _lt("Open purchase requests"), 'model': 'purchase.order', 'domain': [('state', 'in', ('draft', 'sent'))],
        'amount': 'amount_untaxed', 'by': 'currency_id', 'count': True,
        'menu': 'purchase.menu_purchase_root', 'actions': ['purchase.purchase_rfq'],
    },
    'deliveries': {
        'label': _lt("Deliveries to do"), 'model': 'stock.picking', 'count': True,
        'domain': [('picking_type_code', '=', 'outgoing'), ('state', 'in', ('confirmed', 'waiting', 'assigned'))],
        'late': [('scheduled_date', '<', 'today')], 'menu': 'stock.menu_stock_root', 'actions': ['stock.action_picking_tree_outgoing'],
    },
    'tasks': {
        'label': _lt("My open tasks"), 'model': 'project.task', 'count': True,
        'domain': [('user_ids', 'in', 'uid'), ('is_closed', '=', False)], 'late': [('date_deadline', '<', 'today')],
        'where_exists': [('has_template_ancestor', '=', False), ('has_project_template', '=', False)], 'plain': True,
        'menu': 'project.menu_main_pm', 'actions': ['project.action_view_my_task'],
    },
    'tickets': {
        'label': _lt("My open tickets"), 'model': 'helpdesk.ticket', 'count': True,
        'domain': [('user_id', '=', 'uid'), ('stage_id.fold', '=', False)],
        'menu': 'helpdesk.menu_helpdesk_root', 'actions': ['helpdesk.helpdesk_ticket_action_main_my'],
    },
    'time_off': {
        'label': _lt("Time off to approve"), 'model': 'hr.leave', 'domain': [('state', 'in', ('confirm', 'validate1'))], 'count': True,
        'groups': 'hr_holidays.group_hr_holidays_user',
        'menu': 'hr_holidays.menu_hr_holidays_root', 'actions': ['hr_holidays.hr_leave_action_action_approve_department'],
    },
}


class ResUsers(models.Model):
    _inherit = 'res.users'

    md_color_scheme = fields.Selection(related='res_users_settings_id.md_color_scheme', readonly=False, user_writeable=True)
    md_expressive_layout = fields.Boolean(related='res_users_settings_id.md_expressive_layout', readonly=False, user_writeable=True)
    md_motion = fields.Selection(related='res_users_settings_id.md_motion', readonly=False, user_writeable=True)
    md_motion_speed = fields.Selection(related='res_users_settings_id.md_motion_speed', readonly=False, user_writeable=True)
    md_cursor = fields.Selection(related='res_users_settings_id.md_cursor', readonly=False, user_writeable=True)
    md_nearby = fields.Selection(related='res_users_settings_id.md_nearby', readonly=False, user_writeable=True)
    md_density = fields.Selection(related='res_users_settings_id.md_density', readonly=False, user_writeable=True)
    md_contrast = fields.Selection(related='res_users_settings_id.md_contrast', readonly=False, user_writeable=True)
    md_text_size = fields.Selection(related='res_users_settings_id.md_text_size', readonly=False, user_writeable=True)
    md_numbers_pos = fields.Selection(related='res_users_settings_id.md_numbers_pos', readonly=False, user_writeable=True)
    md_today_pos = fields.Selection(related='res_users_settings_id.md_today_pos', readonly=False, user_writeable=True)
    md_pinned_pos = fields.Selection(related='res_users_settings_id.md_pinned_pos', readonly=False, user_writeable=True)
    md_recent_pos = fields.Selection(related='res_users_settings_id.md_recent_pos', readonly=False, user_writeable=True)
    md_panel_side = fields.Selection(related='res_users_settings_id.md_panel_side', readonly=False, user_writeable=True)
    md_arrange = fields.Selection(related='res_users_settings_id.md_arrange', readonly=False, user_writeable=True)
    md_section_order = fields.Char(related='res_users_settings_id.md_section_order', readonly=False, user_writeable=True)
    md_today_show = fields.Selection(related='res_users_settings_id.md_today_show', readonly=False, user_writeable=True)
    md_pinned_records = fields.Json(related='res_users_settings_id.md_pinned_records', readonly=False, user_writeable=True)

    @api.model
    def md_my_day(self):
        """The "Today" row of the home screens: overdue activities, today's meetings, then activities due today
        (activities need mail, meetings calendar; neither is a dependency). {items, counts}: items {key, model, id,
        name, what, app_id, kind: 'overdue' | 'event' | 'today', start (UTC, events), allday (events)}, at most
        MY_DAY_MAX; counts {overdue, event, today}: the totals. The user's md_today_show picks activities, meetings or both.
        Activity items carry activity_id (Done)."""
        show = self.env.user.res_users_settings_id.md_today_show or 'all'
        today = fields.Date.context_today(self)
        overdue, events, due = [], [], []
        counts = {'overdue': 0, 'event': 0, 'today': 0}
        if 'mail.activity' in self.env and show != 'meetings':
            Activity = self.env['mail.activity']
            domain = [('user_id', '=', self.env.uid), ('date_deadline', '<=', today),
                      ('res_model', '!=', False), ('res_id', '!=', 0)]
            if 'calendar_event_id' in Activity._fields:
                domain.append(('calendar_event_id', '=', False))  # the meeting itself is listed
            counts['overdue'] = Activity.search_count(domain + [('date_deadline', '<', today)])
            counts['today'] = Activity.search_count(domain + [('date_deadline', '=', today)])
            for act in Activity.search(domain, order='date_deadline, id', limit=MY_DAY_MAX):
                (overdue if act.date_deadline < today else due).append({
                    'key': f'a{act.id}', 'activity_id': act.id, 'model': act.res_model, 'id': act.res_id, 'name': act.res_name or '',
                    'what': act.summary or act.activity_type_id.name or '',
                    'kind': 'overdue' if act.date_deadline < today else 'today',
                })
        if 'calendar.event' in self.env and show != 'activities':
            local = fields.Datetime.context_timestamp(self, fields.Datetime.now())
            start = local.replace(hour=0, minute=0, second=0, microsecond=0)
            utc = lambda dt: dt.astimezone(timezone.utc).replace(tzinfo=None)
            partner = self.env.user.partner_id.id
            domain = [
                ('start', '<', utc(start + timedelta(days=1))), ('stop', '>', utc(start)),
                ('attendee_ids', 'any', [('partner_id', '=', partner), ('state', '!=', 'declined')]),
            ]
            counts['event'] = self.env['calendar.event'].search_count(domain)
            for event in self.env['calendar.event'].search(domain, order='start', limit=MY_DAY_MAX):
                events.append({'key': f'e{event.id}', 'model': 'calendar.event', 'id': event.id, 'name': event.name, 'what': '',
                               'kind': 'event', 'start': fields.Datetime.to_string(event.start),
                               'allday': event.allday})
        items = (overdue + events + due)[:MY_DAY_MAX]
        apps = self._md_apps_of({i['model'] for i in items})
        for item in items:
            item['app_id'] = apps.get(item['model'], False)
        return {'items': items, 'counts': counts}

    def _md_apps_of(self, models):
        """{model: app (root menu) id}, through the user's menus opening a window action on the model."""
        actions = self.env['ir.actions.act_window'].sudo().search([('res_model', 'in', list(models))], order='id')
        menus = self.env['ir.ui.menu'].search([('action', 'in', [f'{a._name},{a.id}' for a in actions])])
        app_of_action = {menu.action.id: int(menu.parent_path.split('/')[0]) for menu in menus}
        apps = {}
        for action in actions:
            if action.id in app_of_action:
                apps.setdefault(action.res_model, app_of_action[action.id])
        return apps

    md_numbers = fields.Char(related='res_users_settings_id.md_numbers', readonly=False, user_writeable=True)

    @api.model
    def _md_numbers_available(self):
        """The cards this user can have: [{key, label, menu}], in order. Access checks only, no query on the data."""
        visible = self.env['ir.ui.menu']._visible_menu_ids()  # cached

        def app(xmlid):
            for candidate in (MOVED_MENUS.get(xmlid), xmlid):
                menu = candidate and self.env.ref(candidate, raise_if_not_found=False)
                if menu and menu.id in visible:
                    return candidate
        return [
            {'key': key, 'label': self.env._(spec['label']), 'menu': menu}
            for key, spec in NUMBERS.items()
            if spec['model'] in self.env and self.env[spec['model']].has_access('read')
            and (menu := app(spec['menu'])) and (not spec.get('groups') or self.env.user.has_groups(spec['groups']))
        ]

    def _md_day_start(self, day):
        """Midnight of `day` for the user, as Odoo stores datetimes (naive UTC)."""
        local = datetime.combine(day, time.min, tzinfo=ZoneInfo(self.env.user.tz or 'UTC'))
        return local.astimezone(timezone.utc).replace(tzinfo=None)

    def _md_domain(self, model, domain):
        """A NUMBERS domain with its words replaced by today's values, in the type of the field compared."""
        today = fields.Date.context_today(self)
        days = {'today': today, 'week': today + timedelta(days=7)}

        def value(name, val):
            if val == 'uid':
                return [self.env.uid] if name == 'user_ids' else self.env.uid
            if val in days:
                return self._md_day_start(days[val]) if model._fields[name].type == 'datetime' else days[val]
            return val
        return [(name, op, value(name, val) if isinstance(val, str) else val) for name, op, val in domain]

    def _md_month(self, model, name, start, end):
        """[start, end) on a date or datetime field."""
        if model._fields[name].type == 'datetime':
            start, end = self._md_day_start(start), self._md_day_start(end)
        return [(name, '>=', start), (name, '<', end)]

    def _md_measure(self, spec, domain):
        """(count, total in the active company's currency) of the records."""
        model = self.env[spec['model']]
        if not spec.get('amount'):
            return model.search_count(domain), 0.0
        company, today = self.env.company, fields.Date.context_today(self)
        count = total = 0
        for by, amount, nb in model._read_group(domain, [spec['by']], [f"{spec['amount']}:sum", '__count']):
            currency = by.currency_id if spec['by'] == 'company_id' else by
            count += nb
            total += (currency or company.currency_id)._convert(amount or 0.0, company.currency_id, company, today)
        return count, -total if spec.get('negative') else total

    @api.model
    def md_home_numbers(self, keys):
        """{key: {value, currency_id (false: value is a count), count, amount (false: none), month (compared with last
        month), trend (% vs last month, null: nothing to compare with), text (the count in words), late, alert}} for the
        cards asked for that the user can have."""
        available = {number['key'] for number in self._md_numbers_available()}
        today = fields.Date.context_today(self)
        month = today.replace(day=1)
        before = month - relativedelta(months=1)
        result = {}
        for key in [key for key in keys if key in available][:NUMBERS_MAX]:
            spec = NUMBERS[key]
            model = self.env[spec['model']]
            domain = self._md_domain(model, spec['domain'] + [c for c in spec.get('where_exists', []) if c[0] in model._fields])
            trend = None
            if spec.get('month'):
                # Up to the same day of last month: a month that has just begun isn't compared with a whole one.
                until = min(before + (today - month) + timedelta(days=1), month)
                old = self._md_measure(spec, domain + self._md_month(model, spec['month'], before, until))
                domain += self._md_month(model, spec['month'], month, month + relativedelta(months=1))
            count, amount = self._md_measure(spec, domain)
            value = count if spec.get('count') else amount
            if spec.get('month'):
                old = old[0] if spec.get('count') else old[1]
                trend = round((value - old) / abs(old) * 100) if old else None
            text = ''
            if not count and spec.get('zero'):
                text = self.env._(spec['zero'])
            elif spec.get('units'):
                one, many = spec['units']
                text = self.env._(one) if count == 1 else self.env._(many) % count
            currency_id = self.env.company.currency_id.id
            result[key] = {
                'value': value, 'currency_id': False if spec.get('count') else currency_id, 'count': count, 'text': text,
                'amount': {'value': amount, 'currency_id': currency_id} if spec.get('amount') else False, 'trend': trend,
                'month': bool(spec.get('month')),
                'late': model.search_count(domain + self._md_domain(model, spec['late'])) if spec.get('late') else 0,
                'alert': bool(spec.get('alert') and count),
            }
        return result

    @api.model
    def md_home_number_action(self, key):
        """The list behind a card: {action, filter}. The condition is a search filter, so it shows and can be removed."""
        if key not in {number['key'] for number in self._md_numbers_available()}:
            return False
        spec = NUMBERS[key]
        model = self.env[spec['model']]
        domain = self._md_domain(model, spec['domain'] + [c for c in spec.get('where_exists', []) if c[0] in model._fields])
        if spec.get('month'):
            month = fields.Date.context_today(self).replace(day=1)
            domain += self._md_month(model, spec['month'], month, month + relativedelta(months=1))
        action = {'type': 'ir.actions.act_window', 'name': self.env._(spec['label']), 'res_model': spec['model'], 'views': [(False, 'list'), (False, 'form')]}
        for xmlid in spec['actions']:
            if self.env.ref(xmlid, raise_if_not_found=False):
                native = self.env['ir.actions.act_window']._for_xml_id(xmlid)
                views = sorted(native['views'], key=lambda view: view[1] != 'list')  # the list first
                if spec.get('plain'):
                    views = action['views']
                # Its own name: after a reload the page is that action again, without the card's filter.
                action.update({'id': native['id'], 'name': native['name'], 'views': views, 'search_view_id': native['search_view_id'], 'help': native['help']})
                break
        # Not the action's own context: its default filters would narrow the list further than the figure.
        action.update({'context': spec.get('context', {}), 'domain': []})
        clause = [(name, op, fields.Datetime.to_string(val) if isinstance(val, datetime) else fields.Date.to_string(val)
                   if hasattr(val, 'year') else val) for name, op, val in domain]
        return {'action': action, 'filter': {'description': self.env._(spec['label']), 'domain': clause}}
