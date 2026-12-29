import { useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowPathIcon, ServerIcon } from '@heroicons/react/24/outline';
import { AdminPage } from '../../../../shared/components/AdminPage';
import { Banner } from '../../../../shared/components/Banner';
import { Button } from '../../../../shared/components/Button';
import { ConfirmationModal } from '../../../../shared/components/ConfirmationModal';
import { Table } from '../../../../shared/components/Table';
import { CheckboxField, TextField } from '../../../../shared/components/TextField';
import { cn } from '../../../../shared/utils/cn';
import { theme } from '../../../../shared/theme';
import { UpdateProgress, type ServerProgress } from '../components/UpdateProgress';
import { AGENT_SERVICE_NAMES, discoverAgents, updateAgent, type AgentServer } from '../agentUpdate';

const countAgents = (count: number) => `${count} ${count === 1 ? 'agent' : 'agents'}`;

const agentStatus = ({ state, image, reason }: AgentServer) => {
  if (state === 'agent') {
    return (
      <span className={cn('break-all font-mono text-sm', theme.text.standard)}>
        {image ?? 'Image unknown'}
      </span>
    );
  }
  if (state === 'unreachable') {
    return (
      <span className={cn('text-sm', theme.text.warning)}>{`Could not be reached: ${reason}`}</span>
    );
  }
  return (
    <span className={cn('text-sm', theme.text.subtle)}>
      {state === 'inactive' ? 'Inactive server' : 'No agent stack'}
    </span>
  );
};

