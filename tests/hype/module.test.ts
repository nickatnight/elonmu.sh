import { describe, expect, it } from 'bun:test';
import pkg from '../../package.json';
import type { HttpConfig } from '../../src/http-config';
import { createHypeModule } from '../../src/hype/index';
import { FakeClock, FakeLogger } from '../fakes';
import capture from '../fixtures/wikimedia-pageviews.json';

describe('createHypeModule', () => {
  it('calls Wikimedia with a descriptive User-Agent, a 10 s timeout, a 1 MB cap and no redirects', async () => {
    const requests: { url: string; config: HttpConfig }[] = [];
    const get = async (url: string, config: HttpConfig) => {
      requests.push({ url, config });

      return { data: capture };
    };
    const hype = createHypeModule({
      get,
      clock: new FakeClock('2026-10-27T09:12:44.000Z')
    });

    const series = await hype.series();

    expect(requests).toEqual([
      {
        url: 'https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/en.wikipedia/all-access/user/Elon_Musk/daily/20251027/20261026',
        config: {
          timeout: 10_000,
          maxContentLength: 1_000_000,
          maxRedirects: 0,
          headers: {
            'User-Agent': `elonmu.sh/${pkg.version} (https://github.com/nickatnight/elonmu.sh)`
          }
        }
      }
    ]);
    expect(series.days).toHaveLength(365);
  });

  it('sends the refresh-failure warning to the injected logger', async () => {
    const logger = new FakeLogger();
    const hype = createHypeModule({
      get: async () => {
        throw new Error('wikimedia down');
      },
      clock: new FakeClock('2026-10-27T09:12:44.000Z'),
      logger
    });

    await expect(hype.series()).rejects.toThrow('wikimedia down');
    expect(logger.warnings).toEqual([
      {
        msg: 'hype: refresh failed, no data to serve',
        meta: { error: 'wikimedia down' }
      }
    ]);
  });

  describe('updatedAt', () => {
    const TTL = 4 * 60 * 60_000;
    const READ_AT = '2026-10-27T09:12:44.000Z';

    const setup = () => {
      const clock = new FakeClock(READ_AT);
      const wikimedia = { failing: false };
      const hype = createHypeModule({
        get: async () => {
          if (wikimedia.failing) throw new Error('wikimedia down');

          return { data: capture };
        },
        clock,
        logger: new FakeLogger()
      });

      return { clock, wikimedia, hype };
    };

    it('stays at the read time while the views are cached', async () => {
      const { clock, hype } = setup();

      await hype.series();
      clock.advance(TTL - 1);
      expect((await hype.series()).updatedAt).toBe(READ_AT);
    });

    it('stays at the read time while Wikimedia is down and stale views are served', async () => {
      const { clock, wikimedia, hype } = setup();

      await hype.series();
      clock.advance(TTL);
      wikimedia.failing = true;
      expect((await hype.series()).updatedAt).toBe(READ_AT);
    });

    it('moves to the new read time once the cache refreshes', async () => {
      const { clock, hype } = setup();

      await hype.series();
      clock.advance(TTL);
      expect((await hype.series()).updatedAt).toBe('2026-10-27T13:12:44.000Z');
    });
  });
});
