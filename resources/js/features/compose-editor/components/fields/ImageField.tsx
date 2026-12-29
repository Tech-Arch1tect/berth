import { theme } from '../../../../shared/theme';
import { TextInput } from '../primitives/inputs';

interface ImageFieldProps {
  image: string | undefined;
  onChange: (image: string) => void;
  disabled?: boolean;
}

export function ImageField({ image, onChange, disabled }: ImageFieldProps) {
  return (
    <TextInput
      label="Image"
      labelClassName={`mb-2 block ${theme.forms.compact.heading}`}
      value={image}
      onChange={(next = '') => onChange(next)}
      placeholder="nginx:latest"
      mono
      disabled={disabled}
    />
  );
}
