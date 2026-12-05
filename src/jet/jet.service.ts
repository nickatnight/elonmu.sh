import type { Clock } from '../ports';
import {
  type Flight,
  flightTime,
  type JetSnapshot,
  type Totals
} from './domain';
import type { FlightSource, JetQuery } from './ports';

const sumTotals = (flights: Flight[]): Totals => {
  const t = { flights: 0, minutes: 0, gallons: 0, usd: 0, co2Tons: 0 };

  for (const f of flights) {
    t.flights += 1;
    t.minutes += f.durationMin ?? 0;
    t.gallons += f.fuel?.gallons ?? 0;
    t.usd += f.fuel?.usd ?? 0;
    t.co2Tons += f.fuel?.co2Tons ?? 0;
  }

  const { minutes, ...rest } = t;

  return { ...rest, hours: minutes / 60 };
};

export class JetService implements JetQuery {
  constructor(
    private readonly source: FlightSource,
    private readonly clock: Clock
  ) {}

  async snapshot(): Promise<JetSnapshot> {
    const now = this.clock.now();
    const year = now.getUTCFullYear();
    const since = Date.UTC(year, 0, 1);

    const log = await this.source.fetchFlights(new Date(since));
    const flights = log.flights
      .map((flight) => ({ flight, at: Date.parse(flightTime(flight) ?? '') }))
      .filter(({ at }) => at >= since)
      .sort((a, b) => b.at - a.at)
      .map(({ flight }) => flight);

    return {
      year,
      updatedAt: log.readAt,
      attribution: this.source.attribution,
      flights,
      totals: sumTotals(flights)
    };
  }
}
