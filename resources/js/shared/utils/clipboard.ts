import { showToast } from './toast';

export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    showToast.error('The browser refused to copy. Select the text and copy it by hand.');
    return false;
  }
}
