import type { TranslationKey } from '@core/services/i18n/i18n';
import { TranslatePipe } from '@core/services/i18n/translation-pipes';
import { NgOptimizedImage } from '@angular/common';
import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

interface AiDecoratorPromo {
  readonly eyebrow: TranslationKey;
  readonly title: TranslationKey;
  readonly description: TranslationKey;
  readonly resultImage: string;
  readonly resultImageAlt: TranslationKey;
  readonly beforeImage: string;
  readonly beforeImageAlt: TranslationKey;
  readonly productImage: string;
  readonly productImageAlt: TranslationKey;
  readonly link: string;
  readonly cta: TranslationKey;
}

@Component({
  selector: 'app-ai-decorator-banner',
  imports: [TranslatePipe, NgOptimizedImage, RouterLink],
  templateUrl: './ai-decorator-banner.html',
})
export class AiDecoratorBanner {
  readonly promo: AiDecoratorPromo = {
    eyebrow: 'common.aiVisualizationBeta',
    title: 'common.seeTheFurnitureInYourSpace',
    description: 'common.uploadAPhotoOfYourRoomChooseACatalog',
    resultImage: '/images/ai-decorator/room-result-2026-09.webp',
    resultImageAlt: 'common.resultOfAnActualAiDecoratorTestWithFurniture',
    beforeImage: '/images/ai-decorator/room-before-2026-09.webp',
    beforeImageAlt: 'common.originalRoomUsedInTheAiDecoratorTest',
    productImage: '/images/ai-decorator/selected-desk-2026-09.webp',
    productImageAlt: 'common.deskSelectedForTheAiDecoratorTest',
    link: '/virtual-staging',
    cta: 'home.tryAiDecorator',
  };
}
