import { TextField } from '../../../shared/components/TextField';

interface CodeFieldProps {
  value: string;
  onChange: (value: string) => void;
  error?: string;
}

export function CodeField(props: CodeFieldProps) {
  return (
    <TextField
      {...props}
      label="Authentication code"
      name="code"
      hint="The 6-digit code from your authenticator app."
      placeholder="123456"
      inputMode="numeric"
      autoComplete="one-time-code"
      maxLength={6}
      pattern="[0-9]{6}"
      required
    />
  );
}