export default function AgentUpdate() {
  const query = useQuery({ queryKey: ['agent-discovery'], queryFn: discoverAgents });
  const [deselected, setDeselected] = useState<number[]>([]);
  const [changeTag, setChangeTag] = useState(false);
  const [newTag, setNewTag] = useState('');
  const [pullImages, setPullImages] = useState(true);
  const [confirming, setConfirming] = useState(false);
  const [progress, setProgress] = useState<ServerProgress[]>([]);
  const [isUpdating, setIsUpdating] = useState(false);
  const [isStopping, setIsStopping] = useState(false);
  const stopRequested = useRef(false);

  const servers = query.data ?? [];
  const agents = servers.filter((server) => server.state === 'agent');
  const selected = agents.filter((server) => !deselected.includes(server.id));
  const tag = newTag.trim();

  const start = async () => {
    const report = (id: number, change: Partial<ServerProgress>) =>
      setProgress((rows) => rows.map((row) => (row.id === id ? { ...row, ...change } : row)));

    setConfirming(false);
    setIsUpdating(true);
    stopRequested.current = false;
    setProgress(selected.map(({ id, name }) => ({ id, name, status: 'pending' })));
    for (const { id } of selected) {
      if (stopRequested.current) {
        report(id, { status: 'skipped' });
        continue;
      }
      try {
        await updateAgent(id, { newTag: changeTag ? tag : null, pullImages }, (status, message) =>
          report(id, { status, message })
        );
        report(id, { status: 'success', message: undefined });
      } catch (error) {
        report(id, { status: 'failed', message: (error as Error).message });
        stopRequested.current = true;
      }
    }
    setIsUpdating(false);
    setIsStopping(false);
  };

  const checkbox = (server: AgentServer) => (
    <input
      type="checkbox"
      checked={selected.includes(server)}
      disabled={server.state !== 'agent' || isUpdating}
      onChange={(event) =>
        setDeselected(
          event.target.checked
            ? deselected.filter((id) => id !== server.id)
            : [...deselected, server.id]
        )
      }
      aria-label={`Select ${server.name}`}
      className={cn('disabled:opacity-50', theme.forms.checkbox)}
    />
  );

  const actions = [
    changeTag && `change tag to "${tag}"`,
    pullImages && 'pull images',
    'restart all services',
  ].filter(Boolean);

  return (
    <>
      <AdminPage
        title="Agent Updates"
        description="Update berth-agent containers across all servers. Updates are executed sequentially with health checks after each update."
        extraActions={
          <Button
            icon={ArrowPathIcon}
            onClick={() => void query.refetch()}
            disabled={isUpdating}
            pending={query.isFetching}
            pendingLabel="Refreshing..."
          >
            Refresh
          </Button>
        }
        query={query}
      >
        <div className="space-y-6">
          <section className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <p className={cn('mr-auto text-sm', theme.text.muted)}>
                {countAgents(agents.length)} found, {selected.length} selected
              </p>
              <Button disabled={isUpdating} onClick={() => setDeselected([])}>
                Select all
              </Button>
              <Button
                disabled={isUpdating}
                onClick={() => setDeselected(agents.map(({ id }) => id))}
              >
                Deselect all
              </Button>
            </div>
            <div className={theme.table.panel}>
              <Table<AgentServer>
                data={servers}
                keyExtractor={(server) => String(server.id)}
                emptyMessage="No servers"
                emptyIcon={<ServerIcon className={cn('mx-auto h-12 w-12', theme.text.info)} />}
                columns={[
                  { key: 'select', header: '', render: checkbox },
                  {
                    key: 'server',
                    header: 'Server',
                    sortValue: (server) => server.name,
                    render: (server) => <span className={theme.text.standard}>{server.name}</span>,
                  },
                  {
                    key: 'host',
                    header: 'Host',
                    sortValue: (server) => server.host,
                    render: (server) => <span className={theme.text.muted}>{server.host}</span>,
                  },
                  { key: 'agent', header: 'Agent', render: agentStatus },
                ]}
                renderCard={(server) => (
                  <label className="flex min-h-[44px] items-start gap-3">
                    <span className="mt-0.5">{checkbox(server)}</span>
                    <span className="min-w-0 space-y-1">
                      <span className={cn('block text-sm font-medium', theme.text.standard)}>
                        {server.name}
                      </span>
                      <span className={cn('block break-all text-sm', theme.text.muted)}>
                        {server.host}
                      </span>
                      <span className="block">{agentStatus(server)}</span>
                    </span>
                  </label>
                )}
              />
            </div>
          </section>

          {progress.length > 0 ? (
            <UpdateProgress
              progress={progress}
              isUpdating={isUpdating}
              isStopping={isStopping}
              onCancel={() => {
                stopRequested.current = true;
                setIsStopping(true);
              }}
              onReset={() => {
                setProgress([]);
                setDeselected([]);
                void query.refetch();
              }}
            />
          ) : (
            <section className={cn('space-y-4 rounded-lg p-6', theme.surface.panel)}>
              <h2 className={cn('text-lg font-medium', theme.text.strong)}>Update Configuration</h2>
              <CheckboxField
                label="Change image tag"
                hint="Update compose file with a new image tag before restarting"
                value={changeTag}
                onChange={setChangeTag}
              />
              {changeTag && (
                <TextField
                  label="New Image Tag"
                  hint={`Needed to start the update. Applied to: ${AGENT_SERVICE_NAMES}`}
                  placeholder="e.g., v1.2.0, main, latest"
                  value={newTag}
                  onChange={setNewTag}
                />
              )}
              <CheckboxField
                label="Pull images"
                hint="Pull latest images before restarting (disable if images are already pulled)"
                value={pullImages}
                onChange={setPullImages}
              />
              <Banner tone="warning">
                <ul className="list-inside list-disc space-y-1">
                  <li>Updates will be executed one server at a time</li>
                  <li>Each agent will be offline briefly during restart</li>
                  <li>The update will stop on the first failure</li>
                  <li>Do not close this browser tab during the update</li>
                </ul>
              </Banner>
              <div className="flex justify-end">
                <Button
                  tone="primary"
                  disabled={selected.length === 0 || (changeTag && !tag)}
                  onClick={() => setConfirming(true)}
                >
                  {`Start Update (${countAgents(selected.length)})`}
                </Button>
              </div>
            </section>
          )}
        </div>
      </AdminPage>

      <ConfirmationModal
        isOpen={confirming}
        onClose={() => setConfirming(false)}
        onConfirm={() => void start()}
        title="Confirm Agent Update"
        message={`Update ${selected.map(({ name }) => name).join(', ')}? Actions: ${actions.join(', ')}. Each service will be updated individually with breaks between operations.`}
        confirmText="Start Update"
        variant="warning"
      />
    </>
  );
}
