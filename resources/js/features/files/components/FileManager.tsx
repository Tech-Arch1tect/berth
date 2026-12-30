import React, { useCallback, useMemo } from 'react';
import { useBlocker } from '@tanstack/react-router';
import { FileManagerLayout } from './layout';
import { FileTree, FileDetailsPanel } from './tree';
import { TabBar } from './tabs';
import { EditorArea } from './editor';
import { FileContextMenu, FolderContextMenu, TabContextMenu, TreeContextMenu } from './menus';
import { StatusBar } from './StatusBar';
import { FileManagerToolbar } from './FileManagerToolbar';
import { FileOperationModal } from './modals/FileOperationModal';
import { FileUploadModal } from './modals/FileUploadModal';
import { ChmodModal } from './modals/ChmodModal';
import { ChownModal } from './modals/ChownModal';
import { ArchiveOperationModal } from './modals/ArchiveOperationModal';
import { ConfirmationModal } from '../../../shared/components/ConfirmationModal';
import { LoadingSpinner } from '../../../shared/components/LoadingSpinner';
import { EmptyState } from '../../../shared/components/EmptyState';
import { useFileManager } from '../hooks/useFileManager';
import { useNestedFileTree } from '../hooks/useNestedFileTree';
import { useTabs } from '../hooks/useTabs';
import { useContextMenu } from '../../../shared/hooks/useContextMenu';
import { cn } from '../../../shared/utils/cn';
import { ExclamationTriangleIcon, LockClosedIcon } from '@heroicons/react/24/outline';
import { useServerStack } from '../../../shared/contexts/ServerStackContext';
import type { FileEntry } from '../../../api/generated/models';
import { OpenTab } from '../types';
import { showToast } from '../../../shared/utils/toast';
import { messageFromApiError } from '../../../shared/utils/api-errors';
import { useFileMutations } from '../hooks/useFileQueries';
import { isWithin } from '../utils/movedPath';

interface FileManagerProps {
  canRead: boolean;
  canWrite: boolean;
}

