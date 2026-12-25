import { MonitorModel } from '../model/monitorModel';

/** Official upstream zh-CN strings for the Yearly Usage Recap (#2197, #2272, #2275). */
export const RECAP_ZH_MESSAGES: Record<string, string> = {
  'recapInvite.title': '你的年度回顾准备好了',
  'recapInvite.copy': '用一段动画看完你这一年。',
  'recapInvite.later': '稍后',
  'recapInvite.play': '立即观看',
  'recapInvite.cardTitle': '你的年度回顾',
  'recapInvite.dismiss': '不再显示',
  'dashboard.recap.chapter.open': '开场',
  'dashboard.recap.chapter.year': '全年',
  'dashboard.recap.chapter.agent': '活跃时间',
  'dashboard.recap.chapter.tools': '工具',
  'dashboard.recap.chapter.models': '模型',
  'dashboard.recap.chapter.clock': '作息',
  'dashboard.recap.chapter.peak': '最高峰',
  'dashboard.recap.chapter.projects': '项目',
  'dashboard.recap.chapter.output': '写出',
  'dashboard.recap.chapter.value': '回报',
  'dashboard.recap.chapter.finale': '总结',
  'dashboard.recap.open.titleYear': '你的 {year}，\n由 {count} 颗粒子组成',
  'dashboard.recap.open.titleRolling': '过去 365 天，\n由 {count} 颗粒子组成',
  'dashboard.recap.open.note': '每一颗代表 {unit} tokens。\n往后每一幕，都是同一批粒子重新排列。',
  'dashboard.recap.year.title': '{tokens} tokens',
  'dashboard.recap.year.titleOne': '一天之内，{tokens} tokens',
  'dashboard.recap.year.streak': '{days} 个活跃日，最长连续 {streak} 天。',
  'dashboard.recap.year.days': '从 {date} 开始，共 {days} 个活跃日。',
  'dashboard.recap.year.since': '从 {date} 开始。',
  'dashboard.recap.year.devices': '来自 {count} 台设备，{name} 占 {pct}%。',
  'dashboard.recap.year.first': '第一天',
  'dashboard.recap.year.dearest': '最贵一天 {date}',
  'dashboard.recap.year.average': '以 API 价格计算，每 1M tokens 平均 {cost}。',
  'dashboard.recap.year.unpriced': '成本不包括另外 {pct}% 用量，因为没有公开价格。',
  'dashboard.recap.agent.title': '所有会话加起来，\n活跃了 {hours} 小时',
  'dashboard.recap.agent.days': '相当于不停歇地跑了 {days} 天。',
  'dashboard.recap.agent.lanes': '最多同时 {count} 个。这里每一条光轨就是其中一个。',
  'dashboard.recap.agent.lanesFew': '最多同时 {count} 个。',
  'dashboard.recap.agent.lanesOneDevice': '单台设备最多同时 {count} 个。这里每一条光轨就是其中一个。',
  'dashboard.recap.agent.lanesFewOneDevice': '单台设备最多同时 {count} 个。',
  'dashboard.recap.agent.longest': '单次最长连续跑了 {duration}。',
  'dashboard.recap.agent.cost': '平均每活跃一小时，成本 {cost}。',
  'dashboard.recap.tools.title': '{tool} 撑起了 {pct}% 的用量',
  'dashboard.recap.tools.solo': '所有用量都来自\n{tool}',
  'dashboard.recap.tools.note': '你一共用过 {count} 款工具，第二位是 {second}，占 {pct}%。',
  'dashboard.recap.models.title': '领先的模型换了 {count} 次',
  'dashboard.recap.models.titleOne': '领先的模型换过一次',
  'dashboard.recap.models.held': '每个月都由 {model} 领先',
  'dashboard.recap.models.path': '从 {first} 换到 {last}。',
  'dashboard.recap.models.top': '{model} 用得最多，占 {pct}%',
  'dashboard.recap.models.note': '每条山脊是一个模型，亮起的月份由它领先。',
  'dashboard.recap.models.noteShort': '每条山脊是一个模型。',
  'dashboard.recap.models.price': '每 1M tokens 的平均价，{high}是 {highCost}，{low}是 {lowCost}。',
  'dashboard.recap.clock.ask': '猜猜看，你最常在几点开始？',
  'dashboard.recap.clock.askNote': '拖动表盘指针或滑块，选一个时间。',
  'dashboard.recap.clock.hand': '你的猜测',
  'dashboard.recap.clock.reveal': '揭晓',
  'dashboard.recap.clock.title': '{hour}，\n有 {count} 个会话从这时开始',
  'dashboard.recap.clock.exact': '你猜中了。',
  'dashboard.recap.clock.off': '你猜 {hour}，差 {count} 小时。',
  'dashboard.recap.clock.offOne': '你猜 {hour}，只差 {count} 小时。',
  'dashboard.recap.clock.quiet': '最安静的是 {hour}，只有 {count} 个。',
  'dashboard.recap.clock.cost': '这些会话的成本合计 {cost}。',
  'dashboard.recap.peak.title': '{date}，一天抵平常 {ratio} 天',
  'dashboard.recap.peak.note': '这一天用了 {tokens} tokens。',
  'dashboard.recap.peak.noteMonth': '这一天用了 {tokens} tokens，比整个{month}还多。',
  'dashboard.recap.peak.usual': '平常一天',
  'dashboard.recap.peak.sessions': '这天开始了 {count} 个会话',
  'dashboard.recap.peak.sessionsOne': '这天开始了 1 个会话',
  'dashboard.recap.projects.title': '{project} 占了 {pct}%',
  'dashboard.recap.projects.note': '一共 {count} 个项目。球的体积就是用量。',
  'dashboard.recap.output.ask': '{tokens} tokens 里，\n有多少是 AI 写的？',
  'dashboard.recap.output.title': '{pct}% 是 AI 写的',
  'dashboard.recap.output.note': '它写下 {output}，读了 {input}，其中 {pct}% 来自缓存。',
  'dashboard.recap.output.written': '写出',
  'dashboard.recap.output.fresh': '新输入',
  'dashboard.recap.value.title': '订阅换来 {multiple} 倍的用量',
  'dashboard.recap.value.note': '最底一片是你付出的费用，上面每一片都是同样大小的用量，以 API 价格计算。',
  'dashboard.recap.value.paid': '付出',
  'dashboard.recap.value.bought': '订阅涵盖的用量',
  'dashboard.recap.finale.titleYear': '这就是你的 {year}',
  'dashboard.recap.finale.titleRolling': '这就是你的 365 天',
  'dashboard.recap.stat.tokens': 'Tokens',
  'dashboard.recap.stat.days': '活跃天数',
  'dashboard.recap.stat.streak': '最长连续天数',
  'dashboard.recap.stat.tool': '最常用工具',
  'dashboard.recap.stat.model': '最常用模型',
  'dashboard.recap.stat.hour': '最活跃时段',
  'dashboard.recap.stat.peakDay': '最忙的一天',
  'dashboard.recap.stat.peakTokens': '当日 Tokens',
  'dashboard.recap.pole.night': '夜行',
  'dashboard.recap.pole.day': '日行',
  'dashboard.recap.pole.broad': '广泛',
  'dashboard.recap.pole.focused': '专注',
  'dashboard.recap.pole.burst': '爆发',
  'dashboard.recap.pole.steady': '稳定',
  'dashboard.recap.pole.solo': '独行',
  'dashboard.recap.pole.delegate': '分工',
  'dashboard.recap.basis.time': '{pct}% 的会话在 22:00 至 06:00 开始',
  'dashboard.recap.basis.focus': '{pct}% 的用量集中在一款工具',
  'dashboard.recap.basis.pace': '最忙的一成日子占 {pct}% 用量',
  'dashboard.recap.basis.crew': '{pct}% 的用量来自有子代理的会话',
  'dashboard.recap.start': '开始',
  'dashboard.recap.next': '下一幕',
  'dashboard.recap.prev': '上一幕',
  'dashboard.recap.play': '自动播放',
  'dashboard.recap.pause': '暂停',
  'dashboard.recap.replay': '重播',
  'dashboard.recap.chapters': '章节',
  'dashboard.recap.range': '期间',
  'dashboard.recap.range.rolling': '365 天',
  'dashboard.recap.hideNames': '隐藏名称',
  'dashboard.recap.maskedProject': '项目 {letter}',
  'dashboard.recap.maskedSession': '会话 {letter}',
  'dashboard.recap.maskedDevice': '设备 {letter}',
  'dashboard.recap.untitledSession': '未命名会话',
  'dashboard.recap.card': '卡片',
  'dashboard.recap.card.titleYear': '我的 {year}',
  'dashboard.recap.card.titleRolling': '我的 365 天',
  'dashboard.recap.card.dark': '深色',
  'dashboard.recap.card.light': '浅色',
  'dashboard.recap.card.cost': '显示成本',
  'dashboard.recap.copyPng': '分享卡片',
  'dashboard.recap.exportPng': '保存 PNG',
  'dashboard.recap.copied': '已打开分享',
  'dashboard.recap.saved': '已保存',
  'dashboard.recap.exportFailed': '无法导出 PNG',
  'dashboard.recap.emptyTitle': '还没有可以回顾的用量',
  'dashboard.recap.emptyBody': '使用任何一款受追踪的 AI 工具，你的一年就会在这里成形。',
  'dashboard.anatomy.title': 'Token 构成',
  'dashboard.anatomy.input': '输入',
  'dashboard.anatomy.cacheRead': '缓存读取',
  'dashboard.anatomy.cacheWrite': '缓存写入',
  'dashboard.work.sessions': '会话',
};

