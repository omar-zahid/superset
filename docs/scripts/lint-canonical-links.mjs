#!/usr/bin/env node
/**
 * Licensed to the Apache Software Foundation (ASF) under one
 * or more contributor license agreements.  See the NOTICE file
 * distributed with this work for additional information
 * regarding copyright ownership.  The ASF licenses this file
 * to you under the Apache License, Version 2.0 (the
 * "License"); you may not use this file except in compliance
 * with the License.  You may obtain a copy of the License at
 *
 *   http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing,
 * software distributed under the License is distributed on an
 * "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
 * KIND, either express or implied.  See the License for the
 * specific language governing permissions and limitations
 * under the License.
 */

/**
 * lint-canonical-links — detect legacy absolute Superset `/docs/...` URLs
 * in current docs source files.
 *
 * Superset's Docusaurus config includes redirects from legacy `/docs/...`
 * paths to canonical routes under `/user-docs/`, `/admin-docs/`, and
 * `/developer-docs/`. The redirects must stay for external consumers, but
 * current source should use canonical routes directly.
 *
 * This script scans Markdown/MDX files in the current docs source
 * directories and flags any absolute URLs matching:
 *
 *   https://superset.apache.org/docs/...
 *   http://superset.apache.org/docs/...
 *
 * Fenced code blocks are skipped — example URLs in code are fine.
 *
 * Run from `docs/`:
 *   node scripts/lint-canonical-links.mjs
 *
 * Exits 0 on clean, 1 on any finding.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const docsRoot = path.join(__dirname, '..');

// Source directories to scan (current docs only).
const SCAN_DIRS = ['docs', 'admin_docs', 'developer_docs', 'components'];

// Directories / basenames to skip entirely while walking.
const SKIP_DIRS = new Set([
  'node_modules',
  'build',
  '.docusaurus',
]);

// Also skip any directory whose name ends with these suffixes.
const SKIP_SUFFIXES = ['_versioned_docs', '_versioned_sidebars'];

// Match absolute Superset docs URLs using the legacy `/docs/` prefix.
const LEGACY_URL_RE =
  /https?:\/\/superset\.apache\.org\/docs\/[^\s)"'<>]*/g;

function* walk(dir) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (
        entry.name.startsWith('.') ||
        SKIP_DIRS.has(entry.name) ||
        SKIP_SUFFIXES.some((s) => entry.name.endsWith(s))
      ) {
        continue;
      }
      yield* walk(full);
    } else if (entry.isFile()) {
      if (entry.name.endsWith('.md') || entry.name.endsWith('.mdx')) {
        yield full;
      }
    }
  }
}

function lintFile(file) {
  const src = fs.readFileSync(file, 'utf8');
  const findings = [];
  let inFence = false;

  const lines = src.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.trimStart().startsWith('```')) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;

    for (const m of line.matchAll(LEGACY_URL_RE)) {
      findings.push({ line: i + 1, url: m[0] });
    }
  }
  return findings;
}

// --- main ---
const findings = [];
for (const dir of SCAN_DIRS) {
  const abs = path.join(docsRoot, dir);
  if (!fs.existsSync(abs)) continue;
  for (const file of walk(abs)) {
    for (const f of lintFile(file)) {
      findings.push({ file: path.relative(docsRoot, file), ...f });
    }
  }
}

if (findings.length === 0) {
  console.log(
    '✓ lint-canonical-links: no legacy Superset /docs/ URLs found',
  );
  process.exit(0);
}

console.error(
  `✗ lint-canonical-links: found ${findings.length} legacy Superset /docs/ URL(s)\n`,
);

for (const f of findings) {
  console.error(`  Found legacy Superset docs URL:`);
  console.error(`    ${f.file}:${f.line}`);
  console.error(`    ${f.url}\n`);
}

console.error(
  'Prefer a canonical route under /user-docs, /admin-docs, or /developer-docs when possible.\n',
);

process.exit(1);
