import { expect, it } from 'vitest';
import { fileType } from './fileTypes';

it.each([
  ['app.ts', 'TypeScript', 'typescript', 'code'],
  ['APP.TS', 'TypeScript', 'typescript', 'code'],
  ['compose.yml', 'YAML', 'yaml', 'data'],
  ['Dockerfile', 'Dockerfile', 'dockerfile', 'code'],
  ['Dockerfile.dev', 'Dockerfile', 'dockerfile', 'code'],
  ['web.dockerfile', 'Dockerfile', 'dockerfile', 'code'],
  ['.env', 'Environment', 'shell', 'data'],
  ['.env.production', 'Environment', 'shell', 'data'],
  ['prod.env', 'Environment', 'shell', 'data'],
  ['README', 'Plain Text', 'plaintext', 'other'],
  ['zip', 'Plain Text', 'plaintext', 'other'],
  ['compose.yml.bak', 'Plain Text', 'plaintext', 'other'],
  ['constructor', 'Plain Text', 'plaintext', 'other'],
  ['a.constructor', 'Plain Text', 'plaintext', 'other'],
  ['photo.bmp', 'Image', 'plaintext', 'image'],
  ['logo.svg', 'SVG', 'xml', 'image'],
])('%s is %s', (name, label, language, kind) => {
  expect(fileType(name)).toMatchObject({ label, language, kind });
});

it.each([
  ['a.zip', true],
  ['a.b.tar.gz', true],
  ['a.tgz', true],
  ['a.tar', true],
  ['a.gz', false],
  ['a.tar.xz', false],
  ['a.7z', false],
])('%s is an archive, extractable: %s', (name, extractable) => {
  expect(fileType(name).kind).toBe('archive');
  expect(fileType(name).extractable ?? false).toBe(extractable);
});
