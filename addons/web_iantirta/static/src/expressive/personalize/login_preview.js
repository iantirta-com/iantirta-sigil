import { Component, proxy, signal, t, useEffect, useListener, useProps } from "@odoo/owl";
import { _t } from "@web/core/l10n/translation";

const PHONE_BREAKPOINT = 768;

/**
 * The real sign-in page (/web/login, logged in or not) in an inert same-origin iframe, laid out at a
 * virtual screen size that fills its box and scaled to fit. It gets the unsaved background by
 * postMessage (static/src/login/login_preview.js applies it). Not a mock: it is the page.
 */
export class LoginPreviewFrame extends Component {
    static template = "web_iantirta.LoginPreviewFrame";
    props = useProps({ getValues: t.function(), device: t.string().optional() }); // device: "desktop" | "phone"; unset = by viewport
    rootRef = signal.ref();
    frameRef = signal.ref();

    setup() {
        this.state = proxy({ ready: false });
        this.label = _t("Sign-in page preview");
        useListener(window, "message", (ev) => {
            if (ev.origin === location.origin && ev.source === this.frameRef()?.contentWindow && ev.data?.mdLoginPreviewReady) {
                this.state.ready = true;
            }
        });
        useEffect(() => {
            const values = this.props.getValues();
            if (this.state.ready) {
                this.frameRef()?.contentWindow?.postMessage({ mdLoginPreview: values }, location.origin);
            }
        });
        // Virtual screen = the box scaled up: a phone-width page on small screens or when asked, desktop otherwise.
        useEffect(() => {
            const [box, frame] = [this.rootRef(), this.frameRef()];
            if (!box || !frame) {
                return;
            }
            const fit = () => {
                const phone = (this.props.device || (window.innerWidth < PHONE_BREAKPOINT ? "phone" : "desktop")) === "phone";
                const width = phone ? 390 : 1280;
                const scale = box.clientWidth / width;
                frame.style.width = `${width}px`;
                frame.style.height = `${box.clientHeight / scale}px`;
                frame.style.scale = scale;
            };
            const observer = new ResizeObserver(fit);
            observer.observe(box);
            return () => observer.disconnect();
        });
    }
}
