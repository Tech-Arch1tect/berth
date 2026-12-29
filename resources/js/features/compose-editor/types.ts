import type { ServiceNetworkConfig } from '../../api/generated/models';

export type {
  RawComposeConfig,
  ComposeChanges,
  ServiceChanges,
  NewServiceConfig,
  UpdateRollbackConfig,
  ServiceNetworkConfig,
} from '../../api/generated/models';

export type { VolumeMount2 as VolumeMountChange } from '../../api/generated/models';

export type { PortMapping as PortMappingChange } from '../../api/generated/models';

export interface ComposePort {
  mode: string;
  protocol: string;
  published: string;
  target: string;
  host_ip?: string;
  rawValue?: string;
}

export interface ComposeVolumeMount {
  type: string;
  source: string;
  target: string;
  read_only?: boolean;
  bind?: Record<string, unknown>;
  volume?: Record<string, unknown>;
  tmpfs?: Record<string, unknown>;
  rawValue?: string;
}

export interface ComposeHealthcheck {
  test?: string[];
  interval?: string;
  timeout?: string;
  retries?: number;
  start_period?: string;
  start_interval?: string;
  disable?: boolean;
}

export interface ComposeDependsOn {
  condition: string;
  required?: boolean;
  restart?: boolean;
}

export interface ComposeDeploy {
  mode?: string;
  replicas?: number;
  resources?: {
    limits?: { cpus?: string; memory?: string };
    reservations?: { cpus?: string; memory?: string };
  };
  restart_policy?: {
    condition?: string;
    delay?: string;
    max_attempts?: number;
    window?: string;
  };
  placement?: {
    constraints?: string[];
    preferences?: Array<{ spread: string }>;
  };
}

export interface ComposeBuild {
  context?: string;
  dockerfile?: string;
  args?: Record<string, string>;
  target?: string;
  cache_from?: string[];
  cache_to?: string[];
  platforms?: string[];
  labels?: Record<string, string>;
}

export interface ComposeServiceConfig {
  image?: string;
  build?: ComposeBuild;
  command?: string[] | null;
  entrypoint?: string[] | null;
  ports?: ComposePort[];
  volumes?: ComposeVolumeMount[];
  environment?: Record<string, string>;
  env_file?: string[];
  depends_on?: Record<string, ComposeDependsOn>;
  healthcheck?: ComposeHealthcheck;
  init?: boolean;
  secrets?: ServiceSecretEntry[];
  deploy?: ComposeDeploy;
  networks?: Record<string, ServiceNetworkConfig | null>;
  labels?: Record<string, string>;
  restart?: string;
  working_dir?: string;
  user?: string;
  privileged?: boolean;
  cap_add?: string[];
  cap_drop?: string[];
  devices?: string[];
  dns?: string[];
  extra_hosts?: string[];
  logging?: { driver?: string; options?: Record<string, string> };
}

export interface ComposeNetworkConfig {
  name?: string;
  driver?: string;
  driver_opts?: Record<string, string>;
  external?: boolean;
  ipam?: {
    driver?: string;
    config?: Array<{ subnet?: string; gateway?: string; ip_range?: string }>;
  };
  labels?: Record<string, string>;
}

export interface ComposeVolumeConfig {
  name?: string;
  driver?: string;
  driver_opts?: Record<string, string>;
  external?: boolean;
  labels?: Record<string, string>;
}

export type ServiceSecretEntry = string | Record<string, unknown>;

export interface ComposeSecretConfig {
  file?: string;
  environment?: string;
  external?: boolean;
  name?: string;
}

export interface ComposeConfigConfig extends ComposeSecretConfig {
  content?: string;
}

export interface ResourceConfigs {
  networks: ComposeNetworkConfig;
  volumes: ComposeVolumeConfig;
  secrets: ComposeSecretConfig;
  configs: ComposeConfigConfig;
}

export type ResourceKind = keyof ResourceConfigs;

export interface ComposeConfig {
  compose_file: string;
  services: Record<string, ComposeServiceConfig>;
  networks?: Record<string, ComposeNetworkConfig>;
  volumes?: Record<string, ComposeVolumeConfig>;
  secrets?: Record<string, ComposeSecretConfig>;
  configs?: Record<string, ComposeConfigConfig>;
}

export interface HealthcheckChange {
  test?: string[];
  interval?: string;
  timeout?: string;
  retries?: number;
  start_period?: string;
  start_interval?: string;
  disable?: boolean;
}

export interface DependsOnChange {
  condition?: string;
  restart?: boolean;
  required?: boolean;
}

export interface DeployChange {
  mode?: string;
  replicas?: number;
  resources?: {
    limits?: { cpus?: string; memory?: string };
    reservations?: { cpus?: string; memory?: string };
  };
  restart_policy?: {
    condition?: string;
    delay?: string;
    max_attempts?: number;
    window?: string;
  };
  placement?: {
    constraints?: string[];
    preferences?: { spread: string }[];
  };
  update_config?: {
    parallelism?: number | null;
    delay?: string;
    failure_action?: string;
    monitor?: string;
    max_failure_ratio?: number;
    order?: string;
  };
  rollback_config?: {
    parallelism?: number | null;
    delay?: string;
    failure_action?: string;
    monitor?: string;
    max_failure_ratio?: number;
    order?: string;
  };
}

export interface BuildChange {
  context?: string;
  dockerfile?: string;
  args?: Record<string, string>;
  target?: string;
  cache_from?: string[];
  cache_to?: string[];
  platforms?: string[];
}
