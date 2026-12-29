import {
  getApiV1AdminServers,
  postApiV1AdminServersIdTest,
} from '../../../api/generated/admin/admin';
import { patchApiV1ServersServeridStacksStacknameCompose } from '../../../api/generated/compose/compose';
import { postApiV1ServersServeridStacksStacknameOperations } from '../../../api/generated/operations/operations';
import {
  getApiV1ServersServeridStacks,
  getApiV1ServersServeridStacksStackname,
} from '../../../api/generated/stacks/stacks';
import { messageFromApiError } from '../../../shared/utils/api-errors';
import { streamOperation } from '../../operations/api/operationStream';

const AGENT_STACK = 'berth-agent';

const AGENT_SERVICES = [
  { name: 'berth-agent', image: 'techarchitect/berth-agent' },
  { name: 'berth-updater', image: 'techarchitect/berth-agent' },
  { name: 'berth-socket-proxy', image: 'techarchitect/berth-agent' },
  { name: 'berth-grype-scanner', image: 'techarchitect/berth-agent-grype' },
];

export const AGENT_SERVICE_NAMES = AGENT_SERVICES.map(({ name }) => name).join(', ');

const OPERATION_TIMEOUT = 300_000;
const AFTER_COMPOSE_UPDATE = 5_000;
const BETWEEN_PULLS = 5_000;
const AFTER_ALL_PULLS = 10_000;
const AFTER_AGENT_RESTART = 20_000;
const BETWEEN_RESTARTS = 10_000;

export interface AgentServer {
  id: number;
  name: string;
  host: string;
  state: 'agent' | 'none' | 'inactive' | 'unreachable';
  image?: string;
  reason?: string;
}

export interface UpdateConfig {
  newTag: string | null;
  pullImages: boolean;
}

export type UpdateStatus =
  | 'pending'
  | 'updating_image'
  | 'pulling'
  | 'restarting'
  | 'health_check'
  | 'success'
  | 'failed'
  | 'skipped';

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const withReason = (summary: string, error: unknown) => {
  const reason = messageFromApiError(error, '');
  return new Error(reason ? `${summary}: ${reason}` : summary);
};

export async function discoverAgents(): Promise<AgentServer[]> {
  const { data } = await getApiV1AdminServers();
  return Promise.all(
    data.servers.map(async ({ id, name, host, is_active }): Promise<AgentServer> => {
      const server = { id, name, host };
      if (!is_active) return { ...server, state: 'inactive' };
      try {
        const stacks = await getApiV1ServersServeridStacks(id);
        if (!stacks.data.stacks?.some((stack) => stack.name === AGENT_STACK)) {
          return { ...server, state: 'none' };
        }
      } catch (error) {
        return {
          ...server,
          state: 'unreachable',
          reason: messageFromApiError(error, 'the server did not answer'),
        };
      }
      const details = await getApiV1ServersServeridStacksStackname(id, AGENT_STACK).catch(
        () => null
      );
      const agent = details?.data.services?.find((service) => service.name === 'berth-agent');
      return { ...server, state: 'agent', image: agent?.image };
    })
  );
}

async function runOperation(serverId: number, command: 'pull' | 'up', service: string) {
  const summary = `${command === 'pull' ? 'Pull' : 'Up'} failed for ${service}`;
  const started = await postApiV1ServersServeridStacksStacknameOperations(serverId, AGENT_STACK, {
    command,
    options: [],
    services: [service],
  }).catch((error: unknown) => {
    throw withReason(summary, error);
  });

  await new Promise<void>((resolve, reject) => {
    const finish = (settle: () => void) => {
      clearTimeout(timeout);
      stream.close();
      settle();
    };
    const fail = (reason?: string) =>
      finish(() => reject(new Error(reason ? `${summary}: ${reason}` : summary)));
    const timeout = setTimeout(() => fail('no result after 5 minutes'), OPERATION_TIMEOUT);
    const stream = streamOperation(serverId, AGENT_STACK, started.data.operationId, {
      onComplete: (success) => (success ? finish(resolve) : fail()),
      onError: fail,
      onClose: () => fail('the connection closed before it finished'),
    });
  });
}

export async function updateAgent(
  serverId: number,
  { newTag, pullImages }: UpdateConfig,
  report: (status: UpdateStatus, message: string) => void
) {
  const total = AGENT_SERVICES.length;

  if (newTag) {
    report('updating_image', 'Updating compose file with new image tags...');
    await patchApiV1ServersServeridStacksStacknameCompose(serverId, AGENT_STACK, {
      changes: {
        service_changes: Object.fromEntries(
          AGENT_SERVICES.map(({ name, image }) => [name, { image: `${image}:${newTag}` }])
        ),
      },
    }).catch((error: unknown) => {
      throw withReason('The image tag could not be changed', error);
    });
    await sleep(AFTER_COMPOSE_UPDATE);
  }

  if (pullImages) {
    for (const [index, { name }] of AGENT_SERVICES.entries()) {
      if (index > 0) await sleep(BETWEEN_PULLS);
      report('pulling', `Pulling ${name}... (${index + 1}/${total})`);
      await runOperation(serverId, 'pull', name);
    }
    report('pulling', 'All images pulled. Preparing to restart services...');
    await sleep(AFTER_ALL_PULLS);
  }

  for (const [index, { name }] of AGENT_SERVICES.entries()) {
    report('restarting', `Restarting ${name}... (${index + 1}/${total})`);
    await runOperation(serverId, 'up', name);
    if (name === 'berth-agent') {
      report('health_check', 'Waiting for agent restart (sidecar handoff)...');
      await sleep(AFTER_AGENT_RESTART);
    } else if (index < total - 1) {
      await sleep(BETWEEN_RESTARTS);
    }
  }

  report('health_check', 'Checking agent health...');
  await postApiV1AdminServersIdTest(serverId).catch((error: unknown) => {
    throw withReason('The agent did not answer after the update', error);
  });
}
