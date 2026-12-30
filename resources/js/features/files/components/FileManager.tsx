import React, { useCallback, useMemo } from 'react';
import { useBlocker } from '@tanstack/react-router';
import { FileManagerLayout } from './layout';
import { FileTree, FileDetailsPanel } from './tree';
import { TabBar } from './tabs';
import { EditorArea } from './editor';
import { FileContextMenu, FolderContextMenu, TabContextMenu, TreeContextMenu } from './menus';
import { StatusBar } from './StatusBar';
import { FileManagerToolbar } from './FileManagerToolbar';
import { FileDialogs } from './modals/FileDialogs';
import { ConfirmationModal } from '../../../shared/components/ConfirmationModal';
import { LoadingSpinner } from '../../../shared/components/LoadingSpinner';
import { EmptyState } from '../../../shared/components/EmptyState';
import { useFiles } from '../hooks/useFiles';
import { useNestedFileTree } from '../hooks/useNestedFileTree';
import { useTabs } from '../hooks/useTabs';
import { useContextMenu } from '../../../shared/hooks/useContextMenu';
import { cn } from '../../../shared/utils/cn';
import { ExclamationTriangleIcon, LockClosedIcon } from '@heroicons/react/24/outline';
import { useServerStack } from '../../../shared/contexts/ServerStackContext';
import type { FileEntry } from '../../../api/generated/models';
import type { FileDialog, OpenTab } from '../types';
import { showToast } from '../../../shared/utils/toast';
import { messageFromApiError } from '../../../shared/utils/api-errors';
import { useFileMutations } from '../hooks/useFileQueries';
import { isWithin, joinPath } from '../utils/movedPath';

interface FileManagerProps {
  canRead: boolean;
  canWrite: boolean;
}

