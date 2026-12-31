import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';

const release = 'https://github.com/Menci/Floway/releases/download/sdk-latest';

const download = async name => {
  const response = await fetch(`${release}/${name}`);
  if (!response.ok) throw new Error(`Failed to download ${name}: HTTP ${response.status}`);
  return response;
};

const { version, filename, sha256 } = await (await download('meta.json')).json();
if (!/^floway-plugin-sdk-[\w.-]+\.tgz$/.test(filename)) throw new Error('Invalid SDK filename');
const bytes = await (await download(filename)).bytes();
if (createHash('sha256').update(bytes).digest('hex') !== sha256) throw new Error('SDK SHA-256 mismatch');

await mkdir('.floway', { recursive: true });
await writeFile(`.floway/${filename}`, bytes);
const pkg = JSON.parse(await readFile('package.json', 'utf8'));
pkg.devDependencies['@floway-dev/plugin-sdk'] = `file:./.floway/${filename}`;
await writeFile('package.json', JSON.stringify(pkg, null, 2) + '\n');
console.log(`Floway SDK ${version} (${sha256})`);
