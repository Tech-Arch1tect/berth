import React, {
  createContext,
  useContext,
  useReducer,
  ReactNode,
  useCallback,
  useMemo,
} from 'react';
import {
  ComposeConfig,
  ComposeServiceConfig,
  ResourceConfigs,
  ResourceKind,
  ServiceChanges,
  NewServiceConfig,
  ComposeChanges as ApiComposeChanges,
  RawComposeConfig,
} from '../types';
import { normaliseComposeConfig } from '../utils/composeNormaliser';
import { applyEntryChanges, changedEntries } from '../utils/entryChanges';

export type EditorSection = 'services' | ResourceKind | 'preview';

type ResourceChanges = { [K in ResourceKind]: Record<string, ResourceConfigs[K] | null> };

interface PendingChanges {
  serviceChanges: Record<string, ServiceChanges>;
  resourceChanges: ResourceChanges;
  addServices: Record<string, NewServiceConfig>;
  deleteServices: string[];
  renameServices: Record<string, string>;
}

const emptyChanges: PendingChanges = {
  serviceChanges: {},
  resourceChanges: { networks: {}, volumes: {}, secrets: {}, configs: {} },
  addServices: {},
  deleteServices: [],
  renameServices: {},
};

interface ComposeEditorState {
  composeData: ComposeConfig | null;
  pendingChanges: PendingChanges;
  selectedService: string | null;
  selectedSection: EditorSection;
  isLoading: boolean;
  error: string | null;
  previewViewed: boolean;
}

type Action =
  | { type: 'SET_COMPOSE_DATA'; payload: ComposeConfig }
  | { type: 'SET_LOADING'; payload: boolean }
  | { type: 'SET_ERROR'; payload: string | null }
  | { type: 'SELECT_SERVICE'; payload: string | null }
  | { type: 'SELECT_SECTION'; payload: EditorSection }
  | { type: 'UPDATE_SERVICE'; payload: { serviceName: string; changes: ServiceChanges } }
  | { type: 'ADD_SERVICE'; payload: { serviceName: string; config: NewServiceConfig } }
  | { type: 'DELETE_SERVICE'; payload: string }
  | { type: 'RENAME_SERVICE'; payload: { oldName: string; newName: string } }
  | { type: 'SET_RESOURCES'; payload: Partial<ResourceChanges> }
  | { type: 'RESET_CHANGES' };

const initialState: ComposeEditorState = {
  composeData: null,
  pendingChanges: { ...emptyChanges },
  selectedService: null,
  selectedSection: 'services',
  isLoading: false,
  error: null,
  previewViewed: false,
};

function originalServiceName(renames: Record<string, string>, name: string): string {
  return Object.keys(renames).find((original) => renames[original] === name) ?? name;
}

