import { cn } from '../../../../shared/utils/cn';
import { theme } from '../../../../shared/theme';
import { BuildChange } from '../../types';
import { ClearButton, FieldSection } from '../primitives/FieldSection';
import { KeyValueList } from '../primitives/KeyValueList';
import { StringList } from '../primitives/StringList';
import { TextInput } from '../primitives/inputs';

interface BuildFieldProps {
  build: BuildChange | null;
  onChange: (build: BuildChange | null) => void;
  disabled?: boolean;
}

export function BuildField({ build, onChange, disabled }: BuildFieldProps) {
  const update = (updates: Partial<BuildChange>) => onChange({ ...build, ...updates });

  return (
    <FieldSection
      title="Build Configuration"
      action={
        build &&
        Object.keys(build).length > 0 && (
          <ClearButton onClick={() => onChange(null)} disabled={disabled} />
        )
      }
    >
      <div className={cn('space-y-4 rounded-lg p-3', theme.surface.subtle)}>
        <TextInput
          label="Context"
          value={build?.context}
          onChange={(context) => update({ context })}
          hint="Path to build context or Git repository URL"
          placeholder="./"
          mono
          disabled={disabled}
        />
        <TextInput
          label="Dockerfile"
          value={build?.dockerfile}
          onChange={(dockerfile) => update({ dockerfile })}
          placeholder="Dockerfile"
          mono
          disabled={disabled}
        />
        <TextInput
          label="Target"
          value={build?.target}
          onChange={(target) => update({ target })}
          hint="Multi-stage build target"
          placeholder="production"
          disabled={disabled}
        />
        <KeyValueList
          title="Build Arguments"
          values={build?.args}
          onChange={(args) => update({ args })}
          empty="No build arguments"
          namePlaceholder="ARG_NAME"
          nested
          disabled={disabled}
        />
        <StringList
          title="Cache From"
          values={build?.cache_from}
          onChange={(cache_from) => update({ cache_from })}
          empty="No cache sources"
          placeholder="myapp:cache"
          nested
          disabled={disabled}
        />
        <StringList
          title="Cache To"
          values={build?.cache_to}
          onChange={(cache_to) => update({ cache_to })}
          empty="No cache destinations"
          placeholder="type=local,dest=path/to/cache"
          nested
          disabled={disabled}
        />
        <StringList
          title="Platforms"
          values={build?.platforms}
          onChange={(platforms) => update({ platforms })}
          empty="No target platforms"
          placeholder="linux/amd64"
          hint="e.g., linux/amd64, linux/arm64, linux/arm/v7"
          nested
          disabled={disabled}
        />
      </div>
    </FieldSection>
  );
}
