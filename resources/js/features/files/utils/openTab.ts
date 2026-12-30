import type { OpenTab } from '../types';

export const isText = (tab: OpenTab) => tab.encoding === 'utf-8';
