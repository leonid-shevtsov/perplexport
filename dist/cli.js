#!/usr/bin/env node
"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const commander_1 = require("commander");
const exportLibrary_1 = __importDefault(require("./exportLibrary"));
const program = new commander_1.Command();
program
    .name("perplexport")
    .description("Export Perplexity conversations as markdown files")
    .version("1.0.0")
    .option("-o, --output <directory>", "Output directory for conversations", ".")
    .option("-d, --done-file <file>", "Done file location (tracks which URLs have been downloaded before)", "done.json")
    .option("-s, --sort-order <order>", "Sort order: 'newest' or 'oldest'", "newest")
    .requiredOption("-e, --email <email>", "Perplexity email")
    .parse();
const options = program.opts();
async function main() {
    // Normalize and validate sort order
    let sortOrder = options.sortOrder;
    if (sortOrder === "o" || sortOrder === "old") {
        sortOrder = "oldest";
    }
    else if (sortOrder === "n" || sortOrder === "new") {
        sortOrder = "newest";
    }
    if (sortOrder !== "newest" && sortOrder !== "oldest") {
        console.error("Error: Sort order must be 'newest' or 'oldest'");
        process.exit(1);
    }
    await (0, exportLibrary_1.default)({
        outputDir: options.output,
        doneFilePath: options.doneFile,
        email: options.email,
        sortOrder: sortOrder,
    });
}
main().catch((error) => {
    console.error("Fatal error:", error);
    process.exit(1);
});
