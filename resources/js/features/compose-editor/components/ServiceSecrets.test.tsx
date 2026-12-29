import { useEffect } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ComposeEditorProvider, useComposeEditor } from './ComposeEditorProvider';
import { ServiceSecrets } from './ServiceSecrets';
import type { RawComposeConfig } from '../types';

vi.mock('../../../api/generated/secrets/secrets', () => ({
  useGetApiV1ServersServeridStacksStacknameSecrets: () => ({
    data: {
      data: {
        secrets: [
          {
            name: 'db_password',
            updated_at: '2026-12-01T00:00:00Z',
            path: '/var/lib/berth/secrets/app/db_password',
          },
          {
            name: 'clash',
            updated_at: '2026-12-01T00:00:00Z',
            path: '/var/lib/berth/secrets/app/clash',
          },
        ],
      },
    },
  }),
}));

afterEach(cleanup);

const handle: { editor?: ReturnType<typeof useComposeEditor> } = {};

function Harness({ db }: { db: Record<string, unknown> }) {
  const current = useComposeEditor();
  const { setComposeData, state, getServiceConfig, updateService } = current;
  useEffect(() => {
    handle.editor = current;
  });
  useEffect(() => {
    setComposeData({
      compose_file: 'compose.yml',
      services: { db },
      secrets: { clash: { file: './clash.txt' } },
    } as unknown as RawComposeConfig);
  }, [setComposeData, db]);
  if (!state.composeData) return null;
  const environment = (getServiceConfig('db')?.environment ?? {}) as Record<string, string>;
  return (
    <ServiceSecrets
      serverId={1}
      stackName="app"
      serviceName="db"
      environment={environment}
      onEnvironmentChange={(next) => {
        const changes: Record<string, string | null> = { ...next };
        for (const key of Object.keys(environment)) if (!(key in next)) changes[key] = null;
        updateService('db', { environment: changes });
      }}
    />
  );
}

const renderField = (db: Record<string, unknown> = { image: 'postgres' }) =>
  render(
    <ComposeEditorProvider>
      <Harness db={db} />
    </ComposeEditorProvider>
  );

const editorState = () => handle.editor!.state;

const attach = (name: string) =>
  act(() => {
    fireEvent.change(screen.getByLabelText('Attach a secret'), { target: { value: name } });
  });

describe('service secrets in the compose editor', () => {
  it('attaches a stored secret, declares it with the stored path and sets the variable', () => {
    renderField();
    attach('db_password');
    expect(editorState().pendingChanges.serviceChanges.db.secrets).toEqual(['db_password']);
    expect(handle.editor!.apiChanges.secret_changes).toEqual({
      db_password: { file: '/var/lib/berth/secrets/app/db_password' },
    });

    const variable = screen.getByLabelText('Environment variable with the path (optional)');
    fireEvent.change(variable, { target: { value: 'POSTGRES_PASSWORD_FILE' } });
    fireEvent.blur(variable);
    expect(editorState().pendingChanges.serviceChanges.db.environment).toEqual({
      POSTGRES_PASSWORD_FILE: '/run/secrets/db_password',
    });
  });

  it('keeps other pending declaration edits when it declares a secret', () => {
    renderField();
    act(() =>
      handle.editor!.setResources('secrets', {
        ...handle.editor!.getResources('secrets'),
        api_key: { environment: 'API_KEY' },
      })
    );
    attach('db_password');
    expect(handle.editor!.apiChanges.secret_changes).toEqual({
      api_key: { environment: 'API_KEY' },
      db_password: { file: '/var/lib/berth/secrets/app/db_password' },
    });
  });

  it('detaches a secret and removes the variable that pointed at it', () => {
    renderField({
      image: 'postgres',
      secrets: ['db_password', 'other'],
      environment: { POSTGRES_PASSWORD_FILE: '/run/secrets/db_password', KEEP: 'x' },
    });
    expect(
      (
        screen.getAllByLabelText(
          'Environment variable with the path (optional)'
        )[0] as HTMLInputElement
      ).value
    ).toBe('POSTGRES_PASSWORD_FILE');
    act(() => {
      fireEvent.click(screen.getByLabelText('Detach db_password'));
    });
    const changes = editorState().pendingChanges.serviceChanges.db;
    expect(changes.secrets).toEqual(['other']);
    expect(changes.environment).toEqual({ KEEP: 'x', POSTGRES_PASSWORD_FILE: null });
  });

  it('refuses a stored secret whose name is declared with another source', () => {
    renderField();
    attach('clash');
    expect(screen.getByText(/already declares clash with a different source/)).toBeTruthy();
    expect(editorState().pendingChanges.serviceChanges.db).toBeUndefined();
    expect(handle.editor!.apiChanges.secret_changes).toBeUndefined();
  });

  it('leaves long-form secrets alone', () => {
    renderField({
      image: 'postgres',
      secrets: [{ source: 'db_password', target: 'pw', mode: 0o400 }],
    });
    expect(screen.queryByLabelText('Attach a secret')).toBeNull();
    expect(screen.getByText(/edit the compose file directly/)).toBeTruthy();
  });
});
