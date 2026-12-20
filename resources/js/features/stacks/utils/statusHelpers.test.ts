import { describe, expect, it } from 'vitest';
import type { ComposeService } from '../../../api/generated/models';
import {
  compareStackHealth,
  countReadyServices,
  countStackHealth,
  getServiceStateInfo,
  getStackHealth,
  getStackStatusInfo,
} from './statusHelpers';

const service = (overrides: Partial<ComposeService>): ComposeService => ({
  name: 'web',
  state: 'running',
  one_shot: false,
  optional: false,
  containers: [],
  ...overrides,
});

describe('getServiceStateInfo', () => {
  it.each([
    ['running', true, false],
    ['completed', true, false],
    ['starting', false, false],
    ['unhealthy', false, true],
    ['partial', false, true],
    ['failed', false, true],
    ['stopped', false, true],
    ['missing', false, true],
    ['', false, true],
    ['constructor', false, true],
  ])('treats a required %s service as ready=%s problem=%s', (state, ready, problem) => {
    const info = getServiceStateInfo(service({ state }));
    expect(info.ready).toBe(ready);
    expect(info.problem).toBe(problem);
  });

  it('does not report an optional service that is stopped or not created', () => {
    expect(getServiceStateInfo(service({ state: 'stopped', optional: true })).problem).toBe(false);
    expect(getServiceStateInfo(service({ state: 'missing', optional: true })).problem).toBe(false);
    expect(getServiceStateInfo(service({ state: 'unhealthy', optional: true })).problem).toBe(true);
  });

  it('names the exit code of a failed one-shot service', () => {
    const info = getServiceStateInfo(
      service({
        state: 'failed',
        one_shot: true,
        containers: [{ name: 'migrate-1', image: 'busybox', state: 'exited', exit_code: 3 }],
      })
    );
    expect(info.label).toBe('Failed');
    expect(info.reason).toBe('Exited with code 3');
  });
});

describe('countReadyServices', () => {
  it('counts completed one-shot services as ready and leaves optional services out', () => {
    expect(
      countReadyServices([
        service({ name: 'migrate', state: 'completed', one_shot: true }),
        service({ name: 'web', state: 'running' }),
        service({ name: 'worker', state: 'starting' }),
        service({ name: 'debug', state: 'running', optional: true }),
      ])
    ).toEqual({ ready: 2, required: 3 });
  });
});

describe('stack health buckets', () => {
  it.each([
    ['healthy', 'healthy'],
    ['starting', 'starting'],
    ['unhealthy', 'unhealthy'],
    ['down', 'unhealthy'],
    ['', 'unhealthy'],
    ['degraded', 'unhealthy'],
  ])('puts a %s stack in the %s bucket', (status, bucket) => {
    expect(getStackHealth(status)).toBe(bucket);
  });

  it('counts each stack in exactly one bucket', () => {
    expect(
      countStackHealth([
        { status: 'healthy' },
        { status: 'starting' },
        { status: 'down' },
        { status: 'unhealthy' },
        { status: 'mystery' },
      ])
    ).toEqual({ healthy: 1, starting: 1, unhealthy: 3 });
  });

  it('orders healthy before starting before unhealthy', () => {
    const sorted = ['down', 'starting', 'healthy'].sort(compareStackHealth);
    expect(sorted).toEqual(['healthy', 'starting', 'down']);
  });
});

describe('getStackStatusInfo', () => {
  it.each([
    ['healthy', 'success', 'Healthy'],
    ['starting', 'warning', 'Starting'],
    ['unhealthy', 'danger', 'Unhealthy'],
    ['down', 'danger', 'Down'],
    ['', 'danger', 'Unhealthy'],
  ])('shows %s as %s', (status, tone, label) => {
    expect(getStackStatusInfo(status)).toEqual({ tone, label });
  });
});
