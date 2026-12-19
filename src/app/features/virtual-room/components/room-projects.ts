import {
  afterNextRender, afterRenderEffect, ChangeDetectionStrategy, Component, computed,
  DestroyRef, ElementRef, inject, input, output, signal, untracked, viewChild,
} from '@angular/core';
import { MarketService } from '@core/services/market/market';
import { I18nService, type TranslationKey } from '@core/services/i18n/i18n';
import { TranslatePipe } from '@core/services/i18n/translation-pipes';
import type { FurnitureModels } from '../engine/furniture-models';
import { EMPTY_ROOM, type Room } from '../models/room';
import { fitFurniture, type PlacedFurniture } from '../models/room-furniture';
import { parseProject, projectSnapshot, type RoomProject } from '../models/room-project';
import { fitsOutline, fitsRoom } from '../models/spatial-layout';
import { consumeScanSession, scannerLink } from '../models/scan-session';
import { parseScan } from '../models/room-scan';
import { FurnitureEditor } from '../services/furniture-editor';
import { RoomCatalogModels } from '../services/room-catalog-models';

export interface LoadedProject {
  room: Room;
  items: PlacedFurniture[];
  budget: number | null;
}

function download(source: Blob | string, name: string): void {
  const link = document.createElement('a');
  link.href = typeof source === 'string' ? source : URL.createObjectURL(source);
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  if (typeof source !== 'string') setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}

