import type { ComponentType } from 'react';
import {
  ArchiveBoxIcon,
  CodeBracketSquareIcon,
  DocumentChartBarIcon,
  DocumentIcon,
  DocumentTextIcon,
  FilmIcon,
  MusicalNoteIcon,
  PhotoIcon,
  TableCellsIcon,
} from '@heroicons/react/24/outline';
import { FolderIcon } from '@heroicons/react/24/solid';
import { cn } from '../../../shared/utils/cn';
import { fileType, type FileKind } from '../utils/fileTypes';

const ICONS: Record<FileKind, [ComponentType<{ className?: string }>, string]> = {
  code: [CodeBracketSquareIcon, 'text-yellow-500'],
  data: [TableCellsIcon, 'text-orange-500'],
  text: [DocumentTextIcon, 'text-zinc-500'],
  image: [PhotoIcon, 'text-green-500'],
  archive: [ArchiveBoxIcon, 'text-purple-500'],
  pdf: [DocumentChartBarIcon, 'text-red-500'],
  video: [FilmIcon, 'text-indigo-500'],
  audio: [MusicalNoteIcon, 'text-teal-500'],
  other: [DocumentIcon, 'text-zinc-400'],
};

interface FileIconProps {
  fileName: string;
  isDirectory: boolean;
  className?: string;
}

export function FileIcon({ fileName, isDirectory, className = 'w-5 h-5' }: FileIconProps) {
  if (isDirectory) return <FolderIcon className={className} />;
  const [Icon, colour] = ICONS[fileType(fileName).kind];
  return <Icon className={cn(className, colour)} />;
}
