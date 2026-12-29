import { KeyValueList } from '../primitives/KeyValueList';

interface LabelsFieldProps {
  labels: Record<string, string>;
  onChange: (labels: Record<string, string>) => void;
  disabled?: boolean;
}

export function LabelsField({ labels, onChange, disabled }: LabelsFieldProps) {
  return (
    <KeyValueList
      title="Labels"
      values={labels}
      onChange={onChange}
      empty="No labels defined"
      disabled={disabled}
    />
  );
}
