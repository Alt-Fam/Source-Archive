import crypto from 'node:crypto';

const WINDOWS_RESERVED_NAMES = new Set([
  'con',
  'prn',
  'aux',
  'nul',
  'com1',
  'com2',
  'com3',
  'com4',
  'com5',
  'com6',
  'com7',
  'com8',
  'com9',
  'lpt1',
  'lpt2',
  'lpt3',
  'lpt4',
  'lpt5',
  'lpt6',
  'lpt7',
  'lpt8',
  'lpt9'
]);

function collapseWhitespace(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

export function sanitizeFileNamePart(value: string, fallback: string): string {
  const collapsed = collapseWhitespace(value);
  const sanitized = collapsed
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '')
    .replace(/\.+$/g, '')
    .trim();

  if (!sanitized) {
    return fallback;
  }

  const normalized = sanitized.replace(/\s+/g, ' ');
  if (WINDOWS_RESERVED_NAMES.has(normalized.toLowerCase())) {
    return `${fallback}-${normalized}`;
  }

  return normalized;
}

export function buildImportedPdfFileName(title: string): string {
  const safeTitle = sanitizeFileNamePart(title, 'Archived PDF');
  return `${safeTitle}-${crypto.randomUUID()}.pdf`;
}

export function buildUrlSnapshotFileName(targetUrl: URL): string {
  const safeHost = sanitizeFileNamePart(targetUrl.hostname, 'website');
  const timestamp = new Date().toISOString().replaceAll(':', '-').replaceAll('.', '-');
  return `${safeHost}-${timestamp}-${crypto.randomUUID()}.pdf`;
}

export function buildManagedUrlArchiveFileName(title: string, targetUrl: URL): string {
  const safeTitle = sanitizeFileNamePart(title, 'Archived Web Page');
  const safeHost = sanitizeFileNamePart(targetUrl.hostname, 'website');
  const timestamp = new Date().toISOString().replaceAll(':', '-').replaceAll('.', '-');
  return `${safeTitle}-${safeHost}-${timestamp}-${crypto.randomUUID()}.pdf`;
}
