import { TranslatePipe, CategoryNamePipe } from '@core/services/i18n/translation-pipes';
import { IMAGE_LOADER, NgOptimizedImage, type ImageLoaderConfig } from '@angular/common';
import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { FEATURED_CATEGORIES } from '@core/constants/featured-categories';

@Component({
  selector: 'app-featured-categories',
  imports: [CategoryNamePipe, TranslatePipe, NgOptimizedImage, RouterLink],
  providers: [{
    provide: IMAGE_LOADER,
    useValue: ({ src, width }: ImageLoaderConfig) => width === 360 || width === 720
      ? src.replace(/\.webp$/, `-${width}w.webp`)
      : src,
  }],
  templateUrl: './featured-categories.html',
})
export class FeaturedCategories {
  readonly categories = FEATURED_CATEGORIES;
}
