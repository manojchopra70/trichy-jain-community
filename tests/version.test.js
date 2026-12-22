import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stamp } from './version.js';
test('docs/version.js is up to date (npm run version)', () => assert.equal(readFileSync(new URL('../docs/version.js', import.meta.url), 'utf8'), stamp()));
