import type {
  SearchParams,
  SearchQuery,
  UniformSearchResponse,
  UniformSearchResult,
  UserChannelPreferences,
} from '@lobechat/types';
import type { Crawler, CrawlImplType, CrawlUniformResult } from '@lobechat/web-crawler';
import debug from 'debug';
import pMap from 'p-map';

import { toolsEnv } from '@/envs/tools';

import { type SearchImplType, type SearchServiceImpl } from './impls';
import { createSearchServiceImpl } from './impls';

const DEFAULT_CRAWL_CONCURRENCY = 3;
const DEFAULT_CRAWLER_RETRY = 1;
/**
 * Reported when every provider the deployment enabled answered with an error.
 * Provider error messages are never appended: they carry API keys and upstream
 * response bodies (see the sanitization test).
 */
const SEARCH_PROVIDERS_FAILED =
  'Web search failed because all configured providers returned errors';

/**
 * Reported when no provider is configured at all — the state a default
 * deployment is in before anyone sets `SEARCH_PROVIDERS` with that provider's
 * API key, or `SEARXNG_URL`. Before this, such a deployment also answered
 * "all configured providers returned errors", which reads as a provider
 * outage: models retried the same search for several turns, and nobody could
 * tell from the message that web search was simply never set up.
 */
export const SEARCH_NO_PROVIDER_CONFIGURED =
  "Web search is unavailable: this deployment has no search provider configured. Retrying will not help. Tell the user that a search provider has to be configured on the server (SEARCH_PROVIDERS plus that provider's API key, or SEARXNG_URL for a self-hosted SearXNG). If you already know the page you need, fetch it directly with the crawl tool instead.";
const log = debug('lobe-oom:web-browsing:search-service');

/**
 * Built-in crawler impl order applied when `CRAWLER_IMPLS` is not configured.
 *
 * Intentional copy of `DEFAULT_CRAWL_IMPLS` from `@lobechat/web-crawler`: the
 * search service only loads `@lobechat/web-crawler` lazily inside `crawlPages`,
 * so importing this value eagerly would pull the whole crawler module graph
 * into every request path. Drift between the two is guarded by a test that
 * asserts equality against the package export.
 */
export const DEFAULT_CRAWLER_IMPLS = ['jina', 'naive', 'search1api', 'browserless'];

/**
 * Search provider order applied when `SEARCH_PROVIDERS` is not configured.
 *
 * Mirrors the runtime default: when no provider is enabled via env, the service
 * falls back to a single SearXNG provider (see `createSearchServiceImpl`'s
 * default `type` of `SearchImplType.SearXNG`). Keeping this list in sync with
 * that default guarantees the settings page shows exactly the channels the
 * runtime can actually use.
 */
export const DEFAULT_SEARCH_IMPLS = ['searxng'];

const parseImplEnv = (envString: string = '') => {
  // Handle full-width commas and extra whitespace
  const envValue = envString.replaceAll('，', ',').trim();
  return envValue
    .split(',')
    .map((impl) => impl.trim())
    .filter(Boolean);
};

/**
 * Resolve the effective ordered channel list from a user's preferred order
 * intersected with the server-enabled set.
 *
 * - The user's order is authoritative for priority: only ids present in the
 *   enabled set are kept, in the user's order.
 * - When the user has no preference, or the intersection is empty (e.g. all
 *   preferred ids are unknown/disabled), fall back to the server default order
 *   (`enabledOrder`) unchanged — so an unconfigured user behaves exactly as before.
 */
export const resolveOrderedChannels = (
  userOrder: string[] | undefined,
  enabledOrder: string[],
): string[] => {
  if (!userOrder?.length) return enabledOrder;

  const enabledSet = new Set(enabledOrder);
  const filtered = userOrder.filter((id) => enabledSet.has(id));

  return filtered.length > 0 ? filtered : enabledOrder;
};

export interface SearchServiceOptions {
  /**
   * User-level ordered channel preferences (search providers / crawler impls).
   * Each list is intersected with the server-enabled set and reordered by the
   * user's priority; missing or fully-filtered lists fall back to the env order.
   */
  userChannels?: UserChannelPreferences;
}

