import { createContext, useContext, useMemo, useReducer, type ReactNode } from 'react';
import type {
  ComposeChanges,
  ComposeConfig,
  ComposeServiceConfig,
  NewServiceConfig,
  ResourceConfigs,
  ResourceKind,
  ServiceChanges,
} from '../types';
import { applyEntryChanges, changedEntries } from '../utils/entryChanges';

type ResourceChanges = { [K in ResourceKind]: Record<string, ResourceConfigs[K] | null> };

interface PendingChanges {
  serviceChanges: Record<string, ServiceChanges>;
  resourceChanges: ResourceChanges;
  addServices: Record<string, NewServiceConfig>;
  deleteServices: string[];
  renameServices: Record<string, string>;
}

const noChanges: PendingChanges = {
  serviceChanges: {},
  resourceChanges: { networks: {}, volumes: {}, secrets: {}, configs: {} },
  addServices: {},
  deleteServices: [],
  renameServices: {},
};

type Action =
  | { type: 'UPDATE_SERVICE'; name: string; changes: ServiceChanges }
  | { type: 'ADD_SERVICE'; name: string; config: NewServiceConfig }
  | { type: 'DELETE_SERVICE'; name: string }
  | { type: 'RENAME_SERVICE'; name: string; newName: string }
  | { type: 'SET_RESOURCES'; changes: Partial<ResourceChanges> }
  | { type: 'RESET' };

function originalServiceName(renames: Record<string, string>, name: string): string {
  return Object.keys(renames).find((original) => renames[original] === name) ?? name;
}

function without<T>(entries: Record<string, T>, name: string): Record<string, T> {
  const { [name]: _, ...rest } = entries;
  return rest;
}

function renameDependencies(
  serviceChanges: Record<string, ServiceChanges>,
  renames: Record<string, string>,
  appliesTo: (name: string) => boolean = () => true
): Record<string, ServiceChanges> {
  return Object.fromEntries(
    Object.entries(serviceChanges).map(([name, changes]) => {
      if (!changes.depends_on || !appliesTo(name)) return [name, changes];
      const dependencies = Object.entries(changes.depends_on);
      const depends_on = Object.fromEntries(
        dependencies.map(([other, settings]) => [renames[other] ?? other, settings])
      );
      return [name, { ...changes, depends_on }];
    })
  );
}

function reducer(pending: PendingChanges, action: Action): PendingChanges {
  const { serviceChanges, resourceChanges, addServices, deleteServices, renameServices } = pending;

  switch (action.type) {
    case 'UPDATE_SERVICE': {
      const name = originalServiceName(renameServices, action.name);
      const changes = { ...serviceChanges[name], ...action.changes };
      return { ...pending, serviceChanges: { ...serviceChanges, [name]: changes } };
    }
    case 'ADD_SERVICE':
      return { ...pending, addServices: { ...addServices, [action.name]: action.config } };
    case 'DELETE_SERVICE': {
      const name = originalServiceName(renameServices, action.name);
      return {
        ...pending,
        serviceChanges: without(serviceChanges, name),
        addServices: without(addServices, name),
        renameServices: without(renameServices, name),
        deleteServices: name in addServices ? deleteServices : [...deleteServices, name],
      };
    }
    case 'RENAME_SERVICE': {
      const { name, newName } = action;
      if (name in addServices) {
        const changes = serviceChanges[name];
        return {
          ...pending,
          addServices: { ...without(addServices, name), [newName]: addServices[name] },
          serviceChanges: renameDependencies(
            { ...without(serviceChanges, name), ...(changes && { [newName]: changes }) },
            { [name]: newName }
          ),
        };
      }
      const original = originalServiceName(renameServices, name);
      const others = without(renameServices, original);
      return {
        ...pending,
        renameServices: newName === original ? others : { ...others, [original]: newName },
      };
    }
    case 'SET_RESOURCES':
      return { ...pending, resourceChanges: { ...resourceChanges, ...action.changes } };
    case 'RESET':
      return noChanges;
  }
}

