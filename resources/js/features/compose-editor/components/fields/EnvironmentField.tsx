import { KeyValueList } from '../primitives/KeyValueList';

interface EnvironmentFieldProps {
  environment: Record<string, string>;
  onChange: (environment: Record<string, string>) => void;
  disabled?: boolean;
}

export function EnvironmentField({ environment, onChange, disabled }: EnvironmentFieldProps) {
  return (
    <KeyValueList
      title="Environment Variables"
      values={environment}
      onChange={onChange}
      empty="No environment variables defined"
      namePlaceholder="KEY"
      maskSecrets
      hint="Secret-like variables (password, token, key) are automatically masked."
      disabled={disabled}
    />
  );
}
