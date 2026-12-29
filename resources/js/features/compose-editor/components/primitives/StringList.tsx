import { useState } from 'react';
import { ArrowDownIcon, ArrowUpIcon } from '@heroicons/react/24/outline';
import { cn } from '../../../../shared/utils/cn';
import { theme } from '../../../../shared/theme';
import { AddButton, FieldSection, RemoveButton } from './FieldSection';

interface StringListProps {
  title: string;
  values: string[] | null | undefined;
  onChange: (values: string[]) => void;
  empty: string;
  placeholder?: string;
  addLabel?: string;
  hint?: string;
  ordered?: boolean;
  nested?: boolean;
  disabled?: boolean;
}

export function StringList({
  title,
  values,
  onChange,
  empty,
  placeholder,
  addLabel,
  hint,
  ordered,
  nested,
  disabled,
}: StringListProps) {
  const saved = JSON.stringify(values ?? []);
  const [draft, setDraft] = useState({ items: values ?? [], saved });
  if (draft.saved !== saved) setDraft({ items: values ?? [], saved });
  const { items } = draft;

  const update = (next: string[]) => {
    const kept = ordered ? next : next.filter((item) => item.trim());
    const nextSaved = JSON.stringify(kept);
    setDraft({ items: next, saved: nextSaved });
    if (nextSaved !== saved) onChange(kept);
  };
  const move = (index: number, to: number) => {
    const next = [...items];
    [next[index], next[to]] = [next[to], next[index]];
    update(next);
  };

  return (
    <FieldSection
      title={title}
      nested={nested}
      hint={hint}
      empty={items.length === 0 && empty}
      action={
        <AddButton label={addLabel} onClick={() => update([...items, ''])} disabled={disabled} />
      }
    >
      {items.map((item, index) => {
        const label = item || `entry ${index + 1}`;
        return (
          <div key={index} className="flex items-center gap-1">
            <input
              type="text"
              aria-label={`${title} ${index + 1}`}
              value={item}
              onChange={(event) =>
                update(items.map((other, i) => (i === index ? event.target.value : other)))
              }
              disabled={disabled}
              placeholder={placeholder}
              className={cn(theme.forms.compact.input, 'min-w-0 flex-1 font-mono')}
            />
            {ordered && (
              <>
                <button
                  type="button"
                  aria-label={`Move ${label} up`}
                  onClick={() => move(index, index - 1)}
                  disabled={disabled || index === 0}
                  className={theme.forms.compact.iconButton}
                >
                  <ArrowUpIcon className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  aria-label={`Move ${label} down`}
                  onClick={() => move(index, index + 1)}
                  disabled={disabled || index === items.length - 1}
                  className={theme.forms.compact.iconButton}
                >
                  <ArrowDownIcon className="h-4 w-4" />
                </button>
              </>
            )}
            <RemoveButton
              label={`Remove ${label}`}
              onClick={() => update(items.filter((_, i) => i !== index))}
              disabled={disabled}
            />
          </div>
        );
      })}
    </FieldSection>
  );
}
