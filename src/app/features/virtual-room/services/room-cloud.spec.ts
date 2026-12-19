import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { of, Subject, throwError } from 'rxjs';
import { AuthStateService } from '@core/auth/services/auth-state';
import { MarketService } from '@core/services/market/market';
import { API_ENDPOINTS } from '@core/constants/api-endpoints';
import { EMPTY_ROOM } from '../models/room';
import { projectSnapshot } from '../models/room-project';
import { RoomCloud } from './room-cloud';

describe('RoomCloud', () => {
  const project = projectSnapshot('Sala', EMPTY_ROOM, EMPTY_ROOM, [], null);
  const account = signal({ id: 'owner' });
  const market = signal({ code: 'BO' });
  const url = API_ENDPOINTS.ROOM_PROJECTS;
  const revision = '1'.repeat(32);
  const get = vi.fn();
  const put = vi.fn();
  const remove = vi.fn();
  let cloud: RoomCloud;

  beforeEach(() => {
    account.set({ id: 'owner' });
    market.set({ code: 'BO' });
    get.mockReset().mockReturnValue(of([]));
    put.mockReset().mockReturnValue(of(null));
    remove.mockReset().mockReturnValue(of(null));
    TestBed.configureTestingModule({ providers: [
      RoomCloud,
      { provide: MarketService, useValue: { selectedMarket: market } },
      { provide: AuthStateService, useValue: {
        currentUser: account, isSessionVerified: signal(true), sessionStatus: signal('verified'),
        hasVerifiedSession: () => true,
      } },
      { provide: HttpClient, useValue: { get, put, delete: remove } },
    ] });
    cloud = TestBed.inject(RoomCloud);
    cloud.reset();
  });

  afterEach(() => {
    vi.useRealTimers();
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith('muvia.room.cloud.v1.')) localStorage.removeItem(key);
    }
  });

  it('coalesces changes and orders updates made while a request is in flight', async () => {
    vi.useFakeTimers();
    const response = new Subject<void>();
    put.mockReturnValueOnce(response);
    cloud.save(project);
    cloud.save({ ...project, budget: 500 });
    expect(put).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1000);
    expect(put).toHaveBeenCalledOnce();
    const first = put.mock.calls[0][1];
    expect(first.project.budget).toBe(500);
    cloud.save({ ...project, budget: 900 }, true);
    response.next();
    await vi.advanceTimersByTimeAsync(1);
    expect(put.mock.calls[1][1]).toMatchObject({ base: first.revision, project: { budget: 900 } });
    expect(cloud.status()).toBe('saved');
  });

  it('restores pending saves only in the same account and market after a reload', async () => {
    put.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 0 })));
    cloud.save(project, true);
    await Promise.resolve();
    expect(cloud.status()).toBe('pending');
    const change = put.mock.calls[0][1];
    account.set({ id: 'other' });
    cloud.reset();
    await cloud.refresh();
    expect(cloud.names()).toEqual([]);
    account.set({ id: 'owner' });
    market.set({ code: 'PE' });
    cloud.reset();
    expect(cloud.names()).toEqual([]);
    market.set({ code: 'BO' });
    cloud.reset();
    expect((await cloud.read('Sala')).project).toEqual(project);
    await cloud.refresh();
    expect(put.mock.calls[1][1]).toEqual(change);
    expect(cloud.status()).toBe('saved');
    await cloud.remove('Sala');
    expect(remove).toHaveBeenCalledWith(url + '/' + change.revision, expect.anything());
    cloud.reset();
    expect(cloud.names()).toEqual([]);
  });

  it('preserves both projects when another device has edited the original', async () => {
    get.mockReturnValue(of([{ name: project.name, revision }]));
    await cloud.refresh();
    get.mockReturnValueOnce(of(project));
    cloud.activate(await cloud.read('Sala'));
    get.mockReturnValue(of([{ name: project.name, revision: '2'.repeat(32) }]));
    await cloud.refresh();
    put.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 409 })));
    cloud.save({ ...project, budget: 700 }, true);
    await vi.waitFor(() => expect(cloud.status()).toBe('saved'));
    expect(put.mock.calls[0][1].base).toBe(revision);
    expect(put.mock.calls[1][1]).toMatchObject({
      base: null, project: { name: cloud.conflict()?.copy, budget: 700 },
    });
    expect(cloud.names()).toEqual(expect.arrayContaining(['Sala', cloud.conflict()?.copy]));
  });

  it('discards late results when switching accounts', async () => {
    const response = new Subject<unknown>();
    get.mockReturnValueOnce(response);
    const pending = cloud.refresh();
    account.set({ id: 'new' });
    cloud.reset();
    response.next([{ name: 'Sala', revision }]);
    await pending;
    expect(cloud.names()).toEqual([]);
  });
});
