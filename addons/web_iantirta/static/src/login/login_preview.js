// Settings / design mode show this page in an inert same-origin iframe (.o_md_login_preview_frame) and
// post the unsaved background here: only from the parent window, and the image can only be an upload
// (data:image base64 or a same-origin blob:) or one of ours (/web/image, the default pictures).
if (window.frameElement?.classList.contains("o_md_login_preview_frame")) {
    // Viewed by a signed-in admin: hide what only they would see ("You are already logged in").
    document.documentElement.classList.add("o_md_login_previewing");
    const IMAGE = /^(data:image\/[\w.+-]+;base64,[\w+/=]+|blob:https?:\/\/[\w.:-]+\/[\w-]+|\/web\/image\/[\w./?=&-]+|\/web_iantirta(_enterprise)?\/static\/img\/[\w./-]+)$/;
    const MODES = ["dynamic", "curves", "hills", "bloom", "rings", "solid", "gradient", "pattern", "image", "none"];
    window.addEventListener("message", (ev) => {
        const v = ev.origin === location.origin && ev.source === window.parent && ev.data?.mdLoginPreview;
        const bg = document.querySelector(".o_md_login_bg");
        if (!v || !bg || !MODES.includes(v.bg)) {
            return;
        }
        const img = typeof v.img === "string" && IMAGE.test(v.img) ? v.img : false;
        bg.dataset.mdHomeBg = v.bg === "image" && !img ? "dynamic" : v.bg;
        const vars = {
            "--md-home-c1": typeof v.c1 === "string" && CSS.supports("color", v.c1) && v.c1,
            "--md-home-c2": typeof v.c2 === "string" && CSS.supports("color", v.c2) && v.c2,
            "--md-home-img": img && `url("${img}")`,
            "--md-home-dim": img && Math.max(0, Math.min(90, Number(v.dim) || 0)) / 100,
        };
        for (const [name, value] of Object.entries(vars)) {
            value === false ? bg.style.removeProperty(name) : bg.style.setProperty(name, value);
        }
    });
    window.parent.postMessage({ mdLoginPreviewReady: true }, location.origin);
}
