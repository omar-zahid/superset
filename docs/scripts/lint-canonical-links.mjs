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
 * lint-canonical-links — detect legacy absolute Superset /docs/... URLs
 * in current docs source files.
 *
 * Superset's Docusaurus config includes redirects from legacy /docs/...
 * paths to canonical routes under /user-docs, /admin-docs, and
 * /developer-docs. Those redirects must stay for external consumers,
 * but new source content should link to the canonical routes directly.
 *
 * Scans:  docs, admin_docs, developer_docs, components
 * Skips:  docusaurus.config.ts, build, .docusaurus, node_modules,
 *         *_versioned_docs, *_versioned_sidebars, fenced code blocks
 *
 * Run from docs/:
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

const ROOTS = ['docs', 'admin_docs', 'developer_docs', 'components'];

const LEGACY_URL_RE =
  /https?:\/\/superset\.apache\.org\/docs\/[^\s)>"']*/g;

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

    for (const match of line.matchAll(LEGACY_URL_RE)) {
      findings.push({ line: i + 1, url: match[0] });
    }
  }

  return findings;
}

let totalFindings = 0;

for (const root of ROOTS) {
  const abs = path.join(docsRoot, root);
  if (!fs.existsSync(abs)) continue;

  for (const file of walk(abs)) {
    const findings = lintFile(file);
    if (findings.length === 0) continue;

    const rel = path.relative(docsRoot, file);
    for (const { line, url } of findings) {
      totalFindings++;
      console.log(`Found legacy Superset docs URL:`);
      console.log(`  ${rel}:${line}`);
      console.log(`  ${url}`);
      console.log();
    }
  }
}

if (totalFindings > 0) {
  console.log(
    `Prefer a canonical route under /user-docs, /admin-docs, or /developer-docs when possible.`,
  );
  console.log(`\n${totalFindings} legacy link(s) found.`);
  process.exit(1);
} else {
  console.log('No legacy Superset /docs/... URLs found.');
  process.exit(0);
}
