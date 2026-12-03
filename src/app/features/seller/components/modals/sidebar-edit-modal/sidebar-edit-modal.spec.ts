import { ComponentFixture, TestBed } from '@angular/core/testing';

import { stubDialogMethods } from '../seller-edit-dialog/testing/dialog-fixture';
import { SidebarEditModal } from './sidebar-edit-modal';

describe('SidebarEditModal validation', () => {
  beforeAll(stubDialogMethods);

  let component: SidebarEditModal;
  let fixture: ComponentFixture<SidebarEditModal>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [SidebarEditModal],
    }).compileComponents();

    fixture = TestBed.createComponent(SidebarEditModal);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('isOpen', true);
    fixture.componentRef.setInput('initialData', {
      aboutMe: '',
      businessHours: {},
      socialLinks: [],
    });
    fixture.detectChanges();
  });

  it('allows saving without social links and omits an untouched empty row', () => {
    const saveSpy = vi.spyOn(component.save, 'emit');
    component.addSocialLink();
    component.form.controls.aboutMe.setValue('Furniture design and fabrication.');

    component.onSubmit();

    expect(saveSpy).toHaveBeenCalledWith(expect.objectContaining({
      aboutMe: 'Furniture design and fabrication.',
      socialLinks: [],
    }));
  });

  it('requires a complete http or https URL when a social link is started', () => {
    const saveSpy = vi.spyOn(component.save, 'emit');
    component.addSocialLink({ name: 'Instagram', url: 'instagram.com/muvia', icon: 'instagram' });

    component.onSubmit();
    fixture.detectChanges();

    expect(saveSpy).not.toHaveBeenCalled();
    expect(fixture.nativeElement.querySelector('#social-url-0').getAttribute('aria-invalid')).toBe(
      'true',
    );
    expect(fixture.nativeElement.textContent).toContain('http:// o https://');
  });

  it('preserves a partial schedule when saving an unrelated profile change', () => {
    const businessHours = {
      monday: { open: '10:00', close: '17:00' },
      tuesday: { open: '00:00', close: '00:00', isClosed: true },
    };
    fixture.componentRef.setInput('initialData', { aboutMe: '', businessHours, socialLinks: [] });
    fixture.detectChanges();
    const save = vi.spyOn(component.save, 'emit');

    component.form.controls.aboutMe.setValue('Updated shop description');
    component.onSubmit();

    expect(save).toHaveBeenCalledWith({
      aboutMe: 'Updated shop description',
      businessHours,
      socialLinks: [],
    });
  });

  it('resets omitted days and saves a day explicitly configured by the seller', () => {
    fixture.componentRef.setInput('initialData', {
      aboutMe: '',
      businessHours: { tuesday: { open: '10:00', close: '14:00' } },
      socialLinks: [],
    });
    fixture.detectChanges();
    fixture.componentRef.setInput('initialData', { aboutMe: '', businessHours: {}, socialLinks: [] });
    fixture.detectChanges();
    const save = vi.spyOn(component.save, 'emit');
    const tuesday = component.form.controls.businessHours.controls.tuesday;
    expect(tuesday.getRawValue()).toEqual({ open: '09:00', close: '18:00', isClosed: false });

    tuesday.controls.isClosed.setValue(true);
    tuesday.controls.isClosed.markAsDirty();
    component.onSubmit();

    expect(save).toHaveBeenCalledWith({
      aboutMe: '',
      businessHours: { tuesday: { open: '00:00', close: '00:00', isClosed: true } },
      socialLinks: [],
    });
  });

  it('keeps the remaining links bound to the correct controls after deleting a row', () => {
    const savedId = 'c0e3eefc-07a8-4906-9fb9-76c8b29ea8e9';
    fixture.componentRef.setInput('initialData', {
      aboutMe: '',
      businessHours: {},
      socialLinks: [
        { name: 'Catalog', url: 'https://store.example', icon: 'language' },
        { id: savedId, name: 'Catalog', url: 'https://instagram.com/store', icon: 'instagram' },
      ],
    });
    fixture.detectChanges();

    const page: HTMLElement = fixture.nativeElement;
    component.addSocialLink();
    fixture.detectChanges();
    page.querySelector<HTMLButtonElement>('button[aria-label="Eliminar enlace social 1"]')!.click();
    fixture.detectChanges();

    const name = page.querySelector<HTMLInputElement>('#social-name-1')!;
    const url = page.querySelector<HTMLInputElement>('#social-url-1')!;
    name.value = ' Catalog ';
    name.dispatchEvent(new Event('input', { bubbles: true }));
    url.value = ' https://catalog.example ';
    url.dispatchEvent(new Event('input', { bubbles: true }));
    const save = vi.fn();
    component.save.subscribe(save);

    page.querySelector<HTMLButtonElement>('button[type="submit"]')!.click();

    expect(save).toHaveBeenCalledWith({
      aboutMe: '',
      businessHours: {},
      socialLinks: [
        { id: savedId, name: 'Catalog', url: 'https://instagram.com/store', icon: 'instagram' },
        { id: expect.any(String), name: 'Catalog', url: 'https://catalog.example', icon: 'language' },
      ],
    });
    expect(save.mock.calls[0][0].socialLinks[1].id).not.toBe(savedId);
  });
});
