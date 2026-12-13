import { HttpContextToken } from '@angular/common/http';

/** The route guard owns navigation after background verification. */
export const SILENT_SESSION_CHECK = new HttpContextToken<boolean>(() => false);

/** Public reads that the API also serves to guests. */
export const RETRY_AS_GUEST = new HttpContextToken<boolean>(() => false);