function reducer(state: ComposeEditorState, action: Action): ComposeEditorState {
  switch (action.type) {
    case 'SET_COMPOSE_DATA': {
      const serviceNames = Object.keys(action.payload.services || {});
      return {
        ...state,
        composeData: action.payload,
        selectedService: serviceNames.length > 0 ? serviceNames[0] : null,
        isLoading: false,
        error: null,
        pendingChanges: { ...emptyChanges },
      };
    }
    case 'SET_LOADING':
      return { ...state, isLoading: action.payload };
    case 'SET_ERROR':
      return { ...state, error: action.payload, isLoading: false };
    case 'SELECT_SERVICE':
      return { ...state, selectedService: action.payload };
    case 'SELECT_SECTION':
      return {
        ...state,
        selectedSection: action.payload,
        previewViewed: action.payload === 'preview' ? true : state.previewViewed,
      };

    case 'UPDATE_SERVICE': {
      const { changes } = action.payload;
      const serviceName = originalServiceName(
        state.pendingChanges.renameServices,
        action.payload.serviceName
      );
      const existingChanges = state.pendingChanges.serviceChanges[serviceName] || {};
      return {
        ...state,
        previewViewed: false,
        pendingChanges: {
          ...state.pendingChanges,
          serviceChanges: {
            ...state.pendingChanges.serviceChanges,
            [serviceName]: { ...existingChanges, ...changes },
          },
        },
      };
    }

    case 'ADD_SERVICE': {
      const { serviceName, config } = action.payload;
      return {
        ...state,
        previewViewed: false,
        pendingChanges: {
          ...state.pendingChanges,
          addServices: {
            ...state.pendingChanges.addServices,
            [serviceName]: config,
          },
        },
      };
    }

    case 'DELETE_SERVICE': {
      const serviceName = originalServiceName(state.pendingChanges.renameServices, action.payload);
      const { [serviceName]: _renamed, ...remainingRenames } = state.pendingChanges.renameServices;
      const { [serviceName]: _changes, ...serviceChanges } = state.pendingChanges.serviceChanges;

      if (state.pendingChanges.addServices[serviceName]) {
        const { [serviceName]: _, ...remainingAdded } = state.pendingChanges.addServices;
        return {
          ...state,
          previewViewed: false,
          pendingChanges: {
            ...state.pendingChanges,
            addServices: remainingAdded,
            serviceChanges,
          },
        };
      }

      return {
        ...state,
        previewViewed: false,
        pendingChanges: {
          ...state.pendingChanges,
          deleteServices: [...state.pendingChanges.deleteServices, serviceName],
          renameServices: remainingRenames,
          serviceChanges,
        },
      };
    }

    case 'RENAME_SERVICE': {
      const { oldName, newName } = action.payload;
      const { [oldName]: added, ...addServices } = state.pendingChanges.addServices;
      if (added) {
        const { [oldName]: changes, ...serviceChanges } = state.pendingChanges.serviceChanges;
        return {
          ...state,
          previewViewed: false,
          pendingChanges: {
            ...state.pendingChanges,
            addServices: { ...addServices, [newName]: added },
            serviceChanges: changes ? { ...serviceChanges, [newName]: changes } : serviceChanges,
          },
        };
      }
      const original = originalServiceName(state.pendingChanges.renameServices, oldName);
      const { [original]: _previous, ...otherRenames } = state.pendingChanges.renameServices;
      return {
        ...state,
        previewViewed: false,
        pendingChanges: {
          ...state.pendingChanges,
          renameServices:
            newName === original ? otherRenames : { ...otherRenames, [original]: newName },
        },
      };
    }

    case 'SET_RESOURCES':
      return {
        ...state,
        previewViewed: false,
        pendingChanges: {
          ...state.pendingChanges,
          resourceChanges: { ...state.pendingChanges.resourceChanges, ...action.payload },
        },
      };

    case 'RESET_CHANGES':
      return {
        ...state,
        pendingChanges: { ...emptyChanges },
        previewViewed: false,
      };
    default:
      return state;
  }
}

function toApiChanges(changes: PendingChanges): ApiComposeChanges {
  const { networks, volumes, secrets, configs } = changes.resourceChanges;
  const all: ApiComposeChanges = {
    service_changes: changes.serviceChanges,
    network_changes: networks,
    volume_changes: volumes,
    secret_changes: secrets,
    config_changes: configs,
    add_services: changes.addServices,
    delete_services: changes.deleteServices,
    rename_services: changes.renameServices,
  };
  return Object.fromEntries(
    Object.entries(all).filter(([, change]) => Object.keys(change).length > 0)
  );
}

interface ComposeEditorContextType {
  state: ComposeEditorState;
  isDirty: boolean;
  apiChanges: ApiComposeChanges;
  setComposeData: (data: RawComposeConfig | ComposeConfig) => void;
  setLoading: (loading: boolean) => void;
  setError: (error: string | null) => void;
  selectService: (serviceName: string | null) => void;
  selectSection: (section: EditorSection) => void;
  updateService: (serviceName: string, changes: ServiceChanges) => void;
  addService: (serviceName: string, config: NewServiceConfig) => void;
  deleteService: (serviceName: string) => void;
  renameService: (oldName: string, newName: string) => void;
  setResources: <K extends ResourceKind>(
    kind: K,
    resources: Record<string, ResourceConfigs[K]>
  ) => void;
  resetChanges: () => void;
  getOriginalService: (serviceName: string) => ComposeServiceConfig | undefined;
  getServiceConfig: (serviceName: string) => ComposeServiceConfig | undefined;
  getResources: <K extends ResourceKind>(kind: K) => Record<string, ResourceConfigs[K]>;
}

const ComposeEditorContext = createContext<ComposeEditorContextType | undefined>(undefined);

