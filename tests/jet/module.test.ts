import { describe, expect, it } from 'bun:test';
import axios from 'axios';
import { createJetModule } from '../../src/jet/index';
import { FakeClock, FakeLogger } from '../fakes';
import { serveRedirect } from '../helpers';

const deps = () => ({
  clock: new FakeClock('2026-11-04T12:00:00.000Z'),
  logger: new FakeLogger()
});

describe('createJetModule', () => {
  it('calls Bluesky with a 10 s timeout and no redirects', async () => {
    const requests: { url: string; config: unknown }[] = [];
    const jet = createJetModule({
      ...deps(),
      get: async (url, config) => {
        requests.push({ url, config });

        return { data: { feed: [] } };
      }
    });

    await jet.snapshot();
    expect(requests).toEqual([
      {
        url: 'https://public.api.bsky.app/xrpc/app.bsky.feed.getAuthorFeed?actor=elonjet.net&limit=100',
        config: { timeout: 10_000, maxRedirects: 0 }
      }
    ]);
  });

  it('fails on a Bluesky redirect with nothing cached, and never follows it', async () => {
    const upstream = serveRedirect({ feed: [] });

    try {
      const jet = createJetModule({
        ...deps(),
        get: (_url, config) => axios.get(upstream.url, config)
      });

      await expect(jet.snapshot()).rejects.toMatchObject({
        response: { status: 302 }
      });
      expect(upstream.hits).toEqual(['/moved']);
    } finally {
      await upstream.stop();
    }
  });

  describe('updatedAt', () => {
    const READ_AT = '2026-11-04T12:00:00.000Z';

    const setup = () => {
      const clock = new FakeClock(READ_AT);
      const bluesky = { failing: false };
      const jet = createJetModule({
        clock,
        logger: new FakeLogger(),
        get: async () => {
          if (bluesky.failing) throw new Error('bsky down');

          return { data: { feed: [] } };
        }
      });

      return { clock, bluesky, jet };
    };

    it('stays at the read time while the flights are cached', async () => {
      const { clock, jet } = setup();

      await jet.snapshot();
      clock.advance(3 * 60_000);
      expect((await jet.snapshot()).updatedAt).toBe(READ_AT);
    });

    it('stays at the read time while Bluesky is down and stale flights are served', async () => {
      const { clock, bluesky, jet } = setup();

      await jet.snapshot();
      clock.advance(5 * 60_000);
      bluesky.failing = true;
      expect((await jet.snapshot()).updatedAt).toBe(READ_AT);
    });

    it('moves to the new read time once the cache refreshes', async () => {
      const { clock, jet } = setup();

      await jet.snapshot();
      clock.advance(5 * 60_000);
      expect((await jet.snapshot()).updatedAt).toBe('2026-11-04T12:05:00.000Z');
    });
  });
});
