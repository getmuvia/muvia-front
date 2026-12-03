import { HttpErrorResponse } from '@angular/common/http';
import { DestroyRef, inject, Injectable } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { firstValueFrom, type Observable } from 'rxjs';
import type { CreateQuotation, Quotation, RespondQuotation } from '@core/models/quotation/quotation';
import type { TranslationKey } from '@core/services/i18n/i18n';
import { QuotationService } from './quotation.service';

export interface QuotationResponseDraft {
  status: RespondQuotation['status'];
  price: number;
  minDays: number;
  maxDays: number;
  message: string;
}

interface RequestAttempt {
  customerId: string;
  fingerprint: string;
  requestId: string;
}

type SubmissionResult =
  | { status: 'saved'; quotation: Quotation }
  | { status: 'failed'; message: TranslationKey }
  | { status: 'cancelled' };

@Injectable()
export class QuotationSubmissionService {
  private readonly api = inject(QuotationService);
  private readonly destroyRef = inject(DestroyRef);
  private lastRequest: RequestAttempt | null = null;

  async create(
    customerId: string,
    { productId, marketCode, dimensions, notes }: Omit<CreateQuotation, 'requestId'>,
  ): Promise<SubmissionResult> {
    const { width, depth, height, unit } = dimensions;
    const payload = { productId, marketCode, dimensions: { width, depth, height, unit }, notes: notes.trim() };
    const fingerprint = JSON.stringify(payload);
    const previous = this.lastRequest;
    let attempt: RequestAttempt;
    try {
      attempt = previous?.customerId === customerId && previous.fingerprint === fingerprint
        ? previous
        : { customerId, fingerprint, requestId: createRequestId() };
    } catch {
      return { status: 'failed', message: 'quotations.requestIdUnavailable' };
    }
    this.lastRequest = attempt;

    const result = await this.send(
      () => this.api.create({ ...payload, requestId: attempt.requestId }),
      'quotations.productChanged',
      'quotations.sendFailed',
    );
    return this.lastRequest === attempt ? result : { status: 'cancelled' };
  }

  clearRequest(): void {
    this.lastRequest = null;
  }

  respond(id: string, draft: QuotationResponseDraft): Promise<SubmissionResult> {
    const message = draft.message.trim();
    const payload: RespondQuotation = draft.status === 'QUOTED'
      ? {
          status: 'QUOTED',
          price: draft.price,
          leadTimeMinDays: draft.minDays,
          leadTimeMaxDays: draft.maxDays,
          message,
        }
      : { status: 'DECLINED', message };

    return this.send(
      () => this.api.respond(id, payload),
      'quotations.alreadyAnswered',
      'quotations.responseFailed',
    );
  }

  private async send(
    request: () => Observable<Quotation>,
    conflictMessage: TranslationKey,
    failureMessage: TranslationKey,
  ): Promise<SubmissionResult> {
    try {
      const quotation = await firstValueFrom(request().pipe(takeUntilDestroyed(this.destroyRef)));
      return this.destroyRef.destroyed ? { status: 'cancelled' } : { status: 'saved', quotation };
    } catch (error) {
      if (this.destroyRef.destroyed) return { status: 'cancelled' };
      return {
        status: 'failed',
        message: error instanceof HttpErrorResponse && error.status === 409
          ? conflictMessage
          : failureMessage,
      };
    }
  }
}

function createRequestId(): string {
  const source = globalThis.crypto;
  if (typeof source?.randomUUID === 'function') return source.randomUUID();
  if (typeof source?.getRandomValues !== 'function') {
    throw new Error('Secure random values are unavailable');
  }

  // Web Crypto exposes getRandomValues on HTTP. Set the UUID v4 version and variant bits.
  const bytes = source.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
