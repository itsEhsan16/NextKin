/**
 * saveToDevice requires expo-file-system/legacy lazily and caches it at module scope, so every
 * case resets the registry, mocks the legacy module and the share sheet, pins Platform.OS and
 * re-requires the helper. The kv-store mock from jest.setup is fresh per registry too, so the
 * remembered folder starts empty in every case unless the case writes it.
 */

type Helper = typeof import('@/lib/saveToDevice');
type Storage = typeof import('@/lib/storage');

const DOWNLOADS = 'content://com.android.externalstorage.documents/tree/primary%3ADownload';
const RESUMES =
  'content://com.android.externalstorage.documents/tree/primary%3ADocuments%2FResumes';
const CACHED = 'file:///cache/Ada-Lovelace-Stripe.pdf';
const PDF = {
  name: 'Ada-Lovelace-Stripe.pdf',
  mimeType: 'application/pdf',
  dialogTitle: 'Save it',
};

type SetupOptions = {
  os?: 'android' | 'ios';
  /** What the folder picker answers; `throws` stands in for a runtime without SAF. */
  picker?: { granted: true; directoryUri: string } | { granted: false } | 'throws';
  /** Folders whose createFileAsync fails (a revoked or removed grant). */
  refused?: string[];
  noModule?: boolean;
  share?: 'done' | 'dismissed' | 'unavailable';
};

function setup(options: SetupOptions = {}) {
  const refused = new Set(options.refused ?? []);
  const requestDirectoryPermissionsAsync = jest.fn(async () => {
    const picker = options.picker ?? { granted: true, directoryUri: DOWNLOADS };
    if (picker === 'throws') throw new Error('unavailable');
    return picker;
  });
  const createFileAsync = jest.fn(async (parent: string, name: string) => {
    if (refused.has(parent)) throw new Error('permission revoked');
    return `${parent}/document/${name}`;
  });
  const readAsStringAsync = jest.fn(async () => 'JVBERi0xLjQ=');
  const writeAsStringAsync = jest.fn(async () => undefined);
  const shareFile = jest.fn(async () => options.share ?? 'done');

  jest.resetModules();
  jest.doMock('expo-file-system/legacy', () => {
    if (options.noModule) throw new Error('no legacy module');
    return {
      EncodingType: { Base64: 'base64' },
      readAsStringAsync,
      writeAsStringAsync,
      StorageAccessFramework: { requestDirectoryPermissionsAsync, createFileAsync },
    };
  });
  jest.doMock('@/lib/share', () => ({ shareFile }));
  /* eslint-disable @typescript-eslint/no-require-imports -- fresh copies per test, see above. */
  const { Platform } = require('react-native') as typeof import('react-native');
  Object.defineProperty(Platform, 'OS', { get: () => options.os ?? 'android', configurable: true });
  const helper = require('@/lib/saveToDevice') as Helper;
  const { storage } = require('@/lib/storage') as Storage;
  /* eslint-enable @typescript-eslint/no-require-imports */
  return {
    helper,
    storage,
    requestDirectoryPermissionsAsync,
    createFileAsync,
    readAsStringAsync,
    writeAsStringAsync,
    shareFile,
  };
}

afterEach(() => {
  jest.resetModules();
  jest.clearAllMocks();
});

