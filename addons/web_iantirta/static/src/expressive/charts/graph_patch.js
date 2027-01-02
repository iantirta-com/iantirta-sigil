import { registry } from "@web/core/registry";
import { patch } from "@web/core/utils/patch";
import { isExpressive } from "@web_iantirta/expressive/core/expressive";
import { getAppColors } from "@web_iantirta/expressive/color/app_color_service";

/**
 * M3 charts for the graph view. GraphRenderer lives in the lazy bundle (web.assets_backend_lazy),
 * so it is patched when the lazy bundle registers the "graph" view, not imported.
 */
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
// Spatial default spring (damping .8, stiffness 380), as a Chart.js easing over its settle time.
const SPRING_MS = 412;
const W0 = Math.sqrt(380);
const ZW = 0.8 * W0;
const WD = W0 * Math.sqrt(1 - 0.8 * 0.8);
const spring = (p) =>
    p >= 1 ? 1 : 1 - Math.exp((-ZW * p * SPRING_MS) / 1000) * (Math.cos((WD * p * SPRING_MS) / 1000) + (ZW / WD) * Math.sin((WD * p * SPRING_MS) / 1000));

function role(name) {
    return (
        getAppColors().roles?.[name] ||
        getComputedStyle(document.documentElement).getPropertyValue(`--md-sys-color-${name}`).trim()
    );
}

function palette() {
    const chart = getAppColors().chart;
    return chart?.length ? chart : [role("primary"), role("tertiary"), role("secondary")];
}
const colorAt = (i) => {
    const p = palette();
    return p[i % p.length];
};
const withAlpha = (hex, a) => (/^#[0-9a-f]{6}$/i.test(hex) ? hex + Math.round(a * 255).toString(16).padStart(2, "0") : hex);

function font(style) {
    const s = getComputedStyle(document.body);
    return {
        family: s.fontFamily,
        size: parseFloat(s.getPropertyValue(`--md-sys-typescale-${style}-size`)) || 12,
        weight: s.getPropertyValue(`--md-sys-typescale-${style}-weight`).trim() || 500,
    };
}

function patchRenderer(Renderer) {
    patch(Renderer.prototype, {
        getChartConfig() {
            const config = super.getChartConfig(...arguments);
            if (isExpressive()) {
                // Odoo draws line grids on top with a fixed color; ours sit below the soft fill.
                delete config.plugins;
                const easing = window.Chart?.helpers?.easingEffects;
                if (easing && !easing.mdSpring) {
                    easing.mdSpring = spring;
                }
            }
            return config;
        },
        getBarChartData() {
            const data = super.getBarChartData(...arguments);
            if (isExpressive()) {
                const { stacked } = this.model.metaData;
                data.datasets.forEach((dataset, i) => {
                    if (dataset.type === "line") {
                        return; // Odoo's line overlay (comparison/target)
                    }
                    Object.assign(dataset, {
                        backgroundColor: colorAt(i),
                        hoverBackgroundColor: colorAt(i),
                        borderRadius: stacked ? 6 : { topLeft: 12, topRight: 12, bottomLeft: 4, bottomRight: 4 },
                        borderSkipped: false,
                        borderWidth: 0,
                        maxBarThickness: 64,
                    });
                });
            }
            return data;
        },
        getLineChartData() {
            const data = super.getLineChartData(...arguments);
            if (isExpressive()) {
                const { stacked } = this.model.metaData;
                data.datasets.forEach((dataset, i) => {
                    const color = colorAt(i);
                    if (!stacked) {
                        dataset.fill = "origin"; // soft area under each line
                    }
                    Object.assign(dataset, {
                        borderColor: color,
                        pointBackgroundColor: color,
                        hoverBackgroundColor: color,
                        backgroundColor: withAlpha(color, 0.16),
                        borderWidth: 3,
                        pointRadius: 0,
                        pointHoverRadius: 6,
                        pointHoverBorderWidth: 3,
                        pointHoverBorderColor: role("surface-container-lowest"),
                        tension: 0.35,
                    });
                });
            }
            return data;
        },
        getPieChartData() {
            const data = super.getPieChartData(...arguments);
            if (isExpressive()) {
                for (const dataset of data.datasets) {
                    // Odoo's empty-pie placeholder dataset has no domains; keep its "No data" slice color.
                    const fake = !dataset.domains;
                    const colors = dataset.backgroundColor.map((c, i, all) =>
                        fake && i === all.length - 1 ? c : colorAt(i)
                    );
                    Object.assign(dataset, {
                        backgroundColor: colors,
                        hoverBackgroundColor: colors,
                        borderWidth: 0,
                        borderRadius: 8,
                        spacing: 4,
                        hoverOffset: 12,
                    });
                }
            }
            return data;
        },
        getScaleOptions() {
            const scales = super.getScaleOptions(...arguments);
            if (isExpressive() && scales.x) {
                const label = role("on-surface-variant");
                for (const axis of [scales.x, scales.y]) {
                    axis.ticks = { ...axis.ticks, color: label, font: font("label-medium") };
                }
                scales.y.title = { ...scales.y.title, color: label, font: font("label-large") };
                scales.y.grid = { display: true, color: role("outline-variant"), lineWidth: 1, drawTicks: false };
                scales.y.ticks.padding = 8;
            }
            return scales;
        },
        getLegendOptions() {
            const legend = super.getLegendOptions(...arguments);
            if (isExpressive() && legend.labels?.generateLabels) {
                const generate = legend.labels.generateLabels;
                const pie = this.model.metaData.mode === "pie";
                legend.labels = {
                    ...legend.labels,
                    usePointStyle: true,
                    pointStyle: "circle",
                    font: font("label-large"),
                    generateLabels: (chart) =>
                        generate(chart).map((item) => {
                            const fill = pie ? chart.data.datasets[0]?.backgroundColor[item.index] : item.fillStyle;
                            return {
                                ...item,
                                fillStyle: fill,
                                strokeStyle: fill,
                                lineWidth: 0,
                                pointStyle: "circle",
                                fontColor: role("on-surface-variant"),
                            };
                        }),
                };
            }
            return legend;
        },
        getAnimationOptions() {
            const animation = super.getAnimationOptions(...arguments);
            if (isExpressive()) {
                if (reducedMotion.matches) {
                    return false;
                }
                Object.assign(animation, { easing: "mdSpring" });
                if (this.model.metaData.mode !== "pie") {
                    animation.duration = SPRING_MS;
                }
            }
            return animation;
        },
        prepareOptions() {
            const options = super.prepareOptions(...arguments);
            if (isExpressive() && this.model.metaData.mode === "pie") {
                options.cutout = "52%";
                options.animation = { ...options.animation, animateScale: true, duration: SPRING_MS * 1.5 };
            }
            return options;
        },
    });
}

const views = registry.category("views");
if (views.contains("graph")) {
    patchRenderer(views.get("graph").Renderer);
} else {
    views.addEventListener("UPDATE", function onUpdate({ detail }) {
        if (detail.operation === "add" && detail.key === "graph") {
            views.removeEventListener("UPDATE", onUpdate);
            patchRenderer(detail.value.Renderer);
        }
    });
}
