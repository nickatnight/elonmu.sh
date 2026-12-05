import type { JetQuery } from './jet/ports';
import type { Logger } from './ports';
import type { StarlinkQuery } from './starlink/ports';
import { consoleLogger } from './system';

export const warmUp = async (
  label: string,
  query: { snapshot(): Promise<unknown> },
  log: Logger = consoleLogger
): Promise<void> => {
  try {
    await query.snapshot();
  } catch (err) {
    log.warn(`${label}: warm-up failed, will retry on the first request`, {
      error: err instanceof Error ? err.message : String(err)
    });
  }
};

export const warmUpCaches = async (
  { jet, starlink }: { jet: JetQuery; starlink: StarlinkQuery },
  env: Record<string, string | undefined>
): Promise<void> => {
  const warming = [warmUp('jet', jet)];

  if (env.SKIP_STARLINK_WARM_UP !== '1')
    warming.push(warmUp('starlink', starlink));

  await Promise.all(warming);
};
