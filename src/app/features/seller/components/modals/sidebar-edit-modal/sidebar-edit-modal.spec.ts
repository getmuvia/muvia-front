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

  it('saves a description without adding example hours or an empty social link', () => {
    const saveSpy = vi.spyOn(component.save, 'emit');
    component.addSocialLink();
    component.form.controls.aboutMe.setValue('Furniture design and fabrication.');
    const page: HTMLElement = fixture.nativeElement;
    const times = Array.from(page.querySelectorAll<HTMLInputElement>('input[type="time"]'));
    expect(times).toHaveLength(14);
    expect(times.every((input) => input.value === '')).toBe(true);

    component.onSubmit();

    expect(saveSpy).toHaveBeenCalledWith({
      aboutMe: 'Furniture design and fabrication.',
      socialLinks: [],
    });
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

    expect(component.form.controls.businessHours.controls.monday.getRawValue()).toEqual({
      open: '10:00', close: '17:00', isClosed: false,
    });
    expect(save).toHaveBeenCalledWith({
      aboutMe: 'Updated shop description',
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
    expect(tuesday.getRawValue()).toEqual({ open: '', close: '', isClosed: false });

    tuesday.controls.isClosed.setValue(true);
    tuesday.controls.isClosed.markAsDirty();
    component.onSubmit();

    expect(save).toHaveBeenCalledWith({
      aboutMe: '',
      businessHours: { tuesday: { open: '00:00', close: '00:00', isClosed: true } },
      socialLinks: [],
    });
  });

  it.each(['', '09:00', '08:59'])('validates closing time %s when an opening time is set', (closing) => {
    const monday = component.form.controls.businessHours.controls.monday;
    const save = vi.spyOn(component.save, 'emit');
    monday.setValue({ open: '09:00', close: closing, isClosed: false });
    monday.markAsDirty();

    component.onSubmit();
    fixture.detectChanges();
    const page: HTMLElement = fixture.nativeElement;
    expect(save).not.toHaveBeenCalled();
    expect(page.querySelector('#business-hours-error-monday')?.textContent).toContain(
      'La hora de cierre debe ser posterior a la de apertura',
    );

    monday.controls.close.setValue('17:30');
    component.onSubmit();
    expect(save).toHaveBeenCalledWith({
      aboutMe: '',
      businessHours: { monday: { open: '09:00', close: '17:30', isClosed: false } },
      socialLinks: [],
    });
  });

  it('clears a day explicitly without reformatting another saved day', () => {
    const tuesday = { open: '22:00', close: '03:00' };
    fixture.componentRef.setInput('initialData', {
      aboutMe: '',
      businessHours: { monday: { open: '09:00', close: '17:00' }, tuesday },
      socialLinks: [],
    });
    fixture.detectChanges();
    const monday = component.form.controls.businessHours.controls.monday;
    monday.setValue({ open: '', close: '', isClosed: false });
    monday.markAsDirty();
    const save = vi.spyOn(component.save, 'emit');
    component.onSubmit();

    expect(save).toHaveBeenCalledWith({
      aboutMe: '', businessHours: { tuesday }, socialLinks: [],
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
      socialLinks: [
        { id: savedId, name: 'Catalog', url: 'https://instagram.com/store', icon: 'instagram' },
        { id: expect.any(String), name: 'Catalog', url: 'https://catalog.example', icon: 'language' },
      ],
    });
    expect(save.mock.calls[0][0].socialLinks[1].id).not.toBe(savedId);
  });

  it('retains the next row and its validation error after deleting a middle link', () => {
    component.addSocialLink({ name: 'Site', url: 'https://store.example', icon: 'language' });
    component.addSocialLink({ name: 'To remove', url: 'https://deleted.example', icon: 'language' });
    component.addSocialLink({ name: 'Instagram', url: 'instagram.com/muvia', icon: 'instagram' });
    component.onSubmit();
    fixture.detectChanges();

    const page: HTMLElement = fixture.nativeElement;
    const first = page.querySelector<HTMLInputElement>('#social-url-0')!;
    const last = page.querySelector<HTMLInputElement>('#social-url-2')!;
    const error = page.querySelector('#social-url-error-2');
    expect(error?.textContent).toContain('http:// o https://');

    page.querySelector<HTMLButtonElement>('button[aria-label="Eliminar enlace social 2"]')!.click();
    fixture.detectChanges();

    expect(page.querySelector('#social-url-0')).toBe(first);
    expect(page.querySelector('#social-url-1')).toBe(last);
    expect(page.querySelector('#social-url-error-1')).toBe(error);
    expect(last.value).toBe('instagram.com/muvia');
    expect(last.getAttribute('aria-invalid')).toBe('true');
    expect(last.getAttribute('aria-describedby')).toBe('social-url-error-1');
  });
});
