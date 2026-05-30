#!/usr/bin/env node

import { promises as fs } from "fs";
import path from "path";

export interface ExtractOptions {
  input: string;
  output: string;
  title: string;
}

function normalizeTitle(value: string): string {
  return value.replace(/\s+/g, "").toLowerCase();
}

function hasMatchingCollectionTitle(value: unknown, normalizedTarget: string): boolean {
  if (!value || typeof value !== "object") {
    return false;
  }

  if (Array.isArray(value)) {
    return value.some((item) => hasMatchingCollectionTitle(item, normalizedTarget));
  }

  const record = value as Record<string, unknown>;
  const collectionInfo = record.collection_info;
  if (collectionInfo && typeof collectionInfo === "object") {
    const title = (collectionInfo as Record<string, unknown>).title;
    if (typeof title === "string" && normalizeTitle(title) === normalizedTarget) {
      return true;
    }
  }

  return Object.values(record).some((item) => hasMatchingCollectionTitle(item, normalizedTarget));
}

async function findJsonFiles(rootDir: string): Promise<string[]> {
  const results: string[] = [];

  async function visit(currentDir: string): Promise<void> {
    const entries = await fs.readdir(currentDir, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(currentDir, entry.name);
      if (entry.isDirectory()) {
        await visit(fullPath);
        continue;
      }
      if (entry.isFile() && entry.name.endsWith(".json")) {
        results.push(fullPath);
      }
    }
  }

  await visit(rootDir);
  return results;
}

async function copyPair(sourceJsonPath: string, inputRoot: string, outputRoot: string): Promise<void> {
  const relativePath = path.relative(inputRoot, sourceJsonPath);
  const destinationJsonPath = path.join(outputRoot, relativePath);
  const destinationMdPath = destinationJsonPath.replace(/\.json$/i, ".md");
  const sourceMdPath = sourceJsonPath.replace(/\.json$/i, ".md");

  await fs.mkdir(path.dirname(destinationJsonPath), { recursive: true });
  await fs.copyFile(sourceJsonPath, destinationJsonPath);
  await fs.copyFile(sourceMdPath, destinationMdPath);
}

export async function extractByCollectionTitle(options: ExtractOptions): Promise<void> {
  const inputRoot = path.resolve(options.input);
  const outputRoot = path.resolve(options.output);

  const inputStats = await fs.stat(inputRoot).catch(() => null);
  if (!inputStats || !inputStats.isDirectory()) {
    throw new Error(`Input directory not found: ${inputRoot}`);
  }

  await fs.mkdir(outputRoot, { recursive: true });

  const jsonFiles = await findJsonFiles(inputRoot);
  let copiedCount = 0;
  let skippedMissingMarkdown = 0;
  let skippedInvalidJson = 0;
  let skippedNonMatchingTitle = 0;
  const normalizedTargetTitle = normalizeTitle(options.title);

  for (const jsonPath of jsonFiles) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(await fs.readFile(jsonPath, "utf-8"));
    } catch {
      skippedInvalidJson += 1;
      continue;
    }

    if (!hasMatchingCollectionTitle(parsed, normalizedTargetTitle)) {
      skippedNonMatchingTitle += 1;
      continue;
    }

    const markdownPath = jsonPath.replace(/\.json$/i, ".md");
    const markdownStats = await fs.stat(markdownPath).catch(() => null);
    if (!markdownStats || !markdownStats.isFile()) {
      skippedMissingMarkdown += 1;
      continue;
    }

    await copyPair(jsonPath, inputRoot, outputRoot);
    copiedCount += 1;
  }

  console.log(`Scanned ${jsonFiles.length} JSON files under ${inputRoot}`);
  console.log(`Copied ${copiedCount} matching JSON+MD pairs to ${outputRoot}`);
  console.log(`Skipped ${skippedNonMatchingTitle} non-matching JSON files`);
  console.log(`Skipped ${skippedMissingMarkdown} matches without a markdown file`);
  console.log(`Skipped ${skippedInvalidJson} invalid JSON files`);
}