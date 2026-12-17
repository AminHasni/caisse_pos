const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL, fileURLToPath } = require('node:url');
const test = require('node:test');

const distDir = path.join(__dirname, '..', 'dist');
const indexPath = path.join(distDir, 'index.html');

test('built renderer assets resolve from file:// in the packaged Electron app', () => {
  const html = fs.readFileSync(indexPath, 'utf8');
  const documentUrl = pathToFileURL(indexPath);
  const references = [...html.matchAll(/\b(?:src|href)="([^"]+)"/g)].map((match) => match[1]);
  const localAssets = references.filter((reference) => /\.(?:js|css|svg|png)(?:[?#]|$)/i.test(reference));

  assert.ok(localAssets.length > 0, 'the built page should contain local assets');
  for (const reference of localAssets) {
    assert.ok(!reference.startsWith('/'), `asset must be relative for file://: ${reference}`);
    const assetPath = fileURLToPath(new URL(reference, documentUrl));
    assert.ok(fs.existsSync(assetPath), `built asset must exist: ${reference}`);
  }
});
