const root = odoo.__WOWL_DEBUG__.root.__owl__;
const app = root.children.__2;
console.log(app);
const controller = app.children.ControllerComponent10__1;
const view = controller.children.View__1.children.__2;
const self = view.children.KaraokeListController__slot_default__1.component;
const model = self.model;
const env = self.env;
console.log(self);

const WORKER_BASE_URL = "https://karaoke-cdn-proxy.iantirta.com";
const CONCURRENCY = 16;          // Try 8-12 if you hit 429 rate limits, or 24-32 if the proxy handles it well
const REQUEST_TIMEOUT_MS = 15000;
const FAIL_FAST_PER_RECORD = true; // Set to false to find ALL broken chunks per record

async function getRecords(records = []) {
    if (!records.length) {
        const modelRoot = model.root;
        records = await modelRoot.model.orm.searchRead(
            modelRoot.resModel,
            modelRoot.domain,
            ["title", "download_uris"],
            { context: modelRoot.context }
        );
    }
    return records;
}

async function runPool(items, concurrency, workerFn) {
    let index = 0;
    const workerCount = Math.min(concurrency, items.length);
    const workers = Array.from({ length: workerCount }, async () => {
        while (index < items.length) {
            const i = index++;
            await workerFn(items[i], i);
        }
    });
    await Promise.all(workers);
}

async function karaokeDryRun(env, records) {
    console.time("dry-run");
    console.log(`Starting dry run for ${records.length} records (concurrency: ${CONCURRENCY})...`);

    const directoryHandle = await window.showDirectoryPicker({ mode: "readwrite" });

    const notification = env.services.notification;
    const seenFiles = new Set();
    const uriCache = new Map(); // fetchUrl -> Promise<void>
    const recordStates = [];
    const tasks = [];

    let noDownloadUri = 0;
    let duplicateTitle = 0;
    let alreadyExists = 0;

    try {
        // 1. Parse metadata & build a flat task list in memory (zero disk I/O)
        for (const record of records) {
            const recordData = record.data ? record.data : record;
            const targetTitle = recordData.title || "karaoke_video";

            let metadata = recordData.download_uris;
            try {
                if (typeof metadata === "string") {
                    if (!metadata.trim()) {
                        noDownloadUri++;
                        continue;
                    }
                    metadata = JSON.parse(metadata);
                }
            } catch (err) {
                recordStates.push({
                    title: targetTitle,
                    failed: true,
                    errors: [{ uri: null, error: `Invalid JSON: ${err.message}` }],
                });
                continue;
            }

            const isLegacy = Array.isArray(metadata);
            const fileSuffix = (!isLegacy && metadata?.suffix) ? metadata.suffix : "mkv";
            const uris = isLegacy ? metadata : (metadata?.files || []);
            const provider = (!isLegacy && metadata?.provider) ? metadata.provider : "gdrive";

            if (!uris.length) {
                noDownloadUri++;
                continue;
            }

            const fileName = `${targetTitle}.${fileSuffix.replace(/^\./, "")}`;
            if (seenFiles.has(fileName)) {
                duplicateTitle++;
                continue;
            }
            seenFiles.add(fileName);

            try {
                await directoryHandle.getFileHandle(fileName);
            
                // File already exists, skip downloading.
                alreadyExists++;
                console.log(`Skipping existing file: ${fileName}`);
                continue;
            
            } catch (error) {
                if (error.name !== "NotFoundError") {
                    console.error("Error while checking fileHandle", fileName, error);
                    // throw error;
                    continue;
                }
            }

            const state = { title: targetTitle, fileName, failed: false, errors: [] };
            recordStates.push(state);
            
            try {
                const fileHandle = await directoryHandle.getFileHandle(fileName, { create: true });
            } catch (error) {
                console.error("Error while creating fileHandle", fileName, error);
                continue;
            }
            

            for (const rawUri of uris) {
                let chunkUri = rawUri;
                if (!chunkUri.startsWith("http") && provider === "hf_dataset") {
                    chunkUri = `https://huggingface.co/datasets/yancovenant/karaoke-archive/resolve/main/${chunkUri}?download=true`;
                }
                const fetchUrl = `${WORKER_BASE_URL}/?source=${encodeURIComponent(chunkUri)}`;
                tasks.push({ state, chunkUri, fetchUrl });
            }
        }

        console.log(`Queued ${tasks.length} chunk checks across ${recordStates.length} records.`);

        // 2. Run all HEAD requests concurrently
        let completed = 0;
        const logEvery = Math.max(50, Math.floor(tasks.length / 10));

        await runPool(tasks, CONCURRENCY, async (task) => {
            try {
                if (FAIL_FAST_PER_RECORD && task.state.failed) return;

                let checkPromise = uriCache.get(task.fetchUrl);
                if (!checkPromise) {
                    checkPromise = Promise.resolve();
                    uriCache.set(task.fetchUrl, checkPromise);
                }

                await checkPromise;
            } catch (error) {
                task.state.failed = true;
                task.state.errors.push({ uri: task.chunkUri, error: error.message });
            } finally {
                completed++;
                if (completed % logEvery === 0 || completed === tasks.length) {
                    console.log(`Progress: ${completed}/${tasks.length} (${((completed / tasks.length) * 100).toFixed(1)}%)`);
                }
            }
        });

        const failedRecords = recordStates.filter((s) => s.failed);
        const passed = recordStates.length - failedRecords.length;

        console.timeEnd("dry-run");
        console.log(
            `Dry run complete! Passed: ${passed} | Duplicate titles: ${duplicateTitle} | Skipped (no URI): ${noDownloadUri} | Failed: ${failedRecords.length}`
        );

        if (failedRecords.length) {
            console.table(
                failedRecords.map((r) => ({
                    title: r.title,
                    file: r.fileName,
                    error: r.errors.map((e) => e.error).join("; "),
                }))
            );
        }

        return { passed, duplicateTitle, noDownloadUri, failedRecords };
    } catch (err) {
        console.error("Dry run failed:", err, err.name);
        notification.add("Download sequence interrupted.", { type: "warning" });
    }
}

async function main() {
    const records = await getRecords();
    return await karaokeDryRun(env, records);
}

main();