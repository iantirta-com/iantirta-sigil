import { useListener } from "@odoo/owl";
import { patch } from "@web/core/utils/patch";
import { SearchBar } from "@web/search/search_bar/search_bar";
import { SearchBarToggler } from "@web/search/search_bar/search_bar_toggler";
import { SearchBarMenu } from "@web/search/search_bar_menu/search_bar_menu";
import { isExpressive } from "../expressive";
import { render } from "@web/owl2/utils";


patch(SearchBar.prototype, {
    /** Phone search view: leading back arrow closing it (Odoo's toggler). */
    get m3SearchView() {
        return isExpressive() && this.ui.isSmall && Boolean(this.props.toggler);
    },
    m3CloseSearch() {
        this.props.toggler.props.toggleSearchBar();
    },
});

patch(SearchBarMenu.prototype, {
    /** Filters / group by / favorites as a bottom sheet on touch phones (Dropdown checks hasTouch). */
    get m3Sheet() {
        return isExpressive();
    },
});

patch(SearchBarToggler.prototype, {
    setup() {
        super.setup(...arguments);
        // Badge on the app bar search icon while facets are active (search view closed).
        if (this.env.searchModel) {
            useListener(this.env.searchModel, "update", () => render(this));
        }
    },
    get m3FacetCount() {
        return isExpressive() ? this.env.searchModel?.facets.length || 0 : 0;
    },
});
