import { Platform } from 'react-native';

import { shareFile } from './share';
import { storage } from './storage';

/**
 * What a "Download" did with the file. `saved` names the folder it now sits in (Android, written
 * straight into the folder the user granted once). `shared` and `dismissed` mean the OS share sheet
 * took over (iOS always, and Android when the folder picker was cancelled). `unavailable` means no
 * route out existed at all, so the caller must say so.
 */
export type SaveResult =
  | { kind: 'saved'; folder: string }
  | { kind: 'shared' }
  | { kind: 'dismissed' }
  | { kind: 'unavailable' };

/** The key the granted Storage Access Framework folder is remembered under. */
export const DOWNLOAD_FOLDER_KEY = 'downloads.folderUri';

/** The slice of expo-file-system/legacy (SDK 58) this file uses. */
type LegacyFileSystem = {
  EncodingType: { Base64: 'base64' };
  readAsStringAsync(uri: string, options: { encoding: 'base64' }): Promise<string>;
  writeAsStringAsync(uri: string, contents: string, options: { encoding: 'base64' }): Promise<void>;
  StorageAccessFramework: {
    requestDirectoryPermissionsAsync(
      initialFileUrl?: string | null,
    ): Promise<{ granted: true; directoryUri: string } | { granted: false }>;
    createFileAsync(parentUri: string, fileName: string, mimeType: string): Promise<string>;
  };
};

let cached: LegacyFileSystem | null | undefined;

/**
 * Required lazily, like the other device modules in @/lib: a runtime without it must still render
 * every screen, and simply loses the direct save (the share sheet still works).
 */
function legacyFileSystem(): LegacyFileSystem | null {
  if (cached !== undefined) return cached;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- lazy by necessity, see above.
    cached = require('expo-file-system/legacy') as LegacyFileSystem;
  } catch {
    cached = null;
  }
  return cached;
}

/**
 * The folder's name as the user saw it in the picker. A SAF tree uri ends in an encoded document
 * id such as `primary%3ADownload%2FResumes`; the last path segment after the volume is the name.
 * Exported for the tests; falls back to "your folder" for anything it cannot read.
 */
export function folderLabel(directoryUri: string): string {
  const tree = directoryUri.split('/tree/')[1];
  if (!tree) return 'your folder';
  let id: string;
  try {
    id = decodeURIComponent(tree.split('/')[0] ?? '');
  } catch {
    return 'your folder';
  }
  const path = id.includes(':') ? id.slice(id.indexOf(':') + 1) : id;
  const name = path.split('/').filter(Boolean).pop();
  return name && name.length > 0 ? name : 'your folder';
}

/**
 * SAF adds the extension for a mime type it knows, so "resume.pdf" as application/pdf could come
 * out as "resume.pdf.pdf" on some providers. The PDF extension is dropped and left to Android;
 * any other name goes through as given.
 */
function safName(name: string, mimeType: string): string {
  if (mimeType === 'application/pdf' && name.toLowerCase().endsWith('.pdf'))
    return name.slice(0, -4);
  return name;
}

/** Writes the cached file into the granted folder. Throws when the grant no longer works. */
async function writeInto(
  fs: LegacyFileSystem,
  directoryUri: string,
  uri: string,
  name: string,
  mimeType: string,
): Promise<void> {
  const base64 = await fs.readAsStringAsync(uri, { encoding: fs.EncodingType.Base64 });
  const target = await fs.StorageAccessFramework.createFileAsync(
    directoryUri,
    safName(name, mimeType),
    mimeType,
  );
  await fs.writeAsStringAsync(target, base64, { encoding: fs.EncodingType.Base64 });
}

async function viaShareSheet(
  uri: string,
  mimeType: string,
  dialogTitle: string | undefined,
): Promise<SaveResult> {
  const shared = await shareFile(uri, { mimeType, dialogTitle });
  if (shared === 'unavailable') return { kind: 'unavailable' };
  return shared === 'dismissed' ? { kind: 'dismissed' } : { kind: 'shared' };
}

/**
 * Every "Download PDF" in the app goes through here, so they all behave the same.
 *
 * Android: the first download asks for a folder once (the Storage Access Framework picker), the
 * granted folder is remembered, and every file after that is written straight into it. A folder
 * that stopped working (revoked, deleted, a removed SD card) is forgotten and asked for again,
 * once per download. A cancelled picker falls back to the share sheet, so the file still goes
 * somewhere. iOS keeps the share sheet: its "Save to Files" is the platform's own download.
 */
export async function saveToDevice(
  uri: string,
  opts: { name: string; mimeType: string; dialogTitle?: string },
): Promise<SaveResult> {
  const { name, mimeType, dialogTitle } = opts;
  const fs = Platform.OS === 'android' ? legacyFileSystem() : null;
  if (!fs) return viaShareSheet(uri, mimeType, dialogTitle);

  const remembered = storage.get<string>(DOWNLOAD_FOLDER_KEY);
  if (remembered) {
    try {
      await writeInto(fs, remembered, uri, name, mimeType);
      return { kind: 'saved', folder: folderLabel(remembered) };
    } catch {
      // The grant no longer works: forget it and ask again below.
      storage.remove(DOWNLOAD_FOLDER_KEY);
    }
  }

  let directoryUri: string;
  try {
    const permission = await fs.StorageAccessFramework.requestDirectoryPermissionsAsync();
    if (!permission.granted) return viaShareSheet(uri, mimeType, dialogTitle);
    directoryUri = permission.directoryUri;
  } catch {
    return viaShareSheet(uri, mimeType, dialogTitle);
  }

  try {
    await writeInto(fs, directoryUri, uri, name, mimeType);
  } catch {
    // A folder granted a moment ago that still refuses the write (some providers do): not
    // remembered, and the file goes out the other way.
    return viaShareSheet(uri, mimeType, dialogTitle);
  }
  storage.set(DOWNLOAD_FOLDER_KEY, directoryUri);
  return { kind: 'saved', folder: folderLabel(directoryUri) };
}

/** The toast line for a direct save. */
export const savedToFolder = (folder: string): string => `Saved to ${folder}`;