const buildSearchParams = ({
  searchCategories,
  searchEngines,
  searchTimeRange,
}: SearchParams): SearchParams | undefined => {
  const params: SearchParams = {};

  if (searchCategories?.length) {
    params.searchCategories = searchCategories;
  }

  if (searchEngines?.length) {
    params.searchEngines = searchEngines;
  }

  if (searchTimeRange && searchTimeRange !== 'anytime') {
    params.searchTimeRange = searchTimeRange;
  }

  return Object.keys(params).length > 0 ? params : undefined;
};

const getMemorySnapshot = () => {
  if (typeof process === 'undefined' || typeof process.memoryUsage !== 'function') {
    return 'non-node';
  }

  const { heapUsed, rss } = process.memoryUsage();

  return `rss=${(rss / 1024 / 1024).toFixed(1)}MB heap=${(heapUsed / 1024 / 1024).toFixed(1)}MB`;
};

/**
 * Search service class
 * Uses different implementations for different search operations
 */
export class SearchService {
  private searchImpList: SearchServiceImpl[];
  private userChannels?: UserChannelPreferences;

  private get crawlerOptions(): { impls: string[]; urlRuleImpls?: string[] } {
    const enabledFromEnv = parseImplEnv(toolsEnv.CRAWLER_IMPLS);

    // No user preference → preserve current behavior exactly: forward the env
    // list as-is (possibly empty, letting `Crawler` apply its own defaults).
    if (!this.userChannels?.crawlerImpls?.length) return { impls: enabledFromEnv };

    // When crawler impls aren't configured via env, the effective enabled set
    // is the Crawler's built-in default order — intersect against that so a
    // user preference still resolves in a default deployment.
    const enabledSet = enabledFromEnv.length > 0 ? enabledFromEnv : DEFAULT_CRAWLER_IMPLS;

    return {
      impls: resolveOrderedChannels(this.userChannels.crawlerImpls, enabledSet),
      // URL rules (PDF, YouTube, ...) keep choosing from every server-enabled
      // impl, even ones the user disabled: the user order only applies to URLs
      // no rule matches, so rule-specific crawl quality does not regress.
      urlRuleImpls: enabledSet,
    };
  }

  private get crawlerImpls() {
    return this.crawlerOptions.impls;
  }

  private get crawlConcurrency() {
    return toolsEnv.CRAWL_CONCURRENCY ?? DEFAULT_CRAWL_CONCURRENCY;
  }

  private get crawlerRetry() {
    return toolsEnv.CRAWLER_RETRY ?? DEFAULT_CRAWLER_RETRY;
  }

  constructor(options: SearchServiceOptions = {}) {
    this.userChannels = options.userChannels;

    const impls = this.searchImpls;
    this.searchImpList =
      impls.length > 0
        ? impls.map((impl) => createSearchServiceImpl(impl))
        : [createSearchServiceImpl()];
  }

  /**
   * Whether at least one of the providers in use has what it needs to run.
   * A provider that does not report its configuration state counts as
   * configured, so an unknown provider never turns a real outage into
   * "nothing is configured".
   */
  private get hasConfiguredProvider(): boolean {
    return this.searchImpList.some((impl) => impl.isConfigured?.() ?? true);
  }

  /**
   * Server-enabled channel candidates in env default order, for the client to
   * render a channel-ordering picker. Returns objects (rather than bare ids) to
   * leave room for future per-channel metadata. Both lists fall back to their
   * built-in runtime defaults when the corresponding env (`SEARCH_PROVIDERS` /
   * `CRAWLER_IMPLS`) is not configured, so the picker shows exactly what the
   * runtime would actually use.
   */
  static getAvailableChannels(): {
    crawlerImpls: { id: string }[];
    searchProviders: { id: string }[];
  } {
    const enabledProviders = parseImplEnv(toolsEnv.SEARCH_PROVIDERS);
    // Match the runtime default (single SearXNG provider) when unconfigured, so
    // the settings page never shows "no channels available" while search still works.
    const searchProviders = enabledProviders.length > 0 ? enabledProviders : DEFAULT_SEARCH_IMPLS;
    const enabledCrawlers = parseImplEnv(toolsEnv.CRAWLER_IMPLS);
    const crawlerImpls = enabledCrawlers.length > 0 ? enabledCrawlers : DEFAULT_CRAWLER_IMPLS;

    return {
      crawlerImpls: crawlerImpls.map((id) => ({ id })),
      searchProviders: searchProviders.map((id) => ({ id })),
    };
  }

