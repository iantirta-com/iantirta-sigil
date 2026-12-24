import { _t } from "@web/core/l10n/translation";
import {
    Component,
    useProps,
    useEffect,
    proxy,
    t
} from "@odoo/owl";
import { registry } from "@web/core/registry";
import { standardFieldProps } from "@web/views/fields/standard_field_props";
import { PLATFORMS, VIDEO_PROVIDERS } from "@html_editor/main/media/media_dialog/video_selector";

class VideoIframe extends Component {
    static template = "html_editor.VideoIframe";
    props = useProps({
        src: t.string(),
    });
}

export class FieldVideoPreview extends Component {
    static template = "karaoke_iantirta.FieldVideoPreview";
    static components = {
        VideoIframe,
    };

    props = useProps({
        ...standardFieldProps,
    });

    setup() {
        this.state = proxy({
            src: "",
            errorMessage: "",
            isValidatingUrl: false,
        });

        useEffect(() => {
            if (this.src) {
                this.parseVideoUrl(this.src);
            }
            console.debug('useEffect called', this.state.src, this.src);
        });
    }

    get src() {
        return this.props.record.data[this.props.name];
    }

    /**
     * Validate the given Url and return the videoData
     *
     * @param {string} url
     */
    async getVideoUrlData(url) {
        this.state.errorMessage = "";
        this.state.isValidatingUrl = false;
        if (!URL.canParse(url)) {
            this.state.errorMessage = _t("The provided url is not valid");
            return;
        }
        // Check if the url a valid url from one of the supported platforms
        let platform = false;
        let urlMatch;
        for (const [p, pClass] of Object.entries(PLATFORMS)) {
            urlMatch = pClass.isValidVideoUrl(url);
            if (urlMatch) {
                platform = p;
                break;
            }
        }

        if (!platform) {
            this.state.errorMessage = _t("The provided url does not reference any supported video");
            return;
        }
        this.state.errorMessage = "";
        return VIDEO_PROVIDERS[platform].getVideoUrlData(urlMatch);
    }

    async parseVideoUrl(url) {
        const videoData = await this.getVideoUrlData(url);
        console.debug("videoData", videoData);

        if (!videoData) {
            this.state.src = "";
            return;
        }

        const { embedUrl } = videoData;
        this.state.src = embedUrl;
    }
}

export const fieldVideoPreview = {
    component: FieldVideoPreview,
};

registry.category("fields").add("karaoke_video_preview", fieldVideoPreview);
