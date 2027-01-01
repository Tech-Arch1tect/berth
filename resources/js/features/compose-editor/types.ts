import type {
  ConfigConfig,
  NetworkConfig,
  PortMapping,
  SecretConfig,
  ServiceChanges,
  VolumeConfig,
  VolumeMount2,
} from '../../api/generated/models';

export type {
  BuildConfig,
  ComposeChanges,
  DependsOnConfig,
  DeployConfig,
  HealthcheckConfig,
  NetworkConfig,
  NewServiceConfig,
  ServiceChanges,
  ServiceNetworkConfig,
  UpdateRollbackConfig,
  VolumeConfig,
} from '../../api/generated/models';

export type ComposePort = PortMapping & { rawValue?: string };
export type ComposeVolumeMount = VolumeMount2 & { rawValue?: string };
export type InlineConfig = ConfigConfig & { content?: string };

type Written<K extends keyof ServiceChanges> = { [P in K]?: NonNullable<ServiceChanges[P]> };

export interface ComposeServiceConfig extends Written<
  'image' | 'build' | 'depends_on' | 'healthcheck' | 'init' | 'deploy' | 'networks' | 'restart'
> {
  command?: string[] | null;
  entrypoint?: string[] | null;
  ports?: ComposePort[];
  volumes?: ComposeVolumeMount[];
  environment?: Record<string, string>;
  labels?: Record<string, string>;
  secrets?: (string | Record<string, unknown>)[];
  notOffered?: string[];
}

export interface ResourceConfigs {
  networks: NetworkConfig;
  volumes: VolumeConfig;
  secrets: SecretConfig;
  configs: InlineConfig;
}

export type ResourceKind = keyof ResourceConfigs;

export type ComposeConfig = { services: Record<string, ComposeServiceConfig> } & {
  [K in ResourceKind]?: Record<string, ResourceConfigs[K]>;
};
