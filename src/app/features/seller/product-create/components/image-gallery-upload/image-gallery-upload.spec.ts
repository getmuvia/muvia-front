import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ImageGalleryUpload } from './image-gallery-upload';

describe('ImageGalleryUpload', () => {
  let component: ImageGalleryUpload;
  let fixture: ComponentFixture<ImageGalleryUpload>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ImageGalleryUpload],
    }).compileComponents();

    fixture = TestBed.createComponent(ImageGalleryUpload);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  function selectFiles(...files: File[]): void {
    const input = fixture.nativeElement.querySelector('input[type="file"]') as HTMLInputElement;
    Object.defineProperty(input, 'files', { configurable: true, value: files });
    input.dispatchEvent(new Event('change', { bubbles: true }));
    fixture.detectChanges();
  }

  it('opens the same multiple-file picker from the large and small upload buttons', () => {
    const inputs = fixture.nativeElement.querySelectorAll('input[type="file"]') as NodeListOf<HTMLInputElement>;
    expect(inputs).toHaveLength(1);
    expect(inputs[0].multiple).toBe(true);
    const openPicker = vi.spyOn(inputs[0], 'click').mockImplementation(() => {});
    const uploadButtons = fixture.nativeElement.querySelectorAll('button[aria-label="Agregar imágenes"]') as NodeListOf<HTMLButtonElement>;

    expect(uploadButtons).toHaveLength(5);
    uploadButtons.forEach(button => button.click());

    expect(openPicker).toHaveBeenCalledTimes(uploadButtons.length);
  });

  it('emits the selected image files together in selection order', () => {
    const selected = vi.fn();
    component.filesSelected.subscribe(selected);
    const files = [image('front.jpg'), image('side.png'), image('detail.webp')];

    selectFiles(...files);

    expect(selected).toHaveBeenCalledExactlyOnceWith(files);
  });

  it('preserves the chosen primary image when another batch is selected', () => {
    const existing = [savedImage('front'), savedImage('side', true)];
    fixture.componentRef.setInput('assets', existing);
    fixture.detectChanges();

    selectFiles(image('detail.webp'), image('back.jpg'));

    expect(component.primaryImage()).toBe(existing[1]);
    expect(component.assets()).toEqual(existing);
  });

  it('accepts a batch dropped over a small slot without changing the primary image', () => {
    const primary = savedImage('front', true);
    fixture.componentRef.setInput('assets', [primary]);
    fixture.detectChanges();
    const selected = vi.fn();
    component.filesSelected.subscribe(selected);
    const files = [image('side.png'), image('detail.webp')];
    const drop = new Event('drop', { bubbles: true, cancelable: true });
    Object.defineProperty(drop, 'dataTransfer', {
      value: { files },
    });
    const slot = fixture.nativeElement.querySelectorAll('button[aria-label="Agregar imágenes"]')[1];

    slot.dispatchEvent(drop);

    expect(drop.defaultPrevented).toBe(true);
    expect(selected).toHaveBeenCalledExactlyOnceWith(files);
    expect(component.primaryImage()).toBe(primary);
    expect(component.isDragging()).toBe(false);
  });

  it('emits valid files from a selection that also contains rejected files', () => {
    const selected = vi.fn();
    component.filesSelected.subscribe(selected);
    const front = image('front.jpg');
    const side = image('side.png');
    selectFiles(
      new File(['document'], 'catalog.pdf', { type: 'application/pdf' }),
      fileWithSize('large.png', 'image/png', component.maxFileSize + 1),
      front,
      side,
    );

    expect(selected).toHaveBeenCalledExactlyOnceWith([front, side]);
    expect(component.fileErrors()).toHaveLength(2);
  });

  it('adds only the images that fit in the gallery and identifies the excess file', () => {
    const existing = [savedImage('one', true), savedImage('two'), savedImage('three'), savedImage('four')];
    fixture.componentRef.setInput('assets', existing);
    fixture.detectChanges();
    const selected = vi.fn();
    component.filesSelected.subscribe(selected);
    const fifth = image('five.jpg');

    selectFiles(fifth, image('six.jpg'));

    expect(selected).toHaveBeenCalledExactlyOnceWith([fifth]);
    expect(component.fileErrors()[0]).toContain('six.jpg');
    expect(component.fileErrors()[0]).toContain('máximo es de 5');
  });

  it('identifies a rejected image and explains the supported formats', () => {
    const file = new File(['not-an-image'], 'catalogo.pdf', { type: 'application/pdf' });
    const selected = vi.fn();
    component.filesSelected.subscribe(selected);

    selectFiles(file);

    expect(selected).not.toHaveBeenCalled();
    expect(component.fileErrors()[0]).toContain('catalogo.pdf');
    expect(component.fileErrors()[0]).toContain('JPG, PNG o WEBP');
    expect(fixture.nativeElement.textContent).toContain('catalogo.pdf');
  });

  it('preserves the gallery when an image exceeds 5 MB', () => {
    const existing = savedImage('existing', true);
    fixture.componentRef.setInput('assets', [existing]);
    fixture.detectChanges();
    const file = fileWithSize('sala-grande.png', 'image/png', component.maxFileSize + 1);

    const selected = vi.fn();
    component.filesSelected.subscribe(selected);
    selectFiles(file);

    expect(component.assets()).toEqual([existing]);
    expect(component.fileErrors()[0]).toContain('sala-grande.png');
    expect(component.fileErrors()[0]).toContain('5 MB');
    expect(selected).not.toHaveBeenCalled();
  });

  it('changes and removes the primary image without opening the file picker', () => {
    const original = [savedImage('front', true), savedImage('side'), savedImage('detail')];
    fixture.componentRef.setInput('assets', original);
    fixture.detectChanges();
    const input = fixture.nativeElement.querySelector('input[type="file"]') as HTMLInputElement;
    const openPicker = vi.spyOn(input, 'click').mockImplementation(() => {});
    const choosePrimary = fixture.nativeElement.querySelector('button[title="Hacer principal"]') as HTMLButtonElement;

    choosePrimary.click();
    fixture.detectChanges();
    expect(component.primaryImage()?.url).toBe(original[1].url);
    const removePrimary = fixture.nativeElement.querySelector('button[aria-label="Eliminar imagen principal"]') as HTMLButtonElement;
    removePrimary.click();

    expect(component.assets()).toHaveLength(2);
    expect(component.primaryImage()?.url).toBe(original[0].url);
    expect(openPicker).not.toHaveBeenCalled();
  });

  it('blocks selection and drops while the product is being saved', () => {
    fixture.componentRef.setInput('disabled', true);
    fixture.detectChanges();
    const selected = vi.fn();
    component.filesSelected.subscribe(selected);
    const drop = new Event('drop', { bubbles: true, cancelable: true });
    Object.defineProperty(drop, 'dataTransfer', { value: { files: [image('side.png')] } });
    const upload = fixture.nativeElement.querySelector('button[aria-label="Agregar imágenes"]');

    selectFiles(image('front.jpg'));
    upload.dispatchEvent(drop);

    expect(selected).not.toHaveBeenCalled();
    expect(Array.from(fixture.nativeElement.querySelectorAll('button'))
      .every(button => (button as HTMLButtonElement).disabled)).toBe(true);
  });
});

function image(name: string): File {
  const type = name.endsWith('.png') ? 'image/png' : name.endsWith('.webp') ? 'image/webp' : 'image/jpeg';
  return new File(['image'], name, { type });
}

function savedImage(name: string, isPrimary = false) {
  return {
    url: `https://storage.example/${name}.webp`,
    type: 'image' as const,
    isPrimary,
    metadata: { alt: name },
  };
}

function fileWithSize(name: string, type: string, size: number): File {
  const file = new File(['content'], name, { type });
  Object.defineProperty(file, 'size', { value: size });
  return file;
}
