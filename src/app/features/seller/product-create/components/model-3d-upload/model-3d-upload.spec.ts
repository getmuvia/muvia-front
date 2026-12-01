import { ComponentFixture, TestBed } from '@angular/core/testing';

import { Model3dUpload } from './model-3d-upload';

const WEB_FORMATS = '.glb,.gltf';
const IOS_FORMATS = '.usdz';

describe('Model3dUpload', () => {
  let component: Model3dUpload;
  let fixture: ComponentFixture<Model3dUpload>;
  let page: HTMLElement;
  const createObjectURL = vi.fn(() => 'blob:local-model');

  beforeEach(() => {
    createObjectURL.mockClear();
    vi.stubGlobal('URL', class extends URL {
      static override createObjectURL = createObjectURL;
    });

    TestBed.configureTestingModule({ imports: [Model3dUpload] });
    fixture = TestBed.createComponent(Model3dUpload);
    component = fixture.componentInstance;
    page = fixture.nativeElement;
    fixture.detectChanges();
  });

  afterEach(() => vi.unstubAllGlobals());

  it.each([
    { name: 'desk.GLB', accept: WEB_FORMATS, format: 'glb' },
    { name: 'desk.gltf', accept: WEB_FORMATS, format: 'gltf' },
    { name: 'desk.USDZ', accept: IOS_FORMATS, format: 'usdz' },
  ])('emits only the matching selection for $name', ({ name, accept, format }) => {
    const glbSelection = vi.fn();
    const usdzSelection = vi.fn();
    component.glbFileSelected.subscribe(glbSelection);
    component.usdzFileSelected.subscribe(usdzSelection);
    const file = new File(['model'], name);

    pickFile(accept, file);

    const isUsdz = format === 'usdz';
    const selected = isUsdz ? usdzSelection : glbSelection;
    const other = isUsdz ? glbSelection : usdzSelection;
    const asset = isUsdz ? component.usdzAsset() : component.glbAsset();
    expect(selected).toHaveBeenCalledWith({ url: 'blob:local-model', file });
    expect(other).not.toHaveBeenCalled();
    expect(asset?.metadata).toEqual({
      format,
      originalName: name,
      scale: '1:1',
      arPlacement: 'floor',
    });
  });

  it.each([
    { name: 'desk.usdz', accept: WEB_FORMATS, message: 'GLB o GLTF' },
    { name: 'desk.glb', accept: IOS_FORMATS, message: 'USDZ' },
  ])('rejects $name in the $accept picker', ({ name, accept, message }) => {
    pickFile(accept, new File(['model'], name));
    fixture.detectChanges();

    expect(component.glbAsset()).toBeNull();
    expect(component.usdzAsset()).toBeNull();
    expect(createObjectURL).not.toHaveBeenCalled();
    expect(page.querySelector('[role="alert"]')?.textContent).toContain(name);
    expect(page.querySelector('[role="alert"]')?.textContent).toContain(message);
  });

  it('rejects a USDZ file over 50 MB without replacing the current model', () => {
    const existing = {
      url: 'https://storage.example/current.usdz',
      type: 'model_3d' as const,
      isPrimary: false,
      metadata: { format: 'usdz' },
    };
    component.usdzAsset.set(existing);
    const file = new File(['content'], 'room.usdz');
    Object.defineProperty(file, 'size', { value: 50 * 1024 * 1024 + 1 });

    pickFile(IOS_FORMATS, file);
    fixture.detectChanges();

    expect(component.usdzAsset()).toEqual(existing);
    expect(page.querySelector('#product-usdz-error')?.textContent).toContain(file.name);
    expect(page.querySelector('#product-usdz-error')?.textContent).toContain('50 MB');
  });

  it('validates dropped files and removes a model independently of the file input', () => {
    const file = new File(['model'], 'desk.glb');
    const input = page.querySelector<HTMLInputElement>('input[accept=".glb,.gltf"]')!;
    const chooseFile = vi.spyOn(input, 'click');
    const drop = new Event('drop', { bubbles: true, cancelable: true });
    Object.defineProperty(drop, 'dataTransfer', { value: { files: [file] } });
    input.parentElement!.dispatchEvent(drop);
    fixture.detectChanges();

    expect(drop.defaultPrevented).toBe(true);
    expect(component.glbAsset()?.metadata['originalName']).toBe(file.name);
    const remove = page.querySelector<HTMLButtonElement>('button[aria-label="Eliminar modelo GLB o GLTF"]')!;
    remove.click();

    expect(component.glbAsset()).toBeNull();
    expect(chooseFile).not.toHaveBeenCalled();
  });

  function pickFile(accept: string, file: File): void {
    const input = page.querySelector<HTMLInputElement>(`input[accept="${accept}"]`)!;
    Object.defineProperty(input, 'files', { configurable: true, value: [file] });
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }
});
