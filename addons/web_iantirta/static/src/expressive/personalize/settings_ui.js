import { Component, proxy, signal, t, useEffect, useListener, useProps } from "@odoo/owl";
import { _t } from "@web/core/l10n/translation";
import { registry } from "@web/core/registry";
import { useBus } from "@web/core/utils/hooks";
import { standardFieldProps } from "@web/views/fields/standard_field_props";
import { sendPalette } from "@web_iantirta/expressive/color/palette_preview";

/**
 * Richer controls than Odoo's defaults for the design mode's company fields (home_designer.xml), and the
 * phone preview of the real home.
 */

/** A selection as a radio group of visual tiles: kind "background" or "shape" (CSS draws the thumbnails). */
export class ChoiceTiles extends Component {
    static template = "web_iantirta.ChoiceTiles";
    // fallback: what an empty value means (shown as the choice), e.g. the company's default for a user setting.
    props = useProps({ ...standardFieldProps, kind: t.string(), fallback: t.string().optional() });

    get options() {
        return this.props.record.fields[this.props.name].selection;
    }

    get value() {
        return this.props.record.data[this.props.name] || this.props.fallback;
    }

    select(value) {
        if (!this.props.readonly) {
            this.props.record.update({ [this.props.name]: value });
        }
    }

    /** Radio-group keys: arrows move the choice and the focus, like native radios. */
    onKeydown(ev, index) {
        const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[ev.key];
        if (!step) {
            return;
        }
        ev.preventDefault();
        const next = (index + step + this.options.length) % this.options.length;
        this.select(this.options[next][0]);
        ev.currentTarget.parentElement.children[next].focus();
    }
}

registry.category("fields").add("md_choice_tiles", {
    component: ChoiceTiles,
    supportedTypes: ["selection"],
    extractProps: ({ options }) => ({ kind: options.kind || "shape", fallback: options.fallback }),
});

/** An integer as a slider with its value. */
export class Slider extends Component {
    static template = "web_iantirta.Slider";
    props = useProps({
        ...standardFieldProps,
        min: t.number(),
        max: t.number(),
        step: t.number(),
        unit: t.string(),
    });

    get value() {
        return this.props.record.data[this.props.name] || 0;
    }

    onInput(ev) {
        this.props.record.update({ [this.props.name]: parseInt(ev.target.value, 10) });
    }
}

registry.category("fields").add("md_slider", {
    component: Slider,
    supportedTypes: ["integer"],
    extractProps: ({ options }) => ({
        min: options.min ?? 0,
        max: options.max ?? 100,
        step: options.step ?? 1,
        unit: options.unit ?? "",
    }),
});

/** The phone screen the real home is rendered at, then scaled to fit. */
const SCREEN = [390, 844];
const PHONE_RING = 24; // the phone frame around the screen
const PAD = 16; // breathing room around the phone

/**
 * Design mode's phone preview: the real home (CE launcher / EE home menu) in an inert iframe in a phone
 * frame, fitted to its container and fed the unsaved settings from getValues() on every change
 * (home_settings.js applies them). Not a mock: what you see is the home.
 */
export class HomeFrame extends Component {
    static template = "web_iantirta.HomeFrame";
    props = useProps({ getValues: t.function() });
    frameRef = signal.ref();

    setup() {
        this.state = proxy({ ready: false });
        this.label = _t("Home screen preview");
        this.frameStyle = `width: ${SCREEN[0]}px; height: ${SCREEN[1]}px`;
        useListener(window, "message", (ev) => {
            if (ev.origin === location.origin && ev.source === this.frameRef()?.contentWindow && ev.data?.mdHomePreviewReady) {
                this.state.ready = true;
                sendPalette(ev.source);
            }
        });
        // The user's own icon choices change the menus: reload the frame to pick them up.
        useBus(this.env.bus, "MENUS:APP-CHANGED", () => {
            this.state.ready = false;
            // Not location.reload(): the router dropped md_home_preview from the frame's URL, and without it
            // the page refuses framing. The src attribute still carries it.
            const frame = this.frameRef();
            if (frame) {
                frame.src = frame.getAttribute("src");
            }
        });
        useEffect(() => {
            const values = this.props.getValues();
            if (this.state.ready) {
                this.frameRef()?.contentWindow?.postMessage({ mdHomePreview: values }, location.origin);
            }
        });
        // Fit the phone screen into the container around it.
        useEffect(() => {
            const frame = this.frameRef();
            if (!frame) {
                return;
            }
            const box = frame.parentElement;
            const host = box.parentElement;
            const fit = () => {
                const room = (size) => size - PAD * 2 - PHONE_RING;
                const scale = Math.max(Math.min(room(host.clientWidth) / SCREEN[0], room(host.clientHeight) / SCREEN[1]), 0.05);
                box.style.setProperty("--md-preview-scale", scale);
                box.style.width = `${Math.round(SCREEN[0] * scale) + PHONE_RING}px`;
                box.style.height = `${Math.round(SCREEN[1] * scale) + PHONE_RING}px`;
            };
            const observer = new ResizeObserver(fit);
            observer.observe(host);
            return () => observer.disconnect();
        });
    }
}
