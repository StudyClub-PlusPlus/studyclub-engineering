import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const temp = await mkdtemp(path.join(tmpdir(), 'user-detail-'));
try {
  const tests = ['user-detail.test', 'users-list-return.test'];
  await build({
    entryPoints: tests.map((name) => path.join(root, 'src/proto/console/lib', name + '.ts')),
    outdir: temp,
    outExtension: { '.js': '.cjs' },
    bundle: true,
    format: 'cjs',
    platform: 'node',
    logLevel: 'silent',
  });
  execFileSync(process.execPath, ['--test', ...tests.map((name) => path.join(temp, name + '.cjs'))], {
    stdio: 'inherit',
  });
} finally {
  await rm(temp, { recursive: true, force: true });
}
