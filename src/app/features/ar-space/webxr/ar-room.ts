import { DestroyRef, Injectable, inject, signal } from '@angular/core';
import type { ArItem } from '../ar-item';
import type { RoomScene } from './room-scene';

type RoomState = 'idle' | 'starting' | 'loading' | 'moving' | 'placed' | 'failed';

@Injectable()
export class ArRoom {
  private readonly destroyRef = inject(DestroyRef);
  private scene?: RoomScene;
  private session?: XRSession;

  readonly state = signal<RoomState>('idle');
  readonly active = signal(false);
  readonly current = signal<ArItem | null>(null);
  readonly onSurface = signal(false);
  readonly startFailed = signal(false);

  constructor() {
    this.destroyRef.onDestroy(() => this.end());
  }

  async start(overlay: HTMLElement, first: ArItem): Promise<void> {
    if (this.state() !== 'idle' || !navigator.xr) return;
    this.startFailed.set(false);
    this.state.set('starting');
    try {
      // Request camera access directly from the user gesture, before loading Three.js.
      const session = await navigator.xr.requestSession('immersive-ar', {
        requiredFeatures: ['hit-test', 'dom-overlay'],
        domOverlay: { root: overlay },
      });
      if (this.destroyRef.destroyed) {
        await session.end();
        return;
      }
      this.session = session;
      this.active.set(true);
      session.addEventListener('end', () => {
        if (this.session === session) this.reset();
      }, { once: true });

      const { RoomScene } = await import('./room-scene');
      if (this.session !== session) return;
      this.scene = new RoomScene((found) => this.onSurface.set(found));
      await this.scene.start(session);
      if (this.session === session) await this.select(first);
    } catch {
      if (this.state() === 'idle') return;
      this.startFailed.set(true);
      this.end();
    }
  }

  async select(item: ArItem): Promise<void> {
    const scene = this.scene;
    if (!scene || this.state() === 'loading' || this.state() === 'moving') return;
    this.current.set(item);
    if (scene.has(item.id)) {
      this.state.set('placed');
      return;
    }

    this.state.set('loading');
    try {
      await scene.preview(item);
      if (this.scene === scene) this.state.set('moving');
    } catch {
      if (this.scene === scene) this.state.set('failed');
    }
  }

  place(items: readonly ArItem[]): void {
    if (!this.onSurface() || this.state() !== 'moving') return;
    this.scene?.place();
    this.state.set('placed');
    const next = items.find((item) => !this.scene?.has(item.id));
    if (next) void this.select(next);
  }

  move(): void {
    const item = this.current();
    if (!item || this.state() !== 'placed') return;
    this.scene?.move(item.id);
    this.state.set('moving');
  }

  rotate(): void {
    const item = this.current();
    if (item) this.scene?.rotate(item.id);
  }

  remove(id: string, remaining: readonly ArItem[]): void {
    this.scene?.remove(id);
    if (this.current()?.id !== id) return;
    this.current.set(null);
    this.state.set('placed');
    const next = remaining.find((other) => !this.scene?.has(other.id)) ?? remaining[0];
    if (next) void this.select(next);
  }

  end(): void {
    const session = this.session;
    this.reset();
    void session?.end().catch(() => {
      // The device may already have ended the session.
    });
  }

  private reset(): void {
    this.session = undefined;
    this.scene?.dispose();
    this.scene = undefined;
    this.active.set(false);
    this.state.set('idle');
    this.current.set(null);
    this.onSurface.set(false);
  }
}
