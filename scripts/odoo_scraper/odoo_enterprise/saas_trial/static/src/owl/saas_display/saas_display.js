/** @odoo-module */

/* This file allows us to add our own components to the list, form and kanban views
by using the t-custom-slot='saas-display' set up in our override in controller
*/

import { ListController } from "@web/views/list/list_controller";
import { FormController } from "@web/views/form/form_controller";
import { KanbanController } from "@web/views/kanban/kanban_controller";

import { SaasUserSeats } from "@saas_trial/owl/saas_user_seats/saas_user_seats";

ListController.components.SaasUserSeats = SaasUserSeats;
FormController.components.SaasUserSeats = SaasUserSeats;
KanbanController.components.SaasUserSeats = SaasUserSeats;
