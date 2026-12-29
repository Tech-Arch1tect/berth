import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { act, renderHook } from '@testing-library/react';

import { ComposeEditorProvider, useComposeEditor } from './ComposeEditorProvider';
import type { RawComposeConfig } from '../types';

const compose = {
  services: {
    web: { image: 'nginx:1' },
    db: {
      image: 'postgres:16',
      init: true,
      healthcheck: { test: ['CMD', 'pg_isready'] },
      depends_on: { web: { condition: 'service_started' } },
    },
  },
} as unknown as RawComposeConfig;

function renderEditor() {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <ComposeEditorProvider>{children}</ComposeEditorProvider>
  );
  const { result } = renderHook(() => useComposeEditor(), { wrapper });
  act(() => result.current.setComposeData(compose));
  return result;
}

describe('renaming a service in the compose editor', () => {
  it('keeps the renamed service editable under its new name', () => {
    const editor = renderEditor();
    act(() => editor.current.renameService('web', 'site'));

    expect(editor.current.getServiceConfig('site')?.image).toBe('nginx:1');

    act(() => editor.current.updateService('site', { image: 'nginx:2' }));

    expect(editor.current.state.pendingChanges.serviceChanges).toEqual({
      web: { image: 'nginx:2' },
    });
    expect(editor.current.getServiceConfig('site')?.image).toBe('nginx:2');
  });

  it('records a chain of renames against the original name', () => {
    const editor = renderEditor();
    act(() => editor.current.renameService('web', 'site'));
    act(() => editor.current.renameService('site', 'app'));

    expect(editor.current.state.pendingChanges.renameServices).toEqual({ web: 'app' });

    act(() => editor.current.renameService('app', 'web'));

    expect(editor.current.state.pendingChanges.renameServices).toEqual({});
  });

  it('deletes a renamed service by its original name', () => {
    const editor = renderEditor();
    act(() => editor.current.renameService('db', 'database'));
    act(() => editor.current.deleteService('database'));

    expect(editor.current.state.pendingChanges.deleteServices).toEqual(['db']);
    expect(editor.current.state.pendingChanges.renameServices).toEqual({});
  });
});

describe('editing a service before it is saved', () => {
  it('shows the edit and sends it with the new service', () => {
    const editor = renderEditor();
    act(() => editor.current.addService('cache', { image: 'redis:7', environment: { A: '1' } }));
    act(() =>
      editor.current.updateService('cache', {
        image: 'redis:8',
        init: true,
        environment: { A: null },
      })
    );

    expect(editor.current.getServiceConfig('cache')).toMatchObject({
      image: 'redis:8',
      init: true,
      environment: {},
    });
    expect(editor.current.apiChanges).toEqual({
      add_services: { cache: { image: 'redis:7', environment: { A: '1' } } },
      service_changes: { cache: { image: 'redis:8', init: true, environment: { A: null } } },
    });
  });

  it('renames it without asking the server to rename anything', () => {
    const editor = renderEditor();
    act(() => editor.current.addService('cache', { image: 'redis:7' }));
    act(() => editor.current.updateService('cache', { init: true }));
    act(() => editor.current.renameService('cache', 'store'));

    expect(editor.current.apiChanges).toEqual({
      add_services: { store: { image: 'redis:7' } },
      service_changes: { store: { init: true } },
    });
  });

  it('forgets it entirely when it is removed', () => {
    const editor = renderEditor();
    act(() => editor.current.addService('cache', { image: 'redis:7' }));
    act(() => editor.current.updateService('cache', { init: true }));
    act(() => editor.current.deleteService('cache'));

    expect(editor.current.isDirty).toBe(false);
  });
});

describe('removing ordering and process settings in the compose editor', () => {
  it('sends removals the agent understands and shows them as gone', () => {
    const editor = renderEditor();
    expect(editor.current.getServiceConfig('db')?.init).toBe(true);

    act(() => editor.current.updateService('db', { healthcheck: {}, init: false, depends_on: {} }));

    expect(editor.current.state.pendingChanges.serviceChanges).toEqual({
      db: { healthcheck: {}, init: false, depends_on: {} },
    });
    const db = editor.current.getServiceConfig('db');
    expect(db?.healthcheck).toBeUndefined();
    expect(db?.init).toBeUndefined();
    expect(db?.depends_on).toEqual({});
  });

  it('turns init on for a service without it', () => {
    const editor = renderEditor();
    act(() => editor.current.updateService('web', { init: true }));
    expect(editor.current.getServiceConfig('web')?.init).toBe(true);
  });
});
