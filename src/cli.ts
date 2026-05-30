#!/usr/bin/env node

import { Command } from "commander";
import exportLibrary from "./exportLibrary";
import { extractByCollectionTitle } from "./extractByCollectionTitle";

const program = new Command();

program
  .name("perplexport")
  .description("Export Perplexity conversations as markdown files")
  .version("1.0.0")
  .option("-o, --output <directory>", "Output directory for conversations", ".")
  .option(
    "-d, --done-file <file>",
    "Done file location (tracks which URLs have been downloaded before)",
    "done.json",
  )
  .option("-e, --email <email>", "Perplexity email")
  .action(async (options) => {
    if (!options.email) {
      console.error(
        "error: required option '-e, --email <email>' not specified",
      );
      process.exit(1);
    }
    try {
      await exportLibrary({
        outputDir: options.output,
        doneFilePath: options.doneFile,
        email: options.email,
      });
    } catch (error) {
      console.error("Fatal error:", error);
      process.exit(1);
    }
  });

program
  .command("extract")
  .description(
    "Extract JSON + MD pairs by collection title into a new directory",
  )
  .requiredOption("-i, --input <directory>", "Input export directory")
  .requiredOption("-d, --dest <directory>", "Output directory")
  .requiredOption("-t, --title <title>", "Collection_info.title value to match")
  .action(async (options) => {
    try {
      await extractByCollectionTitle({
        input: options.input,
        output: options.dest,
        title: options.title,
      });
    } catch (error) {
      console.error("Extraction failed:", error);
      process.exit(1);
    }
  });

program.parseAsync(process.argv).catch((error) => {
  console.error("Fatal error:", error);
  process.exit(1);
});
