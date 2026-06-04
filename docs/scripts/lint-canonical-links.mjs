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
 * lint-canonical-links — detect absolute Superset URLs that use the
 * legacy `/docs/...` route when canonical routes exist under
 * `/user-docs/`, `/admin-docs/`, or `/developer-docs/`.
 *
 * Redirects from `/docs/...` to the canonical paths are intentionally
 * preserved in docusaurus.config.ts for external users, old bookmarks,
 * and search results.  This script prevents *source* docs from
 * re-introducing those legacy paths.
 *
 * Scans:  docs/docs, admin_docs, developer_docs, components
 * Skips:  docusaurus.config.ts, build, .docusaurus, node_modules,
 *         *_versioned_docs, *_versioned_sidebars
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

// Source directories to scan (relative to docsRoot).
const ROOTS = ['docs', 'admin_docs', 'developer_docs', 'components'];

// Matches absolute Superset URLs pointing at the legacy /docs/ route.
// Captures the full URL so the report is actionable.
const LEGACY_URL_RE =
  /https?:\/\/superset\.apache\.org\/docs\/[^\s)"'`>]*/g;

/**
 * Walk a directory tree yielding .md / .mdx files.
 * Skips generated / versioned / build output.
 */
function* walk(dir) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (
        entry.name.startsWith('.') ||
        entry.name === 'node_modules' ||
        entry.name === 'build' ||
        entry.name.endsWith('_versioned_docs') ||
        entry.name.endsWith('_versioned_sidebars')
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

/**
 * Scan a single file for legacy absolute Superset /docs/ URLs.
 * Skips fenced code blocks so that example snippets are not flagged.
 */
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
for (const root of ROOTS) {
  const abs = path.join(docsRoot, root);
  if (!fs.existsSync(abs)) continue;
  for (const file of walk(abs)) {
    for (const f of lintFile(file)) {
      findings.push({ file: path.relative(docsRoot, file), ...f });
    }
  }
}

if (findings.length === 0) {
  console.log(
    '✓ lint-canonical-links: no legacy /docs/ URLs found in source docs',
  );
  process.exit(0);
}

console.error(
  `✗ lint-canonical-links: found ${findings.length} legacy Superset /docs/ URL(s)\n`,
);
console.error(
  '  Prefer a canonical route under /user-docs, /admin-docs, or /developer-docs.\n',
);

for (const f of findings) {
  console.error(`  ${f.file}:${f.line}`);
  console.error(`    ${f.url}\n`);
}

process.exit(1);
