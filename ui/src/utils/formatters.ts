import { MonitorModel } from '../model/monitorModel';
import { LimitProvider, PageId, PeriodId } from '../types/monitor';

export const PAGE_LABELS: Record<PageId, string> = {
  overview: '用量总览',
  devices: '我的设备',
  limits: '额度与订阅',
  sessions: '会话与状态',
  sessionDetail: '会话详情',
  reports: '分析报告',
  recap: '年度回顾',
  settings: '连接 Hub',
};

export const PERIOD_LABELS: Record<PeriodId, string> = {
  today: '今日',
  yesterday: '昨日',
  week: '本周',
  last7: '近7天',
  month: '本月',
  last30: '近30天',
  allTime: '累计',
};

export const PERIOD_SHORT_LABELS: Record<PeriodId, string> = {
  today: '今日',
  yesterday: '昨日',
  week: '本周',
  last7: '7天',
  month: '本月',
  last30: '30天',
  allTime: '累计',
};

export const ALL_PERIOD_OPTIONS: PeriodId[] = [
  'today',
  'yesterday',
  'week',
  'last7',
  'month',
  'last30',
  'allTime',
];

export const PROVIDER_LABELS: Record<string, string> = {
  claude: 'Claude',
  codex: 'Codex',
  opencode: 'OpenCode',
  cursor: 'Cursor',
  antigravity: 'Antigravity',
  cline: 'Cline',
  factory: 'Factory Droid',
  kimi: 'Kimi',
  grok: 'Grok',
  copilot: 'GitHub Copilot',
  zed: 'Zed',
  commandcode: 'Command Code',
  mimo: 'MiMo',
  muse: 'Muse',
  zai: 'GLM',
  zaiteam: 'GLM Team',
  kiro: 'Kiro',
  workbuddy: 'WorkBuddy',
  qoder: 'Qoder',
  deepseek: 'DeepSeek',
  devin: 'Devin',
  minimax: 'MiniMax',
  mcode: 'MiniMax Code',
  mistral: 'Mistral',
  typesafe: 'TypeSafe',
  openrouter: 'OpenRouter',
  volcengine: 'Volcengine',
  ollama: 'Ollama',
  trae: 'Trae CN',
  alibaba: 'Alibaba Cloud',
  stepfun: 'StepFun',
  notion: 'Notion AI',
  manus: 'Manus',
  hark: 'Hark',
  opendesign: 'OpenDesign',
  thirdparty: 'Third-party APIs',
  gemini: 'Gemini',
  hermes: 'Hermes',
};

export function providerName(id?: string): string {
  if (!id) return '未知工具';
  return PROVIDER_LABELS[id] || id;
}

export function clientName(id?: string): string { return MonitorModel.clientLabel(id); }

