import { useState, useCallback } from 'react';
import type { FileContent } from '../../../api/generated/models';
import { OpenTab } from '../types';
import { isWithin, movedPath } from '../utils/movedPath';

interface TabState {
  tabs: OpenTab[];
  activeTabId: string | null;
}

const fileName = (path: string) => path.split('/').pop() || path;

const withoutTabs = ({ tabs, activeTabId }: TabState, closes: (tab: OpenTab) => boolean) => {
  const left = tabs.filter((tab) => !closes(tab));
  if (left.some((tab) => tab.id === activeTabId)) return { tabs: left, activeTabId };
  const active = tabs.findIndex((tab) => tab.id === activeTabId);
  const position = tabs.slice(0, active).filter((tab) => !closes(tab)).length;
  return { tabs: left, activeTabId: left[Math.min(position, left.length - 1)]?.id ?? null };
};

export function useTabs() {
  const [state, setState] = useState<TabState>({ tabs: [], activeTabId: null });

  const updateTab = useCallback((tabId: string, update: (tab: OpenTab) => Partial<OpenTab>) => {
    setState((prev) => ({
      ...prev,
      tabs: prev.tabs.map((tab) => {
        if (tab.id !== tabId) return tab;
        const next = { ...tab, ...update(tab) };
        return { ...next, isDirty: next.content !== next.originalContent };
      }),
    }));
  }, []);

  const setActiveTab = useCallback((tabId: string) => {
    setState((prev) => ({ ...prev, activeTabId: tabId }));
  }, []);

  const openTab = useCallback(
    (file: FileContent) => {
      setState(({ tabs }) => ({
        activeTabId: file.path,
        tabs: tabs.some((tab) => tab.id === file.path)
          ? tabs
          : [
              ...tabs,
              {
                ...file,
                id: file.path,
                name: fileName(file.path),
                isDirty: false,
                originalContent: file.content,
              },
            ],
      }));
      updateTab(file.path, (tab) => ({
        content: tab.isDirty ? tab.content : file.content,
        originalContent: file.content,
        size: file.size,
        encoding: file.encoding,
      }));
    },
    [updateTab]
  );

  const closeTabs = useCallback((tabIds: string[]) => {
    setState((prev) => withoutTabs(prev, (tab) => tabIds.includes(tab.id)));
  }, []);

  const closeTabsWithin = useCallback((path: string) => {
    setState((prev) => withoutTabs(prev, (tab) => isWithin(tab.path, path)));
  }, []);

  const moveTabs = useCallback((from: string, to: string) => {
    setState((prev) => {
      const { tabs, activeTabId } = withoutTabs(
        prev,
        (tab) => isWithin(tab.path, to) && !isWithin(tab.path, from)
      );
      return {
        activeTabId: activeTabId && movedPath(activeTabId, from, to),
        tabs: tabs.map((tab) => {
          const path = movedPath(tab.path, from, to);
          return { ...tab, id: path, path, name: fileName(path) };
        }),
      };
    });
  }, []);

  const updateTabContent = useCallback(
    (tabId: string, content: string) => updateTab(tabId, () => ({ content })),
    [updateTab]
  );

  const markTabSaved = useCallback(
    (tabId: string, content: string) =>
      updateTab(tabId, () => ({
        originalContent: content,
        size: new TextEncoder().encode(content).length,
      })),
    [updateTab]
  );

  return {
    ...state,
    openTab,
    closeTabs,
    closeTabsWithin,
    moveTabs,
    setActiveTab,
    updateTabContent,
    markTabSaved,
  };
}
