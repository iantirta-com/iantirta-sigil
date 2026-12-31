import { OverlayContainer } from "@web/core/overlay/overlay_container";
import { patch } from "@web/core/utils/patch";

patch(OverlayContainer.components.OverlayItem.prototype, {
    setup() {
        super.setup();
        const store = this.env.services["mail.store"];
        /** @type {boolean} opened over a full-screen AI chat window, so kept above it */
        this.isAboveAiChatWindow = Boolean(
            store &&
                this.env.services.ui.isSmall &&
                store.chatHub.canShowOpened.some((chatWindow) => chatWindow.channel?.isAiChat)
        );
    },
});
