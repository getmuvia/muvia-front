import {
  Component,
  input,
  model,
  output,
  signal,
  type ModelSignal,
  type OutputEmitterRef,
  type WritableSignal,
} from '@angular/core';
import type { CreateProductAsset } from '@core/models/product/create-product.dto';
import type { TranslationKey } from '@core/services/i18n/i18n';
import { TranslatePipe } from '@core/services/i18n/translation-pipes';

interface ModelFileSelection {
  url: string;
  file: File;
}

type InvalidModelTypeKey = 'files.modelType' | 'files.usdzType';

interface ModelFileError {
  key: InvalidModelTypeKey | 'files.modelSize';
  file: string;
}

interface ModelPicker {
  id: 'glb' | 'usdz';
  asset: ModelSignal<CreateProductAsset | null>;
  fileSelected: OutputEmitterRef<ModelFileSelection>;
  extensions: readonly string[];
  label: TranslationKey;
  uploadedLabel: TranslationKey;
  help: TranslationKey;
  removeLabel: TranslationKey;
  invalidType: InvalidModelTypeKey;
  emptyIcon: string;
  uploadedIcon: string;
  dragging: WritableSignal<boolean>;
  error: WritableSignal<ModelFileError | null>;
}

const MAX_MODEL_SIZE = 50 * 1024 * 1024;

@Component({
  selector: 'app-model-3d-upload',
  imports: [TranslatePipe],
  templateUrl: './model-3d-upload.html',
  styleUrl: './model-3d-upload.css',
})
export class Model3dUpload {
  readonly glbAsset = model<CreateProductAsset | null>(null);
  readonly usdzAsset = model<CreateProductAsset | null>(null);
  readonly disabled = input(false);

  readonly glbFileSelected = output<ModelFileSelection>();
  readonly usdzFileSelected = output<ModelFileSelection>();

  readonly pickers: readonly ModelPicker[] = [
    {
      id: 'glb',
      asset: this.glbAsset,
      fileSelected: this.glbFileSelected,
      extensions: ['.glb', '.gltf'],
      label: 'seller.webViewer',
      uploadedLabel: 'seller.glbUploaded',
      help: 'seller.glbOrGltfFilesUpTo50Mb',
      removeLabel: 'seller.removeGlbOrGltfModel',
      invalidType: 'files.modelType',
      emptyIcon: 'deployed_code',
      uploadedIcon: '3d_rotation',
      dragging: signal(false),
      error: signal(null),
    },
    {
      id: 'usdz',
      asset: this.usdzAsset,
      fileSelected: this.usdzFileSelected,
      extensions: ['.usdz'],
      label: 'seller.arOnIos',
      uploadedLabel: 'seller.usdzUploaded',
      help: 'seller.usdzFilesUpTo50Mb',
      removeLabel: 'seller.removeUsdzModel',
      invalidType: 'files.usdzType',
      emptyIcon: 'phone_iphone',
      uploadedIcon: 'view_in_ar',
      dragging: signal(false),
      error: signal(null),
    },
  ];

  onDragOver(picker: ModelPicker, event: DragEvent): void {
    event.preventDefault();
    if (!this.disabled()) picker.dragging.set(true);
  }

  onDrop(picker: ModelPicker, event: DragEvent): void {
    event.preventDefault();
    picker.dragging.set(false);
    this.selectFile(picker, event.dataTransfer?.files[0]);
  }

  onFileSelect(picker: ModelPicker, input: HTMLInputElement): void {
    this.selectFile(picker, input.files?.[0]);
    input.value = '';
  }

  removeModel(picker: ModelPicker): void {
    if (this.disabled()) return;
    picker.asset.set(null);
    picker.error.set(null);
  }

  private selectFile(picker: ModelPicker, file: File | undefined): void {
    if (!file || this.disabled()) return;

    const extension = file.name.substring(file.name.lastIndexOf('.')).toLowerCase();
    if (!picker.extensions.includes(extension)) {
      picker.error.set({ key: picker.invalidType, file: file.name });
      return;
    }
    if (file.size > MAX_MODEL_SIZE) {
      picker.error.set({ key: 'files.modelSize', file: file.name });
      return;
    }

    const url = URL.createObjectURL(file);
    picker.asset.set({
      url,
      type: 'model_3d',
      isPrimary: false,
      metadata: {
        format: extension.slice(1),
        originalName: file.name,
        scale: '1:1',
        arPlacement: 'floor',
      },
    });
    picker.error.set(null);
    picker.fileSelected.emit({ url, file });
  }
}
