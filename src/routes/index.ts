import type * as express from 'express';
import type { DogeQuery } from '../doge/ports';
import type { HypeQuery } from '../hype/ports';
import type { JetQuery } from '../jet/ports';
import { type Teaser, toTeaser } from '../jet/teaser';
import type { NewsQuery } from '../news/ports';
import type { StarlinkQuery } from '../starlink/ports';
import * as docsRoutes from './docs';
import * as dogeRoutes from './doge';
import * as health from './health';
import * as hypeRoutes from './hype';
import * as jetRoutes from './jet';
import * as newsRoutes from './news';
import * as starlinkRoutes from './starlink';

const TEASER_WAIT_MS = 300;

const teaserWithin = async (
  jet: JetQuery,
  ms: number
): Promise<Teaser | null> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), ms);
  });

  try {
    const snapshot = await Promise.race([jet.snapshot(), timeout]);

    return snapshot ? toTeaser(snapshot) : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
};

export type RouteDeps = {
  jet: JetQuery;
  hype: HypeQuery;
  doge: DogeQuery;
  news: NewsQuery;
  starlink: StarlinkQuery;
};

export const register = (
  app: express.Application,
  { jet, hype, doge, news, starlink }: RouteDeps
) => {
  let lastTeaser: Teaser | null = null;

  app.get('/', async (_req, res) => {
    lastTeaser = (await teaserWithin(jet, TEASER_WAIT_MS)) ?? lastTeaser;
    res.render('index', { teaser: lastTeaser });
  });

  newsRoutes.register(app, news);
  health.register(app);
  jetRoutes.register(app, jet);
  hypeRoutes.register(app, hype);
  dogeRoutes.register(app, doge);
  starlinkRoutes.register(app, starlink);
  docsRoutes.register(app);
};
