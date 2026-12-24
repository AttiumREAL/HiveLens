/** Everything the pages need from the program around them: storage, clipboard and saving files. */
import { native, on, toBase64 } from './desktop/native';

export const readAll = (): Promise<Record<string, unknown>> => native.storeAll();
export const write = (values: Record<string, unknown>): Promise<void> => native.storeSet(values);
/** Changes made in another window. A window's own changes are not reported back to it. */
export const onExternalChange = (cb: (values: Record<string, unknown>) => void) => { on('store', cb); };

export async function copyText(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* fall through to the selection method */ }
  const t = document.createElement('textarea');
  t.value = text;
  t.style.cssText = 'position:fixed;opacity:0';
  // Everything outside an open dialog cannot be selected.
  ([...document.querySelectorAll('dialog[open]')].at(-1) ?? document.body).append(t);
  t.select();
  const ok = document.execCommand('copy');
  t.remove();
  return ok;
}
/** Puts a PNG on the clipboard. Returns false when Windows refuses, so callers can offer a download. */
export async function copyImage(blob: Blob): Promise<boolean> {
  try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]); return true; } catch { return false; }
}
/** Returns false when the user closed the save window without saving. */
export const download = async (data: Blob | string, filename: string, type = 'application/json'): Promise<boolean> => native.saveFile(filename, await toBase64(typeof data === 'string' ? new Blob([data], { type }) : data));
