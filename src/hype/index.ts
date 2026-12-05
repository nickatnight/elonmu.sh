import axios from 'axios';
import { type GetJson, type HttpConfig, USER_AGENT } from '../http-config';
import type { Clock, HttpGet, Logger } from '../ports';
import { consoleLogger, systemClock } from '../system';
import { CachedPageviewSource } from './cached-pageview-source';
import { HypeService } from './hype.service';
import type { HypeQuery } from './ports';
import { WikimediaPageviewSource } from './sources/wikimedia/wikimedia-pageview-source';

// Wikimedia's API policy asks every client for a descriptive User-Agent
// with contact details, and may block clients that send none.
const WIKIMEDIA_CONFIG: HttpConfig = {
  timeout: 10_000,
  maxContentLength: 1_000_000,
  maxRedirects: 0,
  headers: {
    'User-Agent': USER_AGENT
  }
};

export const createHypeModule = ({
  get = axios.get,
  clock = systemClock,
  logger = consoleLogger
}: {
  get?: GetJson;
  clock?: Clock;
  logger?: Logger;
} = {}): HypeQuery => {
  const http: HttpGet = async <T>(url: string) =>
    (await get(url, WIKIMEDIA_CONFIG)).data as T;

  return new HypeService(
    new CachedPageviewSource(
      new WikimediaPageviewSource({ http, clock }),
      clock,
      logger
    ),
    clock
  );
};
