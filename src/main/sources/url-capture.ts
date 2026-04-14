import { BrowserWindow } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { buildManagedUrlArchiveFileName, buildUrlSnapshotFileName } from '../storage/file-names';
import type { AppDataPaths } from '../storage/paths';
import type { CaptureUrlToPdfInput, UrlCaptureResult } from '../../shared/source';

const PAGE_LOAD_TIMEOUT_MS = 30_000;
const READY_STATE_TIMEOUT_MS = 15_000;
const POST_LOAD_SETTLE_MS = 1_500;

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, message: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(message));
    }, timeoutMs);

    promise
      .then((value) => {
        clearTimeout(timer);
        resolve(value);
      })
      .catch((error: unknown) => {
        clearTimeout(timer);
        reject(error);
      });
  });
}

export function validateCaptureUrl(rawUrl: string): URL {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    throw new Error('A URL is required before capture can start.');
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Enter a valid absolute URL, including http:// or https://.');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only public http:// and https:// URLs are supported.');
  }

  if (!parsed.hostname) {
    throw new Error('The URL must include a hostname.');
  }

  if (parsed.username || parsed.password) {
    throw new Error('URLs with embedded credentials are not supported.');
  }

  return parsed;
}

function buildPdfPath(targetUrl: URL, outputDir: string): string {
  const fileName = buildUrlSnapshotFileName(targetUrl);
  return path.join(outputDir, fileName);
}

export function buildCapturePdfPath(targetUrl: URL, appDataPaths: AppDataPaths): string {
  return buildPdfPath(targetUrl, appDataPaths.capturesDir);
}

export function buildManagedUrlPdfPath(targetUrl: URL, appDataPaths: AppDataPaths): string {
  return path.join(appDataPaths.pdfsDir, buildUrlSnapshotFileName(targetUrl));
}

export function buildManagedUrlArchivePdfPath(
  title: string,
  targetUrl: URL,
  appDataPaths: AppDataPaths
): string {
  return path.join(appDataPaths.pdfsDir, buildManagedUrlArchiveFileName(title, targetUrl));
}

async function waitForReadyState(window: BrowserWindow, debugLog: string[]): Promise<void> {
  const start = Date.now();

  while (Date.now() - start < READY_STATE_TIMEOUT_MS) {
    const readyState = await window.webContents.executeJavaScript('document.readyState', true);
    if (readyState === 'complete') {
      debugLog.push('Document readyState reached complete.');
      return;
    }

    await wait(250);
  }

  debugLog.push('Timed out waiting for document.readyState to become complete. Continuing anyway.');
}

function normalizeCaptureError(error: unknown): Error {
  if (error instanceof Error) {
    return error;
  }

  return new Error(String(error));
}

async function captureUrlToPdfPath(
  targetUrl: URL,
  pdfPath: string,
  originalUrl: string
): Promise<UrlCaptureResult> {
  const debugLog: string[] = [`Validated URL: ${targetUrl.href}`];
  const captureWindow = new BrowserWindow({
    show: false,
    width: 1440,
    height: 2200,
    autoHideMenuBar: true,
    webPreferences: {
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false
    }
  });

  captureWindow.webContents.setWindowOpenHandler(() => ({
    action: 'deny'
  }));

  try {
    debugLog.push('Loading URL in hidden Electron window.');
    await withTimeout(
      captureWindow.loadURL(targetUrl.href),
      PAGE_LOAD_TIMEOUT_MS,
      `Timed out after ${Math.round(PAGE_LOAD_TIMEOUT_MS / 1000)} seconds while loading the page.`
    );

    debugLog.push('Initial page load completed.');
    await waitForReadyState(captureWindow, debugLog);
    debugLog.push(`Waiting ${Math.round(POST_LOAD_SETTLE_MS / 1000)} seconds for late layout work to settle.`);
    await wait(POST_LOAD_SETTLE_MS);

    const pageTitle = captureWindow.webContents.getTitle().trim() || null;
    debugLog.push(`Page title detected: ${pageTitle ?? 'none'}.`);

    const pdfData = await captureWindow.webContents.printToPDF({
      printBackground: true,
      preferCSSPageSize: true
    });
    fs.writeFileSync(pdfPath, pdfData);
    debugLog.push(`Saved capture PDF to ${pdfPath}.`);

    return {
      originalUrl,
      normalizedUrl: targetUrl.href,
      pageTitle,
      pdfPath,
      debugLog,
      completedAt: new Date().toISOString()
    };
  } catch (error) {
    const normalizedError = normalizeCaptureError(error);
    debugLog.push(`Capture failed: ${normalizedError.message}`);
    throw new Error(debugLog.join('\n'));
  } finally {
    if (!captureWindow.isDestroyed()) {
      captureWindow.destroy();
    }
  }
}

export async function captureUrlToPdf(
  appDataPaths: AppDataPaths,
  input: CaptureUrlToPdfInput
): Promise<UrlCaptureResult> {
  const targetUrl = validateCaptureUrl(input.url);
  const pdfPath = buildCapturePdfPath(targetUrl, appDataPaths);
  return captureUrlToPdfPath(targetUrl, pdfPath, input.url);
}

export async function captureUrlToManagedPdf(
  appDataPaths: AppDataPaths,
  input: CaptureUrlToPdfInput & { title: string }
): Promise<UrlCaptureResult> {
  const targetUrl = validateCaptureUrl(input.url);
  const pdfPath = buildManagedUrlArchivePdfPath(input.title, targetUrl, appDataPaths);
  return captureUrlToPdfPath(targetUrl, pdfPath, input.url);
}
