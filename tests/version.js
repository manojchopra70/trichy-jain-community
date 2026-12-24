// npm run version: stamps docs/version.js. Run it after changing anything in docs; the tests check it.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
const docs = new URL('../docs/', import.meta.url);
const FILES = ['admin.html', 'app.css', 'admin.js', 'dashboard.js', 'people.js', 'form.js', 'photo.js', 'head.js', 'past.js', 'moved.js', 'update.js', 'convert.js', 'common.js', 'config.js'];
export function stamp() {
  const h = createHash('sha256');
  for (const f of FILES) h.update(readFileSync(new URL(f, docs)));
  return `// Made by "npm run version". Lets an open office page notice that a newer one is online.\nexport const VERSION = '${h.digest('hex').slice(0, 12)}';\nexport const FILES = ${JSON.stringify([...FILES, 'version.js']).replaceAll('"', "'").replaceAll(',', ', ')};\n`;
}
if (process.argv[1] === new URL(import.meta.url).pathname) writeFileSync(new URL('version.js', docs), stamp());
