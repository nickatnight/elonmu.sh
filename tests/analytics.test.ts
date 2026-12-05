import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import { type AppDeps, createApp } from '../src/app';
import { sampleDoge } from './doge/fakes';
import { startTestServer, type TestServer } from './helpers';
import { sampleHype } from './hype/fakes';
import { sampleJet } from './jet/fakes';
import { sampleNews } from './news/fakes';
import { sampleStarlink } from './starlink/fakes';

const PAGES = ['/', '/jet', '/news', '/hype', '/doge', '/starlink', '/docs'];
const UMAMI_SCRIPT = /<script[^>]*cloud\.umami\.is[^>]*><\/script>/g;

const serve = (deps: AppDeps = {}): Promise<TestServer> =>
  startTestServer(
    createApp({
      jet: sampleJet(),
      hype: sampleHype(),
      doge: sampleDoge(),
      news: sampleNews(),
      starlink: sampleStarlink(),
      ...deps
    })
  );

let untracked: TestServer;
let tracked: TestServer;

beforeAll(async () => {
  untracked = await serve();
  tracked = await serve({ umamiWebsiteId: 'site-123' });
});

afterAll(async () => {
  await untracked.close();
  await tracked.close();
});

describe('without a Umami website ID', () => {
  it.each(PAGES)('%s mentions umami nowhere', async (path) => {
    const res = await fetch(`${untracked.url}${path}`);

    expect(await res.text()).not.toContain('umami');
    expect(res.headers.get('content-security-policy')).not.toContain('umami');
  });
});

describe('with a Umami website ID', () => {
  it.each(PAGES)(
    '%s loads the Umami script once, with the ID',
    async (path) => {
      const html = await (await fetch(`${tracked.url}${path}`)).text();

      expect(html.match(UMAMI_SCRIPT)).toEqual([
        '<script defer src="https://cloud.umami.is/script.js" data-website-id="site-123"></script>'
      ]);
    }
  );

  it('adds only the Umami script and event origins to the CSP', async () => {
    const csp = async (server: TestServer): Promise<string | null> =>
      (await fetch(`${server.url}/`)).headers.get('content-security-policy');
    const without = await csp(untracked);

    expect(await csp(tracked)).toBe(
      (without ?? '')
        .replace(
          "script-src 'self'",
          "script-src 'self' https://cloud.umami.is"
        )
        .replace(
          "connect-src 'self'",
          "connect-src 'self' https://gateway.umami.is"
        )
    );
  });

  it('HTML-escapes the ID', async () => {
    const server = await serve({ umamiWebsiteId: 'x"><b>y' });
    const html = await (await fetch(`${server.url}/`)).text();

    await server.close();

    expect(html).not.toContain('<b>y');
    expect(html).toContain('data-website-id="x&#34;&gt;&lt;b&gt;y"');
  });
});
