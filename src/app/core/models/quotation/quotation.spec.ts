import { isUnreadQuotation } from './quotation';
import { quotationFixture } from './testing/quotation-fixture';

describe('isUnreadQuotation', () => {
  const respondedAt = '2026-11-16T10:00:00Z';

  it.each([
    ['2026-11-16T09:59:59Z', true],
    ['2026-11-16T10:00:00.500Z', false],
    ['2026-11-16T06:00:00-04:00', false],
    ['2026-11-16T11:00:00+02:00', true],
    ['2026-11-16T08:00:00-04:00', false],
    [null, true],
    ['invalid date', true],
  ] as const)('evaluates a valid response with customer view %s as unread=%s', (viewedAt, unread) => {
    expect(isUnreadQuotation(quotationFixture({ respondedAt, customerViewedAt: viewedAt }), 'sent'))
      .toBe(unread);
  });

  it.each([null, 'invalid date'])('requires a valid response date (%s)', (responseDate) => {
    expect(isUnreadQuotation(quotationFixture({ respondedAt: responseDate }), 'sent')).toBe(false);
  });

  it('uses the seller view date for received requests', () => {
    expect(isUnreadQuotation(quotationFixture({ respondedAt }), 'received')).toBe(true);
    expect(isUnreadQuotation(quotationFixture({ sellerViewedAt: respondedAt }), 'received')).toBe(false);
  });
});