export const FileManager: React.FC<FileManagerProps> = ({ canRead, canWrite }) => {
  const { serverId, stackName } = useServerStack();

  const { readFile, downloadFile } = useFiles({ serverid: serverId, stackname: stackName });
  const [dialog, setDialog] = React.useState<FileDialog | null>(null);

  const {
    tabs,
    activeTabId,
    openTab,
    closeTabs,
    closeTabsWithin,
    moveTabs,
    setActiveTab,
    updateTabContent,
    markTabSaved,
  } = useTabs();

  const fileMenu = useContextMenu<FileEntry>();
  const folderMenu = useContextMenu<FileEntry>();
  const tabMenu = useContextMenu<OpenTab>();
  const treeMenu = useContextMenu<null>();

  const [isSaving, setIsSaving] = React.useState(false);
  const [mobilePane, setMobilePane] = React.useState<'explorer' | 'editor'>('explorer');
  const [closingTabs, setClosingTabs] = React.useState<OpenTab[]>([]);

  const unsavedTabs = tabs.filter((tab) => tab.isDirty);
  const blocker = useBlocker({
    shouldBlockFn: () => unsavedTabs.length > 0,
    enableBeforeUnload: () => unsavedTabs.length > 0,
    withResolver: true,
  });
  const leaving = blocker.status === 'blocked';
  const discardedFiles = (leaving ? unsavedTabs : closingTabs.filter((tab) => tab.isDirty)).map(
    (tab) => tab.path
  );

  const activeTab = useMemo(
    () => tabs.find((t) => t.id === activeTabId) || null,
    [tabs, activeTabId]
  );

  const handleOpenFile = useCallback(
    async (entry: FileEntry) => {
      try {
        openTab(await readFile(entry.path));
        setMobilePane('editor');
      } catch (error) {
        showToast.error(messageFromApiError(error, `Failed to open ${entry.name}`));
      }
    },
    [openTab, readFile]
  );

  const fileTree = useNestedFileTree({
    serverid: serverId,
    stackname: stackName,
    onFileSelect: handleOpenFile,
    enabled: canRead,
  });

  const mutations = useFileMutations({ serverid: serverId, stackname: stackName });

  const followMove = useCallback(
    (from: string, to: string) => {
      moveTabs(from, to);
      fileTree.movePath(from, to);
    },
    [moveTabs, fileTree]
  );

  const openDialog = (next: FileDialog) => {
    if (canWrite) {
      setDialog(next);
    } else {
      showToast.error('You do not have permission to modify files in this stack');
    }
  };
  const openInRoot = (operation: 'create' | 'mkdir' | 'upload' | 'create_archive') => () =>
    openDialog({ operation, directory: '' });

  const handleMove = useCallback(
    async (sourcePath: string, targetDirectory: string) => {
      const fileName = sourcePath.split('/').pop() || '';
      const newPath = joinPath(targetDirectory, fileName);

      try {
        await mutations.renameFile.mutateAsync({
          old_path: sourcePath,
          new_path: newPath,
        });
        followMove(sourcePath, newPath);
        showToast.success(`Moved ${fileName} to ${targetDirectory || 'root'}`);
      } catch (error) {
        showToast.error(messageFromApiError(error, `Failed to move ${fileName}`));
      }
    },
    [mutations, followMove]
  );

  const handleFileContextMenu = useCallback(
    (e: React.MouseEvent, entry: FileEntry) => {
      if (entry.is_directory) {
        folderMenu.open(e, entry);
      } else {
        fileMenu.open(e, entry);
      }
    },
    [fileMenu, folderMenu]
  );

  const handleTabContextMenu = useCallback(
    (e: React.MouseEvent, tab: OpenTab) => {
      tabMenu.open(e, tab);
    },
    [tabMenu]
  );

  const handleTreeBackgroundContextMenu = useCallback(
    (e: React.MouseEvent) => {
      treeMenu.open(e, null);
    },
    [treeMenu]
  );

  const handleContentChange = useCallback(
    (content: string) => {
      if (activeTabId) {
        updateTabContent(activeTabId, content);
      }
    },
    [activeTabId, updateTabContent]
  );

  const handleSave = useCallback(async () => {
    if (!activeTab?.isDirty || isSaving) return;

    setIsSaving(true);
    try {
      await mutations.writeFile.mutateAsync({
        path: activeTab.path,
        content: activeTab.content,
      });
      markTabSaved(activeTab.id, activeTab.content);
      showToast.success('File saved successfully');
    } catch (error) {
      showToast.error(messageFromApiError(error, 'Failed to save file'));
    } finally {
      setIsSaving(false);
    }
  }, [activeTab, isSaving, mutations, markTabSaved]);

  const requestClose = (closing: OpenTab[]) => {
    if (closing.some((tab) => tab.isDirty)) {
      setClosingTabs(closing);
    } else {
      closeTabs(closing.map((tab) => tab.id));
    }
  };

  const copyPath = ({ path }: { path: string }) => {
    navigator.clipboard.writeText(path);
    showToast.success('Path copied to clipboard');
  };

  const handleDownload = async (file: FileEntry) => {
    try {
      await downloadFile(file.path, file.name);
      showToast.success(`Downloaded ${file.name} successfully`);
    } catch (error) {
      showToast.error(messageFromApiError(error, `Failed to download ${file.name}`));
    }
  };

  if (!canRead) {
    return (
      <EmptyState
        icon={LockClosedIcon}
        title="Access Denied"
        description="You don't have permission to access files in this stack."
        variant="error"
        size="md"
      />
    );
  }

  const sidebarContent = (
    <div className="h-full flex flex-col">
      <div className="flex-1 overflow-auto">
        {fileTree.rootLoading && fileTree.rootEntries.length === 0 ? (
          <LoadingSpinner size="sm" text="Loading..." />
        ) : fileTree.getError('') ? (
          <EmptyState
            icon={ExclamationTriangleIcon}
            title="Failed to load"
            description={fileTree.getError('')}
            variant="error"
            size="sm"
            action={{
              label: 'Retry',
              onClick: () => fileTree.reload(''),
            }}
          />
        ) : (
          <FileTree
            entries={fileTree.rootEntries}
            rootPath={fileTree.rootPath}
            onSelect={fileTree.selectEntry}
            onContextMenu={handleFileContextMenu}
            onBackgroundContextMenu={handleTreeBackgroundContextMenu}
            onMove={handleMove}
            canWrite={canWrite}
            isExpanded={fileTree.isExpanded}
            isSelected={fileTree.isSelected}
            isLoading={fileTree.isLoading}
            getChildren={fileTree.getChildren}
            getError={fileTree.getError}
            onReload={fileTree.reload}
          />
        )}
      </div>
      <FileDetailsPanel entry={fileTree.selectedEntry} />
    </div>
  );

  const editorContent = (
    <div className="h-full flex flex-col">
      <TabBar
        tabs={tabs}
        activeTabId={activeTabId}
        onSelectTab={setActiveTab}
        onCloseTab={(tabId) => requestClose(tabs.filter((tab) => tab.id === tabId))}
        onContextMenu={handleTabContextMenu}
      />

      <EditorArea
        activeTab={activeTab}
        canWrite={canWrite}
        isSaving={isSaving}
        onSave={handleSave}
        onContentChange={handleContentChange}
      />
    </div>
  );

  const toolbar = (
    <FileManagerToolbar
      canRead={canRead}
      canWrite={canWrite}
      onCreateFolder={openInRoot('mkdir')}
      onCreateFile={openInRoot('create')}
      onUpload={openInRoot('upload')}
    />
  );

  return (
    <div className={cn('h-full flex flex-col bg-white dark:bg-zinc-900')}>
      <FileManagerLayout
        toolbar={toolbar}
        sidebar={sidebarContent}
        editor={editorContent}
        statusBar={<StatusBar activeTab={activeTab} canWrite={canWrite} />}
        mobilePane={tabs.length > 0 ? mobilePane : 'explorer'}
        onShowExplorer={() => setMobilePane('explorer')}
      />

      <FileContextMenu
        isOpen={fileMenu.isOpen}
        position={fileMenu.position}
        file={fileMenu.data}
        canWrite={canWrite}
        onClose={fileMenu.close}
        onOpen={handleOpenFile}
        onRename={(entry) => openDialog({ operation: 'rename', entry })}
        onMove={(entry) => openDialog({ operation: 'move', entry })}
        onCopy={(entry) => openDialog({ operation: 'copy', entry })}
        onCopyPath={copyPath}
        onDownload={handleDownload}
        onChmod={(entry) => openDialog({ operation: 'chmod', entry })}
        onChown={(entry) => openDialog({ operation: 'chown', entry })}
        onExtractArchive={(entry) => openDialog({ operation: 'extract_archive', entry })}
        onDelete={(entry) => openDialog({ operation: 'delete', entry })}
      />

      <FolderContextMenu
        isOpen={folderMenu.isOpen}
        position={folderMenu.position}
        folder={folderMenu.data}
        canWrite={canWrite}
        onClose={folderMenu.close}
        onNewFile={({ path }) => openDialog({ operation: 'create', directory: path })}
        onNewFolder={({ path }) => openDialog({ operation: 'mkdir', directory: path })}
        onUpload={({ path }) => openDialog({ operation: 'upload', directory: path })}
        onRename={(entry) => openDialog({ operation: 'rename', entry })}
        onMove={(entry) => openDialog({ operation: 'move', entry })}
        onChmod={(entry) => openDialog({ operation: 'chmod', entry })}
        onChown={(entry) => openDialog({ operation: 'chown', entry })}
        onCreateArchive={({ path }) => openDialog({ operation: 'create_archive', directory: path })}
        onDelete={(entry) => openDialog({ operation: 'delete', entry })}
      />

      <TabContextMenu
        isOpen={tabMenu.isOpen}
        position={tabMenu.position}
        tab={tabMenu.data}
        onClose={tabMenu.close}
        onCloseTab={(tab) => requestClose([tab])}
        onCloseOthers={(tab) => requestClose(tabs.filter((other) => other.id !== tab.id))}
        onCloseAll={() => requestClose(tabs)}
        onCopyPath={copyPath}
      />

      <TreeContextMenu
        isOpen={treeMenu.isOpen}
        position={treeMenu.position}
        canWrite={canWrite}
        onClose={treeMenu.close}
        onNewFile={openInRoot('create')}
        onNewFolder={openInRoot('mkdir')}
        onUpload={openInRoot('upload')}
        onCreateArchive={openInRoot('create_archive')}
      />

      <FileDialogs
        dialog={dialog}
        unsavedFilesIn={(path) =>
          unsavedTabs.filter((tab) => isWithin(tab.path, path)).map((tab) => tab.path)
        }
        onMoved={followMove}
        onDeleted={(path) => {
          closeTabsWithin(path);
          fileTree.removePath(path);
        }}
        onClose={() => setDialog(null)}
      />

      <ConfirmationModal
        isOpen={leaving || closingTabs.length > 0}
        onClose={() => {
          setClosingTabs([]);
          blocker.reset?.();
        }}
        onConfirm={() => {
          if (leaving) {
            blocker.proceed?.();
            return;
          }
          closeTabs(closingTabs.map((tab) => tab.id));
          setClosingTabs([]);
        }}
        title="Unsaved changes"
        message={`Discard your changes to ${discardedFiles.join(', ')}?`}
        confirmText="Discard changes"
        cancelText="Keep editing"
      />
    </div>
  );
};
