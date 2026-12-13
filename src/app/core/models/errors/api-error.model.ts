import { HttpErrorResponse } from '@angular/common/http';
import { CORRELATION_ID_HEADER } from '@core/constants/http-headers';
import { isTranslationKey, type TranslationKey } from '@core/services/i18n/i18n';

/**
 * Error payload returned by the API. Every property is optional because error
 * responses from proxies and third-party services may use a different shape.
 */
export interface ApiError {
    message?: string | string[];
    statusCode?: number;
    error?: string;
    code?: string;
    correlationId?: string;
}

export type AppErrorKind =
    | 'network'
    | 'authentication'
    | 'authorization'
    | 'validation'
    | 'not-found'
    | 'conflict'
    | 'rate-limit'
    | 'server'
    | 'unknown';

/**
 * Stable error contract used by UI presentation and application state.
 */
export interface AppError {
    kind: AppErrorKind;
    message: TranslationKey;
    status: number | null;
    code: string | null;
    retryable: boolean;
    correlationId: string | null;
}

export interface NormalizeErrorOptions {
    fallbackMessage?: TranslationKey;
    statusMessages?: Readonly<Partial<Record<number, TranslationKey>>>;
    codeMessages?: Readonly<Record<string, TranslationKey>>;
}

const DEFAULT_MESSAGES: Readonly<Record<AppErrorKind, TranslationKey>> = {
    network: 'errors.weCouldNotConnectToTheServerCheckYour',
    authentication: 'errors.youMustSignInToContinue',
    authorization: 'errors.youDoNotHavePermissionToPerformThisAction',
    validation: 'errors.reviewTheInformationYouEnteredAndTryAgain',
    'not-found': 'errors.theRequestedResourceIsUnavailable',
    conflict: 'errors.weCouldNotCompleteTheActionBecauseTheInformation',
    'rate-limit': 'errors.youHaveMadeTooManyRequestsWaitAMoment',
    server: 'errors.theServiceIsCurrentlyUnavailableTryAgain',
    unknown: 'errors.anUnexpectedErrorOccurredTryAgain',
};

/**
 * Only explicitly reviewed backend messages may reach the UI. Unknown backend
 * text is intentionally replaced to avoid exposing unreviewed technical details.
 */
const KNOWN_BACKEND_MESSAGES: Readonly<Record<string, TranslationKey>> = {
    'Invalid credentials': 'errors.invalidCredentials',
    'Email has already been registered': 'errors.theEmailAddressIsAlreadyRegistered',
    'Invalid current password': 'errors.theCurrentPasswordIsIncorrect',
    'Complete the vendor business location before creating products':
        'errors.completeYourBusinessLocationBeforeCreatingProducts',
    'You do not have permission to modify this product':
        'errors.youDoNotHavePermissionToModifyThisProduct',
    'File type not allowed.': 'errors.theSelectedFileTypeIsNotAllowed',
};

const KNOWN_CODE_MESSAGES: Readonly<Record<string, TranslationKey>> = {
    SEARCH_PRICE_INVALID:
        'errors.invalidSearchPrice',
    SEARCH_PRICE_CURRENCY_MISMATCH: 'errors.searchPriceCurrencyMismatch',
};

/**
 * Converts any caught value into the error contract used by the application.
 * It never exposes an unreviewed backend or JavaScript error message.
 */
export function toAppError(error: unknown, options: NormalizeErrorOptions = {}): AppError {
    if (isAppError(error)) {
        return error;
    }

    const httpError = error instanceof HttpErrorResponse ? error : null;
    const status = httpError?.status ?? null;
    const kind = classifyError(status);
    const body = httpError ? readApiError(httpError.error) : null;
    const code = getErrorCode(body);
    const backendMessages = getBackendMessages(body);

    const message = getStatusMessage(options.statusMessages, status)
        ?? getCodeMessage(code, options.codeMessages) ??
        getCodeMessage(code, KNOWN_CODE_MESSAGES)
        ?? getKnownBackendMessage(backendMessages)
        ?? options.fallbackMessage
        ?? DEFAULT_MESSAGES[kind];

    return {
        kind,
        message,
        status,
        code,
        retryable: kind === 'network' || kind === 'rate-limit' || kind === 'server',
        correlationId: getCorrelationId(httpError, body),
    };
}

/**
 * Compatibility helper for existing state that only stores a message.
 */
export function getErrorMessage(
    error: unknown,
    fallbackOrOptions?: TranslationKey | NormalizeErrorOptions,
): TranslationKey {
    const options = typeof fallbackOrOptions === 'string'
        ? { fallbackMessage: fallbackOrOptions }
        : fallbackOrOptions;

    return toAppError(error, options).message;
}

function classifyError(status: number | null): AppErrorKind {
    if (status === 0 || status === 408) return 'network';
    if (status === 400 || status === 422) return 'validation';
    if (status === 401) return 'authentication';
    if (status === 403) return 'authorization';
    if (status === 404) return 'not-found';
    if (status === 409) return 'conflict';
    if (status === 429) return 'rate-limit';
    if (status !== null && status >= 500) return 'server';
    return 'unknown';
}

function readApiError(body: unknown): ApiError | null {
    if (typeof body !== 'object' || body === null || Array.isArray(body)) {
        return null;
    }

    return body as ApiError;
}

function getBackendMessages(body: ApiError | null): string[] {
    if (typeof body?.message === 'string') {
        return [body.message];
    }

    if (Array.isArray(body?.message)) {
        return body.message.filter((message): message is string => typeof message === 'string');
    }

    return [];
}

function getErrorCode(body: ApiError | null): string | null {
    if (typeof body?.code === 'string' && body.code.trim()) {
        return body.code.trim().toUpperCase();
    }

    if (typeof body?.error === 'string' && /^[A-Z][A-Z0-9_]+$/.test(body.error)) {
        return body.error;
    }

    return null;
}

function getCorrelationId(error: HttpErrorResponse | null, body: ApiError | null): string | null {
    const value = body?.correlationId ?? error?.headers.get(CORRELATION_ID_HEADER);
    return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function getStatusMessage(
    statusMessages: NormalizeErrorOptions['statusMessages'],
    status: number | null,
): TranslationKey | null {
    if (status === null) return null;
    return statusMessages?.[status] ?? null;
}

function getCodeMessage(
    code: string | null,
    codeMessages: NormalizeErrorOptions['codeMessages'],
): TranslationKey | null {
    if (!code) return null;
    return codeMessages && Object.hasOwn(codeMessages, code) ? codeMessages[code] : null;
}

function getKnownBackendMessage(messages: string[]): TranslationKey | null {
    for (const message of messages) {
        const key = Object.hasOwn(KNOWN_BACKEND_MESSAGES, message) ? KNOWN_BACKEND_MESSAGES[message] : null;
        if (key) return key;
    }

    return null;
}

export function isAppError(error: unknown): error is AppError {
    if (typeof error !== 'object' || error === null) return false;

    const candidate = error as Partial<AppError>;
    return (
        typeof candidate.kind === 'string'
        && isTranslationKey(candidate.message)
        && typeof candidate.retryable === 'boolean'
        && (typeof candidate.correlationId === 'string' || candidate.correlationId === null)
        && (typeof candidate.status === 'number' || candidate.status === null)
        && (typeof candidate.code === 'string' || candidate.code === null)
    );
}