@Component({
  selector: 'app-room-projects',
  host: {
    '(window:hashchange)': 'receiveScan()',
    '(window:pageshow)': 'receiveScan()',
    '(window:storage)': 'refreshProjects($event)',
  },
  imports: [TranslatePipe],
  templateUrl: './room-projects.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RoomProjects {
  readonly room = input.required<Room>();
  readonly models = input.required<FurnitureModels>();
  readonly capture = input.required<() => string>();
  readonly loaded = output<LoadedProject>();
  private readonly editor = inject(FurnitureEditor);
  private readonly catalog = inject(RoomCatalogModels);
  private readonly destroyRef = inject(DestroyRef);
  private readonly i18n = inject(I18nService);
  private readonly market = inject(MarketService);
  private readonly prefix = computed(() => 'muvia.room.v1.' + this.market.selectedMarket().code + '.');
  private readonly original = signal(EMPTY_ROOM);
  protected readonly name = signal('');
  protected readonly names = signal<string[]>([]);
  protected readonly resume = signal(false);
  protected readonly busy = signal(false);
  protected readonly message = signal<TranslationKey | null>(null);
  protected readonly storageError = signal(false);
  protected readonly pendingScan = signal<Room | null>(null);
  protected readonly scanError = signal(false);
  protected readonly showProjects = signal(false);
  private readonly file = viewChild.required<ElementRef<HTMLInputElement>>('file');

  importProject(): void {
    if (this.busy()) return;
    this.showProjects.set(true);
    this.file().nativeElement.click();
  }
  private readonly snapshot = computed(() => projectSnapshot(
    this.name().trim(), this.room(), this.original(), this.editor.items(), this.editor.budget(),
  ));

  constructor() {
    afterNextRender(() => {
      this.refreshProjects();
      this.receiveScan();
    });
    let previous: RoomProject | undefined;
    let previousItems: readonly PlacedFurniture[] | undefined;
    afterRenderEffect(() => {
      const snapshot = this.snapshot();
      const before = previous;
      const items = this.editor.items();
      const sameItems = previousItems === items;
      previousItems = items;
      previous = snapshot;
      if (!before || (before.room === snapshot.room && before.original === snapshot.original &&
        before.budget === snapshot.budget && before.name === snapshot.name && sameItems)) return;
      untracked(() => {
        if (this.resume() && before.room === snapshot.room && !snapshot.items.length &&
            snapshot.budget === before.budget) return;
        this.saveDraft(snapshot);
      });
    });
  }

  protected refreshProjects(event?: StorageEvent): void {
    const key = this.prefix() + 'saved.';
    if (event?.key && !event.key.startsWith(key)) return;
    try {
      this.names.set(Object.keys(localStorage).filter(k => k.startsWith(key)).map(k => k.slice(key.length)));
      if (!event) this.resume.set(!!localStorage.getItem(this.prefix() + 'draft'));
      if (event?.newValue) this.showProjects.set(true);
    } catch {
      this.storageError.set(true);
    }
  }

  protected receiveScan(): void {
    if (!location.hash.startsWith('#muvia-scan=')) return;
    const fragment = location.hash.slice(1);
    this.pendingScan.set(null);
    this.scanError.set(false);
    this.message.set(null);
    try {
      history.replaceState(history.state, '', location.pathname + location.search);
      if (fragment.length > 64100) throw new Error('Invalid scan length');
      const params = new URLSearchParams(fragment);
      const payload = params.get('muvia-scan');
      if (!payload || payload.length > 64000) throw new Error('Invalid scan length');
      const bytes = Uint8Array.from(atob(payload.replaceAll('-', '+').replaceAll('_', '/')),
        char => char.charCodeAt(0));
      const room = parseScan(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
      this.pendingScan.set(room);
      if (!this.busy() && consumeScanSession(params.get('session'))) this.saveScan(room);
    } catch {
      this.scanError.set(true);
    }
  }

  protected launchScanner(): void {
    if (!/iPhone/.test(navigator.userAgent)) {
      this.message.set('virtualRoom.scanLaunchHelp');
      return;
    }
    this.message.set(null);
    try {
      location.assign(scannerLink(location.origin));
    } catch {
      this.storageError.set(true);
    }
  }

  protected saveScan(room: Room): void {
    const base = this.i18n.t('virtualRoom.scanTitle') + ' · ' + new Date().toLocaleString();
    const key = this.prefix() + 'saved.';
    let name = base;
    try {
      let suffix = 2;
      while (localStorage.getItem(key + name) !== null) name = base + ' (' + suffix++ + ')';
      const draft = localStorage.getItem(this.prefix() + 'draft');
      if (draft) {
        const previous = parseProject(draft);
        if (!previous.name || localStorage.getItem(key + previous.name) !== draft) {
          const backup = this.i18n.t('virtualRoom.scanBackup') + ' · ' + Date.now();
          localStorage.setItem(key + backup, JSON.stringify({ ...previous, name: backup }));
          this.names.update(names => [backup, ...names]);
        }
      }
      const project = projectSnapshot(name, room, room, [], null);
      localStorage.setItem(key + name, JSON.stringify(project));
      this.names.update(names => [name, ...names]);
      this.name.set(name);
      this.original.set(room);
      this.loaded.emit({ room, items: [], budget: null });
      this.saveDraft(project);
      this.pendingScan.set(null);
      this.showProjects.set(true);
      this.message.set('virtualRoom.scanSaved');
    } catch {
      this.storageError.set(true);
      this.message.set('virtualRoom.scanSaveFailed');
    }
  }

  startRoom(room: Room): void {
    this.original.set(room);
    this.name.set('');
    this.message.set(null);
  }

  private saveDraft(project: RoomProject): void {
    try {
      localStorage.setItem(this.prefix() + 'draft', JSON.stringify(project));
      this.resume.set(false);
      this.storageError.set(false);
    } catch {
      this.storageError.set(true);
    }
  }

  protected save(copy = false): void {
    const base = this.name().trim() || this.i18n.t('virtualRoom.projectDefault');
    let name = base;
    try {
      const key = this.prefix() + 'saved.';
      if (copy) {
        let suffix = 2;
        do {
          name = base.slice(0, 68) + ' (' + suffix++ + ')';
        } while (localStorage.getItem(key + name) !== null);
      } else if (localStorage.getItem(key + name) !== null &&
          !confirm(this.i18n.t('virtualRoom.projectOverwrite'))) return;
      const project = { ...this.snapshot(), name };
      localStorage.setItem(key + name, JSON.stringify(project));
      this.name.set(name);
      this.names.update(names => [...new Set([name, ...names])]);
      this.saveDraft(project);
      this.message.set('virtualRoom.projectSaved');
    } catch {
      this.storageError.set(true);
      this.message.set(null);
    }
  }

  protected remove(name: string): void {
    if (!confirm(this.i18n.t('virtualRoom.projectDeleteConfirm'))) return;
    try {
      localStorage.removeItem(this.prefix() + 'saved.' + name);
      this.names.update(names => names.filter(entry => entry !== name));
      this.message.set(null);
    } catch {
      this.storageError.set(true);
    }
  }

  protected async open(name?: string, input?: HTMLInputElement): Promise<void> {
    const file = input?.files?.[0];
    if (input && !file) return;
    if (input) input.value = '';
    if (this.busy()) return;
    const before = this.snapshot();
    this.busy.set(true);
    this.message.set(null);
    try {
      if (file && file.size > 1_000_000) throw new Error('File too large');
      const json = file ? await file.text() :
        localStorage.getItem(this.prefix() + (name ? 'saved.' + name : 'draft'));
      const project = parseProject(json ?? '');
      if (this.destroyRef.destroyed || !confirm(this.i18n.t('virtualRoom.projectReplace'))) return;
      const items: PlacedFurniture[] = [];
      for (const piece of project.items) {
        const product = await this.catalog.projectProduct(piece.product.id);
        if (this.destroyRef.destroyed) return;
        const { footprint } = await this.models().load(product.modelUrl);
        const item = { ...piece, product, footprint, instanceId: String(items.length) };
        if (!fitsRoom(project.room, item)) throw new Error('Model no longer fits');
        const fitted = fitFurniture(project.room, item);
        if (!fitsOutline(project.room, fitted)) throw new Error('Outside floor plan');
        if (item.position.some((value, i) => Math.abs(value - fitted.position[i]) > 0.001)) {
          throw new Error('Invalid furniture position');
        }
        items.push(fitted);
      }
      if (this.destroyRef.destroyed) return;
      if (before !== this.snapshot()) {
        this.message.set('virtualRoom.projectChanged');
        return;
      }
      this.original.set(project.original);
      this.name.set(project.name);
      this.loaded.emit({ room: project.room, items, budget: project.budget });
      this.resume.set(false);
      this.message.set('virtualRoom.projectOpened');
    } catch {
      this.message.set('virtualRoom.projectError');
    } finally {
      this.busy.set(false);
    }
  }

  protected reset(): void {
    if (!confirm(this.i18n.t('virtualRoom.projectResetConfirm'))) return;
    this.loaded.emit({ room: this.original(), items: [], budget: null });
    this.message.set(null);
  }

  protected exportFile(image: boolean): void {
    try {
      const project = this.snapshot();
      const source = image ? this.capture()() :
        new Blob([JSON.stringify(project)], { type: 'application/json' });
      download(source, (project.name || 'Muvia') + (image ? '.png' : '.json'));
      this.message.set(null);
    } catch {
      this.message.set('virtualRoom.projectDownloadError');
    }
  }
}