export function clientTone(client?: string): {
  text: string;
  dot: string;
  bar: string;
} {
  switch (client) {
    case 'claude':
      return {
        text: 'tm-tone-orange',
        dot: 'bg-[#cc7c5e]',
        bar: 'from-[#cc7c5e] to-[#e0987c]',
      };
    case 'goose':
      return {
        text: 'tm-tone-orange',
        dot: 'bg-[#fb923c]',
        bar: 'from-[#fb923c] to-[#fdba74]',
      };
    case 'stepfun':
    case 'proma':
    case 'lmstudio':
      return {
        text: 'tm-tone-violet',
        dot: 'bg-[#a78bfa]',
        bar: 'from-[#a78bfa] to-[#e879f9]',
      };
    case 'cursor':
    case 'opencode':
    case 'copilot':
    case 'omp':
    case 'fx':
      return {
        text: 'tm-tone-sky',
        dot: 'bg-[#73bdf5]',
        bar: 'from-[#6ab4f0] to-[#9cd1f9]',
      };
    case 'codex':
    case 'pi':
    case 'jcode':
      return {
        text: 'tm-tone-teal',
        dot: 'bg-[#49a3b0]',
        bar: 'from-[#49a3b0] to-[#74c6cf]',
      };
    case 'junie':
    case 'opencodereview':
    case 'ollama':
    case 'senpi':
    case 'unsloth':
    case 'augment':
      return {
        text: 'tm-tone-emerald',
        dot: 'bg-[#47e054]',
        bar: 'from-[#2bde5e] to-[#7fe0b8]',
      };
    case 'antigravity':
    case 'devin':
      return {
        text: 'tm-tone-blue',
        dot: 'bg-[#4285f4]',
        bar: 'from-[#4285f4] to-[#73bdf5]',
      };
    case 'zed':
    case 'typesafe':
    case 'qwen':
    case 'reasonix':
      return {
        text: 'tm-tone-indigo',
        dot: 'bg-[#5c8bff]',
        bar: 'from-[#5c8bff] to-[#8cbdf8]',
      };
    case 'deepseek':
    case 'dsh':
      return {
        text: 'tm-tone-blue',
        dot: 'bg-[#4d6bfe]',
        bar: 'from-[#4d6bfe] to-[#7aa0ff]',
      };
    case 'qoder':
    case 'qodercn':
      return {
        text: 'tm-tone-emerald',
        dot: 'bg-[#2adb5c]',
        bar: 'from-[#2adb5c] to-[#7fe0b8]',
      };
    case 'mimo':
    case 'workbuddy':
    case 'codebuddy':
      return {
        text: 'tm-tone-teal',
        dot: 'bg-[#0dc8a5]',
        bar: 'from-[#0dc8a5] to-[#7fe0b8]',
      };
    case 'openrouter':
    case 'alibaba':
      return {
        text: 'tm-tone-indigo',
        dot: 'bg-[#6566f1]',
        bar: 'from-[#6566f1] to-[#9899f8]',
      };
    case 'mistral':
      return {
        text: 'tm-tone-orange',
        dot: 'bg-[#fa520f]',
        bar: 'from-[#fa520f] to-[#f4a073]',
      };
    case 'thirdparty':
      return {
        text: 'tm-tone-amber',
        dot: 'bg-[#8090a6]',
        bar: 'from-[#8090a6] to-[#a3adbb]',
      };
    case 'hermes':
    case 'amp':
    case 'kilo':
    case 'prime-agent':
    case 'raven':
      return {
        text: 'tm-tone-amber',
        dot: 'bg-[#d4af37]',
        bar: 'from-[#d4af37] to-[#f1d973]',
      };
    case 'grok':
      return {
        text: 'tm-tone-orange',
        dot: 'bg-[#f4a073]',
        bar: 'from-[#f4a073] to-[#f1d973]',
      };
    case 'minimax':
    case 'mcode':
    case 'openclaw':
    case 'catpaw':
    case 'cherrystudio':
      return {
        text: 'tm-tone-rose',
        dot: 'bg-[#f23f5d]',
        bar: 'from-[#f23f5d] to-[#f47788]',
      };
    case 'kimi':
    case 'trae':
    case 'manus':
      return {
        text: 'tm-tone-emerald',
        dot: 'bg-[#32f08c]',
        bar: 'from-[#32f08c] to-[#b7ead4]',
      };
    case 'gemini':
    case 'zai':
    case 'zaiteam':
    case 'zcode':
    case 'volcengine':
    case 'commandcode':
    case 'hark':
      return {
        text: 'tm-tone-blue',
        dot: 'bg-[#4285f4]',
        bar: 'from-[#4285f4] to-[#73bdf5]',
      };
    case 'kiro':
    case 'cline':
    case 'factory':
    case 'droid':
    case 'opendesign':
    case 'muse':
      return {
        text: 'tm-tone-violet',
        dot: 'bg-[#9046ff]',
        bar: 'from-[#9046ff] to-[#b394f4]',
      };
    case 'notion':
      return {
        text: 'tm-tone-slate',
        dot: 'bg-[#9aa5b4]',
        bar: 'from-[#9aa5b4] to-[#c7d1dc]',
      };
    default:
      return {
        text: 'tm-tone-slate',
        dot: 'bg-[#6ab4f0]',
        bar: 'from-[#6ab4f0] to-[#b7ead4]',
      };
  }
}

