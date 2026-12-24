import { Capacitor } from '@capacitor/core';

async function tryWebShare(filename: string, content: string, mimeType: string): Promise<boolean> {
  if (
    typeof navigator === 'undefined' ||
    typeof navigator.share !== 'function' ||
    typeof File === 'undefined'
  ) {
    return false;
  }
  try {
    const file = new File([content], filename, { type: mimeType });
    if (typeof navigator.canShare !== 'function' || navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: filename });
      return true;
    }
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
  }
  return false;
}

export async function exportTextFile(
  filename: string,
  content: string,
  mimeType: string,
): Promise<'shared' | 'downloaded'> {
  const platform = Capacitor.getPlatform();

  if (platform === 'android') {
    if (typeof window !== 'undefined' && typeof window.MaperaNative?.shareTextFile === 'function') {
      window.MaperaNative.shareTextFile(filename, content, mimeType);
      return 'shared';
    }
    if (await tryWebShare(filename, content, mimeType)) return 'shared';
    throw new Error('Could not open Android share sheet.');
  }

  if (platform !== 'web' && (await tryWebShare(filename, content, mimeType))) {
    return 'shared';
  }

  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return 'downloaded';
}

export async function exportTransactionsCsvFile(
  csvContent: string,
  dateStamp: string,
): Promise<{ filename: string; outcome: 'shared' | 'downloaded'; notice: string }> {
  const filename = `mapera-transactions-${dateStamp}.csv`;
  const outcome = await exportTextFile(filename, csvContent, 'text/csv;charset=utf-8');
  const notice =
    outcome === 'shared'
      ? `Ready to save ${filename}.`
      : `Downloaded ${filename}.`;
  return { filename, outcome, notice };
}

export function readTextFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(reader.error ?? new Error('Could not read file.'));
    reader.readAsText(file);
  });
}
