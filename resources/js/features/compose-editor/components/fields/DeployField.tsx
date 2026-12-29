import { DeployChange, UpdateRollbackConfig } from '../../types';
import { ClearButton, Disclosure, FieldSection } from '../primitives/FieldSection';
import { StringList } from '../primitives/StringList';
import {
  DurationInput,
  MemoryInput,
  NumberInput,
  SelectInput,
  TextInput,
} from '../primitives/inputs';

interface DeployFieldProps {
  deploy: DeployChange | null;
  onChange: (deploy: DeployChange | null) => void;
  disabled?: boolean;
}

const MODES = { '': 'Default (replicated)', replicated: 'Replicated', global: 'Global' };
const RESTART_CONDITIONS = {
  '': 'Default',
  none: 'None',
  'on-failure': 'On Failure',
  any: 'Any',
};
const FAILURE_ACTIONS = {
  '': 'Default',
  pause: 'Pause',
  continue: 'Continue',
  rollback: 'Rollback',
};
const UPDATE_ORDERS = {
  '': 'Default',
  'stop-first': 'Stop First',
  'start-first': 'Start First',
};

function merged<T extends object>(current: T | undefined, updates: Partial<T>): T | undefined {
  const next = { ...current, ...updates } as T;
  return Object.values(next).some((value) => value !== undefined) ? next : undefined;
}

const nonEmpty = <T,>(values: T[]) => (values.length > 0 ? values : undefined);

export function DeployField({ deploy, onChange, disabled }: DeployFieldProps) {
  const update = (updates: Partial<DeployChange>) => onChange({ ...deploy, ...updates });
  const { resources, restart_policy: restart, placement } = deploy ?? {};
  const updateRestart = (updates: Partial<NonNullable<typeof restart>>) =>
    update({ restart_policy: merged(restart, updates) });
  const updatePlacement = (updates: Partial<NonNullable<typeof placement>>) =>
    update({ placement: merged(placement, updates) });

  return (
    <FieldSection
      title="Deploy Configuration"
      action={
        deploy &&
        Object.keys(deploy).length > 0 && (
          <ClearButton onClick={() => onChange(null)} disabled={disabled} />
        )
      }
    >
      <Disclosure title="Mode & Replicas" defaultOpen>
        <div className="grid grid-cols-2 gap-3">
          <SelectInput
            label="Mode"
            value={deploy?.mode}
            onChange={(mode) => update({ mode })}
            options={MODES}
            disabled={disabled}
          />
          <NumberInput
            label="Replicas"
            value={deploy?.replicas}
            onChange={(replicas) => update({ replicas })}
            placeholder="1"
            disabled={disabled || deploy?.mode === 'global'}
          />
        </div>
      </Disclosure>

      <Disclosure title="Resources">
        {(['limits', 'reservations'] as const).map((kind) => {
          const amounts = resources?.[kind];
          const updateAmounts = (updates: Partial<NonNullable<typeof amounts>>) =>
            update({ resources: merged(resources, { [kind]: merged(amounts, updates) }) });
          return (
            <FieldSection key={kind} title={kind === 'limits' ? 'Limits' : 'Reservations'} nested>
              <div className="grid grid-cols-2 gap-3">
                <TextInput
                  label="CPUs"
                  value={amounts?.cpus}
                  onChange={(cpus) => updateAmounts({ cpus })}
                  placeholder={kind === 'limits' ? '0.5' : '0.25'}
                  disabled={disabled}
                />
                <MemoryInput
                  label="Memory"
                  value={amounts?.memory}
                  onChange={(memory) => updateAmounts({ memory })}
                  placeholder={kind === 'limits' ? '512' : '256'}
                  disabled={disabled}
                />
              </div>
            </FieldSection>
          );
        })}
      </Disclosure>

      <Disclosure title="Restart Policy">
        <div className="grid grid-cols-2 gap-3">
          <SelectInput
            label="Condition"
            value={restart?.condition}
            onChange={(condition) => updateRestart({ condition })}
            options={RESTART_CONDITIONS}
            disabled={disabled}
          />
          <NumberInput
            label="Max Attempts"
            value={restart?.max_attempts}
            onChange={(max_attempts) => updateRestart({ max_attempts })}
            placeholder="3"
            disabled={disabled}
          />
          <DurationInput
            label="Delay"
            value={restart?.delay}
            onChange={(delay) => updateRestart({ delay })}
            disabled={disabled}
          />
          <DurationInput
            label="Window"
            value={restart?.window}
            onChange={(window) => updateRestart({ window })}
            disabled={disabled}
          />
        </div>
      </Disclosure>

      <Disclosure title="Placement">
        <StringList
          title="Constraints"
          values={placement?.constraints}
          onChange={(constraints) => updatePlacement({ constraints: nonEmpty(constraints) })}
          empty="No placement constraints"
          placeholder="node.role==manager"
          nested
          disabled={disabled}
        />
        <StringList
          title="Spread Preferences"
          values={placement?.preferences?.map(({ spread }) => spread)}
          onChange={(spreads) =>
            updatePlacement({ preferences: nonEmpty(spreads.map((spread) => ({ spread }))) })
          }
          empty="No placement preferences"
          placeholder="node.labels.zone"
          nested
          disabled={disabled}
        />
      </Disclosure>

      <Disclosure title="Update Config">
        <RolloutInputs
          config={deploy?.update_config}
          onChange={(update_config) => update({ update_config })}
          disabled={disabled}
        />
      </Disclosure>

      <Disclosure title="Rollback Config">
        <RolloutInputs
          config={deploy?.rollback_config}
          onChange={(rollback_config) => update({ rollback_config })}
          disabled={disabled}
        />
      </Disclosure>
    </FieldSection>
  );
}

interface RolloutInputsProps {
  config: UpdateRollbackConfig | undefined;
  onChange: (config: UpdateRollbackConfig | undefined) => void;
  disabled?: boolean;
}

function RolloutInputs({ config, onChange, disabled }: RolloutInputsProps) {
  const update = (updates: Partial<UpdateRollbackConfig>) => onChange(merged(config, updates));
  return (
    <div className="grid grid-cols-2 gap-3">
      <NumberInput
        label="Parallelism"
        value={config?.parallelism ?? undefined}
        onChange={(parallelism) => update({ parallelism })}
        placeholder="1"
        disabled={disabled}
      />
      <DurationInput
        label="Delay"
        value={config?.delay}
        onChange={(delay) => update({ delay })}
        disabled={disabled}
      />
      <SelectInput
        label="Failure Action"
        value={config?.failure_action}
        onChange={(failure_action) => update({ failure_action })}
        options={FAILURE_ACTIONS}
        disabled={disabled}
      />
      <DurationInput
        label="Monitor"
        value={config?.monitor}
        onChange={(monitor) => update({ monitor })}
        disabled={disabled}
      />
      <NumberInput
        label="Max Failure Ratio"
        value={config?.max_failure_ratio}
        onChange={(max_failure_ratio) => update({ max_failure_ratio })}
        placeholder="0"
        max={1}
        step={0.1}
        disabled={disabled}
      />
      <SelectInput
        label="Order"
        value={config?.order}
        onChange={(order) => update({ order })}
        options={UPDATE_ORDERS}
        disabled={disabled}
      />
    </div>
  );
}
