import { ComponentFixture, TestBed } from '@angular/core/testing';

import { Model3dUpload } from './model-3d-upload';

const WEB_FORMATS = '.glb,.gltf';
const IOS_FORMATS = '.usdz';

describe('Model3dUpload', () => {
  let component: Model3dUpload;
  let fixture: ComponentFixture<Model3dUpload>;
  let page: HTMLElement;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [Model3dUpload] });
    fixture = TestBed.createComponent(Model3dUpload);
    component = fixture.componentInstance;
    page = fixture.nativeElement;
    fixture.detectChanges();
  });

  it.each([
    { name: 'desk.GLB', accept: WEB_FORMATS, slot: 'glb', extension: '.glb' },
    { name: 'desk.gltf', accept: WEB_FORMATS, slot: 'glb', extension: '.gltf' },
    { name: 'desk.USDZ', accept: IOS_FORMATS, slot: 'usdz', extension: '.usdz' },
  ])('emits the validated file and format for $name', ({ name, accept, slot, extension }) => {
    const selected = vi.fn();
    component.fileSelected.subscribe(selected);
    const file = new File(['model'], name);

    pickFile(accept, file);

    expect(selected).toHaveBeenCalledExactlyOnceWith({ slot, extension, file });
  });

  it.each([
    { name: 'desk.usdz', accept: WEB_FORMATS, message: 'GLB o GLTF' },
    { name: 'desk.glb', accept: IOS_FORMATS, message: 'USDZ' },
  ])('rejects $name in the $accept picker', ({ name, accept, message }) => {
    const selected = vi.fn();
    component.fileSelected.subscribe(selected);
    pickFile(accept, new File(['model'], name));
    fixture.detectChanges();

    expect(selected).not.toHaveBeenCalled();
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
    fixture.componentRef.setInput('usdzAsset', existing);
    fixture.detectChanges();
    const selected = vi.fn();
    component.fileSelected.subscribe(selected);
    const file = new File(['content'], 'room.usdz');
    Object.defineProperty(file, 'size', { value: 50 * 1024 * 1024 + 1 });

    pickFile(IOS_FORMATS, file);
    fixture.detectChanges();

    expect(component.usdzAsset()).toEqual(existing);
    expect(selected).not.toHaveBeenCalled();
    expect(page.querySelector('#product-usdz-error')?.textContent).toContain(file.name);
    expect(page.querySelector('#product-usdz-error')?.textContent).toContain('50 MB');
  });

  it('validates dropped files and removes a model independently of the file input', () => {
    const file = new File(['model'], 'desk.glb');
    const selected = vi.fn();
    const removed = vi.fn();
    component.fileSelected.subscribe(selected);
    component.modelRemoved.subscribe(removed);
    const input = page.querySelector<HTMLInputElement>('input[accept=".glb,.gltf"]')!;
    const chooseFile = vi.spyOn(input, 'click');
    const drop = new Event('drop', { bubbles: true, cancelable: true });
    Object.defineProperty(drop, 'dataTransfer', { value: { files: [file] } });
    input.parentElement!.dispatchEvent(drop);
    fixture.detectChanges();

    expect(drop.defaultPrevented).toBe(true);
    expect(selected).toHaveBeenCalledExactlyOnceWith({ slot: 'glb', extension: '.glb', file });
    fixture.componentRef.setInput('glbAsset', {
      url: 'https://storage.example/desk.glb',
      type: 'model_3d',
      isPrimary: false,
      metadata: { originalName: file.name, format: 'glb' },
    });
    fixture.detectChanges();
    const choose = page.querySelector<HTMLButtonElement>('button[aria-label="Elegir modelo GLB o GLTF"]')!;
    const remove = page.querySelector<HTMLButtonElement>('button[aria-label="Eliminar modelo GLB o GLTF"]')!;
    expect(choose.nextElementSibling).toBe(remove);
    expect(choose.tabIndex).toBe(0);
    expect(remove.tabIndex).toBe(0);

    remove.focus();
    expect(page.ownerDocument.activeElement).toBe(remove);
    remove.click();

    expect(removed).toHaveBeenCalledExactlyOnceWith('glb');
    expect(chooseFile).not.toHaveBeenCalled();
    expect(page.ownerDocument.activeElement).toBe(choose);

    choose.click();
    expect(chooseFile).toHaveBeenCalledOnce();
    expect(removed).toHaveBeenCalledOnce();
  });

  function pickFile(accept: string, file: File): void {
    const input = page.querySelector<HTMLInputElement>(`input[accept="${accept}"]`)!;
    Object.defineProperty(input, 'files', { configurable: true, value: [file] });
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }
});
