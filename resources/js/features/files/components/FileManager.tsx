import { useState, type MouseEvent } from 'react';
import { useBlocker } from '@tanstack/react-router';
import { LockClosedIcon } from '@heroicons/react/24/outline';
import { ConfirmationModal } from '../../../shared/components/ConfirmationModal';
import { ContextMenu } from '../../../shared/components/ContextMenu';
import { EmptyState } from '../../../shared/components/EmptyState';
import { messageFromApiError } from '../../../shared/utils/api-errors';
import { copyToClipboard } from '../../../shared/utils/clipboard';
import { menuPosition, type MenuPosition } from '../../../shared/utils/menuPosition';
import { showToast } from '../../../shared/utils/toast';
import { useFileMutations, useFileReads } from '../hooks/useFileQueries';
import { useNestedFileTree } from '../hooks/useNestedFileTree';
import { useTabs } from '../hooks/useTabs';
import type { FileDialog, OpenTab } from '../types';
import { menuGroups, menuLabel, type MenuTarget } from '../utils/fileMenus';
import { isWithin, joinPath } from '../utils/movedPath';
import { EditorArea } from './editor/EditorArea';
import { FileManagerToolbar } from './FileManagerToolbar';
import { FileManagerLayout } from './layout/FileManagerLayout';
import { FileDialogs } from './modals/FileDialogs';
import { StatusBar } from './StatusBar';
import { TabBar } from './tabs/TabBar';
import { FileDetailsPanel } from './tree/FileDetailsPanel';
import { FileTree } from './tree/FileTree';

interface FileManagerProps {
  canRead: boolean;
  canWrite: boolean;
}

export function FileManager({ canRead, canWrite }: FileManagerProps) {
  const { readFile, downloadFile } = useFileReads();
  const { writeFile, renameFile } = useFileMutations();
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
  const [dialog, setDialog] = useState<FileDialog | null>(null);
  const [menu, setMenu] = useState<{ target: MenuTarget; position: MenuPosition } | null>(null);
  const [mobilePane, setMobilePane] = useState<'explorer' | 'editor'>('explorer');
  const [closingTabs, setClosingTabs] = useState<OpenTab[]>([]);

  const activeTab = tabs.find((tab) => tab.id === activeTabId) ?? null;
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

  const attempt = async (action: () => Promise<void>, failure: string) => {
    try {
      await action();
    } catch (error) {
      showToast.error(messageFromApiError(error, failure));
    }
  };

  const openFile = ({ path, name }: { path: string; name: string }) =>
    attempt(async () => {
      openTab(await readFile(path));
      setMobilePane('editor');
    }, `Failed to open ${name}`);

  const download = ({ path, name }: { path: string; name: string }) =>
    attempt(async () => {
      await downloadFile(path, name);
      showToast.success(`Downloaded ${name} successfully`);
    }, `Failed to download ${name}`);

  const fileTree = useNestedFileTree(openFile, canRead);

  const followMove = (from: string, to: string) => {
    moveTabs(from, to);
    fileTree.movePath(from, to);
  };

  const moveInto = (source: string, directory: string) => {
    const name = source.split('/').pop() ?? '';
    const target = joinPath(directory, name);
    if (!name || target === source || isWithin(directory, source)) return;
    void attempt(async () => {
      await renameFile.mutateAsync({ old_path: source, new_path: target });
      followMove(source, target);
      showToast.success(`Moved ${name} to /${directory}`);
    }, `Failed to move ${name}`);
  };

  const save = () => {
    if (!activeTab?.isDirty || writeFile.isPending) return;
    const { id, path, content } = activeTab;
    void attempt(async () => {
      await writeFile.mutateAsync({ path, content });
      markTabSaved(id, content);
      showToast.success('File saved successfully');
    }, 'Failed to save file');
  };

  const requestClose = (closing: OpenTab[]) =>
    closing.some((tab) => tab.isDirty) ? setClosingTabs(closing) : closeTabs(closing);

  const openMenu = (event: MouseEvent, target: MenuTarget) => {
    event.preventDefault();
    event.stopPropagation();
    setMenu({ target, position: menuPosition(event) });
  };

  const copyPath = async (path: string) => {
    if (await copyToClipboard(path)) showToast.success('Path copied to clipboard');
  };

  if (!canRead) {
    return (
      <EmptyState
        icon={LockClosedIcon}
        title="Access Denied"
        description="You don't have permission to access files in this stack."
        variant="error"
      />
    );
  }

  return (
    <>
      <FileManagerLayout
        toolbar={
          <FileManagerToolbar
            canWrite={canWrite}
            onCreate={(operation) => setDialog({ operation, directory: '' })}
          />
        }
        sidebar={
          <div className="flex h-full flex-col">
            <div className="flex-1 overflow-auto">
              <FileTree
                tree={fileTree}
                canWrite={canWrite}
                onMove={moveInto}
                onContextMenu={openMenu}
              />
            </div>
            <FileDetailsPanel entry={fileTree.selectedEntry} />
          </div>
        }
        editor={
          <div className="flex h-full flex-col">
            <TabBar
              tabs={tabs}
              activeTabId={activeTabId}
              onSelect={setActiveTab}
              onClose={(tab) => requestClose([tab])}
              onContextMenu={(event, tab) => openMenu(event, { tab })}
            />
            <EditorArea
              activeTab={activeTab}
              canWrite={canWrite}
              isSaving={writeFile.isPending}
              onSave={save}
              onContentChange={(content) => activeTabId && updateTabContent(activeTabId, content)}
              onDownload={download}
            />
          </div>
        }
        statusBar={<StatusBar activeTab={activeTab} />}
        mobilePane={tabs.length > 0 ? mobilePane : 'explorer'}
        onShowExplorer={() => setMobilePane('explorer')}
      />

      {menu && (
        <ContextMenu
          label={menuLabel(menu.target)}
          position={menu.position}
          groups={menuGroups(menu.target, {
            canWrite,
            tabs,
            openFile,
            download,
            copyPath,
            openDialog: setDialog,
            closeTabs: requestClose,
          })}
          onClose={() => setMenu(null)}
        />
      )}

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
          closeTabs(closingTabs);
          setClosingTabs([]);
        }}
        title="Unsaved changes"
        message={`Discard your changes to ${discardedFiles.join(', ')}?`}
        confirmText="Discard changes"
        cancelText="Keep editing"
      />
    </>
  );
}
