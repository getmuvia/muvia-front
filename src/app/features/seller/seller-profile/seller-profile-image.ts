import type { TranslationKey } from '@core/services/i18n/i18n';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { toAppError } from '@core/models/errors/api-error.model';
import { ImageOptimizerService } from '@core/services/image-optimizer/image-optimizer.service';
import { LoggerService } from '@core/services/logger/logger';
import { UploadFileService } from '@core/services/uploadFile/upload-file';
import { UserService } from '@core/services/user/user';

export type ProfileImageField = 'coverImage' | 'logoUrl';

type ImageSaveResult = { saved: true } | { saved: false; message: TranslationKey };

@Injectable({ providedIn: 'root' })
export class SellerProfileImageService {
  private readonly optimizer = inject(ImageOptimizerService);
  private readonly uploads = inject(UploadFileService);
  private readonly user = inject(UserService);
  private readonly logger = inject(LoggerService);

  async save(field: ProfileImageField, file: File): Promise<ImageSaveResult> {
    const fileToUpload = await this.optimize(file);
    let uploadedKey: string | undefined;
    try {
      const { key, url } = await firstValueFrom(
        this.uploads.uploadFile(fileToUpload, 'profile_image', 'local'),
      );
      uploadedKey = key;
      await firstValueFrom(this.user.updateProfile({ vendorProfile: { [field]: url } }));
      return { saved: true };
    } catch (error) {
      this.logger.error('Failed to save profile image', error, 'SellerProfileImageService');
      if (uploadedKey) await this.rollbackUpload(uploadedKey);
      const imageError = toAppError(error, {
        codeMessages: {
          FILE_INVALID: 'errors.weCouldNotProcessTheImageTryAgain',
          FILE_TYPE_NOT_ALLOWED: 'errors.useAPngJpgOrWebpImage',
          FILE_SIZE_INVALID: 'errors.selectAValidImageUpTo5Mb',
        },
      });
      return {
        saved: false,
        message: imageError.kind === 'unknown'
          ? 'errors.weCouldNotSaveTheImageTryAgain'
          : imageError.message,
      };
    }
  }

  private async optimize(file: File): Promise<File> {
    if (!file.type.startsWith('image/')) return file;
    try {
      return await this.optimizer.compressImage(file);
    } catch (error) {
      this.logger.warn('Image optimization failed; using the original file', error, 'SellerProfileImageService');
      return file;
    }
  }

  private async rollbackUpload(key: string): Promise<void> {
    try {
      await firstValueFrom(this.uploads.deleteFile(key));
    } catch (error) {
      this.logger.error('Failed to clean up profile image upload', error, 'SellerProfileImageService');
    }
  }
}
