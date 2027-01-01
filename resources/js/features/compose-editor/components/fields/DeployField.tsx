import type { DeployConfig, UpdateRollbackConfig } from '../../types';
import { fieldsOf, type FieldProps } from '../../utils/fields';
import { ClearButton, Disclosure, FieldSection } from '../primitives/FieldSection';
import { StringList } from '../primitives/StringList';
import {
  DurationInput,
  MemoryInput,
  NumberInput,
  SelectInput,
  TextInput,
} from '../primitives/inputs';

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

function groupOf<T extends object>({ value, onChange }: FieldProps<T>) {
  return fieldsOf(value, (changes) => {
    const next = { ...value, ...changes } as T;
    onChange(Object.values(next).some((setting) => setting !== undefined) ? next : undefined);
  });
}

export function DeployField({ value: deploy, onChange }: FieldProps<DeployConfig>) {
  const field = fieldsOf(deploy, (changes) => onChange({ ...deploy, ...changes }));
  const resources = groupOf(field('resources'));
  const restart = groupOf(field('restart_policy'));
  const placement = groupOf(field('placement'));
  const preferences = placement('preferences');

  return (
    <FieldSection
      title="Deploy Configuration"
      action={
        Object.keys(deploy ?? {}).length > 0 && <ClearButton onClick={() => onChange(undefined)} />
      }
    >
      <Disclosure title="Mode & Replicas" defaultOpen>
        <div className="grid grid-cols-2 gap-3">
          <SelectInput label="Mode" {...field('mode')} options={MODES} />
          <NumberInput
            label="Replicas"
            {...field('replicas')}
            placeholder="1"
            disabled={deploy?.mode === 'global'}
          />
        </div>
      </Disclosure>

      <Disclosure title="Resources">
        {(['limits', 'reservations'] as const).map((kind) => {
          const amount = groupOf(resources(kind));
          return (
            <FieldSection key={kind} title={kind === 'limits' ? 'Limits' : 'Reservations'} nested>
              <div className="grid grid-cols-2 gap-3">
                <TextInput
                  label="CPUs"
                  {...amount('cpus')}
                  placeholder={kind === 'limits' ? '0.5' : '0.25'}
                />
                <MemoryInput
                  label="Memory"
                  {...amount('memory')}
                  placeholder={kind === 'limits' ? '512' : '256'}
                />
              </div>
            </FieldSection>
          );
        })}
      </Disclosure>

      <Disclosure title="Restart Policy">
        <div className="grid grid-cols-2 gap-3">
          <SelectInput label="Condition" {...restart('condition')} options={RESTART_CONDITIONS} />
          <NumberInput label="Max Attempts" {...restart('max_attempts')} placeholder="3" />
          <DurationInput label="Delay" {...restart('delay')} />
          <DurationInput label="Window" {...restart('window')} />
        </div>
      </Disclosure>

      <Disclosure title="Placement">
        <StringList
          title="Constraints"
          {...placement('constraints')}
          empty="No placement constraints"
          placeholder="node.role==manager"
          nested
        />
        <StringList
          title="Spread Preferences"
          value={preferences.value?.map(({ spread }) => spread)}
          onChange={(spreads) => preferences.onChange(spreads?.map((spread) => ({ spread })))}
          empty="No placement preferences"
          placeholder="node.labels.zone"
          nested
        />
      </Disclosure>

      <Disclosure title="Update Config">
        <RolloutInputs {...field('update_config')} />
      </Disclosure>

      <Disclosure title="Rollback Config">
        <RolloutInputs {...field('rollback_config')} />
      </Disclosure>
    </FieldSection>
  );
}

function RolloutInputs(props: FieldProps<UpdateRollbackConfig>) {
  const field = groupOf(props);
  return (
    <div className="grid grid-cols-2 gap-3">
      <NumberInput label="Parallelism" {...field('parallelism')} placeholder="1" />
      <DurationInput label="Delay" {...field('delay')} />
      <SelectInput label="Failure Action" {...field('failure_action')} options={FAILURE_ACTIONS} />
      <DurationInput label="Monitor" {...field('monitor')} />
      <NumberInput
        label="Max Failure Ratio"
        {...field('max_failure_ratio')}
        placeholder="0"
        max={1}
        step={0.1}
      />
      <SelectInput label="Order" {...field('order')} options={UPDATE_ORDERS} />
    </div>
  );
}
