import { describe, expect, it } from 'vitest';
import {
  normaliseCommand,
  normaliseComposeConfig,
  normalisePort,
  normaliseServiceConfig,
  normaliseVolume,
} from './composeNormaliser';

describe('reading ports', () => {
  it.each([
    ['[::1]:8080:80', { host_ip: '[::1]', published: '8080', target: '80' }],
    ['127.0.0.1::80', { host_ip: '127.0.0.1', published: '', target: '80' }],
    ['${PORT:-8080}:80/udp', { published: '${PORT:-8080}', target: '80', protocol: 'udp' }],
    ['${A:-${B:-1}}:80', { published: '${A:-${B:-1}}', target: '80', protocol: 'tcp' }],
    ['8080:80', { published: '8080', target: '80', protocol: 'tcp', rawValue: '8080:80' }],
    ['53/udp', { published: '', target: '53', protocol: 'udp' }],
    ['8000-8010:80-90', { published: '8000-8010', target: '80-90' }],
    [' 80 ', { published: '', target: '80' }],
    [80, { published: '', target: '80', protocol: 'tcp' }],
    [
      { target: 80, published: 8080, host_ip: '::1' },
      { host_ip: '::1', published: '8080', target: '80', protocol: 'tcp' },
    ],
    [
      { target: 53, protocol: 'udp' },
      { published: '', target: '53', protocol: 'udp' },
    ],
    [null, { published: '', target: '' }],
  ])('%j', (written, expected) => {
    expect(normalisePort(written)).toMatchObject(expected);
  });
});

describe('reading commands', () => {
  it.each([
    ['npm start', ['npm', 'start']],
    [`sh -c 'a "b"' "c \\"d\\"" ""`, ['sh', '-c', 'a "b"', 'c "d"', '']],
    ['run ${ARGS:-a b}', ['run ${ARGS:-a b}']],
    [['npm start'], ['npm start']],
  ])('%s', (written, expected) => {
    expect(normaliseCommand(written)).toEqual(expected);
  });
});

describe('reading mounts', () => {
  it.each([
    ['/data', { type: 'volume', source: '', target: '/data', read_only: false }],
    ['./a:/b:z,ro', { type: 'bind', source: './a', target: '/b', read_only: true }],
    ['./a:/b:rprivate', { type: 'bind', source: './a', target: '/b', read_only: false }],
    ['./a:/b:shared,rroot', { type: 'bind', source: './a', target: '/b', read_only: false }],
    ['data:/b', { type: 'volume', source: 'data', target: '/b', rawValue: 'data:/b' }],
    ['~/a:/b', { type: 'bind', source: '~/a', target: '/b' }],
    ['${DIR:-./a}:/b:ro', { type: 'bind', source: '${DIR:-./a}', target: '/b', read_only: true }],
    [
      { type: 'tmpfs', target: '/t', tmpfs: { size: 5 } },
      { type: 'tmpfs', source: '', target: '/t', read_only: false },
    ],
    [
      { source: 'x', target: '/t', read_only: true },
      { type: 'bind', source: 'x', read_only: true },
    ],
    [null, { type: 'bind', source: '', target: '' }],
  ])('%j', (written, expected) => {
    expect(normaliseVolume(written)).toMatchObject(expected);
  });
});

describe('reading a service', () => {
  it.each([
    ['environment', { A: 1, B: null, C: true }, { A: '1', B: '', C: 'true' }],
    ['environment', ['A=1=2', 'PASSED', '=x', 5], { A: '1=2', PASSED: '', '=x': '' }],
    ['environment', undefined, {}],
    ['environment', 'text', {}],
    ['labels', ['a=b'], { a: 'b' }],
    [
      'depends_on',
      ['db', 'cache'],
      { db: { condition: 'service_started' }, cache: { condition: 'service_started' } },
    ],
    [
      'depends_on',
      {
        db: { condition: 'service_healthy', restart: true },
        cache: null,
        old: { required: false },
      },
      {
        db: { condition: 'service_healthy', restart: true },
        cache: { condition: 'service_started' },
        old: { condition: 'service_started', required: false },
      },
    ],
    ['networks', ['back'], { back: null }],
    ['networks', { back: { aliases: ['x'] } }, { back: { aliases: ['x'] } }],
    ['build', './app', { context: './app' }],
    ['healthcheck', { test: 'curl x' }, { test: ['CMD-SHELL', 'curl x'] }],
    ['healthcheck', { test: ['CMD', 'x'], retries: 2 }, { test: ['CMD', 'x'], retries: 2 }],
    ['command', null, null],
    ['command', ['a', 5], ['a', '5']],
    ['ports', 'text', []],
    ['image', 5, '5'],
    ['restart', '', undefined],
    ['init', true, true],
    ['init', false, undefined],
  ])('%s written as %j', (key, written, expected) => {
    const service = normaliseServiceConfig({ [key]: written });
    expect(service[key as keyof typeof service]).toEqual(expected);
  });

  it('copes with a service that has no settings', () => {
    expect(normaliseComposeConfig({ services: { api: null } }).services).toEqual({ api: {} });
    expect(normaliseComposeConfig(undefined)).toMatchObject({ services: {} });
  });
});
