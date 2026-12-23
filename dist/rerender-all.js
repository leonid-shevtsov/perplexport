"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const renderConversation_1 = __importDefault(require("./renderConversation"));
const fs_1 = __importDefault(require("fs"));
// This script is intended to RERENDER all jsons into md. This will overwrite any manual edits, so be aware.
// It only makes sense to run this if there are unexpected improvements in the renderer.
const outputDir = process.env.OUTPUT_DIR || "./conversations";
// Get all JSON files in output directory
const files = fs_1.default
    .readdirSync(outputDir)
    .filter((file) => file.endsWith(".json"));
for (const file of files) {
    const filePath = `${outputDir}/${file}`;
    const outputPath = filePath.replace(".json", ".md");
    const conversation = JSON.parse(fs_1.default.readFileSync(filePath, "utf8"));
    const markdown = (0, renderConversation_1.default)(conversation);
    fs_1.default.writeFileSync(outputPath, markdown);
    console.log(`Rendered ${file} to ${outputPath}`);
}