export function tRecap(key: string, vars?: Record<string, string | number>): string {
  const template = RECAP_ZH_MESSAGES[key] ?? key;
  if (!vars) return template;
  return template.replace(/\{([a-zA-Z0-9_]+)\}/g, (full, name) =>
    Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : full,
  );
}

export function formatRecapDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '0 分钟';
  const totalMinutes = Math.max(1, Math.round(ms / 60_000));
  if (totalMinutes < 60) return `${totalMinutes} 分钟`;
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  if (hours < 24) return mins > 0 ? `${hours} 小时 ${mins} 分钟` : `${hours} 小时`;
  const days = Math.floor(hours / 24);
  const remHours = hours % 24;
  return remHours > 0 ? `${days} 天 ${remHours} 小时` : `${days} 天`;
}

export function formatRecapCost(usd: number): string {
  if (!Number.isFinite(usd) || usd < 0) return '—';
  if (usd >= 1000) {
    const scaled = new Intl.NumberFormat('en-US', {
      notation: 'compact',
      maximumFractionDigits: 1,
    }).format(usd);
    return `$${scaled}`;
  }
  const currencyApi = window.TokenMonitorCurrency;
  if (currencyApi?.formatCurrencyAmount) {
    return currencyApi.formatCurrencyAmount(usd, 'USD', usd >= 100 ? 0 : 2);
  }
  return MonitorModel.money(usd, 'USD');
}

export function formatRecapCostInFull(usd: number, finalUsd: number): string {
  if (!Number.isFinite(usd) || usd < 0) return '—';
  const digits = finalUsd >= 100 ? 0 : 2;
  const currencyApi = window.TokenMonitorCurrency;
  if (currencyApi?.formatCurrencyAmount) {
    return currencyApi.formatCurrencyAmount(usd, 'USD', digits);
  }
  return MonitorModel.money(usd, 'USD');
}

export function recapVendorColor(id: string): string {
  const vp = window.TokenMonitorVendorPresentation;
  const colors = vp?.vendorColors?.() || {};
  const key = String(id || '').trim().toLowerCase();
  return colors[key] || vp?.DEFAULT_VENDOR_COLOR || '#6ab4f0';
}

export function localTodayKey(now: Date = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}
