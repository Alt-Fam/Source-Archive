import { contextBridge, ipcRenderer } from 'electron';
import type { RuntimeInfo } from '../shared/app-info';
import type {
  CaptureUrlToPdfInput,
  CreatePdfSourceInput,
  CreateUrlSourceInput,
  PickedPdfFile,
  SourceRecord,
  TagRecord,
  UpdateSourceMetadataFormInput,
  UrlCaptureResult
} from '../shared/source';

const api = {
  getRuntimeInfo: (): Promise<RuntimeInfo> => ipcRenderer.invoke('app:get-runtime-info'),
  openStorageFolder: (): Promise<void> => ipcRenderer.invoke('app:open-storage-folder'),
  pickPdfFile: (): Promise<PickedPdfFile | null> => ipcRenderer.invoke('sources:pick-pdf-file'),
  confirmDeleteSource: (sourceTitle: string): Promise<boolean> =>
    ipcRenderer.invoke('sources:confirm-delete', sourceTitle),
  listSources: (): Promise<SourceRecord[]> => ipcRenderer.invoke('sources:list'),
  listTags: (): Promise<TagRecord[]> => ipcRenderer.invoke('sources:list-tags'),
  createPdfSource: (input: CreatePdfSourceInput): Promise<SourceRecord> =>
    ipcRenderer.invoke('sources:create-pdf-source', input),
  createUrlSource: (input: CreateUrlSourceInput): Promise<SourceRecord> =>
    ipcRenderer.invoke('sources:create-url-source', input),
  captureUrlToPdf: (input: CaptureUrlToPdfInput): Promise<UrlCaptureResult> =>
    ipcRenderer.invoke('sources:capture-url-to-pdf', input),
  updateSourceMetadata: (input: UpdateSourceMetadataFormInput): Promise<SourceRecord> =>
    ipcRenderer.invoke('sources:update-metadata', input),
  deleteSource: (sourceId: number): Promise<SourceRecord> => ipcRenderer.invoke('sources:delete', sourceId),
  openPdf: (storedPdfPath: string): Promise<void> => ipcRenderer.invoke('sources:open-pdf', storedPdfPath),
  openOriginalUrl: (originalUrl: string): Promise<void> =>
    ipcRenderer.invoke('sources:open-original-url', originalUrl)
};

contextBridge.exposeInMainWorld('sourceArchive', api);
