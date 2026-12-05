import {
  type Attribution,
  type Flight,
  type FlightLog,
  flightTime,
  type IsoTimestamp
} from '../../domain';
import type { FlightSource } from '../../ports';

const defaultAttribution: Attribution = {
  label: 'Sample flight data',
  url: 'https://elonmu.sh/jet'
};

const DEFAULT_READ_AT = '2026-07-01T00:00:00.000Z';

export class InMemoryFlightSource implements FlightSource {
  readonly attribution: Attribution;
  private readonly error: Error | null;
  private readonly readAt: IsoTimestamp;

  constructor(
    private readonly flights: readonly Flight[],
    options: {
      attribution?: Attribution;
      error?: Error;
      readAt?: IsoTimestamp;
    } = {}
  ) {
    this.attribution = options.attribution ?? defaultAttribution;
    this.error = options.error ?? null;
    this.readAt = options.readAt ?? DEFAULT_READ_AT;
  }

  async fetchFlights(since: Date): Promise<FlightLog> {
    if (this.error) throw this.error;

    const flights = this.flights.filter((f) => {
      const at = flightTime(f);

      return at !== null && Date.parse(at) >= since.getTime();
    });

    return { readAt: this.readAt, flights };
  }
}
