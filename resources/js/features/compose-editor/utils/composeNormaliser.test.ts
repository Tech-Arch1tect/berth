import { describe, expect, it } from 'vitest';
import { normalisePort, normaliseVolume } from './composeNormaliser';

describe('reading ports', () => {
  it.each([
    ['[::1]:8080:80', { host_ip: '[::1]', published: '8080', target: '80' }],
    ['127.0.0.1::80', { host_ip: '127.0.0.1', published: '', target: '80' }],
    ['${PORT:-8080}:80/udp', { published: '${PORT:-8080}', target: '80', protocol: 'udp' }],
  ])('%s', (written, expected) => {
    expect(normalisePort(written)).toMatchObject(expected);
  });
});

describe('reading mounts', () => {
  it.each([
    ['/data', { type: 'volume', source: '', target: '/data', read_only: false }],
    ['./a:/b:z,ro', { type: 'bind', source: './a', target: '/b', read_only: true }],
    ['./a:/b:rprivate', { type: 'bind', source: './a', target: '/b', read_only: false }],
    ['./a:/b:shared,rroot', { type: 'bind', source: './a', target: '/b', read_only: false }],
  ])('%s', (written, expected) => {
    expect(normaliseVolume(written)).toMatchObject(expected);
  });
});