  async crawlPages(input: { impls?: CrawlImplType[]; urls: string[] }) {
    try {
      if (log.enabled) {
        log(
          'crawlPages:start urls=%d impls=%s mem=%s',
          input.urls.length,
          (input.impls || this.crawlerImpls).join(',') || '-',
          getMemorySnapshot(),
        );
      }
    } catch {
      // Diagnostic logging must not interrupt a crawl.
    }

    const { Crawler } = await import('@lobechat/web-crawler');
    const crawler = new Crawler(this.crawlerOptions);

    const results = await pMap(
      input.urls,
      async (url) => {
        return await this.crawlWithRetry(crawler, url, input.impls);
      },
      { concurrency: this.crawlConcurrency },
    );

    return { results };
  }

  private async crawlWithRetry(
    crawler: Crawler,
    url: string,
    impls?: CrawlImplType[],
  ): Promise<CrawlUniformResult> {
    const maxAttempts = this.crawlerRetry + 1;
    let lastResult: CrawlUniformResult | undefined;
    let lastError: Error | undefined;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        const result = await crawler.crawl({ impls, url });
        try {
          if (log.enabled) {
            log('crawlWithRetry:result crawler=%s mem=%s', result.crawler, getMemorySnapshot());
          }
        } catch {
          // Diagnostic logging must not interrupt a crawl.
        }
        lastResult = result;

        if (!this.isFailedCrawlResult(result)) {
          return result;
        }

        // Dead link / invalid URL / resource file / rejected request: a retry is the
        // same billed request with the same authoritative answer.
        if (!this.isRetryableCrawlResult(result)) {
          return result;
        }
      } catch (error) {
        lastError = error as Error;
      }
    }

    if (lastResult) {
      return lastResult;
    }

    return {
      crawler: 'unknown',
      data: {
        content: `Fail to crawl the page. Error type: ${lastError?.name || 'UnknownError'}, error message: ${lastError?.message}`,
        errorMessage: lastError?.message,
        errorType: lastError?.name || 'UnknownError',
      },
      originalUrl: url,
    };
  }

  /**
   * A successful crawl result always includes `contentType` (e.g. 'text', 'json')
   * in `result.data`, while a failed result contains `errorType`/`errorMessage` instead.
   */
  private isFailedCrawlResult(result: CrawlUniformResult): boolean {
    return !('contentType' in result.data);
  }

  private isRetryableCrawlResult(result: CrawlUniformResult): boolean {
    return !('retryable' in result.data) || result.data.retryable !== false;
  }

  private get searchImpls() {
    const enabledFromEnv = parseImplEnv(toolsEnv.SEARCH_PROVIDERS);

    // No user preference → preserve current behavior exactly: forward the env
    // list as-is (possibly empty, letting the constructor apply its own default).
    if (!this.userChannels?.searchProviders?.length) return enabledFromEnv as SearchImplType[];

    // When search providers aren't configured via env, the effective enabled set
    // is the runtime's built-in default (SearXNG) — intersect against that so a
    // user preference still resolves in a default deployment.
    const enabledSet = enabledFromEnv.length > 0 ? enabledFromEnv : DEFAULT_SEARCH_IMPLS;

    return resolveOrderedChannels(
      this.userChannels.searchProviders,
      enabledSet,
    ) as SearchImplType[];
  }

  /**
   * Query for search results using the specified impl
   */
  private async queryWithImpl(impl: SearchServiceImpl, query: string, params?: SearchParams) {
    try {
      return await impl.query(query, params);
    } catch (e) {
      console.error('[SearchService] query failed', {
        provider: impl.constructor.name || 'UnknownSearchImpl',
      });
      return {
        costTime: 0,
        errorDetail: (e as Error).message,
        query,
        resultNumbers: 0,
        results: [],
      };
    }
  }

  private async queryProvider(
    impl: SearchServiceImpl,
    query: string,
    params: SearchParams,
  ): Promise<UniformSearchResponse | undefined> {
    let currentParams = buildSearchParams({
      searchCategories: params.searchCategories,
      searchEngines: impl.useAutoSearchEngineSelection ? undefined : params.searchEngines,
      searchTimeRange: params.searchTimeRange,
    });
    let lastSuccessfulEmpty: UniformSearchResponse | undefined;

    while (true) {
      const data = await this.queryWithImpl(impl, query, currentParams);

      if (data.errorDetail) return undefined;
      if (data.results.length > 0) return data;

      lastSuccessfulEmpty = data;

      if (currentParams?.searchEngines?.length) {
        currentParams = buildSearchParams({
          searchCategories: params.searchCategories,
          searchTimeRange: params.searchTimeRange,
        });
        continue;
      }

      if (currentParams) {
        currentParams = undefined;
        continue;
      }

      return lastSuccessfulEmpty;
    }
  }

  private mergeSearchResponses(
    query: string,
    responses: UniformSearchResponse[],
  ): UniformSearchResponse {
    if (responses.length === 1) return responses[0];

    const results: UniformSearchResult[] = [];
    const resultIndexByUrl = new Map<string, number>();
    const maxResultCount = Math.max(0, ...responses.map((response) => response.results.length));

    // Interleave provider results so one noisy provider cannot crowd every
    // other source out of the 30-item prompt limit used by the web tool.
    for (let resultIndex = 0; resultIndex < maxResultCount; resultIndex++) {
      for (const response of responses) {
        const result = response.results[resultIndex];
        if (!result) continue;

        const resultKey = this.normalizeResultUrl(result.url);
        const existingIndex = resultIndexByUrl.get(resultKey);

        if (existingIndex === undefined) {
          resultIndexByUrl.set(resultKey, results.length);
          results.push({ ...result, engines: [...result.engines] });
          continue;
        }

        const existing = results[existingIndex];
        results[existingIndex] = {
          ...existing,
          content: existing.content || result.content,
          engines: [...new Set([...existing.engines, ...result.engines])],
          imgSrc: existing.imgSrc || result.imgSrc,
          publishedDate: existing.publishedDate || result.publishedDate,
          thumbnail: existing.thumbnail || result.thumbnail,
        };
      }
    }

    return {
      costTime: Math.max(0, ...responses.map((response) => response.costTime)),
      query,
      resultNumbers: results.length,
      results,
    };
  }

  private normalizeResultUrl(url: string) {
    try {
      const normalized = new URL(url);
      normalized.hash = '';

      const retainedSearchParams = new URLSearchParams();
      normalized.searchParams.forEach((value, key) => {
        if (!key.toLowerCase().startsWith('utm_')) retainedSearchParams.append(key, value);
      });
      normalized.search = retainedSearchParams.toString();

      return normalized.toString().replace(/\/$/, '');
    } catch {
      return url.trim().replace(/\/$/, '');
    }
  }

  /**
   * Query for search results (uses the first provider)
   */
  async query(query: string, params?: SearchParams) {
    return this.queryWithImpl(this.searchImpList[0], query, params);
  }

  async webSearch({ query, searchCategories, searchEngines, searchTimeRange }: SearchQuery) {
    try {
      if (log.enabled) {
        log(
          'webSearch:start providers=%d q=%d c=%d e=%d mem=%s',
          this.searchImpList.length,
          query.length,
          searchCategories?.length || 0,
          searchEngines?.length || 0,
          getMemorySnapshot(),
        );
      }
    } catch {
      // Diagnostic logging must not interrupt a search.
    }

    const responses = await Promise.all(
      this.searchImpList.map((impl) => {
        try {
          if (log.enabled) {
            log(
              'webSearch:impl impl=%s mem=%s',
              impl.constructor.name || 'UnknownSearchImpl',
              getMemorySnapshot(),
            );
          }
        } catch {
          // Diagnostic logging must not interrupt a search.
        }

        return this.queryProvider(impl, query, {
          searchCategories,
          searchEngines,
          searchTimeRange,
        });
      }),
    );
    const successfulResponses = responses.filter(
      (response): response is UniformSearchResponse => response !== undefined,
    );

    if (successfulResponses.length > 0) {
      return this.mergeSearchResponses(query, successfulResponses);
    }

    return {
      costTime: 0,
      errorDetail: this.hasConfiguredProvider
        ? SEARCH_PROVIDERS_FAILED
        : SEARCH_NO_PROVIDER_CONFIGURED,
      query,
      resultNumbers: 0,
      results: [],
    };
  }
}
