import { cn } from '../../../../shared/utils/cn';
import { theme } from '../../../../shared/theme';
import type { BuildConfig } from '../../types';
import { fieldsOf, type FieldProps } from '../../utils/fields';
import { ClearButton, FieldSection } from '../primitives/FieldSection';
import { KeyValueList } from '../primitives/KeyValueList';
import { StringList } from '../primitives/StringList';
import { TextInput } from '../primitives/inputs';

export function BuildField({ value: build, onChange }: FieldProps<BuildConfig>) {
  const field = fieldsOf(build, (changes) => onChange({ ...build, ...changes }));

  return (
    <FieldSection
      title="Build Configuration"
      action={
        Object.keys(build ?? {}).length > 0 && <ClearButton onClick={() => onChange(undefined)} />
      }
    >
      <div className={cn('space-y-4 rounded-lg p-3', theme.surface.subtle)}>
        <TextInput
          label="Context"
          {...field('context')}
          hint="Path to build context or Git repository URL"
          placeholder="./"
          mono
        />
        <TextInput label="Dockerfile" {...field('dockerfile')} placeholder="Dockerfile" mono />
        <TextInput
          label="Target"
          {...field('target')}
          hint="Multi-stage build target"
          placeholder="production"
        />
        <KeyValueList
          title="Build Arguments"
          {...field('args')}
          empty="No build arguments"
          namePlaceholder="ARG_NAME"
          nested
        />
        <StringList
          title="Cache From"
          {...field('cache_from')}
          empty="No cache sources"
          placeholder="myapp:cache"
          nested
        />
        <StringList
          title="Cache To"
          {...field('cache_to')}
          empty="No cache destinations"
          placeholder="type=local,dest=path/to/cache"
          nested
        />
        <StringList
          title="Platforms"
          {...field('platforms')}
          empty="No target platforms"
          placeholder="linux/amd64"
          hint="e.g., linux/amd64, linux/arm64, linux/arm/v7"
          nested
        />
      </div>
    </FieldSection>
  );
}
