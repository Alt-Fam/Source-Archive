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

declare global {
  interface Window {
    sourceArchive: {
      getRuntimeInfo: () => Promise<RuntimeInfo>;
      openStorageFolder: () => Promise<void>;
      pickPdfFile: () => Promise<PickedPdfFile | null>;
      confirmDeleteSource: (sourceTitle: string) => Promise<boolean>;
      listSources: () => Promise<SourceRecord[]>;
      listTags: () => Promise<TagRecord[]>;
      createPdfSource: (input: CreatePdfSourceInput) => Promise<SourceRecord>;
      createUrlSource: (input: CreateUrlSourceInput) => Promise<SourceRecord>;
      captureUrlToPdf: (input: CaptureUrlToPdfInput) => Promise<UrlCaptureResult>;
      updateSourceMetadata: (input: UpdateSourceMetadataFormInput) => Promise<SourceRecord>;
      deleteSource: (sourceId: number) => Promise<SourceRecord>;
      openPdf: (storedPdfPath: string) => Promise<void>;
      openOriginalUrl: (originalUrl: string) => Promise<void>;
    };
  }
}

export {};