export const FileManager: React.FC<FileManagerProps> = ({ canRead, canWrite }) => {
  const { serverId, stackName } = useServerStack();

  const fm = useFileManager({ serverid: serverId, stackname: stackName, canRead, canWrite });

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
        openTab(await fm.readFile(entry.path));
        setMobilePane('editor');
      } catch (error) {
        showToast.error(messageFromApiError(error, `Failed to open ${entry.name}`));
      }
    },
    [openTab, fm]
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

  const handleOperationConfirm = async (data: Parameters<typeof fm.handleOperationConfirm>[0]) => {
    await fm.handleOperationConfirm(data);
    if ('old_path' in data) {
      followMove(data.old_path, data.new_path);
    } else if (fm.currentOperation === 'delete' && 'path' in data) {
      closeTabsWithin(data.path);
      fileTree.removePath(data.path);
    }
  };

  const handleMove = useCallback(
    async (sourcePath: string, targetDirectory: string) => {
      const fileName = sourcePath.split('/').pop() || '';
      const newPath = targetDirectory ? `${targetDirectory}/${fileName}` : fileName;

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

  const handleFileOpen = useCallback(
    (file: FileEntry) => {
      handleOpenFile(file);
    },
    [handleOpenFile]
  );

  const handleFileRename = useCallback(
    (file: FileEntry) => {
      fm.handleFileOperation('rename', file);
    },
    [fm]
  );

  const handleFileCopy = useCallback(
    (file: FileEntry) => {
      fm.handleFileOperation('copy', file);
    },
    [fm]
  );

  const handleFileCopyPath = useCallback((file: FileEntry) => {
    navigator.clipboard.writeText(file.path);
    showToast.success('Path copied to clipboard');
  }, []);

  const handleFileDownload = useCallback(
    (file: FileEntry) => {
      fm.handleDownload(file);
    },
    [fm]
  );

  const handleFileChmod = useCallback(
    (file: FileEntry) => {
      fm.handleFileOperation('chmod', file);
    },
    [fm]
  );

  const handleFileChown = useCallback(
    (file: FileEntry) => {
      fm.handleFileOperation('chown', file);
    },
    [fm]
  );

  const handleFileDelete = useCallback(
    (file: FileEntry) => {
      fm.handleFileOperation('delete', file);
    },
    [fm]
  );

  const handleNewFile = useCallback(
    (folder: FileEntry) => {
      fm.handleFileOperation('create', undefined, folder.path);
    },
    [fm]
  );

  const handleNewFolder = useCallback(
    (folder: FileEntry) => {
      fm.handleFileOperation('mkdir', undefined, folder.path);
    },
    [fm]
  );

  const handleUpload = useCallback(
    (folder: FileEntry) => {
      fm.handleFileOperation('upload', undefined, folder.path);
    },
    [fm]
  );

  const handleNewFileInRoot = useCallback(() => {
    fm.handleFileOperation('create', undefined, '');
  }, [fm]);

  const handleNewFolderInRoot = useCallback(() => {
    fm.handleFileOperation('mkdir', undefined, '');
  }, [fm]);

  const handleUploadToRoot = useCallback(() => {
    fm.handleFileOperation('upload', undefined, '');
  }, [fm]);

  const handleCreateArchive = useCallback(
    (entry: FileEntry) => {
      fm.handleFileOperation('create_archive', entry, entry.path);
    },
    [fm]
  );

  const handleCreateArchiveOfRoot = useCallback(() => {
    fm.handleFileOperation(
      'create_archive',
      {
        name: '.',
        path: '',
        is_directory: true,
        size: 0,
        mode: '',
        mod_time: '',
        owner: '',
        group: '',
      },
      ''
    );
  }, [fm]);

  const handleExtractArchive = useCallback(
    (file: FileEntry) => {
      fm.handleFileOperation('extract_archive', file);
    },
    [fm]
  );

  const handleTabCopyPath = useCallback((tab: OpenTab) => {
    navigator.clipboard.writeText(tab.path);
    showToast.success('Path copied to clipboard');
  }, []);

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
      onCreateFolder={() => fm.handleFileOperation('mkdir', undefined, '')}
      onCreateFile={() => fm.handleFileOperation('create', undefined, '')}
      onUpload={() => fm.handleFileOperation('upload', undefined, '')}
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
        onOpen={handleFileOpen}
        onRename={handleFileRename}
        onCopy={handleFileCopy}
        onCopyPath={handleFileCopyPath}
        onDownload={handleFileDownload}
        onChmod={handleFileChmod}
        onChown={handleFileChown}
        onExtractArchive={handleExtractArchive}
        onDelete={handleFileDelete}
      />

      <FolderContextMenu
        isOpen={folderMenu.isOpen}
        position={folderMenu.position}
        folder={folderMenu.data}
        canWrite={canWrite}
        onClose={folderMenu.close}
        onNewFile={handleNewFile}
        onNewFolder={handleNewFolder}
        onUpload={handleUpload}
        onRename={handleFileRename}
        onChmod={handleFileChmod}
        onChown={handleFileChown}
        onCreateArchive={handleCreateArchive}
        onDelete={handleFileDelete}
      />

      <TabContextMenu
        isOpen={tabMenu.isOpen}
        position={tabMenu.position}
        tab={tabMenu.data}
        onClose={tabMenu.close}
        onCloseTab={(tab) => requestClose([tab])}
        onCloseOthers={(tab) => requestClose(tabs.filter((other) => other.id !== tab.id))}
        onCloseAll={() => requestClose(tabs)}
        onCopyPath={handleTabCopyPath}
      />

      <TreeContextMenu
        isOpen={treeMenu.isOpen}
        position={treeMenu.position}
        canWrite={canWrite}
        onClose={treeMenu.close}
        onNewFile={handleNewFileInRoot}
        onNewFolder={handleNewFolderInRoot}
        onUpload={handleUploadToRoot}
        onCreateArchive={handleCreateArchiveOfRoot}
      />

      <FileOperationModal
        isOpen={fm.isOperationModalOpen}
        operation={fm.currentOperation}
        selectedFile={fm.selectedFile}
        targetDirectory={fm.targetDirectory}
        unsavedFiles={unsavedTabs
          .filter((tab) => fm.selectedFile && isWithin(tab.path, fm.selectedFile.path))
          .map((tab) => tab.path)}
        onClose={fm.closeOperationModal}
        onConfirm={handleOperationConfirm}
        getDirectoryStats={fm.getDirectoryStats}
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

      <FileUploadModal
        isOpen={fm.isUploadModalOpen}
        targetDirectory={fm.targetDirectory}
        onClose={fm.closeUploadModal}
        onUpload={fm.handleFileUpload}
        listDirectory={fm.listDirectory}
        getDirectoryStats={fm.getDirectoryStats}
      />

      <ChmodModal
        isOpen={fm.isChmodModalOpen}
        entry={fm.selectedFile}
        loading={fm.loading}
        onClose={fm.closeChmodModal}
        onConfirm={fm.handleChmodConfirm}
      />

      <ChownModal
        isOpen={fm.isChownModalOpen}
        entry={fm.selectedFile}
        loading={fm.loading}
        onClose={fm.closeChownModal}
        onConfirm={fm.handleChownConfirm}
      />

      <ArchiveOperationModal
        isOpen={fm.isArchiveModalOpen}
        operation={fm.archiveOperation}
        selectedFile={fm.selectedFile || undefined}
        onClose={fm.closeArchiveModal}
        onCreateArchive={fm.handleCreateArchive}
        onExtractArchive={fm.handleExtractArchive}
      />
    </div>
  );
};
