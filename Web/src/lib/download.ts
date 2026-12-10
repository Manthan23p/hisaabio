import { isNativeApp } from './platform';

/** Save a file. Works on desktop Chrome/Edge and Android Chrome (goes to Downloads). */
export function downloadText(filename: string, content: string | Uint8Array, mime: string): void {
  const blob = new Blob([content as BlobPart], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/**
 * Save a file in the most useful way for the platform:
 * - browser / PWA: regular download
 * - Android app: write to the app cache and open the share sheet (Save to Files, Drive, WhatsApp…)
 * Returns false if the user cancelled the share sheet.
 */
export async function saveFile(filename: string, content: string | Uint8Array, mime: string, title: string): Promise<boolean> {
  if (!isNativeApp()) {
    downloadText(filename, content, mime);
    return true;
  }
  const [{ Filesystem, Directory, Encoding }, { Share }] = await Promise.all([import('@capacitor/filesystem'), import('@capacitor/share')]);
  const res =
    typeof content === 'string'
      ? await Filesystem.writeFile({ path: filename, data: content, directory: Directory.Cache, encoding: Encoding.UTF8 })
      : await Filesystem.writeFile({ path: filename, data: toBase64(content), directory: Directory.Cache });
  try {
    await Share.share({ title, dialogTitle: `Save ${filename}`, files: [res.uri] });
    return true;
  } catch (e) {
    if (/cancel/i.test(String((e as Error)?.message ?? e))) return false;
    throw e;
  }
}

function toBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

/** Share a file through the OS share sheet (e.g. to Drive/WhatsApp/email) where supported. */
export async function shareText(filename: string, content: string, mime: string, title: string): Promise<boolean> {
  const file = new File([content], filename, { type: mime });
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (!nav.share || !nav.canShare?.({ files: [file] })) return false;
  try {
    await nav.share({ files: [file], title });
    return true;
  } catch (e) {
    if ((e as Error).name === 'AbortError') return true;
    throw e;
  }
}

export function canShareFiles(): boolean {
  if (isNativeApp()) return false; // Export already uses the share sheet in the app.
  try {
    const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
    return !!nav.share && !!nav.canShare?.({ files: [new File(['x'], 'x.json', { type: 'application/json' })] });
  } catch {
    return false;
  }
}
