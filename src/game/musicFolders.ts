import { AUDIO_FILE } from '../sim/radio/stations.ts';

/** The parts of the File System Access API that TypeScript does not know yet. */
interface FolderHandle extends FileSystemDirectoryHandle {
  queryPermission?(o: { mode: 'read' }): Promise<PermissionState>;
  requestPermission?(o: { mode: 'read' }): Promise<PermissionState>;
}
declare global {
  interface Window { showDirectoryPicker?(o?: { mode?: 'read'; id?: string; startIn?: string }): Promise<FileSystemDirectoryHandle> }
}

export interface MusicFile { path: string; open(): Promise<File> }
export interface MusicFolder { id: string; name: string; files: MusicFile[]; /** Waiting for the player to allow access again. */ locked: boolean; handle?: FolderHandle }

const MAX_FILES = 5000;
const canPick = (): boolean => typeof window.showDirectoryPicker === 'function';

/** Asks for a folder. Chrome and Edge can remember it; other browsers have to be asked every time. */
export async function pickFolder(): Promise<MusicFolder | null> {
  if (!canPick()) return pickWithInput();
  let handle: FolderHandle;
  try {
    handle = (await window.showDirectoryPicker!({ mode: 'read', id: 'music', startIn: 'music' })) as FolderHandle;
  } catch (e) {
    if ((e as DOMException).name === 'AbortError') return null;
    throw e;
  }
  const folder: MusicFolder = { id: `folder-${crypto.randomUUID()}`, name: handle.name || 'My Music', files: await scan(handle), locked: false, handle };
  if (folder.files.length) await store('readwrite', (s) => s.put({ id: folder.id, name: folder.name, handle })).catch(() => {});
  return folder;
}

/** Folders from earlier sessions. The browser usually wants one click before they can be read again. */
export async function rememberedFolders(): Promise<MusicFolder[]> {
  const rows = await store<{ id: string; name: string; handle: FolderHandle }[]>('readonly', (s) => s.getAll()).catch(() => []);
  return Promise.all(rows.map(async ({ id, name, handle }) => {
    const open = (await handle.queryPermission?.({ mode: 'read' }).catch(() => 'prompt')) ?? 'granted';
    const files = open === 'granted' ? await scan(handle).catch(() => []) : [];
    return { id, name, handle, files, locked: !files.length };
  }));
}

export async function unlock(folder: MusicFolder): Promise<boolean> {
  if (!folder.handle) return false;
  const answer = (await folder.handle.requestPermission?.({ mode: 'read' })) ?? 'granted';
  if (answer !== 'granted') return false;
  folder.files = await scan(folder.handle);
  folder.locked = !folder.files.length;
  return !folder.locked;
}

export const forget = (id: string): Promise<unknown> => store('readwrite', (s) => s.delete(id)).catch(() => {});

async function scan(root: FolderHandle): Promise<MusicFile[]> {
  const files: MusicFile[] = [];
  const walk = async (dir: FolderHandle, path: string, depth: number): Promise<void> => {
    for await (const entry of dir.values()) {
      if (files.length >= MAX_FILES) return;
      if (entry.kind === 'file') {
        if (AUDIO_FILE.test(entry.name)) files.push({ path: path + entry.name, open: () => entry.getFile() });
      } else if (depth < 6) await walk(entry as FolderHandle, `${path}${entry.name}/`, depth + 1);
    }
  };
  await walk(root, '', 0);
  return files.sort((a, b) => (a.path < b.path ? -1 : 1));
}

function pickWithInput(): Promise<MusicFolder | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.webkitdirectory = true;
    input.multiple = true;
    input.oncancel = () => resolve(null);
    input.onchange = () => {
      const all = [...(input.files ?? [])];
      const files = all.filter((f) => AUDIO_FILE.test(f.name)).slice(0, MAX_FILES)
        .map((f) => ({ path: f.webkitRelativePath || f.name, open: () => Promise.resolve(f) }));
      resolve({ id: `folder-${crypto.randomUUID()}`, name: all[0]?.webkitRelativePath.split('/')[0] || 'My Music', files, locked: false });
    };
    input.click();
  });
}

function store<T>(mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('endless-drive', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('folders', { keyPath: 'id' });
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const request = work(db.transaction('folders', mode).objectStore('folders'));
      request.onsuccess = () => { resolve(request.result as T); db.close(); };
      request.onerror = () => { reject(request.error); db.close(); };
    };
  });
}
