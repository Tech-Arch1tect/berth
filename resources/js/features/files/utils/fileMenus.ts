import {
  ArchiveBoxArrowDownIcon,
  ArchiveBoxIcon,
  ArrowDownTrayIcon,
  ArrowUpTrayIcon,
  ClipboardDocumentIcon,
  DocumentDuplicateIcon,
  DocumentPlusIcon,
  FolderArrowDownIcon,
  FolderPlusIcon,
  LockClosedIcon,
  PencilSquareIcon,
  PencilIcon,
  TrashIcon,
  UserIcon,
  XCircleIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline';
import type { FileEntry } from '../../../api/generated/models';
import type { MenuItem } from '../../../shared/components/ContextMenu';
import type { FileDialog, OpenTab } from '../types';

export type MenuTarget = { entry: FileEntry } | { tab: OpenTab } | 'root';

interface MenuActions {
  canWrite: boolean;
  tabs: OpenTab[];
  openFile: (entry: FileEntry) => void;
  download: (entry: FileEntry) => void;
  copyPath: (path: string) => void;
  openDialog: (dialog: FileDialog) => void;
  closeTabs: (tabs: OpenTab[]) => void;
}

const isExtractable = (name: string) => /\.(zip|tar|tar\.gz|tgz)$/i.test(name);

export const menuLabel = (target: MenuTarget) => {
  if (target === 'root') return 'Actions for the stack folder';
  return `Actions for ${'tab' in target ? target.tab.name : target.entry.name}`;
};

export function menuGroups(
  target: MenuTarget,
  { canWrite, tabs, openFile, download, copyPath, openDialog, closeTabs }: MenuActions
): MenuItem[][] {
  const change = (label: string, icon: MenuItem['icon'], dialog: FileDialog): MenuItem => ({
    label,
    icon,
    disabled: !canWrite,
    onSelect: () => openDialog(dialog),
  });
  const createIn = (directory: string, uploadLabel: string) => [
    change('New File', DocumentPlusIcon, { operation: 'create', directory }),
    change('New Folder', FolderPlusIcon, { operation: 'mkdir', directory }),
    change(uploadLabel, ArrowUpTrayIcon, { operation: 'upload', directory }),
  ];
  const archive = (label: string, directory: string) => [
    change(label, ArchiveBoxIcon, { operation: 'create_archive', directory }),
  ];
  const copy = (path: string): MenuItem => ({
    label: 'Copy Path',
    icon: ClipboardDocumentIcon,
    onSelect: () => copyPath(path),
  });

  if (target === 'root') {
    return [createIn('', 'Upload Files'), archive('Create Archive of Root', '')];
  }

  if ('tab' in target) {
    const { tab } = target;
    const others = tabs.filter((other) => other.id !== tab.id);
    return [
      [
        { label: 'Close', icon: XMarkIcon, onSelect: () => closeTabs([tab]) },
        {
          label: 'Close Others',
          icon: DocumentDuplicateIcon,
          disabled: others.length === 0,
          onSelect: () => closeTabs(others),
        },
        { label: 'Close All', icon: XCircleIcon, onSelect: () => closeTabs(tabs) },
      ],
      [copy(tab.path)],
    ];
  }

  const { entry } = target;
  const isFile = !entry.is_directory;
  return [
    isFile
      ? [{ label: 'Open', icon: PencilSquareIcon, onSelect: () => openFile(entry) }]
      : createIn(entry.path, 'Upload'),
    [
      change('Rename', PencilIcon, { operation: 'rename', entry }),
      change('Move to...', FolderArrowDownIcon, { operation: 'move', entry }),
      change('Duplicate', DocumentDuplicateIcon, { operation: 'copy', entry }),
      copy(entry.path),
      ...(isFile
        ? [{ label: 'Download', icon: ArrowDownTrayIcon, onSelect: () => download(entry) }]
        : []),
    ],
    [
      change('Permissions', LockClosedIcon, { operation: 'chmod', entry }),
      change('Ownership', UserIcon, { operation: 'chown', entry }),
    ],
    isFile
      ? isExtractable(entry.name)
        ? [
            change('Extract Archive', ArchiveBoxArrowDownIcon, {
              operation: 'extract_archive',
              entry,
            }),
          ]
        : []
      : archive('Create Archive', entry.path),
    [{ ...change('Delete', TrashIcon, { operation: 'delete', entry }), danger: true }],
  ];
}
