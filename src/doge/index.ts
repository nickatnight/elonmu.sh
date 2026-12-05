import axios from 'axios';
import { type GetJson, type HttpConfig, USER_AGENT } from '../http-config';
import type { Clock, HttpGet, Logger } from '../ports';
import { consoleLogger, systemClock } from '../system';
import { CachedPriceSource } from './cached-price-source';
import { DogeService } from './doge.service';
import type { DogeQuery } from './ports';
import { CoinGeckoPriceSource } from './sources/coingecko/coingecko-price-source';

const COINGECKO_CONFIG: HttpConfig = {
  timeout: 10_000,
  maxContentLength: 64 * 1024,
  maxRedirects: 0,
  headers: {
    'User-Agent': USER_AGENT
  }
};

export const createDogeModule = ({
  get = axios.get,
  clock = systemClock,
  logger = consoleLogger
}: {
  get?: GetJson;
  clock?: Clock;
  logger?: Logger;
} = {}): DogeQuery => {
  const http: HttpGet = async <T>(url: string) =>
    (await get(url, COINGECKO_CONFIG)).data as T;

  return new DogeService(
    new CachedPriceSource(new CoinGeckoPriceSource({ http }), clock, logger)
  );
};
