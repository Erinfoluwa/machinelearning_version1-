// @ts-check

/**
 * Guards against drift in the generated markdown docs and `llms*.txt` files.
 *
 * Markdown files are generated from built HTML in a `postBuild` hook, so they
 * only exist in `build/` and can't be tracked by git directly. Instead we keep
 * snapshots of a few representative files in `markdown-snapshots/` and compare
 * against them.
 *
 * Usage: node ./scripts/markdown-snapshots.mjs <check|update>
 *
 * Run `npm run build` first, then `update` to (re)create the snapshots or
 * `check` to compare the build output against them.
 */

import assert from "node:assert";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import { parseArgs } from "node:util";
import waspVersions from "../versions.json" with { type: "json" };

const { positionals } = parseArgs({
  options: {},
  strict: true,
  allowPositionals: true,
});
assert(
  positionals.length === 1 && ["check", "update"].includes(positionals[0]),
  "node markdown-snapshots.mjs <check|update>",
);

const [MODE] = positionals;
const WEB_ROOT = path.resolve(import.meta.dirname, "..");
const BUILD_DIR = path.join(WEB_ROOT, "build");
const SNAPSHOTS_DIR = path.join(WEB_ROOT, "markdown-snapshots");

const latestWaspVersion = waspVersions[0];

/** Lists relative paths of all files we want to track in snapshot tests. */
const SNAPSHOT_REL_PATHS = [
  // Universal index, including the blog and resources post collections.
  "llms.txt",
  // Docs index for the latest version.
  `llms-${latestWaspVersion}.txt`,
  // Content of all latest-version docs pages.
  "llms-full.txt",
  // A served markdown doc variant.
  "docs/auth/overview.md",
  // A post collection index page.
  "blog.md",
  // A post.
  "blog/2023/06/27/build-your-own-twitter-agent-langchain.md",
];

await (MODE === "check" ? checkSnapshots() : updateSnapshots());

async function checkSnapshots() {
  const problems = [];
  for (const snapshotRelPath of SNAPSHOT_REL_PATHS) {
    const builtFile = await readFileOrNull(BUILD_DIR, snapshotRelPath);
    const snapshotFile = await readFileOrNull(SNAPSHOTS_DIR, snapshotRelPath);

    if (builtFile === null) {
      problems.push(
        `missing file in build output (stale snapshot?): ${snapshotRelPath}`,
      );
    } else if (snapshotFile === null) {
      problems.push(`missing file in snapshots: ${snapshotRelPath}`);
    } else if (builtFile !== snapshotFile) {
      problems.push(
        `built file differs from snapshot file: ${snapshotRelPath}`,
      );
    }
  }

  if (problems.length > 0) {
    console.error("Markdown output drifted from the snapshots:");
    for (const problem of problems) {
      console.error(`- ${problem}`);
    }
    console.error(
      "You can preview the changes by running `npm run update-markdown-snapshots`. Inspect the git diffs, and commit the results if they are intended.",
    );
    process.exit(1);
  }

  console.log(`All ${SNAPSHOT_REL_PATHS.length} markdown snapshots match.`);
}

async function updateSnapshots() {
  await fs.rm(SNAPSHOTS_DIR, { recursive: true, force: true });

  for (const snapshotRelPath of SNAPSHOT_REL_PATHS) {
    const snapshotContent = await readFileOrNull(BUILD_DIR, snapshotRelPath);
    assert(
      snapshotContent !== null,
      `Missing "${snapshotRelPath}" in build output. Run \`npm run build\` first, or update the snapshot list.`,
    );
    const snapshotPath = path.join(SNAPSHOTS_DIR, snapshotRelPath);
    await fs.mkdir(path.dirname(snapshotPath), { recursive: true });
    await fs.writeFile(snapshotPath, snapshotContent);
  }

  console.log(`Updated ${SNAPSHOT_REL_PATHS.length} markdown snapshots.`);
  console.log("Review the changes with git before committing them.");
}

/**
 * @param {string} dir
 * @param {string} relPath
 */
async function readFileOrNull(dir, relPath) {
  try {
    return await fs.readFile(path.join(dir, relPath), "utf-8");
  } catch {
    return null;
  }
}
