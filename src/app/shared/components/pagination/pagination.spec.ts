import { ComponentFixture, TestBed } from '@angular/core/testing';

import { Pagination } from './pagination';

describe('Pagination', () => {
  let component: Pagination;
  let fixture: ComponentFixture<Pagination>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Pagination],
    }).compileComponents();

    fixture = TestBed.createComponent(Pagination);
    fixture.componentRef.setInput('currentPage', 4);
    fixture.componentRef.setInput('totalPages', 8);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should calculate a compact list of visible pages', () => {
    expect(component.visiblePages()).toEqual([1, '...', 3, 4, 5, '...', 8]);
  });

  it('opts into the compact layout without changing the current page or navigation', () => {
    const nav: HTMLElement = fixture.nativeElement.querySelector('nav');
    expect(nav.classList.contains('compact')).toBe(false);
    fixture.componentRef.setInput('compact', true);
    fixture.detectChanges();

    expect(nav.classList.contains('compact')).toBe(true);
    expect(nav.querySelector('[aria-current="page"]')?.textContent?.trim()).toBe('4');
    const change = vi.fn();
    component.pageChange.subscribe(change);
    nav.querySelector<HTMLButtonElement>('button:last-child')!.click();
    expect(change).toHaveBeenCalledExactlyOnceWith(5);
  });

  it('should emit only valid page changes', () => {
    const emittedPages: number[] = [];
    component.pageChange.subscribe(page => emittedPages.push(page));

    component.goToPage(5);
    component.goToPage(4);
    component.goToPage(9);

    expect(emittedPages).toEqual([5]);
  });

  it('returns to the last available page after the number of pages decreases', () => {
    fixture.componentRef.setInput('totalPages', 2);
    fixture.detectChanges();
    const change = vi.fn();
    component.pageChange.subscribe(change);

    component.nextPage();
    expect(change).not.toHaveBeenCalled();
    component.previousPage();
    expect(change).toHaveBeenCalledExactlyOnceWith(2);
  });
});
