import config from 'config';
import NodeCache from 'node-cache';
import {responseStatus} from 'client/common/civilServiceRequest';
import {HTTPError} from '../../../HttpError';

export class ReferenceDataCache<T> {
  // CivilServiceClient copies the rows before returning them to callers.
  private readonly values = new NodeCache({useClones: false});
  private readonly pending = new Map<string, Set<Promise<T[]>>>();

  constructor(
    private readonly ttlSetting: string,
    private readonly readItem: (row: Record<string, unknown>) => T | undefined,
    private readonly options: {retrySharedEmpty?: boolean; isCacheable?: (list: T[]) => boolean} = {},
  ) {}

  private parseList(data: unknown): T[] {
    if (Array.isArray(data)) {
      const items = data.map(row => row !== null && typeof row === 'object' ? this.readItem(row) : undefined);
      if (items.every(item => item !== undefined)) {
        return items;
      }
    }
    const error = new HTTPError('Invalid reference data returned by Civil Service');
    error.status = 502;
    throw error;
  }

  private async refresh(baseUrl: string, ttlSeconds: number, loadList: () => Promise<T[]>): Promise<T[]> {
    const requests = this.pending.get(baseUrl) ?? new Set<Promise<T[]>>();
    const request = loadList();
    requests.add(request);
    this.pending.set(baseUrl, requests);
    try {
      const list = await request;
      const isCacheable = this.options.isCacheable?.(list) ?? (list.length > 0);
      if (isCacheable && this.pending.get(baseUrl) === requests) {
        this.values.set(baseUrl, list, ttlSeconds);
        this.pending.delete(baseUrl);
      }
      return list;
    } finally {
      requests.delete(request);
      if (requests.size === 0 && this.pending.get(baseUrl) === requests) {
        this.pending.delete(baseUrl);
      }
    }
  }

  async getOrLoad(baseUrl: string, load: () => Promise<unknown>, canShare: boolean): Promise<T[]> {
    const loadList = async () => this.parseList(await load());
    const ttlSeconds = canShare ? config.get<number>(this.ttlSetting) : 0;
    if (!Number.isFinite(ttlSeconds) || ttlSeconds <= 0) {
      return loadList();
    }

    const cached = this.values.get<T[]>(baseUrl);
    if (cached) {
      return cached;
    }

    const pending = this.pending.get(baseUrl)?.values().next().value;
    if (pending) {
      try {
        const list = await pending;
        if (list.length || !this.options.retrySharedEmpty) {
          return list;
        }
      } catch (error) {
        const status = responseStatus(error);
        if (status !== 401 && status !== 403) {
          // The original Axios error may contain the first caller's bearer token.
          const sharedError = new HTTPError('Unable to load Civil Service reference data');
          sharedError.status = status ?? 500;
          throw sharedError;
        }
      }
      // Retry with this caller's token even if another retry has already filled the cache.
      if (this.values.has(baseUrl)) {
        return loadList();
      }
    }

    return this.refresh(baseUrl, ttlSeconds, loadList);
  }
}
