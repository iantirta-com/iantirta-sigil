import {
    argbFromHex,
    hexFromArgb,
    Hct,
    SchemeFidelity,
    DynamicScheme,
    MaterialDynamicColors,
    CorePalette,
    TonalPalette,
    Blend,
    themeFromSourceColor,
} from "@material/material-color-utilities";

const toHex = (argb) => hexFromArgb(argb).toLowerCase();

const target = {
    light: {
        success: "#386b00",
        'on-success': "#ffffff",
        'success-container': "#a9f865",
        'on-success-container': "#0d2000",
        warning: "#934b00",
        'on-warning': "#ffffff",
        'warning-container': "#ffdcc5",
        'on-warning-container': "#301400",
        info: "#006684",
        'on-info': "#ffffff",
        'info-container': "#bde9ff",
        'on-info-container': "#001f2a",
    },
    dark: {
        success: "#8fda4c",
        'on-success': "#1a3700",
        'success-container': "#285000",
        'on-success-container': "#a9f865",
        warning: "#ffb782",
        'on-warning': "#4f2500",
        'warning-container': "#703800",
        'on-warning-container': "#ffdcc5",
        info: "#66d3ff",
        'on-info': "#003546",
        'info-container': "#004d64",
        'on-info-container': "#bde9ff",
    },
};

const theme = themeFromSourceColor(
    argbFromHex("#714b67"),
    [
        {
            name: "success",
            value: argbFromHex("#00a945"),
            blend: true,
        },
        {
            name: "warning",
            value: argbFromHex("#F59E0B"),
            blend: true,
        },
        {
            name: "info",
            value: argbFromHex("#17a2b8"),
            blend: true,
        },
    ]
);

console.log(theme)

const actual = {};

for (const custom of theme.customColors) {
    const name = custom.color.name;

    actual[name] = {
        light: {
            [name]: toHex(custom.light.color),
            [`on-${name}`]: toHex(custom.light.onColor),
            [`${name}-container`]: toHex(custom.light.colorContainer),
            [`on-${name}-container`]: toHex(custom.light.onColorContainer),
        },
        dark: {
            [name]: toHex(custom.dark.color),
            [`on-${name}`]: toHex(custom.dark.onColor),
            [`${name}-container`]: toHex(custom.dark.colorContainer),
            [`on-${name}-container`]: toHex(custom.dark.onColorContainer),
        },
    };
}

let total = 0;
let passed = 0;

for (const [name, schemes] of Object.entries(actual)) {
    console.log(`\n${name.toUpperCase()}`);

    for (const mode of ["light", "dark"]) {
        console.log(`  ${mode}:`);

        for (const [token, generated] of Object.entries(schemes[mode])) {
            const expected = target[mode][token]?.toLowerCase();
            const match = generated === expected;

            total++;
            if (match) passed++;

            console.log(
                `    ${match ? "PASS" : "FAIL"} ${token}: ` +
                `${generated} (expected: ${expected ?? "MISSING"})`
            );
        }
    }
}

console.log(`\nValidation: ${passed}/${total} tokens matched.`);
console.log(passed === total ? "ALL MATCHED" : "MISMATCHES FOUND");
