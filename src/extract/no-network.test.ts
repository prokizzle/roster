// @vitest-environment node
/**
 * goodparts-82q: extraction and the local store send no content anywhere. Nothing under
 * src/extract or src/store may import a network, analytics or crash-reporting client, or call
 * fetch. The only model calls go through the Foundation Models module's `respond` (on-device).
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOTS = ['src/extract', 'src/store', 'src/episode', 'src/notes'];
const FORBIDDEN_IMPORTS = /from\s+['"](@supabase\/|posthog|@sentry\/|expo-network|axios|cross-fetch|node-fetch|@react-native-async-storage)/;
const FORBIDDEN_CALLS = /\b(fetch|XMLHttpRequest|WebSocket|navigator\.sendBeacon)\s*\(/;

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

describe('extract and store stay off the network', () => {
  const files = ROOTS.flatMap((root) => sourceFiles(join(process.cwd(), root)));

  it('covers the modules', () => {
    expect(files.length).toBeGreaterThan(12);
  });

  it.each(files.map((f) => [relative(process.cwd(), f), f]))('%s imports no client and calls no fetch', (_label, file) => {
    const source = readFileSync(file, 'utf8');
    expect(source).not.toMatch(FORBIDDEN_IMPORTS);
    expect(source).not.toMatch(FORBIDDEN_CALLS);
  });

  it('only the local store and the episode screen import native code; every other reference is a type', () => {
    // Type-only imports carry no code; the two value importers are the model call and the directory protection.
    const importers = files.filter((f) => /^\s*import (?!type )[^;]*from\s+['"][^'"]*modules\/foundation-models/m.test(readFileSync(f, 'utf8')));
    expect(importers.map((f) => relative(process.cwd(), f)).sort()).toEqual(['src/episode/EpisodeScreen.tsx', 'src/store/local-store.ts']);
  });
});
