import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { computed, DestroyRef, inject, Injectable, Injector, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { AuthStateService } from '@core/auth/services/auth-state';
import { AuthService } from '@core/auth/services/auth';
import { API_ENDPOINTS } from '@core/constants/api-endpoints';
import { createHttpErrorFeedbackContext } from '@core/models/errors/http-error-feedback';
import { I18nService } from '@core/services/i18n/i18n';
import { MarketService } from '@core/services/market/market';
import { parseProject, type RoomProject } from '../models/room-project';

interface Entry { name: string; revision: string }
interface Pending { project: RoomProject; revision: string; base: string | null }

function newRevision(): string {
  // getRandomValues also works on an HTTP development LAN.
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), byte =>
    byte.toString(16).padStart(2, '0')).join('');
}

@Injectable()
export class RoomCloud {
  private readonly auth = inject(AuthStateService);
  private readonly injector = inject(Injector);
  private readonly market = inject(MarketService);
  private readonly i18n = inject(I18nService);
  private readonly destroy = inject(DestroyRef);
  readonly owner = computed(() => this.auth.currentUser()?.id);
  readonly verified = computed(() => !!this.owner() && this.auth.isSessionVerified());
  readonly scope = computed(() => this.market.selectedMarket().code + '.' + (this.owner() ?? 'guest'));
  private readonly prefix = computed(() => 'muvia.room.cloud.v1.' + this.scope() + '.');
  private readonly entries = signal<Entry[]>([]);
  readonly names = computed(() => this.entries().map(entry => entry.name).filter(Boolean));
  readonly latest = computed(() => this.entries()[0]?.name);
  readonly status = signal<'idle' | 'saving' | 'saved' | 'pending' | 'error'>('idle');
  readonly conflict = signal<{ name: string; copy: string } | null>(null);
  readonly storageError = signal(false);
  private readonly queue = new Map<string, Pending>();
  private readonly bases = new Map<string, string | null>();
  private timer?: ReturnType<typeof setTimeout>;
  private generation = 0;
  private running = false;
  private rerun = false;
  private refreshId = 0;
  private loading = false;

  constructor() {
    this.destroy.onDestroy(() => clearTimeout(this.timer));
  }

  private get http() { return this.injector.get(HttpClient); }
  private options() {
    return {
      params: { market: this.market.selectedMarket().code },
      context: createHttpErrorFeedbackContext('local'),
      timeout: 15000,
    };
  }

  private current(scope: string, generation: number): boolean {
    return !this.destroy.destroyed && scope === this.scope() && generation === this.generation;
  }

  private canSend(): boolean {
    return this.verified() && this.auth.hasVerifiedSession();
  }

  reset(): void {
    this.generation++;
    this.refreshId++;
    clearTimeout(this.timer);
    this.running = false;
    this.rerun = false;
    this.loading = false;
    this.entries.set([]);
    this.status.set('idle');
    this.conflict.set(null);
    this.storageError.set(false);
    this.queue.clear();
    this.bases.clear();
    if (!this.owner()) return;
    const prefix = this.prefix();
    try {
      const cached: Entry[] = [];
      for (const key of Object.keys(localStorage).filter(k => k.startsWith(prefix))) {
        const name = key.slice(prefix.length);
        const value = this.cached(name);
        if (!value) continue;
        cached.push({ name, revision: value.revision });
        if ('base' in value) this.queue.set(name, value);
      }
      this.entries.set(cached);
      if (this.queue.size) this.status.set('pending');
    } catch {
      this.storageError.set(true);
    }
  }

  private cached(name: string): Pending | { revision: string; project: RoomProject } | null {
    const json = localStorage.getItem(this.prefix() + name);
    if (!json) return null;
    const raw: unknown = JSON.parse(json);
    if (!raw || typeof raw !== 'object' || !('revision' in raw) || !('project' in raw) ||
        typeof raw.revision !== 'string' || !/^[0-9a-f]{32}$/.test(raw.revision)) return null;
    const project = parseProject(JSON.stringify(raw.project));
    if (project.name !== name) return null;
    const revision = raw.revision;
    if ('base' in raw && (raw.base === null || typeof raw.base === 'string')) {
      return { project, revision, base: raw.base };
    }
    return { project, revision };
  }

  private cache(name: string, value: { project: RoomProject; revision: string } | null): void {
    try {
      if (value) localStorage.setItem(this.prefix() + name, JSON.stringify(value));
      else localStorage.removeItem(this.prefix() + name);
    } catch {
      this.storageError.set(true);
    }
  }

  async refresh(): Promise<void> {
    const scope = this.scope();
    const generation = this.generation;
    if (!this.owner()) return;
    if (this.auth.sessionStatus() === 'unavailable') {
      await this.injector.get(AuthService).verifySession();
    }
    if (!this.current(scope, generation) || !this.canSend()) return;
    const request = ++this.refreshId;
    this.loading = true;
    try {
      const entries = await firstValueFrom(this.http.get<Entry[]>(API_ENDPOINTS.ROOM_PROJECTS, this.options()));
      if (!this.current(scope, generation) || request !== this.refreshId) return;
      for (const entry of this.entries()) {
        if (!this.queue.has(entry.name) && !entries.some(item => item.name === entry.name)) {
          this.cache(entry.name, null);
        }
      }
      const pending = Array.from(this.queue.values(), ({ project, revision }) => ({ name: project.name, revision }));
      this.entries.set([...pending, ...entries.filter(entry => !this.queue.has(entry.name))]);
      if (!this.queue.size && this.status() !== 'saved') this.status.set('idle');
    } catch {
      if (this.current(scope, generation) && request === this.refreshId) this.status.set('error');
    } finally {
      if (this.current(scope, generation) && request === this.refreshId) {
        this.loading = false;
        void this.flush();
      }
    }
  }

