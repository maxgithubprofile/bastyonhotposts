// Запрос gethotposts к прокси Bastyon: все прокси опрашиваются параллельно,
// побеждает первый успешный ответ, остальные запросы отменяются.

const PERIOD_MINUTES = '1440'; // сутки
const COUNT = '30'; // нода игнорирует count и всегда отдаёт 30

class ProxyError extends Error {}

/** Один запрос к одному прокси с таймаутом. Бросает ошибку, если ответ негодный. */
async function requestOnce(proxy, method, parameters, timeoutMs, outerSignal) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(new ProxyError(`timeout ${timeoutMs} ms`)), timeoutMs);
  const onOuterAbort = () => ctrl.abort(outerSignal.reason);
  outerSignal?.addEventListener('abort', onOuterAbort, { once: true });
  try {
    const res = await fetch(`${proxy.replace(/\/$/, '')}/rpc/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ method, parameters }),
      signal: ctrl.signal,
    });
    if (!res.ok) throw new ProxyError(`HTTP ${res.status}`);
    const json = await res.json();
    if (json?.result !== 'success') throw new ProxyError(`result=${json?.result}`);
    if (!Array.isArray(json.data) || json.data.length === 0) throw new ProxyError('empty data');
    return json;
  } catch (err) {
    if (ctrl.signal.aborted && ctrl.signal.reason instanceof Error) throw ctrl.signal.reason;
    throw err;
  } finally {
    clearTimeout(timer);
    outerSignal?.removeEventListener('abort', onOuterAbort);
  }
}

/** Один прокси: первая попытка и до `retries` повторов. */
async function requestWithRetries(proxy, method, parameters, { timeoutMs, retries }, signal, log) {
  let lastErr;
  for (let attempt = 0; attempt <= retries; attempt++) {
    if (signal.aborted) throw signal.reason;
    try {
      return await requestOnce(proxy, method, parameters, timeoutMs, signal);
    } catch (err) {
      if (signal.aborted) throw err;
      lastErr = err;
      log(`  ${proxy}: попытка ${attempt + 1} не удалась: ${err.message}`);
    }
  }
  throw lastErr;
}

/**
 * Возвращает горячие посты за сутки для языка.
 * @returns {Promise<{posts: object[], proxy: string, node: string|undefined, ms: number}>}
 */
export async function fetchHotPosts(lang, config, { log = console.log, offset = 0 } = {}) {
  const { proxies, method = 'gethotposts' } = config;
  const opts = { timeoutMs: config.fetch?.timeoutMs ?? 10000, retries: config.fetch?.retries ?? 2 };
  if (!proxies?.length) throw new Error('Список прокси пуст');

  const parameters = [COUNT, PERIOD_MINUTES, String(offset), lang];
  const winner = new AbortController();
  const started = Date.now();

  try {
    const { json, proxy } = await Promise.any(
      proxies.map(async (proxy) => ({
        proxy,
        json: await requestWithRetries(proxy, method, parameters, opts, winner.signal, log),
      })),
    );
    const ms = Date.now() - started;
    log(`[${lang}] ответил ${proxy} за ${ms} мс, постов: ${json.data.length}`);
    return { posts: json.data, proxy, node: json.node, ms };
  } catch (err) {
    if (err instanceof AggregateError) {
      const reasons = err.errors.map((e, i) => `${proxies[i]}: ${e.message}`).join('; ');
      throw new Error(`[${lang}] все прокси недоступны: ${reasons}`);
    }
    throw err;
  } finally {
    winner.abort(new Error('другой прокси ответил раньше'));
  }
}
