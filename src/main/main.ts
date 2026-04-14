import { app, BrowserWindow, Menu, dialog, ipcMain, shell } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { APP_NAME, type RuntimeInfo } from '../shared/app-info';
import type {
  CaptureUrlToPdfInput,
  CreatePdfSourceInput,
  CreateUrlSourceInput,
  PickedPdfFile,
  UpdateSourceMetadataFormInput,
  UrlCaptureResult
} from '../shared/source';
import { initializeAppDatabase, SourceArchiveRepository } from './storage/database';
import { deleteSourceWithFile } from './sources/delete-source';
import { importPdfSource } from './sources/pdf-import';
import { createUrlSource } from './sources/url-import';
import { captureUrlToPdf } from './sources/url-capture';
import type { AppDataPaths } from './storage/paths';
import type { MessageBoxOptions, OpenDialogOptions } from 'electron';

const isDev = !app.isPackaged;
let mainWindow: BrowserWindow | null = null;

function getRendererUrl(): string {
  return 'http://127.0.0.1:5173';
}

function getRendererIndexPath(): string {
  return path.join(__dirname, '..', '..', 'dist', 'index.html');
}

async function createMainWindow(): Promise<BrowserWindow> {
  const window = new BrowserWindow({
    width: 1200,
    height: 780,
    minWidth: 960,
    minHeight: 640,
    title: APP_NAME,
    backgroundColor: '#efe7da',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  if (isDev) {
    await window.loadURL(getRendererUrl());
    if (process.env.SOURCE_ARCHIVE_OPEN_DEVTOOLS !== '0') {
      window.webContents.openDevTools({ mode: 'detach' });
    }
  } else {
    await window.loadFile(getRendererIndexPath());
  }

  mainWindow = window;
  window.on('closed', () => {
    if (mainWindow === window) {
      mainWindow = null;
    }
  });

  return window;
}

async function pickPdfFile(): Promise<PickedPdfFile | null> {
  const options: OpenDialogOptions = {
    title: 'Choose PDF to Archive',
    properties: ['openFile'],
    filters: [{ name: 'PDF Files', extensions: ['pdf'] }]
  };
  const result = mainWindow
    ? await dialog.showOpenDialog(mainWindow, options)
    : await dialog.showOpenDialog(options);

  if (result.canceled || result.filePaths.length === 0) {
    return null;
  }

  const [filePath] = result.filePaths;
  return {
    fileName: path.basename(filePath),
    filePath
  };
}

async function confirmDeleteSource(sourceTitle: string): Promise<boolean> {
  const options: MessageBoxOptions = {
    type: 'warning',
    buttons: ['Delete', 'Cancel'],
    defaultId: 1,
    cancelId: 1,
    noLink: true,
    message: `Delete "${sourceTitle}"?`,
    detail: 'This permanently removes the archived PDF and metadata.'
  };
  const result = mainWindow
    ? await dialog.showMessageBox(mainWindow, options)
    : await dialog.showMessageBox(options);

  return result.response === 0;
}

function registerIpcHandlers(repository: SourceArchiveRepository, appDataPaths: AppDataPaths): void {
  ipcMain.handle('app:get-runtime-info', (): RuntimeInfo => ({
    chrome: process.versions.chrome,
    electron: process.versions.electron,
    node: process.versions.node
  }));
  ipcMain.handle('sources:pick-pdf-file', () => pickPdfFile());
  ipcMain.handle('sources:confirm-delete', (_event, sourceTitle: string) =>
    confirmDeleteSource(sourceTitle)
  );
  ipcMain.handle('sources:list', () => repository.listSources());
  ipcMain.handle('sources:list-tags', () => repository.listTags());
  ipcMain.handle('sources:create-pdf-source', (_event, input: CreatePdfSourceInput) =>
    importPdfSource(repository, appDataPaths, input)
  );
  ipcMain.handle('sources:create-url-source', (_event, input: CreateUrlSourceInput) =>
    createUrlSource(repository, appDataPaths, input)
  );
  ipcMain.handle('sources:capture-url-to-pdf', (_event, input: CaptureUrlToPdfInput): Promise<UrlCaptureResult> =>
    captureUrlToPdf(appDataPaths, input)
  );
  ipcMain.handle('sources:update-metadata', (_event, input: UpdateSourceMetadataFormInput) =>
    repository.updateSourceMetadata(input)
  );
  ipcMain.handle('sources:delete', (_event, sourceId: number) =>
    deleteSourceWithFile(repository, sourceId)
  );
  ipcMain.handle('sources:open-pdf', async (_event, storedPdfPath: string) => {
    if (!storedPdfPath.trim()) {
      throw new Error('This source does not have a stored PDF path.');
    }

    if (!fs.existsSync(storedPdfPath)) {
      throw new Error(`The archived PDF could not be found at: ${storedPdfPath}`);
    }

    const result = await shell.openPath(storedPdfPath);
    if (result) {
      throw new Error(result);
    }
  });
  ipcMain.handle('sources:open-original-url', async (_event, originalUrl: string) => {
    const normalizedUrl = originalUrl.trim();
    if (!normalizedUrl) {
      throw new Error('This source does not have an original URL.');
    }

    let parsed: URL;
    try {
      parsed = new URL(normalizedUrl);
    } catch {
      throw new Error('The original URL is invalid and could not be opened.');
    }

    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error('Only http:// and https:// original URLs can be opened.');
    }

    await shell.openExternal(parsed.href);
  });
  ipcMain.handle('app:open-storage-folder', async () => {
    ensureDirectoryExists(appDataPaths.rootDir);

    const result = await shell.openPath(appDataPaths.rootDir);
    if (result) {
      throw new Error(result);
    }
  });
}

function ensureDirectoryExists(folderPath: string): void {
  if (!fs.existsSync(folderPath)) {
    fs.mkdirSync(folderPath, { recursive: true });
  }
}

app
  .whenReady()
  .then(async () => {
    Menu.setApplicationMenu(null);
    const { db, paths } = initializeAppDatabase(app);
    const repository = new SourceArchiveRepository(db);
    registerIpcHandlers(repository, paths);
    await createMainWindow();

    app.once('before-quit', () => {
      db.close();
    });

    app.on('activate', async () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        await createMainWindow();
      }
    });
  })
  .catch((error: unknown) => {
    console.error('Application startup failed.', error);
    app.quit();
  });

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
