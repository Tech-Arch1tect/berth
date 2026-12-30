import { useState } from 'react';
import type { FileContent } from '../../../api/generated/models';
import type { OpenTab } from '../types';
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

  const updateTab = (tabId: string, update: (tab: OpenTab) => Partial<OpenTab>) =>
    setState((prev) => ({
      ...prev,
      tabs: prev.tabs.map((tab) => {
        if (tab.id !== tabId) return tab;
        const next = { ...tab, ...update(tab) };
        return { ...next, isDirty: next.content !== next.originalContent };
      }),
    }));

  return {
    ...state,
    setActiveTab: (tabId: string) => setState((prev) => ({ ...prev, activeTabId: tabId })),
    openTab: (file: FileContent) => {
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
    closeTabs: (closing: OpenTab[]) =>
      setState((prev) => withoutTabs(prev, (tab) => closing.some(({ id }) => id === tab.id))),
    closeTabsWithin: (path: string) =>
      setState((prev) => withoutTabs(prev, (tab) => isWithin(tab.path, path))),
    moveTabs: (from: string, to: string) =>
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
      }),
    updateTabContent: (tabId: string, content: string) => updateTab(tabId, () => ({ content })),
    markTabSaved: (tabId: string, content: string) =>
      updateTab(tabId, () => ({
        originalContent: content,
        size: new TextEncoder().encode(content).length,
      })),
  };
}
