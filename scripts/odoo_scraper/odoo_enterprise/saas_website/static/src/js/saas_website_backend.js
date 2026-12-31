(function () {

    const configurator = odoo.loader.modules.get('@website/client_actions/configurator/configurator');
    if (!(configurator && configurator.Configurator.components.FeaturesSelectionScreen)) {
        // >= saas~19.4: WebsiteFeatureSelection has been removed, no need to override it.
        return;
    }

    const deps = {
        patch: '@web/core/utils/patch',
        Configurator: '@website/client_actions/configurator/configurator',
        SaasFeaturesSelectionScreen: '@saas_website/owl/website_configurator/feature_selection',
    };

    odoo.define('saas_website.WebsiteFeatureSelector', Object.values(deps), function (require) {
        const { patch } = require(deps.patch);
        const configurator = require(deps.Configurator);
        const { SaasFeaturesSelectionScreen } = require(deps.SaasFeaturesSelectionScreen);

        if (configurator.ROUTES) { // >= saas~18.3
            patch(configurator.Configurator.prototype, {
                get currentComponent() {
                    if (this.state.currentStep === configurator.ROUTES.featuresSelectionScreen) {
                        return SaasFeaturesSelectionScreen;
                    }
                    return super.currentComponent;
                }
            });
        }
        configurator.Configurator.components.FeaturesSelectionScreen = SaasFeaturesSelectionScreen;
    });

})();
