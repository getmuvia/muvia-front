import { Pipe } from '@angular/core';

@Pipe({ name: 'quotationDate' })
export class QuotationDatePipe {
  transform(value: string, formatter: Intl.DateTimeFormat): string {
    return formatter.format(new Date(value));
  }
}
