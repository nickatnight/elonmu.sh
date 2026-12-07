import type { Attribution, FlightLog, JetSnapshot, Place } from './domain';

export interface FlightSource {
  readonly attribution: Attribution;
  /**
   * Contract (tests/jet/flight-source.contract.ts):
   * 1. only flights whose `departedAt ?? landedAt` is on or after `since`
   * 2. ids are unique
   * 3. lat in [-90, 90], lon in [-180, 180]
   * 4. timestamps parse as ISO dates
   * 5. `status: 'airborne'` implies `to === null && landedAt === null`
   * 6. `sourceUrl` is `https:` or null
   * 7. carries only readAt and the flights' domain fields
   * 8. readAt is when the flights were read, an ISO 8601 UTC timestamp
   * 9. throws on upstream failure; never returns partial data silently
   */
  fetchFlights(since: Date): Promise<FlightLog>;
}

export interface PlaceResolver {
  resolve(name: string): Place | null;
}

export interface JetQuery {
  snapshot(): Promise<JetSnapshot>;
}
