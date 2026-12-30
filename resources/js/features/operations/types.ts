import type { OperationRequest, StreamMessage } from '../../api/generated/models';

export type { OperationRequest, StreamMessage };

export type DockerOperationRequest = Omit<OperationRequest, 'command'> & {
  command: Exclude<OperationRequest['command'], 'create-archive' | 'extract-archive'>;
};
