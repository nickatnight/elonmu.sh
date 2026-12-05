import { describe, expect, it } from 'bun:test';
import type { HttpConfig } from '../src/http-config';
import { createStarlinkModule } from '../src/starlink/index';
import { GP_URL } from '../src/starlink/sources/celestrak/celestrak-orbit-source';
import { SATCAT_URL } from '../src/starlink/sources/celestrak/celestrak-reentry-source';
import { warmUp } from '../src/warm-up';
import { FakeClock, FakeLogger } from './fakes';
import gpCapture from './fixtures/celestrak-starlink-gp.json';
import satcatCapture from './fixtures/celestrak-starlink-satcat.json';
import { failingJet, sampleJet } from './jet/fakes';
import { failingStarlink } from './starlink/fakes';

const captures: Record<string, unknown> = {
  [GP_URL]: gpCapture,
  [SATCAT_URL]: satcatCapture
};

const recordingGet = () => {
  const requests: { url: string; config: HttpConfig }[] = [];
  const get = async (url: string, config: HttpConfig) => {
    requests.push({ url, config });

    return { data: captures[url] };
  };

  return { get, requests };
};

describe('warmUp for jet', () => {
  it('loads a snapshot once at startup', async () => {
    let calls = 0;
    const jet = sampleJet();
    const counting = {
      snapshot: () => {
        calls++;

        return jet.snapshot();
      }
    };

    await warmUp('jet', counting, new FakeLogger());
    expect(calls).toBe(1);
  });

  it('logs a failed warm-up as a warning instead of throwing', async () => {
    const logger = new FakeLogger();

    await expect(warmUp('jet', failingJet(), logger)).resolves.toBeUndefined();
    expect(logger.warnings).toHaveLength(1);
    expect(logger.warnings[0].msg).toContain('warm-up');
  });
});

describe('warmUp for starlink', () => {
  it('loads both catalogues, so the first visitor makes no CelesTrak call', async () => {
    const { get, requests } = recordingGet();
    const starlink = createStarlinkModule({
      get,
      clock: new FakeClock('2026-10-30T04:30:00.000Z')
    });

    await warmUp('starlink', starlink, new FakeLogger());
    await starlink.snapshot();
    expect(requests.map((r) => r.url)).toEqual([GP_URL, SATCAT_URL]);
  });

  it('warns and carries on when CelesTrak is down at start', async () => {
    const logger = new FakeLogger();

    await expect(
      warmUp('starlink', failingStarlink(), logger)
    ).resolves.toBeUndefined();
    expect(logger.warnings).toEqual([
      {
        msg: 'starlink: warm-up failed, will retry on the first request',
        meta: { error: 'celestrak down' }
      }
    ]);
  });
});
