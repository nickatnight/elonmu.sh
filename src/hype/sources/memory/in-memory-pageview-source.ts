import {
  type DayViews,
  type IsoTimestamp,
  isoDate,
  type PageviewLog
} from '../../domain';
import type { PageviewSource } from '../../ports';

const DEFAULT_READ_AT = '2026-10-27T09:00:00.000Z';

export class InMemoryPageviewSource implements PageviewSource {
  private readonly error: Error | null;
  private readonly readAt: IsoTimestamp;

  constructor(
    private readonly days: readonly DayViews[],
    options: { error?: Error; readAt?: IsoTimestamp } = {}
  ) {
    this.error = options.error ?? null;
    this.readAt = options.readAt ?? DEFAULT_READ_AT;
  }

  async fetchDays(from: Date, to: Date): Promise<PageviewLog> {
    if (this.error) throw this.error;

    const first = isoDate(from);
    const last = isoDate(to);
    const days = this.days
      .filter((d) => d.date >= first && d.date <= last)
      .sort((a, b) => a.date.localeCompare(b.date));

    return { readAt: this.readAt, days };
  }
}
