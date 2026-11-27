import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const source = join(root, 'src', 'extension', 'common');
const manifests = join(root, 'src', 'extension', 'manifests');
const dist = join(root, 'dist');
const packageJson = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));

if (!existsSync(source) || !existsSync(manifests)) throw new Error('Extension source folders are missing.');
await rm(dist, { recursive: true, force: true });
await mkdir(dist, { recursive: true });

for (const target of ['chromium', 'firefox']) {
  const targetDir = join(dist, target);
  const manifest = JSON.parse(await readFile(join(manifests, `${target}.json`), 'utf8'));
  if (manifest.version !== packageJson.version) {
    throw new Error(`${target} manifest version ${manifest.version} does not match package.json ${packageJson.version}.`);
  }
  await cp(source, targetDir, { recursive: true });
  await writeFile(join(targetDir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
}

console.log(`Built Chromium and Firefox extension directories for v${packageJson.version}.`);
