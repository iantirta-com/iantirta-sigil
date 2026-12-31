/** @odoo-module **/

import {
    Component,
    onWillStart,
    onWillDestroy,
    onMounted,
    onPatched,
    useProps,
    useState,
    useRef,
    signal,
} from "@odoo/owl";
import { _t } from "@web/core/l10n/translation";
import {
    RollingReleaseDialog,
    RollingReleaseConfirmUpgradeDialog,
} from "./rolling_release_dialog";
import { session } from "@web/session";
import { useService, saas_version_check, rpc } from "@saas_trial/owl/saas_compat";
import { getRRInfo } from "@saas_trial/owl/saas_service";


const useOwl3Signal = useRef === undefined;

export class RollingReleaseSystray extends Component {
    static template = useOwl3Signal ? "saas_trial.RollingReleaseSystrayOwl3" : "saas_trial.RollingReleaseSystray";
    props = saas_version_check(19, 4) ? useProps() : /* owl2 */ this.props;

    setup() {
        super.setup();
        this.dialog = useService("dialog");
        this.rootRef = useOwl3Signal ? signal.ref() : useRef("root");
        this.state = useState({
            open: false,
            upgradeAvailable: false,
            rr_upgrade_lock: false,
        });

        onWillStart(async ({ abortSignal } = {}) => {
            this.rr = await getRRInfo({ abortSignal });
            this.fetchSaasTrialRRInfo();
            this.setOpenState();
        });

        // Set up auto-close on user click outside on the component
        // OWL compat: manually add listener and remove it upon destroy
        const onWindowClicked = this.onWindowClicked.bind(this);
        window.addEventListener("click", onWindowClicked, { capture: true});
        onWillDestroy(() => window.removeEventListener("click", onWindowClicked, { capture: true}));

        // Set up UI active element related behavior
        this.ui = useService("ui");
        onMounted(() => this.myActiveEl = this.ui.activeElement);
        onPatched(() => this.myActiveEl = this.ui.activeElement);
    }

    fetchSaasTrialRRInfo() {
        this.state.upgradeAvailable = (
            (this.rr.state === "rolling_release_available") ||
            (this.rr.state === "rolling_release_warning") ||
            ((this.rr.state === "failed") && (!!this.rr.rr_forced_date))
        );
        this.state.rr_upgrade_lock = this.rr.rr_upgrade_lock;
    }

    setOpenState() {
        const notificationKey = "rr.notification.popup";
        let rrNotificationStorage;
        try {
            rrNotificationStorage = JSON.parse(localStorage.getItem(notificationKey)) || {};
        } catch {
            // Ignore unexpected values
            rrNotificationStorage = {};
        }
        // cleanup local storage
        for (const version of Object.keys(rrNotificationStorage)) {
            const versionMatch = version.match(/^(?:saas[-~])?(?<major>\d+)\.(?<minor>\d+)$/);
            if (!versionMatch || saas_version_check(parseInt(versionMatch.groups.major), parseInt(versionMatch.groups.minor))) {
                delete rrNotificationStorage[version];
            }
        }
        if (this.state.upgradeAvailable && this.rr.is_admin)
        {
            const isForcedRR = !!this.rr.rr_forced_date;
            const maxForcePopups = 5;
            const currentUserId = session.uid;
            let firstAppearance, daysOffset;
            try {
                const {first_appearance, days} = rrNotificationStorage[this.rr.target_version][currentUserId];
                const parsed = luxon.DateTime.fromMillis(first_appearance);
                firstAppearance = parsed.isValid ? parsed : luxon.DateTime.now();
                daysOffset = parseInt(days) || 0;
            } catch {
                // No usable stored state -> We show the popup
                firstAppearance = luxon.DateTime.now();
                daysOffset = 0;
            }

            if (isForcedRR || daysOffset < maxForcePopups) {
                const nextPopupTimeDiff = firstAppearance.plus({days: daysOffset}).diffNow();
                if (nextPopupTimeDiff.get('milliseconds') <= 0) {
                    daysOffset = daysOffset - nextPopupTimeDiff.shiftTo('days','milliseconds').get('days') + 1;
                    rrNotificationStorage[this.rr.target_version] = rrNotificationStorage[this.rr.target_version] || {};
                    rrNotificationStorage[this.rr.target_version][currentUserId] = {'first_appearance': firstAppearance.ts, 'days': daysOffset};
                    this.state.open = true;
                }
            }
        }
        if (Object.keys(rrNotificationStorage).length == 0){
            localStorage.removeItem(notificationKey);
        } else {
            localStorage.setItem(notificationKey, JSON.stringify(rrNotificationStorage));
        }
    }

    onWindowClicked(ev) {
        if (!this.state.open) {
            return false;
        }

        // Return if it's a different ui active element
        // (ex. when the upgrade confirmation modal is open)
        if (this.ui.activeElement !== this.myActiveEl) {
            return;
        }

        // Close if user clicked outside the component
        const rootEl = useOwl3Signal ? this.rootRef() : this.rootRef.el;
        const gotClickedInside = rootEl.contains(ev.target);
        if (!gotClickedInside) {
            this.state.open = false;
        }
    }

    onToggleDropdown() {
        this.state.open = !this.state.open;
    }

    onUpgradeNow() {
        const self = this;
        this.dialog.add(RollingReleaseConfirmUpgradeDialog, {
            confirm: async () => {
                const result = await self._rrUpgradeProduction();
                if (result !== false) {
                    // if upgradeNow call succeeded, auto-close the RR systray.
                    self.state.open = false;
                }
            },
            // closing the dialog or clicking on the cancel button also
            // close the RR systray
            cancel: () => {
                self.state.open = false;
            },
        });
    }

    async onUpgradeDismiss() {
        await this._rrUpgradeDismiss();
        this.state.open = false;
    }

    /**
     * Request a production upgrade for the current database
     * @returns Boolean
     */
    async _rrUpgradeProduction() {
        const result = await rpc('/saas_trial/rr/production_upgrade', {});
        const successfullyRequested = result.requested === true;
        const dialogProps = {
            title: _t("Upgrade confirmation"),
        };
        if (successfullyRequested) {
            dialogProps.body = _t(
                "Production upgrade requested successfully! " +
                "All users will be logged off. " +
                "Sit back and have a cup of tea while we upgrade your database! " +
                "After the upgrade, you'll be able to work with the new " +
                "Odoo version! 🎉"
            );
            // hide panel after successful uupgrade request
            this.state.upgradeAvailable = false;
        } else {
            dialogProps.body = result.error || _t("Production upgrade request failed.");
        }
        this.dialog.add(RollingReleaseDialog, dialogProps);
        return successfullyRequested;
    }

    /**
     * Dismiss upgrade to the next version
     * (only for databases which are currently on a LTS version)
     * @returns Boolean
     */
    async _rrUpgradeDismiss() {
        await rpc('/saas_trial/rr/dismiss', {});
        // always hide panel after dismissing upgrade
        this.state.upgradeAvailable = false;
        return true;
    }
}
if (!saas_version_check(19, 4)) {
    RollingReleaseSystray.props = {};
}
