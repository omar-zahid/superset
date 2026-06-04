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
 * lint-canonical-links — detects absolute Superset URLs that still use
 * the legacy /docs/... route instead of the canonical /user-docs/,
 * /admin-docs/, or /developer-docs/ routes.
 *
 * Legacy /docs/... redirects exist in docusaurus.config.ts for external
 * consumers; they should NOT be removed.  But new docs source should
 * link to canonical routes so readers land on the intended URL without
 * a redirect hop.
 *
 * Scans:   docs/, admin_docs/, developer_docs/, components/
 * Skips:   docusaurus.config.ts, build/, .docusaurus/, node_modules/,
 *          *_versioned_docs/, *_versioned_sidebars/
 *
 * Run from docs/:
 *   node scripts/lint-canonical-links.mjs
 *
 * Exits 0 when clean, 1 when violations are found.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const docsRoot = path.join(__dirname, '..');

const ROOTS = ['docs', 'admin_docs', 'developer_docs', 'components'];

// Matches http(s)://superset.apache.org/docs/... URLs.
// Captures the full URL for reporting.
const LEGACY_URL_RE =
  /https?:\/\/superset\.apache\.org\/docs\/[^\s)"'>]*/gi;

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
  `✗ lint-canonical-links: found ${findings.length} legacy /docs/ URL(s)`,
);
console.error('');
console.error(
  'Prefer canonical routes under /user-docs, /admin-docs, or /developer-docs.',
);
console.error(
  'Legacy /docs/... redirects are kept in docusaurus.config.ts for external',
);
console.error(
  'consumers, but source docs should link directly to canonical routes.',
);
console.error('');

for (const f of findings) {
  console.error(`  ${f.file}:${f.line}`);
  console.error(`    ${f.url}`);
  console.error('');
}

process.exit(1);
