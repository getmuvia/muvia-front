import {
  afterRenderEffect, ChangeDetectionStrategy, Component, computed,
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
import { RoomCloud } from '../services/room-cloud';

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
  providers: [RoomCloud],
  host: {
    '(window:online)': 'sync()',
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
  protected readonly cloud = inject(RoomCloud);
  protected readonly cloudLabel = computed(() => ({
    idle: 'virtualRoom.accountProjects',
    saving: 'virtualRoom.syncSaving',
    saved: 'virtualRoom.syncSaved',
    pending: 'virtualRoom.syncPending',
    error: 'virtualRoom.syncError',
  } as const)[this.cloud.status()]);
  private readonly localNames = signal<string[]>([]);
  protected readonly names = computed(() => this.cloud.owner() ? this.cloud.names() : this.localNames());
  private activeName: string | null = null;
  private edited = false;
  private applying: Room | null = null;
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
    let scope: string | undefined;
    afterRenderEffect(() => {
      const next = this.cloud.scope();
      const verified = this.cloud.verified();
      untracked(() => {
        if (scope !== next) {
          this.cloud.reset();
          if (scope !== undefined) {
            this.startRoom(EMPTY_ROOM);
            this.loaded.emit({ room: EMPTY_ROOM, items: [], budget: null });
            this.showProjects.set(false);
            this.pendingScan.set(null);
            this.applying = EMPTY_ROOM;
          }
          this.edited = false;
          this.resume.set(false);
          this.localNames.set([]);
          scope = next;
          if (!this.cloud.owner()) this.refreshProjects();
          else this.resume.set(this.cloud.latest() !== undefined);
          this.receiveScan();
        }
        if (verified) void this.sync();
      });
    });
    afterRenderEffect(() => {
      const conflict = this.cloud.conflict();
      if (conflict && this.activeName === conflict.name) {
        this.activeName = conflict.copy;
        this.name.set(conflict.copy);
      }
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
      // A load updates furniture immediately, then the parent binds the new room.
      // Neither intermediate state is a user edit.
      if (this.applying) {
        if (this.applying === snapshot.room) this.applying = null;
        return;
      }
      if (!before || (before.room === snapshot.room && before.original === snapshot.original &&
        before.budget === snapshot.budget && before.name === snapshot.name && sameItems)) return;
      untracked(() => {
        if (this.cloud.owner()) {
          if (before.room === snapshot.room &&
            before.budget === snapshot.budget && sameItems) return;
          this.edited = true;
          this.resume.set(false);
          const newDraft = this.activeName === null;
          this.activeName ??= '';
          this.cloud.save({ ...snapshot, name: this.activeName }, false, newDraft);
          return;
        }
        if (this.resume() && before.room === snapshot.room && !snapshot.items.length &&
            snapshot.budget === before.budget) return;
        this.saveDraft(snapshot);
      });
    });
  }

  protected async sync(): Promise<void> {
    if (!this.cloud.owner()) return;
    const scope = this.cloud.scope();
    await this.cloud.refresh();
    if (scope === this.cloud.scope() && !this.edited && !this.destroyRef.destroyed) {
      this.resume.set(this.cloud.latest() !== undefined);
    }
  }

  protected refreshProjects(event?: StorageEvent): void {
    if (this.cloud.owner()) return;
    const key = this.prefix() + 'saved.';
    if (event?.key && !event.key.startsWith(key)) return;
    try {
      this.localNames.set(Object.keys(localStorage).filter(k => k.startsWith(key)).map(k => k.slice(key.length)));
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
    if (this.cloud.owner()) {
      let suffix = 2;
      while (this.names().includes(name)) name = base + ' (' + suffix++ + ')';
      this.activeName = name;
      this.applying = room;
      this.edited = true;
      this.name.set(name);
      this.original.set(room);
      this.loaded.emit({ room, items: [], budget: null });
      this.pendingScan.set(null);
      this.showProjects.set(true);
      this.resume.set(false);
      this.cloud.save(projectSnapshot(name, room, room, [], null), true, true);
      return;
    }
    try {
      let suffix = 2;
      while (localStorage.getItem(key + name) !== null) name = base + ' (' + suffix++ + ')';
      const draft = localStorage.getItem(this.prefix() + 'draft');
      if (draft) {
        const previous = parseProject(draft);
        if (!previous.name || localStorage.getItem(key + previous.name) !== draft) {
          const backup = this.i18n.t('virtualRoom.scanBackup') + ' · ' + Date.now();
          localStorage.setItem(key + backup, JSON.stringify({ ...previous, name: backup }));
          this.localNames.update(names => [backup, ...names]);
        }
      }
      const project = projectSnapshot(name, room, room, [], null);
      localStorage.setItem(key + name, JSON.stringify(project));
      this.localNames.update(names => [name, ...names]);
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
    this.activeName = null;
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
    if (this.cloud.owner()) {
      if (copy) {
        let suffix = 2;
        do {
          name = base.slice(0, 68) + ' (' + suffix++ + ')';
        } while (this.names().includes(name));
      } else if (this.names().includes(name) && this.activeName !== name &&
          !confirm(this.i18n.t('virtualRoom.projectOverwrite'))) return;
      this.activeName = name;
      this.edited = true;
      this.name.set(name);
      this.message.set(null);
      this.resume.set(false);
      this.cloud.save({ ...this.snapshot(), name }, true, copy);
      return;
    }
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
      this.localNames.update(names => [...new Set([name, ...names])]);
      this.saveDraft(project);
      this.message.set('virtualRoom.projectSaved');
    } catch {
      this.storageError.set(true);
      this.message.set(null);
    }
  }

  protected async remove(name: string): Promise<void> {
    if (!confirm(this.i18n.t('virtualRoom.projectDeleteConfirm'))) return;
    if (this.cloud.owner()) {
      this.busy.set(true);
      const scope = this.cloud.scope();
      try {
        await this.cloud.remove(name);
        if (scope !== this.cloud.scope()) return;
        if (this.activeName === name) this.activeName = null;
        this.message.set(null);
        if (this.cloud.latest() === undefined) this.resume.set(false);
      } catch {
        this.message.set('virtualRoom.deleteFailed');
        void this.sync();
      } finally {
        this.busy.set(false);
      }
      return;
    }
    try {
      localStorage.removeItem(this.prefix() + 'saved.' + name);
      this.localNames.update(names => names.filter(entry => entry !== name));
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
    const scope = this.cloud.scope();
    this.busy.set(true);
    this.message.set(null);
    try {
      if (file && file.size > 1_000_000) throw new Error('File too large');
      const remote = !file && this.cloud.owner()
        ? await this.cloud.read(name ?? this.cloud.latest() ?? '') : null;
      const project = remote?.project ?? parseProject(file ? await file.text() :
        localStorage.getItem(this.prefix() + (name ? 'saved.' + name : 'draft')) ?? '');
      if (this.destroyRef.destroyed || scope !== this.cloud.scope() ||
          !confirm(this.i18n.t('virtualRoom.projectReplace'))) return;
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
      if (before !== this.snapshot() || scope !== this.cloud.scope()) {
        this.message.set('virtualRoom.projectChanged');
        return;
      }
      if (remote) this.cloud.activate(remote);
      this.activeName = file ? null : project.name;
      this.applying = remote ? project.room : null;
      this.edited = true;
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