describe('saveToDevice on Android', () => {
  it('asks for a folder on the first download, writes the PDF there and remembers it', async () => {
    const h = setup();

    const result = await h.helper.saveToDevice(CACHED, PDF);

    expect(result).toEqual({ kind: 'saved', folder: 'Download' });
    expect(h.requestDirectoryPermissionsAsync).toHaveBeenCalledTimes(1);
    expect(h.readAsStringAsync).toHaveBeenCalledWith(CACHED, { encoding: 'base64' });
    // The extension is left to Android, which adds it for application/pdf.
    expect(h.createFileAsync).toHaveBeenCalledWith(
      DOWNLOADS,
      'Ada-Lovelace-Stripe',
      'application/pdf',
    );
    expect(h.writeAsStringAsync).toHaveBeenCalledWith(
      `${DOWNLOADS}/document/Ada-Lovelace-Stripe`,
      'JVBERi0xLjQ=',
      { encoding: 'base64' },
    );
    expect(h.storage.get(h.helper.DOWNLOAD_FOLDER_KEY)).toBe(DOWNLOADS);
    expect(h.shareFile).not.toHaveBeenCalled();
  });

  it('writes straight into the remembered folder without asking again', async () => {
    const h = setup();
    h.storage.set(h.helper.DOWNLOAD_FOLDER_KEY, RESUMES);

    const result = await h.helper.saveToDevice(CACHED, PDF);

    expect(result).toEqual({ kind: 'saved', folder: 'Resumes' });
    expect(h.requestDirectoryPermissionsAsync).not.toHaveBeenCalled();
    expect(h.createFileAsync).toHaveBeenCalledWith(
      RESUMES,
      'Ada-Lovelace-Stripe',
      'application/pdf',
    );
  });

  it('asks again when the remembered folder no longer works, and remembers the new one', async () => {
    const h = setup({ refused: [RESUMES] });
    h.storage.set(h.helper.DOWNLOAD_FOLDER_KEY, RESUMES);

    const result = await h.helper.saveToDevice(CACHED, PDF);

    expect(result).toEqual({ kind: 'saved', folder: 'Download' });
    expect(h.requestDirectoryPermissionsAsync).toHaveBeenCalledTimes(1);
    expect(h.storage.get(h.helper.DOWNLOAD_FOLDER_KEY)).toBe(DOWNLOADS);
  });

  it('falls back to the share sheet when the picker is cancelled, remembering nothing', async () => {
    const h = setup({ picker: { granted: false } });

    const result = await h.helper.saveToDevice(CACHED, PDF);

    expect(result).toEqual({ kind: 'shared' });
    expect(h.shareFile).toHaveBeenCalledWith(CACHED, {
      mimeType: 'application/pdf',
      dialogTitle: 'Save it',
    });
    expect(h.createFileAsync).not.toHaveBeenCalled();
    expect(h.storage.get(h.helper.DOWNLOAD_FOLDER_KEY)).toBeNull();
  });

  it('falls back to the share sheet when a just-granted folder refuses the write', async () => {
    const h = setup({ refused: [DOWNLOADS] });

    expect(await h.helper.saveToDevice(CACHED, PDF)).toEqual({ kind: 'shared' });
    expect(h.storage.get(h.helper.DOWNLOAD_FOLDER_KEY)).toBeNull();
  });

  it('falls back to the share sheet when the picker cannot open', async () => {
    const h = setup({ picker: 'throws' });
    expect(await h.helper.saveToDevice(CACHED, PDF)).toEqual({ kind: 'shared' });
  });

  it('falls back to the share sheet on a runtime without the legacy module', async () => {
    const h = setup({ noModule: true });
    expect(await h.helper.saveToDevice(CACHED, PDF)).toEqual({ kind: 'shared' });
    expect(h.shareFile).toHaveBeenCalledTimes(1);
  });

  it('reports unavailable when neither the folder nor a share sheet can take the file', async () => {
    const h = setup({ picker: { granted: false }, share: 'unavailable' });
    expect(await h.helper.saveToDevice(CACHED, PDF)).toEqual({ kind: 'unavailable' });
  });
});

describe('saveToDevice on iOS', () => {
  it('keeps the share sheet and never opens the folder picker', async () => {
    const h = setup({ os: 'ios', share: 'dismissed' });

    expect(await h.helper.saveToDevice(CACHED, PDF)).toEqual({ kind: 'dismissed' });
    expect(h.requestDirectoryPermissionsAsync).not.toHaveBeenCalled();
    expect(h.shareFile).toHaveBeenCalledTimes(1);
  });
});

describe('folderLabel', () => {
  it('names the last folder of a SAF tree uri', () => {
    const { helper } = setup();
    expect(helper.folderLabel(DOWNLOADS)).toBe('Download');
    expect(helper.folderLabel(RESUMES)).toBe('Resumes');
    expect(
      helper.folderLabel('content://com.android.providers.downloads.documents/tree/downloads'),
    ).toBe('downloads');
  });

  it('says "your folder" for a uri it cannot read', () => {
    const { helper } = setup();
    expect(helper.folderLabel('content://x/document/1')).toBe('your folder');
    expect(helper.folderLabel('content://x/tree/primary%3A')).toBe('your folder');
    expect(helper.folderLabel('content://x/tree/%E0%A4%A')).toBe('your folder');
  });
});
