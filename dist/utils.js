"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.loadDoneFile = loadDoneFile;
exports.saveDoneFile = saveDoneFile;
exports.sleep = sleep;
const fs_1 = require("fs");
async function loadDoneFile(doneFilePath) {
    try {
        const content = await fs_1.promises.readFile(doneFilePath, "utf-8");
        return JSON.parse(content);
    }
    catch (error) {
        if (error.code === "ENOENT") {
            const defaultDoneFile = { processedUrls: [] };
            console.log(`Created empty ${doneFilePath}`);
            await fs_1.promises.writeFile(doneFilePath, JSON.stringify(defaultDoneFile, null, 2));
            return defaultDoneFile;
        }
        console.error(`Error loading done file ${doneFilePath}:`, error);
        return { processedUrls: [] };
    }
}
async function saveDoneFile(doneFile, doneFilePath) {
    await fs_1.promises.writeFile(doneFilePath, JSON.stringify(doneFile, null, 2));
}
async function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}
