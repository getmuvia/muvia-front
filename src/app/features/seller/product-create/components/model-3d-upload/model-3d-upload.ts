import {
  Component,
  input,
  output,
  signal,
  type Signal,
  type WritableSignal,
} from '@angular/core';
import type { CreateProductAsset } from '@core/models/product/create-product.dto';
import type { TranslationKey } from '@core/services/i18n/i18n';
import { TranslatePipe } from '@core/services/i18n/translation-pipes';

export type Model3dSlot = 'glb' | 'usdz';
type Model3dExtension = '.glb' | '.gltf' | '.usdz';

export interface Model3dFileSelection {
  slot: Model3dSlot;
  file: File;
  extension: Model3dExtension;
}

type InvalidModelTypeKey = 'files.modelType' | 'files.usdzType';

interface ModelFileError {
  key: InvalidModelTypeKey | 'files.modelSize';
  file: string;
}

interface ModelPicker {
  id: Model3dSlot;
  asset: Signal<CreateProductAsset | null>;
  extensions: readonly Model3dExtension[];
  label: TranslationKey;
  uploadedLabel: TranslationKey;
  help: TranslationKey;
  chooseLabel: TranslationKey;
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
  readonly glbAsset = input<CreateProductAsset | null>(null);
  readonly usdzAsset = input<CreateProductAsset | null>(null);
  readonly disabled = input(false);

  readonly fileSelected = output<Model3dFileSelection>();
  readonly modelRemoved = output<Model3dSlot>();

  readonly pickers: readonly ModelPicker[] = [
    {
      id: 'glb',
      asset: this.glbAsset,
      extensions: ['.glb', '.gltf'],
      label: 'seller.webViewer',
      uploadedLabel: 'seller.glbUploaded',
      help: 'seller.glbOrGltfFilesUpTo50Mb',
      chooseLabel: 'seller.chooseGlbOrGltfModel',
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
      extensions: ['.usdz'],
      label: 'seller.arOnIos',
      uploadedLabel: 'seller.usdzUploaded',
      help: 'seller.usdzFilesUpTo50Mb',
      chooseLabel: 'seller.chooseUsdzModel',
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
    picker.error.set(null);
    this.modelRemoved.emit(picker.id);
  }

  private selectFile(picker: ModelPicker, file: File | undefined): void {
    if (!file || this.disabled()) return;

    const suffix = file.name.substring(file.name.lastIndexOf('.')).toLowerCase();
    const extension = picker.extensions.find(allowed => allowed === suffix);
    if (!extension) {
      picker.error.set({ key: picker.invalidType, file: file.name });
      return;
    }
    if (file.size > MAX_MODEL_SIZE) {
      picker.error.set({ key: 'files.modelSize', file: file.name });
      return;
    }

    picker.error.set(null);
    this.fileSelected.emit({ slot: picker.id, file, extension });
  }
}
