import { HttpErrorResponse } from '@angular/common/http';
import { throwError } from 'rxjs';

const UUID_PATTERN = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const DRAFT_FILENAME_PATTERN = /^([a-f0-9-]+)\.[a-z0-9]+$/i;

// These resource endpoints use Nest's ParseUUIDPipe without a version restriction.
export function uuidPathSegment(id: string): string | null {
  return UUID_PATTERN.test(id) ? encodeURIComponent(id) : null;
}

export function draftFilePathSegment(key: string): string | null {
  const [folder, owner, filename, ...extra] = key.split('/');
  const fileId = filename?.match(DRAFT_FILENAME_PATTERN)?.[1];
  return (folder === 'products' || folder === 'users') && owner && uuidPathSegment(owner)
    && fileId && uuidPathSegment(fileId) && !extra.length
    ? encodeURIComponent(key)
    : null;
}

export function invalidResourcePath() {
  return throwError(() => new HttpErrorResponse({ status: 404, statusText: 'Not Found' }));
}