const LIMIT_STATUS_LABELS: Record<string, string> = {
  ok: '正常',
  checking: '检查中…',
  unavailable: '读取失败',
  unauthorized: '需重新登录',
  authExpired: '需重新登录',
  unconfigured: '未配置',
  notConfigured: '未配置',
  disabled: '已停用',
  rateLimited: '已限流',
  sourceRateLimited: '查询受限',
  stale: '读数已过期',
  error: '读取失败',
};

export function limitStatusLabel(
  target?: Pick<LimitProvider, 'provider' | 'source' | 'status' | 'stale'> | string | null,
): string {
  if (!target) return '状态未知';
  if (typeof target === 'string') {
    return LIMIT_STATUS_LABELS[target] || target;
  }
  if (target.stale) return '读数已过期';
  if (target.provider === 'minimax' && target.source === 'oauth' && target.status === 'notConfigured') {
    return '需登录 Code';
  }
  if (target.provider === 'minimax' && target.source === 'api' && target.status === 'unauthorized') {
    return 'API 凭据失效';
  }
  const status = target.status || '';
  return LIMIT_STATUS_LABELS[status] || status || '状态未知';
}

export function formatRelativeCountdown(
  value?: string | number | null,
  nowMs: number = Date.now(),
  expiredLabel: string = '即将重置',
): string {
  if (value === undefined || value === null || value === '') return '';
  const target = typeof value === 'number' ? value : Date.parse(String(value));
  if (!Number.isFinite(target)) return '';
  const diffMs = target - nowMs;
  if (diffMs <= 0) return expiredLabel;
  const totalMinutes = Math.floor(diffMs / 60000);
  if (totalMinutes < 1) return '不到 1 分钟';
  if (totalMinutes < 60) return `${totalMinutes} 分钟后`;
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  if (hours < 24) return mins > 0 ? `${hours} 小时 ${mins} 分后` : `${hours} 小时后`;
  const days = Math.floor(hours / 24);
  const remHours = hours % 24;
  return remHours > 0 ? `${days} 天 ${remHours} 小时后` : `${days} 天后`;
}

export function formatShortTime(value?: string | number | null): string {
  if (value === undefined || value === null || value === '') return '未知';
  const date = new Date(value);
  return Number.isFinite(date.getTime())
    ? date.toLocaleString('zh-CN', {
        month: 'numeric',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      })
    : '未知';
}

export function formatFullTime(value?: string | number | null): string {
  if (value === undefined || value === null || value === '') return '—';
  const date = new Date(value);
  return Number.isFinite(date.getTime())
    ? date.toLocaleString('zh-CN', { hour12: false })
    : '—';
}

export function formatExact(value: unknown): string {
  return MonitorModel.numeric(value) === null
    ? '—'
    : Number(value).toLocaleString('zh-CN', { maximumFractionDigits: 3 });
}

export function formatDetailTokens(
  value: unknown,
  compactDetailTokens: boolean = false,
  transientExact: boolean = false,
): string {
  if (MonitorModel.numeric(value) === null) return '—';
  return compactDetailTokens && !transientExact
    ? MonitorModel.compact(value)
    : formatExact(value);
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (!text) return false;
  try {
    if (typeof window !== 'undefined' && window.HubNative?.copyText) {
      if (window.HubNative.copyText(text)) return true;
    }
  } catch {
    // Fall through to web clipboard APIs if the native bridge call fails
  }
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall back to selection copy when WebView clipboard API rejects
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    textarea.style.pointerEvents = 'none';
    document.body.appendChild(textarea);
    textarea.select();
    const copied = document.execCommand('copy');
    document.body.removeChild(textarea);
    return copied;
  } catch {
    return false;
  }
}
