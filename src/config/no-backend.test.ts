// @vitest-environment node
/**
 * Decision 007 (goodparts-cdd9): The Roster v1 has no backend. No Supabase client may come back
 * into the dependency tree, and no source file may import one.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// vitest runs from the repo root.
const read = (rel: string) => JSON.parse(readFileSync(join(process.cwd(), rel), 'utf8'));

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(name) ? [path] : [];
  });
}

describe('no backend (decision 007)', () => {
  it('declares no @supabase/* dependency in package.json', () => {
    const pkg = read('package.json');
    const names = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies });
    expect(names.filter((n) => n.startsWith('@supabase/'))).toEqual([]);
  });

  it('locks no @supabase/* package', () => {
    const lock = read('package-lock.json');
    expect(Object.keys(lock.packages).filter((p) => p.includes('node_modules/@supabase/'))).toEqual([]);
  });

  it('imports no Supabase client from App.tsx or src', () => {
    const files = [join(process.cwd(), 'App.tsx'), ...sourceFiles(join(process.cwd(), 'src'))];
    const offenders = files.filter((f) => /from\s+['"]@supabase\//.test(readFileSync(f, 'utf8')));
    expect(offenders).toEqual([]);
  });
});
