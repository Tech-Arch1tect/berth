import type {
  BuildConfig,
  ComposeConfig,
  ComposePort,
  ComposeServiceConfig,
  ComposeVolumeMount,
  DependsOnConfig,
  DeployConfig,
  HealthcheckConfig,
} from '../types';
import { splitArgs } from './shellWords';

type Raw = Record<string, unknown>;

const asRecord = (value: unknown): Raw =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Raw) : {};
const asList = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const asText = (value: unknown) => (value ? String(value) : undefined);

export const hasEnvVars = (value: string | undefined) => value?.includes('${') ?? false;

function splitAtColons(text: string): string[] {
  const parts = [''];
  let depth = 0;
  [...text].forEach((char, i, chars) => {
    if (char === '[' || (char === '{' && chars[i - 1] === '$')) depth++;
    if ((char === ']' || char === '}') && depth > 0) depth--;
    if (char === ':' && depth === 0) parts.push('');
    else parts[parts.length - 1] += char;
  });
  return parts.length > 1 && !parts[parts.length - 1] ? parts.slice(0, -1) : parts;
}

export function normalisePort(port: unknown): ComposePort {
  if (typeof port === 'object') {
    const { protocol, published, target, host_ip } = asRecord(port);
    return {
      protocol: String(protocol || 'tcp'),
      published: String(published ?? ''),
      target: String(target ?? ''),
      host_ip: asText(host_ip),
    };
  }
  const rawValue = String(port ?? '').trim();
  const [, address, protocol = 'tcp'] = rawValue.match(/^(.+?)(?:\/(tcp|udp))?$/) ?? [];
  const parts = splitAtColons(address ?? '');
  const [target = '', published = '', host_ip] = parts.length > 3 ? [] : parts.reverse();
  return { protocol, published, target, host_ip, rawValue };
}

export function normaliseVolume(volume: unknown): ComposeVolumeMount {
  if (typeof volume === 'object') {
    const { type, source, target, read_only } = asRecord(volume);
    return {
      type: String(type || 'bind'),
      source: String(source || ''),
      target: String(target || ''),
      read_only: Boolean(read_only),
    };
  }
  const rawValue = String(volume).trim();
  const [source, target, ...options] = splitAtColons(rawValue);
  if (target === undefined) {
    return { type: 'volume', source: '', target: rawValue, read_only: false, rawValue };
  }
  return {
    type: /^[/.~]/.test(source) || hasEnvVars(source) ? 'bind' : 'volume',
    source,
    target,
    read_only: options.join(':').split(',').includes('ro'),
    rawValue,
  };
}

function normaliseTextMap(written: unknown): Record<string, string> {
  const entries = Array.isArray(written)
    ? written
        .filter((entry) => typeof entry === 'string')
        .map((entry) => {
          const end = entry.indexOf('=');
          return end > 0 ? [entry.slice(0, end), entry.slice(end + 1)] : [entry, ''];
        })
    : Object.entries(asRecord(written));
  return Object.fromEntries(entries.map(([name, value]) => [name, String(value ?? '')]));
}

function withTextMaps(config: Raw, ...keys: string[]): Raw {
  const maps = keys.filter((key) => config[key]);
  return {
    ...config,
    ...Object.fromEntries(maps.map((key) => [key, normaliseTextMap(config[key])])),
  };
}

function normaliseDependsOn(written: unknown): Record<string, DependsOnConfig> {
  const entries = Array.isArray(written)
    ? written.map((name) => [String(name), {}] as const)
    : Object.entries(asRecord(written));
  return Object.fromEntries(
    entries.map(([name, settings]) => {
      const { condition, required, restart } = asRecord(settings);
      return [
        name,
        {
          condition: String(condition || 'service_started'),
          ...(required !== undefined && { required: Boolean(required) }),
          ...(restart !== undefined && { restart: Boolean(restart) }),
        },
      ];
    })
  );
}

function normaliseBuild(build: unknown): BuildConfig | undefined {
  if (!build) return undefined;
  return typeof build === 'string' ? { context: build } : withTextMaps(asRecord(build), 'args');
}

function normaliseHealthcheck(written: unknown): HealthcheckConfig | undefined {
  if (!written) return undefined;
  const { test, ...settings } = asRecord(written);
  if (test === undefined) return settings;
  return { ...settings, test: typeof test === 'string' ? ['CMD-SHELL', test] : (test as string[]) };
}

function normaliseDeploy(written: unknown): DeployConfig | undefined {
  if (!written) return undefined;
  const deploy = asRecord(written);
  const resources = { ...asRecord(deploy.resources) };
  for (const kind of ['limits', 'reservations']) {
    if (resources[kind]) resources[kind] = withTexts(asRecord(resources[kind]), 'cpus', 'memory');
  }
  return deploy.resources ? { ...deploy, resources } : deploy;
}

function withTexts(config: Raw, ...keys: string[]): Raw {
  const texts = keys.filter((key) => config[key] !== undefined);
  return { ...config, ...Object.fromEntries(texts.map((key) => [key, String(config[key])])) };
}

export function normaliseCommand(command: unknown): string[] | null {
  if (Array.isArray(command)) return command.map(String);
  if (typeof command !== 'string') return null;
  return hasEnvVars(command) ? [command] : splitArgs(command);
}

export function normaliseServiceConfig(service: unknown): ComposeServiceConfig {
  if (!service) return {};
  const written = asRecord(service);
  const offered = {
    image: asText(written.image),
    build: normaliseBuild(written.build),
    command: normaliseCommand(written.command),
    entrypoint: normaliseCommand(written.entrypoint),
    ports: asList(written.ports).map(normalisePort),
    volumes: asList(written.volumes).map(normaliseVolume),
    environment: normaliseTextMap(written.environment),
    depends_on: normaliseDependsOn(written.depends_on),
    healthcheck: normaliseHealthcheck(written.healthcheck),
    init: written.init === true || undefined,
    secrets: written.secrets as ComposeServiceConfig['secrets'],
    deploy: normaliseDeploy(written.deploy),
    networks: Array.isArray(written.networks)
      ? Object.fromEntries(written.networks.map((name) => [String(name), null]))
      : (written.networks as ComposeServiceConfig['networks']),
    labels: normaliseTextMap(written.labels),
    restart: asText(written.restart),
  };
  return { ...offered, notOffered: Object.keys(written).filter((key) => !(key in offered)) };
}

const mapValues = <T>(entries: unknown, read: (value: unknown) => T): Record<string, T> =>
  Object.fromEntries(Object.entries(asRecord(entries)).map(([name, value]) => [name, read(value)]));

function normaliseResource(written: unknown): Raw {
  const config = withTextMaps(asRecord(written), 'driver_opts', 'labels');
  return config.external === undefined ? config : { ...config, external: Boolean(config.external) };
}

export function normaliseComposeConfig(written: unknown): ComposeConfig {
  const file = asRecord(written);
  return {
    services: mapValues(file.services, normaliseServiceConfig),
    networks: mapValues(file.networks, normaliseResource),
    volumes: mapValues(file.volumes, normaliseResource),
    secrets: mapValues(file.secrets, normaliseResource),
    configs: mapValues(file.configs, normaliseResource),
  };
}
