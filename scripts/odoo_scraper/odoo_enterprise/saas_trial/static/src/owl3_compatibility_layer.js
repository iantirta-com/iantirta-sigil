(function() {
/**
 * OWL3 compatibility layer.
 *
 * Note: this file is automatically loaded by ir.asset after owl.js
 */

const owl = globalThis.owl;
const owl_version_major = parseInt(owl.__info__.version.split(".")[0]);

// OWL2
if (owl_version_major <= 2) {

    // Add no-op mapping from t-custom-{ref,model,slot} to t-{ref,mode,slot} directives.
    const customDirectives = {
        /**
         * @param {HTMLElement} node
         * @param {string} value
         */
        ref: (node, value) => {
            node.setAttribute("t-ref", value);
        },
        /**
         * @param {HTMLElement} node
         * @param {string} value
         * @param {string[]} modifiers
         */
        model: (node, value, modifiers) => {
            let attribute = "t-model";
            for (const modifier of modifiers) {
                attribute += `.${modifier}`;
            }
            node.setAttribute(attribute, value);
        },
        /**
         * @param {HTMLElement} node
         * @param {string} value
         */
        slot: (node, value) => {
            node.setAttribute("t-slot", value);
        }
    };

    class App extends owl.App {
        /**
         * @param {any} config
         */
        constructor(Root, config = {}) {
            super(Root, {
                ...config,
                customDirectives: {
                    ...customDirectives,
                    ...config.customDirectives,
                },
            });
        }
    }
    owl.App = App;
}
// OWL3
else if (owl_version_major >= 3 ) {

    // APP root and custom directives
    const customDirectives = {
        model: (node, value) => {
            node.setAttribute("t-model.proxy", value);
        },
        slot: (node, value) => {
            node.setAttribute("t-call-slot", value);
        },
    };
    if (owl.useRef === undefined) {
        // 20.0: useRef has been removed from owl but some template still
        // uses t-custom-ref for older version, so add dummy support for
        // t-custom-ref to avoid breaking templates compilation.
        customDirectives['ref'] = (node, value) => {
            node.removeAttribute('t-custom-ref');
        };
    }

    class App extends owl.App {
        /**
         * @param {any} config
         */
        constructor(config) {
            super({
                ...config,
                customDirectives: {
                    ...customDirectives,
                    ...config.customDirectives,
                },
            });
        }
    }
    owl.App = App;

    /**
     * @template T
     * @param {T} data
     */
    owl.useState = function useState(data) {
        return owl.proxy(data);
    };
}

})();
