"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.default = exportLibrary;
const fs_1 = require("fs");
const puppeteer_extra_1 = __importDefault(require("puppeteer-extra"));
const puppeteer_extra_plugin_stealth_1 = __importDefault(require("puppeteer-extra-plugin-stealth"));
const ConversationSaver_1 = require("./ConversationSaver");
const listConversations_1 = require("./listConversations");
const login_1 = require("./login");
const renderConversation_1 = __importDefault(require("./renderConversation"));
const utils_1 = require("./utils");
async function exportLibrary(options) {
    puppeteer_extra_1.default.use((0, puppeteer_extra_plugin_stealth_1.default)());
    // Create output directory if it doesn't exist
    await fs_1.promises.mkdir(options.outputDir, { recursive: true });
    // Load done file
    const doneFile = await (0, utils_1.loadDoneFile)(options.doneFilePath);
    console.log(`Loaded ${doneFile.processedUrls.length} processed URLs from done file`);
    const browser = await puppeteer_extra_1.default.launch({
        // Authentication is interactive.
        headless: false,
    });
    try {
        const page = await browser.newPage();
        await (0, login_1.login)(page, options.email);
        const conversations = await (0, listConversations_1.getConversations)(page, doneFile, options.sortOrder || 'newest');
        console.log(`Found ${conversations.length} new conversations to process`);
        const conversationSaver = new ConversationSaver_1.ConversationSaver(page);
        await conversationSaver.initialize();
        for (const conversation of conversations) {
            console.log(`Processing conversation ${conversation.url}`);
            const threadData = await conversationSaver.loadThreadFromURL(conversation.url);
            // place the thread data in the output directory
            await fs_1.promises.writeFile(`${options.outputDir}/${threadData.id}.json`, JSON.stringify(threadData.conversation, null, 2));
            // render conversation to markdown and save
            const markdown = (0, renderConversation_1.default)(threadData.conversation);
            await fs_1.promises.writeFile(`${options.outputDir}/${threadData.id}.md`, markdown);
            doneFile.processedUrls.push(conversation.url);
            // Save after each conversation in case of interruption
            await (0, utils_1.saveDoneFile)(doneFile, options.doneFilePath);
            await (0, utils_1.sleep)(2000); // don't do it too fast
        }
        console.log("Done");
    }
    catch (error) {
        console.error("An error occurred:", error);
    }
    finally {
        await browser.close();
    }
}
