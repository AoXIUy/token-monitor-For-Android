import { MonitorModel } from '../model/monitorModel';
import type { MonitorStats, RecapHistoryPayload, SubscriptionRow } from '../types/monitor';

/** Map tracked client ids to the subscription provider id that bills them. */
const CLIENT_TO_SUBSCRIPTION_PROVIDER: Record<string, string> = {
  claude: 'claude',
  codex: 'codex',
  cursor: 'cursor',
  opencode: 'opencode',
  antigravity: 'antigravity',
  cline: 'cline',
  droid: 'factory',
  kimi: 'kimi',
  grok: 'grok',
  copilot: 'copilot',
  zed: 'zed',
  commandcode: 'commandcode',
  mimo: 'mimo',
  muse: 'muse',
  zai: 'zai',
  zcode: 'zai',
  kiro: 'kiro',
  workbuddy: 'workbuddy',
  codebuddy: 'workbuddy',
  qoder: 'qoder',
  qodercn: 'qoder',
  deepseek: 'deepseek',
  dsh: 'deepseek',
  devin: 'devin',
  minimax: 'minimax',
  mcode: 'minimax',
  mistral: 'mistral',
  typesafe: 'typesafe',
  openrouter: 'openrouter',
  volcengine: 'volcengine',
  ollama: 'ollama',
  trae: 'trae',
  alibaba: 'alibaba',
  qwen: 'alibaba',
  stepfun: 'stepfun',
  notion: 'notion',
  manus: 'manus',
  hark: 'hark',
  opendesign: 'opendesign',
  gemini: 'gemini',
  hermes: 'hermes',
};

function toUsdAmount(amountMinor: number, currency: string): number {
  const major = amountMinor / 100;
  if (!Number.isFinite(major) || major <= 0) return 0;
  const code = String(currency || 'USD').trim().toUpperCase();
  const api = window.TokenMonitorCurrency;
  if (api?.toUsd) {
    const converted = api.toUsd(major, code);
    return Number.isFinite(converted) && converted > 0 ? converted : 0;
  }
  const rate = api?.CURRENCY_RATES?.[code]?.rate;
  if (typeof rate === 'number' && Number.isFinite(rate) && rate > 0) {
    return major / rate;
  }
  return code === 'USD' ? major : 0;
}

function addIntervalDate(dayKey: string, interval: string, intervalCount: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dayKey);
  if (!m) return '';
  const y = Number(m[1]);
  const mo = Number(m[2]) - 1;
  const d = Number(m[3]);
  const count = Math.max(1, Math.round(intervalCount || 1));
  if (interval === 'year') {
    const target = new Date(Date.UTC(y + count, mo, 1));
    const maxDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
    return new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth(), Math.min(d, maxDay))).toISOString().slice(0, 10);
  }
  if (interval === 'month') {
    const target = new Date(Date.UTC(y, mo + count, 1));
    const maxDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
    return new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth(), Math.min(d, maxDay))).toISOString().slice(0, 10);
  }
  const stepDays = interval === 'week' ? count * 7 : count;
  return new Date(Date.UTC(y, mo, d + stepDays)).toISOString().slice(0, 10);
}

function firstPaidDate(records: SubscriptionRow[], upTo: string): string {
  let earliest = '';
  for (const row of records) {
    const pres = MonitorModel.subscriptionPresentation(row);
    if (row.kind === 'topup') {
      for (const entry of pres.topUps) {
        if (entry.date && entry.date <= upTo && (entry.amountMinor ?? 0) > 0) {
          if (!earliest || entry.date < earliest) earliest = entry.date;
        }
      }
      continue;
    }
    const periods = pres.periods.length
      ? pres.periods
      : [{
          startDate: pres.startDate,
          amountMinor: row.amountMinor ?? null,
        }];
    for (const p of periods) {
      if (p.startDate && p.startDate <= upTo && (p.amountMinor ?? 0) > 0) {
        if (!earliest || p.startDate < earliest) earliest = p.startDate;
      }
    }
  }
  return earliest;
}

function paidBetweenUsd(records: SubscriptionRow[], from: string, to: string): number {
  let totalUsd = 0;
  for (const row of records) {
    const pres = MonitorModel.subscriptionPresentation(row);
    if (row.kind === 'topup') {
      for (const entry of pres.topUps) {
        if (entry.date && entry.date >= from && entry.date <= to && (entry.amountMinor ?? 0) > 0) {
          totalUsd += toUsdAmount(entry.amountMinor!, pres.currency);
        }
      }
      continue;
    }
    const periods = pres.periods.length
      ? pres.periods
      : [{
          startDate: pres.startDate,
          endDate: pres.endDate,
          amountMinor: row.amountMinor ?? null,
          currency: pres.currency,
          interval: pres.interval,
          intervalCount: pres.intervalCount,
          autoRenew: pres.autoRenew,
        }];
    for (const p of periods) {
      if (!p.startDate || !(p.amountMinor && p.amountMinor > 0)) continue;
      const limit = p.endDate && p.endDate < to ? p.endDate : to;
      if (p.startDate > limit) continue;
      let cursor = p.startDate;
      let guard = 0;
      while (cursor && cursor <= limit && guard < 400) {
        guard += 1;
        if (cursor >= from) {
          totalUsd += toUsdAmount(p.amountMinor, p.currency || pres.currency);
        }
        if (!p.autoRenew) break;
        const next = addIntervalDate(cursor, p.interval || 'month', p.intervalCount || 1);
        if (!next || next <= cursor) break;
        cursor = next;
      }
    }
  }
  return totalUsd;
}

