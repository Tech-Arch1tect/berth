import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

import { ArchiveOperationModal } from './ArchiveOperationModal';
import type { FileEntry } from '../../../../api/generated/models';

afterEach(cleanup);

function file(path: string): FileEntry {
  return {
    path,
    name: path.split('/').pop() ?? path,
    is_directory: false,
    size: 1,
    mode: '-rw-r--r--',
    mod_time: '2026-11-01T10:00:00Z',
  } as FileEntry;
}

const nested = file('backups/2026/site.tar.gz');
const other = file('exports/data.zip');
const atRoot = file('root.tar');

function Harness({
  onCreateArchive = vi.fn(),
  onExtractArchive = vi.fn(),
}: {
  onCreateArchive?: () => void;
  onExtractArchive?: () => void;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [operation, setOperation] = useState<'create' | 'extract'>('create');
  const [selected, setSelected] = useState<FileEntry | undefined>(undefined);
  return (
    <>
      <button
        onClick={() => {
          setOperation('create');
          setIsOpen(true);
        }}
      >
        Create
      </button>
      {[nested, other, atRoot].map((entry) => (
        <button
          key={entry.path}
          onClick={() => {
            setSelected(entry);
            setOperation('extract');
            setIsOpen(true);
          }}
        >
          {`Extract ${entry.path}`}
        </button>
      ))}
      <button onClick={() => setSelected(selected ? { ...selected } : selected)}>
        Refresh listing
      </button>
      <ArchiveOperationModal
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        operation={operation}
        selectedFile={selected}
        onCreateArchive={onCreateArchive}
        onExtractArchive={onExtractArchive}
      />
    </>
  );
}

const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const destination = () => screen.getByPlaceholderText('extracted/') as HTMLInputElement;
const outputPath = () => screen.getByPlaceholderText('archive.tar.gz') as HTMLInputElement;

describe('ArchiveOperationModal', () => {
  it('defaults the extract destination beside the archive', () => {
    render(<Harness />);
    click(`Extract ${nested.path}`);
    expect(destination().value).toBe('backups/2026/extracted/');
    click('Cancel');
    click(`Extract ${atRoot.path}`);
    expect(destination().value).toBe('extracted/');
  });

  it('resets an edited destination each time extract is opened', () => {
    render(<Harness />);
    click(`Extract ${nested.path}`);
    fireEvent.change(destination(), { target: { value: 'elsewhere/' } });
    click('Cancel');
    click(`Extract ${nested.path}`);
    expect(destination().value).toBe('backups/2026/extracted/');
    click('Cancel');
    click(`Extract ${other.path}`);
    expect(destination().value).toBe('exports/extracted/');
  });

  it('resets an edited destination when the selected file is refreshed while open', () => {
    render(<Harness />);
    click(`Extract ${nested.path}`);
    fireEvent.change(destination(), { target: { value: 'elsewhere/' } });
    click('Refresh listing');
    expect(destination().value).toBe('backups/2026/extracted/');
  });

  it('extracts with the chosen destination and options', () => {
    const onExtractArchive = vi.fn();
    render(<Harness onExtractArchive={onExtractArchive} />);
    click(`Extract ${nested.path}`);
    fireEvent.change(destination(), { target: { value: 'restored/' } });
    fireEvent.click(screen.getByRole('checkbox', { name: 'Overwrite existing files' }));
    click('Extract Archive');
    expect(onExtractArchive).toHaveBeenCalledWith({
      archive_path: 'backups/2026/site.tar.gz',
      destination_path: 'restored/',
      overwrite: true,
      create_dirs: true,
    });
  });

  it('keeps create archive fields between opens', () => {
    render(<Harness />);
    click('Create');
    fireEvent.change(outputPath(), { target: { value: 'nightly.tar.gz' } });
    fireEvent.change(screen.getByPlaceholderText('*.log, temp*, .git'), {
      target: { value: '*.log' },
    });
    click('Cancel');
    click('Create');
    expect(outputPath().value).toBe('nightly.tar.gz');
    expect((screen.getByPlaceholderText('*.log, temp*, .git') as HTMLInputElement).value).toBe(
      '*.log'
    );
  });

  it('creates with the chosen format and its default archive name', () => {
    const onCreateArchive = vi.fn();
    render(<Harness onCreateArchive={onCreateArchive} />);
    click('Create');
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'zip' } });
    expect(outputPath().value).toBe('archive.zip');
    click('Create Archive');
    expect(onCreateArchive).toHaveBeenCalledWith({
      format: 'zip',
      output_path: 'archive.zip',
      include_paths: undefined,
      exclude_patterns: ['archive.zip'],
      compression: undefined,
    });
  });
});