function toApiChanges(pending: PendingChanges): ComposeChanges {
  const { networks, volumes, secrets, configs } = pending.resourceChanges;
  const all: ComposeChanges = {
    service_changes: renameDependencies(
      pending.serviceChanges,
      pending.renameServices,
      (name) => name in pending.addServices
    ),
    network_changes: networks,
    volume_changes: volumes,
    secret_changes: secrets,
    config_changes: configs,
    add_services: pending.addServices,
    delete_services: pending.deleteServices,
    rename_services: pending.renameServices,
  };
  return Object.fromEntries(
    Object.entries(all).filter(([, change]) => Object.keys(change).length > 0)
  );
}

function useEditorState(config: ComposeConfig) {
  const [pending, dispatch] = useReducer(reducer, noChanges);
  const apiChanges = useMemo(() => toApiChanges(pending), [pending]);

  const getOriginalService = (shownName: string): ComposeServiceConfig | undefined => {
    const name = originalServiceName(pending.renameServices, shownName);
    if (pending.addServices[name]) return pending.addServices[name] as ComposeServiceConfig;
    return pending.deleteServices.includes(name) ? undefined : config.services[name];
  };

  const getServiceConfig = (shownName: string): ComposeServiceConfig | undefined => {
    const original = getOriginalService(shownName);
    const changes = pending.serviceChanges[originalServiceName(pending.renameServices, shownName)];
    if (!original || !changes) return original;

    const { environment, labels, command, entrypoint, healthcheck, init, ...replaced } = changes;
    return {
      ...original,
      ...replaced,
      environment: applyEntryChanges(original.environment, environment),
      labels: applyEntryChanges(original.labels, labels),
      ...(healthcheck && {
        healthcheck: Object.keys(healthcheck).length === 0 ? undefined : healthcheck,
      }),
      ...(typeof init === 'boolean' && { init: init || undefined }),
      ...(command && { command: command.values }),
      ...(entrypoint && { entrypoint: entrypoint.values }),
    } as ComposeServiceConfig;
  };

  const kept = Object.keys(config.services).filter(
    (name) => !pending.deleteServices.includes(name)
  );
  const added = Object.keys(pending.addServices);
  const originalOf = <K extends ResourceKind>(kind: K) =>
    config[kind] as Record<string, ResourceConfigs[K]> | undefined;

  return {
    pending,
    apiChanges,
    isDirty: Object.keys(apiChanges).length > 0,
    serviceNames: [
      ...new Set([...kept.map((name) => pending.renameServices[name] ?? name), ...added]),
    ].sort(),
    dependencyNames: [...new Set([...kept, ...added])],
    getOriginalService,
    getServiceConfig,
    getDependents: (shownName: string) => {
      const name = originalServiceName(pending.renameServices, shownName);
      return [...kept, ...added]
        .map((other) => pending.renameServices[other] ?? other)
        .filter((other) => other !== shownName && getServiceConfig(other)?.depends_on?.[name]);
    },
    getResources: <K extends ResourceKind>(kind: K) =>
      applyEntryChanges(originalOf(kind), pending.resourceChanges[kind]),
    setResources: <K extends ResourceKind>(
      kind: K,
      resources: Record<string, ResourceConfigs[K]>
    ) =>
      dispatch({
        type: 'SET_RESOURCES',
        changes: { [kind]: changedEntries(originalOf(kind), resources) },
      }),
    updateService: (name: string, changes: ServiceChanges) =>
      dispatch({ type: 'UPDATE_SERVICE', name, changes }),
    addService: (name: string, config: NewServiceConfig) =>
      dispatch({ type: 'ADD_SERVICE', name, config }),
    deleteService: (name: string) => dispatch({ type: 'DELETE_SERVICE', name }),
    renameService: (name: string, newName: string) =>
      dispatch({ type: 'RENAME_SERVICE', name, newName }),
    resetChanges: () => dispatch({ type: 'RESET' }),
  };
}

const ComposeEditorContext = createContext<ReturnType<typeof useEditorState> | undefined>(
  undefined
);

interface ComposeEditorProviderProps {
  config: ComposeConfig;
  children: ReactNode;
}

export function ComposeEditorProvider({ config, children }: ComposeEditorProviderProps) {
  return (
    <ComposeEditorContext.Provider value={useEditorState(config)}>
      {children}
    </ComposeEditorContext.Provider>
  );
}

export function useComposeEditor() {
  const context = useContext(ComposeEditorContext);
  if (!context) {
    throw new Error('useComposeEditor must be used within ComposeEditorProvider');
  }
  return context;
}