function providerUsageUsdForWindow(
  providerId: string,
  from: string,
  endDate: string,
  isCurrentYear: boolean,
  history: RecapHistoryPayload,
  stats: MonitorStats | null,
): number | null {
  const currentMonth = isCurrentYear ? endDate.slice(0, 7) : `${Number(endDate.slice(0, 4)) + 1}-01`;
  const startMonth = from.slice(0, 7);
  const sumClients = (perClient: Record<string, any> | undefined, pick: (v: any) => number) => {
    let sum = 0;
    for (const [client, value] of Object.entries(perClient || {})) {
      const mapped = CLIENT_TO_SUBSCRIPTION_PROVIDER[String(client || '').trim().toLowerCase()];
      if (mapped === providerId) {
        const n = pick(value);
        if (Number.isFinite(n) && n > 0) sum += n;
      }
    }
    return sum;
  };
  let total = isCurrentYear
    ? sumClients(stats?.periods?.month?.clientCosts, (v) => Number(v))
    : 0;
  for (const bucket of history.monthly || []) {
    const month = String(bucket?.month || '').slice(0, 7);
    if (month < startMonth || month >= currentMonth) continue;
    total += sumClients(bucket.perClient, (v) => Number(v?.cost));
  }
  for (const row of history.daily || []) {
    const date = String(row?.date || '').slice(0, 10);
    if (date.slice(0, 7) === startMonth && date < from) {
      total -= sumClients(row.perClient, (v) => Number(v?.cost));
    }
  }
  return total > 1e-9 ? total : null;
}

function canStartOnDate(history: RecapHistoryPayload, from: string): boolean {
  const detailed = new Set((history.daily || []).map((row) => String(row?.date || '').slice(0, 10)));
  const monthPrefix = `${from.slice(0, 7)}-01`;
  return !(history.dailyTotals || []).some(
    (row) => Number(row?.tokens || 0) > 0 && row.date >= monthPrefix && row.date < from && !detailed.has(row.date),
  );
}

/**
 * Compute per-calendar-year subscription ROI multiples matching upstream `subscriptionsView.getYearValues()`.
 * Subscriptions cover all devices, so return `{}` when viewing a single device.
 */
export function computeRecapYearValues(
  subscriptions: SubscriptionRow[] | null | undefined,
  history: RecapHistoryPayload | null | undefined,
  stats: MonitorStats | null,
  todayKey: string,
  deviceId: string,
): Record<string, { multiple: number; paidUsd: number; usageUsd: number }> {
  if (deviceId || !history || !Array.isArray(subscriptions) || subscriptions.length === 0) return {};
  const thisYear = Number(todayKey.slice(0, 4));
  if (!Number.isFinite(thisYear)) return {};
  const years = new Set<number>([thisYear]);
  for (const bucket of history.monthly || []) {
    const y = Number(String(bucket?.month || '').slice(0, 4));
    if (Number.isFinite(y) && y <= thisYear) years.add(y);
  }
  const providers = [...new Set(
    subscriptions
      .map((entry) => String(entry?.provider || '').trim().toLowerCase())
      .filter((id) => Boolean(id) && id !== 'custom'),
  )];
  const result: Record<string, { multiple: number; paidUsd: number; usageUsd: number }> = {};
  for (const year of years) {
    const isCurrentYear = year === thisYear;
    const endDate = isCurrentYear ? todayKey : `${year}-12-31`;
    const yearStart = `${year}-01-01`;
    let paidUsd = 0;
    let usageUsd = 0;
    let known = true;
    for (const providerId of providers) {
      const records = subscriptions.filter(
        (entry) => String(entry?.provider || '').trim().toLowerCase() === providerId,
      );
      const first = firstPaidDate(records, endDate);
      if (!first) continue;
      const from = first > yearStart ? first : yearStart;
      const paid = paidBetweenUsd(records, from, endDate);
      if (!(paid > 0)) continue;
      const usage = providerUsageUsdForWindow(providerId, from, endDate, isCurrentYear, history, stats);
      if (usage === null || !(usage > 0)) continue;
      if (!isCurrentYear && !canStartOnDate(history, from)) {
        known = false;
        break;
      }
      paidUsd += paid;
      usageUsd += usage;
    }
    if (known && paidUsd > 0 && usageUsd > 0) {
      const multiple = usageUsd / paidUsd;
      if (multiple >= 1) {
        result[String(year)] = { multiple, paidUsd, usageUsd };
      }
    }
  }
  return result;
}
