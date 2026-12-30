import { useState } from 'react';
import { CheckIcon, ClipboardDocumentIcon } from '@heroicons/react/24/outline';
import { cn } from '../utils/cn';
import { copyToClipboard } from '../utils/clipboard';
import { theme } from '../theme';

interface CopyButtonProps {
  text: string;
  label: string;
}

export function CopyButton({ text, label }: CopyButtonProps) {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    if (!(await copyToClipboard(text))) return;
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const Icon = copied ? CheckIcon : ClipboardDocumentIcon;
  return (
    <button
      type="button"
      onClick={() => void copy()}
      aria-label={copied ? 'Copied' : label}
      className={cn('flex h-11 w-11 items-center justify-center', theme.buttons.ghost)}
    >
      <Icon className={cn('h-5 w-5', copied ? theme.text.success : theme.text.muted)} />
    </button>
  );
}
