import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { I18nService, type TranslationKey } from '@core/services/i18n/i18n';
import { defaultLayout, LIMIT } from './layout';
import { LayoutEditor } from './layout-editor';

describe('LayoutEditor', () => {
  let fixture: ComponentFixture<LayoutEditor>;
  let host: HTMLElement;
  let a: HTMLButtonElement;
  let b: HTMLButtonElement;

  beforeEach(() => {
    fixture = TestBed.createComponent(LayoutEditor);
    fixture.componentRef.setInput('layout', defaultLayout(1));
    fixture.componentRef.setInput('separation', 1);
    fixture.detectChanges();
    host = fixture.nativeElement;
    host.querySelector('svg')!.getBoundingClientRect = () => new DOMRect(0, 0, 400, 400);
    a = host.querySelector<HTMLButtonElement>('[data-piece="A"]')!;
    b = host.querySelector<HTMLButtonElement>('[data-piece="B"]')!;
    a.setPointerCapture = vi.fn();
    b.setPointerCapture = vi.fn();
  });

  function pointer(
    target: HTMLButtonElement,
    type: string,
    clientX: number,
    clientY: number,
    pointerId = 1,
  ): void {
    const event = new MouseEvent(type, { clientX, clientY });
    target.dispatchEvent(Object.assign(event, { pointerId }));
  }

  function clickControl(key: TranslationKey): void {
    const label = TestBed.inject(I18nService).t(key);
    const button = Array.from(host.querySelectorAll('button')).find(element =>
      element.textContent.includes(label),
    );
    expect(button).toBeDefined();
    button!.click();
  }

  it('previews the drag locally and commits the first pointer offset only on release', () => {
    const layout = fixture.componentInstance.layout;
    const [first, second] = layout();
    const changed = vi.fn();
    layout.subscribe(changed);
    pointer(a, 'pointerdown', 163, 192);
    expect(a.setPointerCapture).toHaveBeenCalledWith(1);
    pointer(b, 'pointerdown', 250, 200, 2);
    pointer(b, 'pointermove', 100, 100, 2);
    pointer(b, 'pointerup', 100, 100, 2);
    pointer(a, 'pointermove', 288, 142);
    fixture.detectChanges();
    expect(a.style.left).toBe('68.75%');
    expect(a.style.top).toBe('37.5%');
    expect(layout()).toEqual([first, second]);
    expect(changed).not.toHaveBeenCalled();
    pointer(a, 'pointerup', 313, 142);
    pointer(a, 'pointermove', 0, 0);
    expect(layout()).toEqual([{ ...first, x: first.x + 1.5, z: first.z - 0.5 }, second]);
    expect(changed).toHaveBeenCalledTimes(1);
  });

  it('keeps both axes within the plan and reverts a cancelled gesture', () => {
    const layout = fixture.componentInstance.layout;
    const original = layout();
    pointer(b, 'pointerdown', 250, 200);
    pointer(b, 'pointermove', 800, -500);
    fixture.detectChanges();
    expect(b.getAttribute('aria-pressed')).toBe('true');
    expect(b.style.left).toBe('100%');
    expect(b.style.top).toBe('0%');
    pointer(b, 'pointercancel', 800, -500);
    pointer(b, 'pointerup', 220, 200);
    fixture.detectChanges();
    expect(layout()).toBe(original);
    expect(b.style.left).toBe('62.5%');
    expect(b.style.top).toBe('50%');
    pointer(b, 'pointerdown', 250, 200);
    pointer(b, 'pointerup', 800, -500);
    expect(layout()[1]).toMatchObject({ x: LIMIT, z: -LIMIT });
  });

  it('uses arrow keys to select and move a single piece and rotates it around Y', () => {
    const layout = fixture.componentInstance.layout;
    const [first, second] = layout();
    const down = new KeyboardEvent('keydown', { key: 'ArrowDown', cancelable: true });
    b.dispatchEvent(down);
    expect(down.defaultPrevented).toBe(true);
    clickControl('arLab.rotateRight');
    expect(layout()).toEqual([first, { ...second, z: 0.1, yaw: -15 }]);
    a.click();
    clickControl('arLab.rotateLeft');
    expect(layout()[0]).toEqual({ ...first, yaw: 15 });
    expect(layout()[1].yaw).toBe(-15);
  });

  it('restores both positions and angles using the current separation', () => {
    b.click();
    clickControl('arLab.rotateRight');
    fixture.componentRef.setInput('separation', 1.6);
    clickControl('arLab.reset');
    fixture.detectChanges();
    expect(fixture.componentInstance.layout()).toEqual(defaultLayout(1.6));
    expect(a.getAttribute('aria-pressed')).toBe('true');
  });
});
