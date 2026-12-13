import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';

import type { User } from '@core/auth/models/auth.models';
import { AuthService } from '@core/auth/services/auth';
import { AuthStorageService } from '@core/auth/services/storage';
import { API_ENDPOINTS } from '@core/constants/api-endpoints';
import { HTTP_ERROR_FEEDBACK } from '@core/models/errors/http-error-feedback';
import { USER_ROLES } from '@core/models/user/user-role';
import type { VendorProfile } from '@core/models/user/vendor-profile';
import { LoggerService } from '@core/services/logger/logger';
import { UserService } from './user';

describe('UserService vendor profile state', () => {
  const originalProfile: VendorProfile = {
    businessName: 'Roble',
    description: null,
    logoUrl: 'https://example.com/roble.png',
    coverImage: null,
    aboutMe: null,
    socialLinks: null,
    businessHours: null,
  };
  const otherId = 'b694d2b1-e7a5-4be9-8897-d5d16078c280';
  const owner: User = {
    id: '4b6ac6af-9ba0-4a86-8fab-1543160c6e1d',
    email: 'seller@example.com',
    role: USER_ROLES.VENDOR,
    vendorProfile: originalProfile,
  };
  const ownerUrl = `${API_ENDPOINTS.USERS.VENDOR}/${owner.id}`;

  let service: UserService;
  let auth: AuthService;
  let storage: AuthStorageService;
  let httpTesting: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: LoggerService, useValue: { error: vi.fn() } },
      ],
    });

    storage = TestBed.inject(AuthStorageService);
    storage.store('active-token', owner);
    auth = TestBed.inject(AuthService);
    service = TestBed.inject(UserService);
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    storage.clear();
    httpTesting.verify();
  });

  it('delegates update failure feedback to the profile screen', () => {
    service
      .updateProfile({
        vendorProfile: { businessName: 'Muvia Decor' },
      })
      .subscribe();

    const request = httpTesting.expectOne(API_ENDPOINTS.USERS.ME);
    expect(request.request.context.get(HTTP_ERROR_FEEDBACK)).toBe('local');
    request.flush({ ...owner, vendorProfile: { ...originalProfile, businessName: 'Muvia Decor' } });
  });

  it('leaves the loading state and exposes a retryable message after failure', () => {
    service.loadVendorProfile(owner.id);
    expect(service.isVendorProfileLoading()).toBe(true);

    httpTesting
      .expectOne(ownerUrl)
      .flush(
        { message: 'Internal profile repository error' },
        { status: 503, statusText: 'Service Unavailable' },
      );

    expect(service.isVendorProfileLoading()).toBe(false);
    expect(service.vendorProfileError()).toBe('errors.weCouldNotLoadYourBusinessInformation');
  });

  it('does not replace the owner profile when reading a public store', () => {
    service.loadVendorProfile(owner.id);
    httpTesting.expectOne(ownerUrl).flush({
      id: owner.id,
      vendorProfile: { ...originalProfile, businessName: 'My store' },
    });
    service.getPublicVendorProfile(otherId).subscribe();
    httpTesting.expectOne(`${API_ENDPOINTS.USERS.VENDOR}/${otherId}`).flush({
      vendorProfile: { businessName: 'Other store', offersRepairs: true },
    });
    expect(service.vendorProfile()?.businessName).toBe('My store');
  });

  it('keeps a saved profile when older profile and session reads are in flight', async () => {
    const verification = auth.verifySession();
    const sessionRequest = httpTesting.expectOne({ url: API_ENDPOINTS.USERS.ME, method: 'GET' });
    service.loadVendorProfile(owner.id);
    const profileRequest = httpTesting.expectOne(ownerUrl);
    const saved = firstValueFrom(service.updateProfile({ vendorProfile: { businessName: 'Roble Casa' } }));
    const updatedProfile = { ...originalProfile, businessName: 'Roble Casa', logoUrl: null };
    httpTesting
      .expectOne({ url: API_ENDPOINTS.USERS.ME, method: 'PATCH' })
      .flush({ ...owner, vendorProfile: updatedProfile });
    await saved;

    expect(profileRequest.cancelled).toBe(true);
    expect(service.isVendorProfileLoading()).toBe(false);
    expect(service.vendorProfile()).toEqual(updatedProfile);
    expect(auth.currentUser()?.vendorProfile).toEqual(updatedProfile);
    expect(storage.getUser()?.vendorProfile).toEqual(updatedProfile);

    sessionRequest.flush(owner);
    await expect(verification).resolves.toBe(true);
    expect(auth.currentUser()?.vendorProfile).toEqual(updatedProfile);
    expect(storage.getUser()?.vendorProfile).toEqual(updatedProfile);
  });

  it('clears the profile on logout and ignores a pending save from a previous account', async () => {
    service.loadVendorProfile(owner.id);
    const profileRequest = httpTesting.expectOne(ownerUrl);
    const saved = firstValueFrom(service.updateProfile({ vendorProfile: { businessName: 'Old edit' } }));
    const saveRequest = httpTesting.expectOne({ url: API_ENDPOINTS.USERS.ME, method: 'PATCH' });

    auth.logout();
    expect(profileRequest.cancelled).toBe(true);
    expect(service.vendorProfile()).toBeNull();
    expect(service.isVendorProfileLoading()).toBe(false);
    expect(storage.getUser()).toBeNull();

    const otherUser: User = { id: 'next-id', email: 'next@example.com', role: USER_ROLES.VENDOR };
    const login = auth.login({ email: otherUser.email, password: 'password' });
    httpTesting.expectOne(API_ENDPOINTS.AUTH.LOGIN).flush({ accessToken: 'next-token', user: otherUser });
    await expect(login).resolves.toEqual({ success: true });
    saveRequest.flush({ ...owner, vendorProfile: { ...originalProfile, businessName: 'Old edit' } });
    await saved;

    expect(service.vendorProfile()).toBeNull();
    expect(auth.currentUser()).toEqual(otherUser);
    expect(storage.getUser()).toEqual(otherUser);
  });
});
