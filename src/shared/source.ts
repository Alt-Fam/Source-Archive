export type SourceType = 'url' | 'pdf';

export type PickedPdfFile = {
  fileName: string;
  filePath: string;
};

export type SourceRecord = {
  id: number;
  sourceType: SourceType;
  title: string;
  note: string | null;
  originalUrl: string | null;
  storedPdfPath: string;
  createdAt: string;
  updatedAt: string;
  tags: string[];
};

export type CreateSourceInput = {
  sourceType: SourceType;
  title: string;
  note?: string | null;
  originalUrl?: string | null;
  storedPdfPath: string;
  tags?: string[];
};

export type CreatePdfSourceInput = {
  title: string;
  note?: string | null;
  tags?: string[];
  filePath: string;
};

export type CreateUrlSourceInput = {
  url: string;
  title: string;
  note?: string | null;
  tags?: string[];
};

export type CaptureUrlToPdfInput = {
  url: string;
};

export type UrlCaptureResult = {
  originalUrl: string;
  normalizedUrl: string;
  pageTitle: string | null;
  pdfPath: string;
  debugLog: string[];
  completedAt: string;
};

export type UpdateSourceMetadataInput = {
  id: number;
  title: string;
  note?: string | null;
  tags?: string[];
};

export type UpdateSourceMetadataFormInput = UpdateSourceMetadataInput;

export type TagRecord = {
  id: number;
  name: string;
};
