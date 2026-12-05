import { describe, expect, it } from 'bun:test';
import { type Flight, flightTime } from '../../src/jet/domain';
import type { FlightSource } from '../../src/jet/ports';

export type ContractSubject = {
  make: () => FlightSource;
  makeFailing: () => FlightSource;
  since: Date;
};

const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

const isIsoUtc = (value: string): boolean =>
  ISO_UTC.test(value) && new Date(value).toISOString() === value;

const isIsoDate = (value: string): boolean =>
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/.test(
    value
  ) && !Number.isNaN(Date.parse(value));

export const assertFlightShape = (flights: Flight[]): void => {
  expect(new Set(flights.map((f) => f.id)).size).toBe(flights.length);

  for (const f of flights) {
    for (const place of [f.from, f.to]) {
      if (!place) continue;

      expect(place.lat).toBeGreaterThanOrEqual(-90);
      expect(place.lat).toBeLessThanOrEqual(90);
      expect(place.lon).toBeGreaterThanOrEqual(-180);
      expect(place.lon).toBeLessThanOrEqual(180);
    }

    for (const at of [f.departedAt, f.landedAt]) {
      if (at !== null) expect(isIsoDate(at)).toBe(true);
    }

    if (f.status === 'airborne') {
      expect(f.to).toBeNull();
      expect(f.landedAt).toBeNull();
    }

    if (f.sourceUrl !== null) expect(f.sourceUrl).toStartWith('https://');
  }
};

export const describeFlightSource = (
  name: string,
  subject: ContractSubject
): void => {
  describe(`${name} meets the FlightSource contract`, () => {
    it('1. returns only flights on or after `since`', async () => {
      const { since } = subject;
      const { flights: all } = await subject.make().fetchFlights(new Date(0));
      const { flights: recent } = await subject.make().fetchFlights(since);

      expect(recent.length).toBeGreaterThan(0);
      expect(recent.length).toBeLessThan(all.length);

      for (const f of recent) {
        const at = flightTime(f);

        expect(at).not.toBeNull();
        expect(Date.parse(at as string)).toBeGreaterThanOrEqual(
          since.getTime()
        );
      }
    });

    it('2–6. returns unique ids, valid coordinates, ISO times, consistent airborne flights and https links', async () => {
      const { flights } = await subject.make().fetchFlights(new Date(0));

      expect(flights.length).toBeGreaterThan(0);
      assertFlightShape(flights);
    });

    it('7. carries only the domain fields', async () => {
      const log = await subject.make().fetchFlights(new Date(0));

      expect(Object.keys(log).sort()).toEqual(['flights', 'readAt']);

      for (const f of log.flights)
        expect(Object.keys(f).sort()).toEqual([
          'departedAt',
          'durationMin',
          'from',
          'fuel',
          'id',
          'landedAt',
          'sourceUrl',
          'status',
          'tail',
          'to'
        ]);
    });

    it('8. says when the flights were read, as an ISO 8601 UTC timestamp', async () => {
      const { readAt } = await subject.make().fetchFlights(subject.since);

      expect(isIsoUtc(readAt)).toBe(true);
    });

    it('9. throws when the upstream fails', async () => {
      await expect(
        subject.makeFailing().fetchFlights(subject.since)
      ).rejects.toThrow();
    });
  });
};
