import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { AuthStateService } from '@core/auth/services/auth-state';
import { AuthStorageService } from '@core/auth/services/storage';
import { API_ENDPOINTS } from '@core/constants/api-endpoints';
import { vendorProfileFixture } from '@core/models/user/testing/vendor-profile-fixture';
import { USER_ROLES } from '@core/models/user/user-role';
import { ImageOptimizerService } from '@core/services/image-optimizer/image-optimizer.service';
import { LoggerService } from '@core/services/logger/logger';
import { UploadFileService } from '@core/services/uploadFile/upload-file';
import { UserService } from '@core/services/user/user';
import { SellerProfileImageService } from './seller-profile-image';

describe('SellerProfileImageService', () => {
  const originalProfile = { ...vendorProfileFixture(), logoUrl: 'https://storage.example/current.png' };
  const upload = { key: 'users/shop/new.webp', url: 'https://storage.example/new.webp' };
  const uploadFile = vi.fn();
  const deleteFile = vi.fn();
  let http: HttpTestingController;

  beforeEach(() => {
    uploadFile.mockReset().mockReturnValue(of(upload));
    deleteFile.mockReset().mockReturnValue(of(undefined));
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ImageOptimizerService, useValue: { compressImage: (file: File) => Promise.resolve(file) } },
        { provide: UploadFileService, useValue: { uploadFile, deleteFile } },
        { provide: LoggerService, useValue: { error: vi.fn(), warn: vi.fn() } },
      ],
    });
    TestBed.inject(AuthStateService).startSession({
      accessToken: 'shop-session',
      user: { id: 'shop', email: 'shop@example.test', role: USER_ROLES.VENDOR, vendorProfile: originalProfile },
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    TestBed.inject(AuthStorageService).clear();
    http.verify();
  });

  it('keeps the previous avatar and deletes the new upload when the profile update is rejected', async () => {
    const avatar = new File(['avatar'], 'avatar.webp', { type: 'image/webp' });
    const user = TestBed.inject(UserService);
    const saving = TestBed.inject(SellerProfileImageService).save('logoUrl', avatar);
    const update = await vi.waitFor(() => http.expectOne({ url: API_ENDPOINTS.USERS.ME, method: 'PATCH' }));

    expect(uploadFile).toHaveBeenCalledExactlyOnceWith(avatar, 'profile_image', 'local');
    expect(update.request.body).toEqual({ vendorProfile: { logoUrl: upload.url } });
    expect(user.vendorProfile()?.logoUrl).toBe(originalProfile.logoUrl);
    update.flush({ code: 'FILE_INVALID' }, { status: 400, statusText: 'Bad Request' });

    expect(await saving).toEqual({
      saved: false,
      message: 'No pudimos procesar la imagen. Inténtalo nuevamente.',
    });
    expect(user.vendorProfile()).toEqual(originalProfile);
    expect(deleteFile).toHaveBeenCalledExactlyOnceWith(upload.key);
  });
});
