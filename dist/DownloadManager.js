"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.DownloadManager = exports.DownloadError = void 0;
const path_1 = __importDefault(require("path"));
class DownloadError extends Error {
    constructor(message, statusCode) {
        super(message);
        this.statusCode = statusCode;
        this.name = "DownloadError";
    }
}
exports.DownloadError = DownloadError;
class DownloadManager {
    constructor(downloadPath) {
        this.lastDownloadedFile = null;
        this.downloadPromise = null;
        this.downloadResolve = null;
        this.downloadReject = null;
        this.currentDownloadFilename = null;
        this.downloadPath = downloadPath;
    }
    static async create(page, downloadPath) {
        const manager = new DownloadManager(downloadPath);
        await manager.initialize(page);
        return manager;
    }
    async initialize(page) {
        this.client = await page.createCDPSession();
        this.setupDownloadListener();
        this.setupResponseListener(page);
        await this.configureDownloadBehavior();
    }
    setupDownloadListener() {
        // Listen for download start to get the filename
        this.client.on("Browser.downloadWillBegin", (event) => {
            this.currentDownloadFilename = event.suggestedFilename;
        });
        // Listen for download completion
        this.client.on("Browser.downloadProgress", async (event) => {
            if (event.state === "completed" && this.currentDownloadFilename) {
                this.lastDownloadedFile = path_1.default.join(this.downloadPath, this.currentDownloadFilename);
                if (this.downloadResolve) {
                    this.downloadResolve(this.lastDownloadedFile);
                    this.downloadResolve = null;
                    this.downloadReject = null;
                }
                this.currentDownloadFilename = null;
            }
            else if (event.state === "canceled" ||
                event.state === "interrupted") {
                // Check if it's a rate limit error
                const isRateLimit = event.error?.includes("429") || event.error?.includes("rate limit");
                if (this.downloadReject) {
                    this.downloadReject(new DownloadError(`Download failed: ${event.error || "Unknown error"}`, isRateLimit ? 429 : undefined));
                    this.downloadResolve = null;
                    this.downloadReject = null;
                }
                this.currentDownloadFilename = null;
            }
        });
    }
    setupResponseListener(page) {
        page.on("response", (response) => {
            if (response.status() >= 400 && this.downloadReject) {
                this.downloadReject(new DownloadError(`Download failed: HTTP ${response.status()} ${response.statusText()}`, response.status()));
                this.downloadResolve = null;
                this.downloadReject = null;
                this.currentDownloadFilename = null;
            }
        });
    }
    async waitForDownload(triggerDownload) {
        if (this.downloadPromise) {
            return this.downloadPromise;
        }
        this.downloadPromise = new Promise((resolve, reject) => {
            this.downloadResolve = resolve;
            this.downloadReject = reject;
        });
        try {
            if (triggerDownload) {
                await triggerDownload();
            }
            const result = await this.downloadPromise;
            this.downloadPromise = null;
            return result;
        }
        catch (error) {
            this.downloadPromise = null;
            throw error;
        }
    }
    getLastDownloadedFile() {
        return this.lastDownloadedFile;
    }
    async configureDownloadBehavior() {
        await this.client.send("Browser.setDownloadBehavior", {
            behavior: "allow",
            eventsEnabled: true,
            downloadPath: this.downloadPath,
        });
    }
}
exports.DownloadManager = DownloadManager;
