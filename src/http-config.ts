import { version } from '../package.json';

export const USER_AGENT = `elonmu.sh/${version} (https://github.com/nickatnight/elonmu.sh)`;

export type HttpConfig = {
  timeout: number;
  maxRedirects: 0;
  maxContentLength?: number;
  headers?: Record<string, string>;
};

export type GetJson = (
  url: string,
  config: HttpConfig
) => Promise<{ data: unknown }>;
