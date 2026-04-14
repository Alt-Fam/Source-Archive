import type { App } from 'electron';
import fs from 'node:fs';
import path from 'node:path';

export const DEV_DATA_DIRNAME = '.source-archive-dev-data';

export type AppDataPaths = {
  rootDir: string;
  dbFile: string;
  pdfsDir: string;
  capturesDir: string;
};

function buildAppDataPaths(rootDir: string): AppDataPaths {
  return {
    rootDir,
    dbFile: path.join(rootDir, 'source-archive.db'),
    pdfsDir: path.join(rootDir, 'pdfs'),
    capturesDir: path.join(rootDir, 'captures')
  };
}

export function resolveDevelopmentAppDataPaths(baseDir = process.cwd()): AppDataPaths {
  return buildAppDataPaths(path.join(baseDir, DEV_DATA_DIRNAME));
}

export function resolveAppDataPaths(electronApp: App): AppDataPaths {
  if (!electronApp.isPackaged) {
    return resolveDevelopmentAppDataPaths();
  }

  return buildAppDataPaths(path.join(electronApp.getPath('userData'), 'storage'));
}

export function ensureAppDataPaths(paths: AppDataPaths): void {
  fs.mkdirSync(paths.rootDir, { recursive: true });
  fs.mkdirSync(paths.pdfsDir, { recursive: true });
  fs.mkdirSync(paths.capturesDir, { recursive: true });
}
