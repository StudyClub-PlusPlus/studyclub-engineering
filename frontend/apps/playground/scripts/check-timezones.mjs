import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const temp = await mkdtemp(path.join(tmpdir(), 'study-timezones-'));
try {
  const output = path.join(temp, 'check.cjs');
  await build({
    stdin: {
      contents: "import './schedule-timezone.test'; import './progress-zone.test'; import './markdown-link.test';",
      resolveDir: path.join(root, 'src/proto/core/lib'),
    },
    tsconfig: path.join(root, 'tsconfig.json'),
    outfile: output,
    bundle: true,
    format: 'cjs',
    jsx: 'automatic',
    platform: 'node',
    jsx: 'automatic',
    logLevel: 'silent',
  });
  execFileSync(process.execPath, [output], { stdio: 'inherit' });
} finally {
  await rm(temp, { recursive: true, force: true });
}