export interface ComposeEditorProviderProps {
  children: ReactNode;
}

export const ComposeEditorProvider: React.FC<ComposeEditorProviderProps> = ({ children }) => {
  const [state, dispatch] = useReducer(reducer, initialState);

  const apiChanges = useMemo(() => toApiChanges(state.pendingChanges), [state.pendingChanges]);
  const isDirty = Object.keys(apiChanges).length > 0;

  const setComposeData = useCallback((data: RawComposeConfig | ComposeConfig) => {
    const normalised = normaliseComposeConfig(data);
    dispatch({ type: 'SET_COMPOSE_DATA', payload: normalised });
  }, []);

  const setLoading = useCallback((loading: boolean) => {
    dispatch({ type: 'SET_LOADING', payload: loading });
  }, []);

  const setError = useCallback((error: string | null) => {
    dispatch({ type: 'SET_ERROR', payload: error });
  }, []);

  const selectService = useCallback((serviceName: string | null) => {
    dispatch({ type: 'SELECT_SERVICE', payload: serviceName });
  }, []);

  const selectSection = useCallback((section: EditorSection) => {
    dispatch({ type: 'SELECT_SECTION', payload: section });
  }, []);

  const updateService = useCallback((serviceName: string, changes: ServiceChanges) => {
    dispatch({ type: 'UPDATE_SERVICE', payload: { serviceName, changes } });
  }, []);

  const addService = useCallback((serviceName: string, config: NewServiceConfig) => {
    dispatch({ type: 'ADD_SERVICE', payload: { serviceName, config } });
  }, []);

  const deleteService = useCallback((serviceName: string) => {
    dispatch({ type: 'DELETE_SERVICE', payload: serviceName });
  }, []);

  const renameService = useCallback((oldName: string, newName: string) => {
    dispatch({ type: 'RENAME_SERVICE', payload: { oldName, newName } });
  }, []);

  const setResources = useCallback(
    <K extends ResourceKind>(kind: K, resources: Record<string, ResourceConfigs[K]>) => {
      const original = state.composeData?.[kind] as Record<string, ResourceConfigs[K]> | undefined;
      dispatch({
        type: 'SET_RESOURCES',
        payload: { [kind]: changedEntries(original, resources) },
      });
    },
    [state.composeData]
  );

  const resetChanges = useCallback(() => {
    dispatch({ type: 'RESET_CHANGES' });
  }, []);

  const getOriginalService = useCallback(
    (shownName: string): ComposeServiceConfig | undefined => {
      const { renameServices, addServices, deleteServices } = state.pendingChanges;
      const serviceName = originalServiceName(renameServices, shownName);
      if (addServices[serviceName]) return addServices[serviceName] as ComposeServiceConfig;
      if (deleteServices.includes(serviceName)) return undefined;
      return state.composeData?.services[serviceName];
    },
    [state.composeData, state.pendingChanges]
  );

  const getServiceConfig = useCallback(
    (shownName: string): ComposeServiceConfig | undefined => {
      const { renameServices, serviceChanges } = state.pendingChanges;
      const original = getOriginalService(shownName);
      const changes = serviceChanges[originalServiceName(renameServices, shownName)];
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
    },
    [state.pendingChanges, getOriginalService]
  );

  const getResources = useCallback(
    <K extends ResourceKind>(kind: K) =>
      applyEntryChanges(
        state.composeData?.[kind] as Record<string, ResourceConfigs[K]> | undefined,
        state.pendingChanges.resourceChanges[kind]
      ),
    [state.composeData, state.pendingChanges.resourceChanges]
  );

  const value: ComposeEditorContextType = {
    state,
    isDirty,
    apiChanges,
    setComposeData,
    setLoading,
    setError,
    selectService,
    selectSection,
    updateService,
    addService,
    deleteService,
    renameService,
    setResources,
    resetChanges,
    getOriginalService,
    getServiceConfig,
    getResources,
  };

  return <ComposeEditorContext.Provider value={value}>{children}</ComposeEditorContext.Provider>;
};

export const useComposeEditor = (): ComposeEditorContextType => {
  const context = useContext(ComposeEditorContext);
  if (!context) {
    throw new Error('useComposeEditor must be used within ComposeEditorProvider');
  }
  return context;
};
