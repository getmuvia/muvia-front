import { TestBed } from '@angular/core/testing';
import { ImageEditorModal } from './image-editor-modal';

describe('ImageEditorModal preview', () => {
  it('releases the previous object URL on replacement, close, and destruction', () => {
    const createObjectURL = vi.fn()
      .mockReturnValueOnce('blob:first')
      .mockReturnValueOnce('blob:second')
      .mockReturnValueOnce('blob:reopened');
    const revokeObjectURL = vi.fn();
    vi.stubGlobal('URL', class extends URL {
      static override createObjectURL = createObjectURL;
      static override revokeObjectURL = revokeObjectURL;
    });
    TestBed.overrideComponent(ImageEditorModal, { set: { template: '' } });

    try {
      const fixture = TestBed.createComponent(ImageEditorModal);
      const editor = fixture.componentInstance;
      const choose = (file: File) => {
        const input = document.createElement('input');
        Object.defineProperty(input, 'files', { value: [file] });
        editor.onFileSelected(input);
        fixture.detectChanges();
      };
      const first = new File(['photo'], 'one.webp', { type: 'image/webp' });
      const second = new File(['photo'], 'two.webp', { type: 'image/webp' });
      fixture.componentRef.setInput('isOpen', true);
      fixture.detectChanges();

      choose(first);
      expect(editor.previewUrl()).toBe('blob:first');
      choose(second);
      expect(editor.previewUrl()).toBe('blob:second');
      expect(revokeObjectURL.mock.calls).toEqual([['blob:first']]);

      fixture.componentRef.setInput('isOpen', false);
      fixture.detectChanges();
      expect(editor.previewUrl()).toBe('');
      expect(editor.selectedFile()).toBeNull();
      expect(revokeObjectURL.mock.calls).toEqual([['blob:first'], ['blob:second']]);

      fixture.componentRef.setInput('isOpen', true);
      choose(first);
      expect(editor.previewUrl()).toBe('blob:reopened');
      fixture.destroy();
      expect(revokeObjectURL.mock.calls).toEqual([['blob:first'], ['blob:second'], ['blob:reopened']]);
      expect(createObjectURL.mock.calls).toEqual([[first], [second], [first]]);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
