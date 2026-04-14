import fs from 'node:fs';
import { SourceArchiveRepository } from '../storage/database';
import type { SourceRecord } from '../../shared/source';

export function deleteSourceWithFile(
  repository: SourceArchiveRepository,
  sourceId: number
): SourceRecord {
  const existing = repository.getSourceById(sourceId);
  if (!existing) {
    throw new Error(`Source ${sourceId} was not found.`);
  }

  const pdfPath = existing.storedPdfPath.trim();
  if (!pdfPath) {
    throw new Error('This source does not have a stored PDF path to delete.');
  }

  if (!fs.existsSync(pdfPath)) {
    throw new Error(
      `The archived PDF is missing, so the delete could not be completed safely: ${pdfPath}`
    );
  }

  try {
    fs.unlinkSync(pdfPath);
  } catch (error) {
    throw new Error(
      `The archived PDF could not be removed from managed storage: ${
        error instanceof Error ? error.message : String(error)
      }`
    );
  }

  try {
    const deleted = repository.deleteSource(sourceId);
    if (!deleted) {
      throw new Error(`Source ${sourceId} disappeared before the database delete completed.`);
    }

    return deleted;
  } catch (error) {
    throw new Error(
      `The archived PDF was removed, but the database record could not be deleted: ${
        error instanceof Error ? error.message : String(error)
      }`
    );
  }
}
