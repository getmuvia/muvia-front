import { Component, input } from '@angular/core';
import { FormField, type FieldTree } from '@angular/forms/signals';
import { DIMENSION_STEP_CM } from '@core/models/product/product-dimensions';
import { TranslatePipe } from '@core/services/i18n/translation-pipes';
import { injectFieldErrorMessages, isFieldInvalid } from '../../product-field-errors';

@Component({
    selector: 'app-specifications-section',
    imports: [TranslatePipe, FormField],
    templateUrl: './specifications-section.html',
    styleUrl: './specifications-section.css',
})
export class SpecificationsSection {
    readonly weightField = input.required<FieldTree<string>>();
    readonly materialField = input.required<FieldTree<string>>();
    readonly colorField = input.required<FieldTree<string>>();

    readonly dimensionWidthField = input.required<FieldTree<number>>();
    readonly dimensionHeightField = input.required<FieldTree<number>>();
    readonly dimensionDepthField = input.required<FieldTree<number>>();
    readonly measurementStep = DIMENSION_STEP_CM;

    readonly isFieldInvalid = isFieldInvalid;
    readonly getFieldErrors = injectFieldErrorMessages();
}