  async read(name: string): Promise<{ project: RoomProject; revision: string }> {
    const pending = this.queue.get(name);
    if (pending) return pending;
    const scope = this.scope();
    const generation = this.generation;
    const revision = this.entries().find(entry => entry.name === name)?.revision;
    if (!revision) throw new Error('Missing project');
    try {
      if (!this.canSend()) throw new Error('Disconnected');
      const result = await firstValueFrom(this.http.get<unknown>(
        API_ENDPOINTS.ROOM_PROJECTS + '/' + revision, this.options()));
      const project = parseProject(JSON.stringify(result));
      if (!this.current(scope, generation) || project.name !== name) throw new Error('Changed project');
      return { project, revision };
    } catch (error) {
      if (!this.current(scope, generation)) throw error;
      if (error instanceof HttpErrorResponse && error.status >= 400 && error.status < 500) {
        void this.refresh();
        throw error;
      }
      const cached = this.cached(name);
      if (!cached || cached.revision !== revision) throw error;
      this.status.set('error');
      return cached;
    }
  }

  // Merely previewing a load or cancelling it must not advance the editor's base revision.
  activate({ project, revision }: { project: RoomProject; revision: string }): void {
    const name = project.name;
    if (this.queue.has(name)) return;
    this.cache(name, { project, revision });
    this.bases.set(name, revision);
  }

  save(project: RoomProject, immediate = false, createOnly = false): void {
    if (!this.owner()) return;
    const name = project.name;
    const previous = this.queue.get(name);
    const base = previous ? previous.base : createOnly ? null :
      this.bases.get(name) ?? this.entries().find(entry => entry.name === name)?.revision ?? null;
    const change = { project, base, revision: newRevision() };
    this.queue.set(name, change);
    this.cache(name, change);
    this.promote(name, change.revision);
    this.status.set(this.canSend() ? 'saving' : 'pending');
    clearTimeout(this.timer);
    if (immediate) void this.flush();
    else this.timer = setTimeout(() => void this.flush(), 900);
  }

  private promote(name: string, revision: string): void {
    this.entries.update(entries => [{ name, revision }, ...entries.filter(entry => entry.name !== name)]);
  }

  private async flush(): Promise<void> {
    if (!this.queue.size || !this.canSend()) return;
    if (this.running) {
      this.rerun = true;
      return;
    }
    const scope = this.scope();
    const generation = this.generation;
    this.running = true;
    this.status.set('saving');
    try {
      for (const [name, change] of Array.from(this.queue)) {
        if (this.queue.get(name) !== change) continue;
        if (!this.canSend()) break;
        try {
          await firstValueFrom(this.http.put<void>(API_ENDPOINTS.ROOM_PROJECTS, change, this.options()));
        } catch (error) {
          if (!this.current(scope, generation)) return;
          if (error instanceof HttpErrorResponse && error.status === 409 && this.conflict()?.copy !== name) {
            this.keepCopy(name);
          }
          continue;
        }
        if (!this.current(scope, generation)) return;
        this.bases.set(name, change.revision);
        const latest = this.queue.get(name);
        if (latest && latest !== change) {
          latest.base = change.revision;
          this.cache(name, latest);
        } else {
          this.queue.delete(name);
          this.cache(name, { project: change.project, revision: change.revision });
          this.promote(name, change.revision);
        }
        if (this.loading) void this.refresh();
      }
    } finally {
      if (this.current(scope, generation)) {
        this.running = false;
        this.status.set(this.queue.size ? 'pending' : 'saved');
        if (this.rerun) {
          this.rerun = false;
          void this.flush();
        }
      }
    }
  }

  private keepCopy(name: string): void {
    const change = this.queue.get(name)!;
    const label = name || this.i18n.t('virtualRoom.projectDefault');
    const copy = label.slice(0, 64) + ' · ' + newRevision().slice(0, 8);
    this.queue.delete(name);
    this.cache(name, null);
    this.bases.delete(name);
    this.conflict.set({ name, copy });
    this.save({ ...change.project, name: copy }, true, true);
    void this.refresh();
  }

  async remove(name: string): Promise<void> {
    const scope = this.scope();
    const generation = this.generation;
    const revision = this.entries().find(entry => entry.name === name)?.revision;
    if (!this.canSend() || !revision || this.queue.has(name)) throw new Error('Not synchronized');
    await firstValueFrom(this.http.delete<void>(API_ENDPOINTS.ROOM_PROJECTS + '/' + revision, this.options()));
    if (!this.current(scope, generation)) return;
    if (this.loading) void this.refresh();
    this.entries.update(entries => entries.filter(entry => entry.name !== name));
    this.cache(name, null);
    this.bases.delete(name);
  }
}
