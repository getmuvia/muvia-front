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
    const attempt = previous?.customerId === customerId && previous.fingerprint === fingerprint
      ? previous
      : { customerId, fingerprint, requestId: crypto.randomUUID() };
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
