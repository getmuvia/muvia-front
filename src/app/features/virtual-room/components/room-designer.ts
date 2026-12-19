import { DOCUMENT } from '@angular/common';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, input, model, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AuthStateService } from '@core/auth/services/auth-state';
import { API_ENDPOINTS } from '@core/constants/api-endpoints';
import { createHttpErrorFeedbackContext } from '@core/models/errors/http-error-feedback';
import type { TranslationKey } from '@core/services/i18n/i18n';
import { TranslatePipe } from '@core/services/i18n/translation-pipes';
import { MarketService } from '@core/services/market/market';
import type { FurnitureModels } from '../engine/furniture-models';
import type { Room } from '../models/room';
import type { PlacedFurniture, RoomProductItem } from '../models/room-furniture';
import { fitDesign } from '../models/fit-design';
import { ProductPrice } from '@shared/components/product-price/product-price';
import { FurnitureEditor } from '../services/furniture-editor';
import { RoomCatalogModels } from '../services/room-catalog-models';

const reasons: Record<string, TranslationKey> = {
  ROOM_SPACE: 'virtualRoom.spaceError', ROOM_CATALOG: 'virtualRoom.catalogError',
  ROOM_LOCKED: 'virtualRoom.lockError', ROOM_BUDGET: 'virtualRoom.budgetError',
  ROOM_STOCK: 'virtualRoom.stockError', ROOM_PROPOSAL: 'virtualRoom.invalidDesign',
};

interface Design {
  adjusted: boolean;
  explanation: string;
  total: number;
  currencyCode: string;
  remaining: number;
  budget: number | null;
  placements: {
    instanceId: string | null;
    product: Pick<RoomProductItem, 'id' | 'title' | 'price' | 'currencyCode'>;
    x: number;
    z: number;
    rotation: number;
  }[];
}

export function describePiece(item: PlacedFurniture) {
  const { instanceId, product, rotation, scale, locked, position: [x, y, z], footprint: [w, h, d] } = item;
  return { instanceId, productId: product.id, rotation, locked, x, y, z,
    size: { width: w * scale, height: h * scale, depth: d * scale } };
}

@Component({
  selector: 'app-room-designer',
  imports: [TranslatePipe, RouterLink, ProductPrice],
  templateUrl: './room-designer.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RoomDesigner {
  readonly room = input.required<Room>();
  readonly models = input.required<FurnitureModels>();
  readonly preview = model<readonly PlacedFurniture[] | null>(null);
  private readonly editor = inject(FurnitureEditor);
  protected readonly limit = this.editor.budget;
  protected readonly document = inject(DOCUMENT);
  private readonly catalog = inject(RoomCatalogModels);
  private readonly http = inject(HttpClient);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly market = inject(MarketService).selectedMarket;
  protected readonly signedIn = inject(AuthStateService).isAuthenticated;
  protected readonly busy = signal(false);
  private instructions: string[] = [];
  protected readonly result = signal<Design | null>(null);
  protected readonly error = signal<TranslationKey | null>(null);

  protected async generate(prompt: HTMLTextAreaElement, amount: HTMLInputElement): Promise<void> {
    if (this.busy() || !prompt.value.trim() || !amount.reportValidity()) return;
    const original = this.editor.items();
    const existing = this.preview() ?? original;
    const room = this.room();
    const { width, height, depth, openings } = room;
    const marketCode = this.market().code;
    const instruction = prompt.value.trim();
    const requestedLimit = amount.value ? amount.valueAsNumber : null;
    this.limit.set(requestedLimit);
    // Keep recent requests with the current 3D proposal, without storing the conversation.
    const conversation = [...this.instructions, instruction];
    while (conversation.join('\n').length > 1500) conversation.shift();
    const body = {
      marketCode, instruction: conversation.join('\n'), budget: requestedLimit,
      room: { width, height, depth, openings: room.outline || room.measuredWalls ? [] : openings },
      existing: existing.map(describePiece),
    };
    this.busy.set(true);
    this.error.set(null);
    try {
      const plan = await firstValueFrom(this.http.post<Design>(API_ENDPOINTS.AI.ROOM_DESIGN, body,
        { context: createHttpErrorFeedbackContext('local') }));
      if (this.destroyRef.destroyed) return;
      const pieces: PlacedFurniture[] = [];
      for (const placement of plan.placements) {
        pieces.push(await this.loadPiece(placement, existing));
        if (this.destroyRef.destroyed) return;
      }
      if (original !== this.editor.items() || room !== this.room() || marketCode !== this.market().code) {
        this.error.set('virtualRoom.changed');
        return;
      }
      const adjusted = fitDesign(room, pieces);
      if (!adjusted) {
        this.error.set('virtualRoom.modelSpace');
        return;
      }
      this.editor.select(null);
      this.preview.set(adjusted);
      this.instructions = conversation;
      this.result.set({...plan, adjusted: plan.adjusted || adjusted.some((p,i) => p !== pieces[i])});
      if (this.limit() === requestedLimit) this.limit.set(plan.budget);
      prompt.value = '';
    } catch (error) {
      if (!(error instanceof HttpErrorResponse)) {
        this.error.set('virtualRoom.modelLoadError');
        return;
      }
      const status = error.status;
      this.error.set(status === 429 ? 'virtualRoom.limit' :
        status === 422 ? reasons[error.error?.message] ?? 'virtualRoom.invalidDesign' :
        'virtualRoom.designError');
    } finally {
      this.busy.set(false);
    }
  }

  protected finish(apply: boolean): void {
    const pieces = this.preview();
    const limit = this.limit();
    if (apply && limit !== null && (this.result()?.total ?? 0) > limit) return;
    if (apply && pieces) this.editor.applyDesign(pieces);
    this.preview.set(null);
    this.instructions = [];
    this.result.set(null);
    this.error.set(null);
  }

  private async loadPiece(p: Design['placements'][number], existing: readonly PlacedFurniture[]): Promise<PlacedFurniture> {
    const old = existing.find(item => item.instanceId === p.instanceId);
    const position = [p.x, old?.position[1] ?? 0, p.z] as const;
    if (old) return { ...old, position, rotation: p.rotation, product: { ...old.product, ...p.product } };
    const modelUrl = await this.catalog.resolve(p.product.id);
    if (!modelUrl) throw new Error('Missing GLB');
    const { footprint } = await this.models().load(modelUrl);
    return { instanceId: crypto.randomUUID(), position, footprint, rotation: p.rotation, scale: 1,
      locked: false, product: { ...p.product, modelUrl, primaryImage: null } };
  }
}
