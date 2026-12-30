import React from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Clock,
  Cpu,
  FolderGit2,
  GitBranch,
  Layers,
  Laptop,
  MessageSquare,
  Zap,
} from 'lucide-react';
import { MonitorModel } from '../model/monitorModel';
import { MonitorStats, PeriodId, SessionConversationState } from '../types/monitor';
import {
  clientName,
  clientTone,
  formatDetailTokens,
  formatExact,
  formatFullTime,
  PERIOD_LABELS,
} from '../utils/formatters';
import { renderStatusText } from './SessionsView';
import { DeviceIcon } from './DeviceIcon';
import { SessionConversation } from './SessionConversation';
import { SessionRealtime } from './SessionRealtime';
import {
  Badge,
  CopyButton,
  EmptyState,
  InlineAlert,
  MotionSection,
  ProgressMeter,
  SectionHeader,
  StatusBeacon,
} from './ui/Primitives';

interface SessionDetailViewProps {
  stats: MonitorStats;
  detailKey: string;
  deviceId: string;
  period: PeriodId;
  statusHealthy: boolean;
  foreground: boolean;
  fetchedAt: number;
  now: number;
  onBack: () => void;
  onSelectSession: (key: string) => void;
  conversation?: SessionConversationState | null;
  onQueryConversation?: (deviceId: string, key: string, cursor?: string) => void;
  onClearConversation?: () => void;
  compactDetailTokens?: boolean;
  transientExactDetail?: boolean;
  onToggleTransientExact?: () => void;
}

export const SessionDetailView: React.FC<SessionDetailViewProps> = ({
  stats,
  detailKey,
  deviceId,
  period,
  statusHealthy,
  foreground,
  fetchedAt,
  now,
  onBack,
  onSelectSession,
  conversation = null,
  onQueryConversation,
  onClearConversation,
  compactDetailTokens = false,
  transientExactDetail = false,
  onToggleTransientExact,
}) => {
  const data = MonitorModel.sessionDetail(stats, detailKey, {
    deviceId,
    period,
    now,
  });

  const backButton = (
    <button
      type="button"
      onClick={onBack}
      data-back-sessions="true"
      className="tm-pressable min-h-[44px] px-3.5 py-2 rounded-[12px] glass-pill-bar hover:border-[var(--tm-border-strong)] inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--tm-text-primary)]"
    >
      <ArrowLeft className="w-4 h-4 text-[var(--tm-accent-text)] shrink-0" aria-hidden="true" />
      <span>返回会话列表</span>
    </button>
  );

  if (!data) {
    return (
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">{backButton}</div>
        <EmptyState
          icon={<MessageSquare className="w-6 h-6" />}
          title="Hub 未提供这条会话的明细"
          description="可能已跨统计周期、被移除，或采集端未上传。可刷新后重试。"
        />
      </div>
    );
  }

  const { row } = data;
  const status = MonitorModel.sessionStatus(row, {
    now,
    stats,
    deviceId,
    period: data.period,
    connected: statusHealthy,
    foreground,
    fetchedAt,
  });
  const tone = clientTone(row.client);

  // Guard minor backward wall-clock skew (up to 5s) so temporary NTP drift does not deadlock live availability.
  const effectiveNow = fetchedAt > 0 && fetchedAt > now && fetchedAt - now <= 5000 ? fetchedAt : now;
  const liveAvailable =
    foreground &&
    statusHealthy &&
    fetchedAt > 0 &&
    effectiveNow - fetchedAt < 30000 &&
    effectiveNow >= fetchedAt;

  // Verify the parent session actually exists in the current snapshot before making it clickable.
  const parentResolvable = Boolean(
    data.parentKey &&
      MonitorModel.sessionDetail(stats, data.parentKey, {
        deviceId,
        period: data.period,
        now,
      }),
  );

  const renderField = (
    label: string,
    value: React.ReactNode,
    options?: {
      fullWidth?: boolean;
      copyValue?: string;
      mono?: boolean;
      breakAll?: boolean;
      toggleExact?: boolean;
      highlightClass?: string;
    },
  ) => (
    <div
      className={`min-w-0 ${
        options?.fullWidth ? 'col-span-2 pt-2 border-t border-[var(--tm-border-subtle)]' : ''
      }`}
    >
      <dt className="text-[11px] text-[var(--tm-text-muted)] flex items-center justify-between gap-2">
        <span className="truncate">{label}</span>
        {options?.copyValue && (
          <CopyButton text={options.copyValue} ariaLabel={`复制 ${label}`} />
        )}
      </dt>
      <dd
        className={`text-xs font-medium mt-0.5 ${
          options?.highlightClass || 'text-[var(--tm-text-primary)]'
        } ${
          options?.breakAll ? 'break-all' : 'break-words [overflow-wrap:anywhere]'
        } ${options?.mono ? 'font-mono-tabular' : 'tabular-nums'}`}
      >
        {options?.toggleExact && compactDetailTokens ? (
          <button
            type="button"
            data-detail-token-toggle="true"
            onClick={() => onToggleTransientExact?.()}
            className="font-mono-tabular underline decoration-dotted underline-offset-2 text-left"
          >
            {value}
          </button>
        ) : (
          value
        )}
      </dd>
    </div>
  );

  const cache = MonitorModel.sessionCacheEfficiency(row);
  const tokenParts = [
    {
      id: 'input',
      label: '输入',
      tokens: MonitorModel.count(row.inputTokens),
      colorVar: 'var(--tm-chart-input)',
    },
    {
      id: 'output',
      label: '输出',
      tokens: MonitorModel.count(row.outputTokens),
      colorVar: 'var(--tm-chart-output)',
    },
    {
      id: 'cacheRead',
      label: '缓存读取',
      tokens: MonitorModel.count(row.cacheReadTokens),
      colorVar: 'var(--tm-chart-cache-read)',
    },
    {
      id: 'cacheWrite',
      label: '缓存写入',
      tokens: MonitorModel.count(row.cacheWriteTokens),
      colorVar: 'var(--tm-chart-cache-write)',
    },
  ].filter((part) => part.tokens > 0);

  const tokenPartsSum = tokenParts.reduce((acc, item) => acc + item.tokens, 0);
  const latestModelLabel = MonitorModel.sessionLatestModel(row) || '未知';
  const reasoningEffort = MonitorModel.sessionReasoningEffort(row);
  const usageDisplay = MonitorModel.sessionUsageDisplay(row);
  const presentation = MonitorModel.sessionListPresentation(row);
  const timedDurationNum = MonitorModel.numeric(row.timedDurationMs);
  const totalModelTokens = data.models.reduce(
    (sum, item) => sum + Math.max(0, MonitorModel.count(item.tokens)),
    0,
  );
  const messageCountNum = MonitorModel.numeric(row.messageCount);

  return (
    <div className="space-y-3">
      {/* Crisp back-navigation header bar */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        {backButton}
        <Badge tone="neutral" size="sm" className="glass-pill-bar !py-1.5 !px-3">
          <span
            aria-hidden="true"
            className={`w-1.5 h-1.5 rounded-full shrink-0 ${tone.dot}`}
          />
          <span>{PERIOD_LABELS[data.period]}快照</span>
        </Badge>
      </div>

      {/* Flagship Session Hero */}
      <MotionSection
        as="section"
        stagger={1}
        className="glass-hero rounded-[20px] p-4 sm:p-5 space-y-3"
      >
        <div className="flex items-center gap-2 flex-wrap">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[var(--tm-bg-control)] border border-[var(--tm-border-subtle)]">
            <span
              aria-hidden="true"
              className={`w-2 h-2 rounded-full shrink-0 ${tone.dot}`}
            />
            <span className={`text-xs font-semibold ${tone.text}`}>
              {clientName(row.client)}
            </span>
          </span>
          {renderStatusText(status)}
          {reasoningEffort && (
            <Badge tone="info" size="xs">
              推理 {reasoningEffort}
            </Badge>
          )}
        </div>

        <div className="space-y-1.5">
          <h2 className="text-[18px] sm:text-[19px] font-bold tracking-[-0.015em] text-[var(--tm-text-primary)] leading-snug break-words">
            {presentation.detailHeading}
          </h2>

          <p className="text-xs text-[var(--tm-text-secondary)] leading-relaxed break-words inline-flex items-center gap-1.5">
            <FolderGit2 className="w-3.5 h-3.5 text-[var(--tm-text-muted)] shrink-0" aria-hidden="true" />
            <span>项目：{row.projectLabel || '未提供项目'}</span>
          </p>
        </div>

        {/* Well-proportioned KPI summary strip */}
        <div className="grid grid-cols-2 gap-2.5">
          <div className="glass-inset rounded-[14px] p-3 min-w-0 flex flex-col justify-between gap-1.5">
            <div>
              <span className="text-[11px] font-medium text-[var(--tm-text-muted)] block">
                总用量
              </span>
              <div className="text-[24px] sm:text-[26px] font-bold tracking-[-0.03em] leading-none text-[var(--tm-number)] font-display-tabular mt-1.5 break-words">
                {usageDisplay.tokensText}
              </div>
            </div>
            <div className="text-[11px] text-[var(--tm-text-muted)] font-mono-tabular pt-1.5 border-t border-[var(--tm-border-subtle)] break-all">
              {usageDisplay.pending && MonitorModel.numeric(row.totalTokens) === null ? (
                '0'
              ) : compactDetailTokens ? (
                <button
                  type="button"
                  data-detail-token-toggle="true"
                  onClick={() => onToggleTransientExact?.()}
                  className="font-mono-tabular underline decoration-dotted underline-offset-2"
                >
                  {formatDetailTokens(row.totalTokens, compactDetailTokens, transientExactDetail)}
                </button>
              ) : (
                formatExact(row.totalTokens)
              )}{' '}
              Tokens
            </div>
          </div>

          <div className="glass-inset rounded-[14px] p-3 min-w-0 flex flex-col justify-between gap-1.5">
            <div>
              <span className="text-[11px] font-medium text-[var(--tm-text-muted)] block">
                已知费用 · USD
              </span>
              <div className="text-[24px] sm:text-[26px] font-bold tracking-[-0.03em] leading-none text-[var(--tm-success-text)] font-display-tabular mt-1.5 break-words">
                {usageDisplay.costText}
              </div>
            </div>
            <div className="flex items-center gap-1.5 text-[11px] text-[var(--tm-text-muted)] font-mono-tabular pt-1.5 border-t border-[var(--tm-border-subtle)] flex-wrap">
              {cache && <span>缓存 {cache.percent.toFixed(0)}%</span>}
              {cache && messageCountNum !== null && <span className="opacity-60" aria-hidden="true">·</span>}
              {messageCountNum !== null && <span>{MonitorModel.compact(row.messageCount)} 消息</span>}
              {!cache && messageCountNum === null && <span className="font-sans">按已计价模型汇总</span>}
            </div>
          </div>
        </div>

        {row.unpricedTokens ? (
          <InlineAlert tone="amber">
            {MonitorModel.compact(row.unpricedTokens)} tokens 暂无定价；费用为已知小计。
          </InlineAlert>
        ) : null}
      </MotionSection>

      {onQueryConversation && onClearConversation && (
        <MotionSection as="div" stagger={2}>
          <SessionConversation
            key={detailKey}
            detailKey={detailKey}
            client={row.client}
            owners={data.owners}
            available={liveAvailable}
            conversation={conversation}
            onQuery={onQueryConversation}
            onClear={onClearConversation}
          />
        </MotionSection>
      )}

      <MotionSection
        as="section"
        stagger={3}
        className="glass-panel rounded-[18px] p-4 sm:p-5 space-y-3"
      >
        <SectionHeader
          icon={
            <span className="tm-icon-badge w-7 h-7">
              <Clock className="w-3.5 h-3.5" />
            </span>
          }
          title="活动与身份"
        />
        <dl className="glass-inset rounded-[13px] p-3 grid grid-cols-2 gap-3">
          {renderField('当前状态', status.label)}
          {renderField('状态依据', status.detail)}
          {renderField('状态观测', formatFullTime(status.observedAt), { mono: true })}
          {renderField(
            '本轮结束',
            row.turnEnded === true ? '已确认结束' : row.turnEnded === false ? '进行中' : '未声明',
          )}
          {renderField('开始时间', formatFullTime(row.startedAt), { mono: true })}
          {renderField('最近使用', formatFullTime(row.lastUsedAt), { mono: true })}
          {renderField('项目', row.projectLabel || '—')}
          {renderField('消息数', formatExact(row.messageCount), { mono: true })}
          {reasoningEffort ? renderField('推理强度', reasoningEffort, { mono: true }) : null}
          {renderField('会话 ID', row.sessionId || row.key, {
            fullWidth: true,
            copyValue: row.sessionId || row.key,
            mono: true,
            breakAll: true,
          })}
          {renderField('完整键值', row.key, {
            fullWidth: true,
            copyValue: row.key,
            mono: true,
            breakAll: true,
          })}
          {row.nativeSessionId
            ? renderField('原生会话 ID', row.nativeSessionId, {
                fullWidth: true,
                copyValue: row.nativeSessionId,
                mono: true,
                breakAll: true,
              })
            : null}
          {row.t3ThreadId
            ? renderField('T3 会话 ID', row.t3ThreadId, {
                fullWidth: true,
                copyValue: row.t3ThreadId,
                mono: true,
                breakAll: true,
              })
            : null}
          {row.t3ParentThreadId
            ? renderField('父 T3 会话 ID', row.t3ParentThreadId, {
                fullWidth: true,
                copyValue: row.t3ParentThreadId,
                mono: true,
                breakAll: true,
              })
            : null}
          {row.sessionKind ? renderField('会话类型', row.sessionKind, { mono: true }) : null}
        </dl>
      </MotionSection>

      <MotionSection
        as="section"
        stagger={4}
        className="glass-panel rounded-[18px] p-4 sm:p-5 space-y-3.5"
      >
        <SectionHeader
          icon={
            <span className="tm-icon-badge w-7 h-7">
              <Layers className="w-3.5 h-3.5" />
            </span>
          }
          title="Token 组成"
          badge={
            cache ? (
              <Badge tone="success" size="xs">
                命中 {cache.percent.toFixed(1)}%
              </Badge>
            ) : undefined
          }
        />

        {tokenPartsSum > 0 && (
          <div className="pt-3 border-t border-[var(--tm-border-subtle)] space-y-2.5">
            <div
              className="h-2.5 w-full rounded-full tm-meter-track overflow-hidden flex gap-px"
              role="img"
              aria-label="Token 组成比例条"
            >
              {tokenParts.map((part) => (
                <div
                  key={part.id}
                  style={{
                    width: `${(part.tokens / tokenPartsSum) * 100}%`,
                    backgroundColor: part.colorVar,
                  }}
                  className="h-full min-w-[3px] transition-[width] duration-[420ms] ease-[var(--tm-ease-spring)]"
                />
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] tabular-nums text-[var(--tm-text-secondary)]">
              {tokenParts.map((part) => {
                const pct = ((part.tokens / tokenPartsSum) * 100).toFixed(1);
                return (
                  <span
                    key={part.id}
                    className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-[var(--tm-bg-control)] border border-[var(--tm-border-subtle)]"
                  >
                    <i
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: part.colorVar }}
                      aria-hidden="true"
                    />
                    <span>{part.label}</span>
                    <span className="font-mono-tabular text-[var(--tm-text-muted)]">{pct}%</span>
                  </span>
                );
              })}
            </div>
          </div>
        )}

        <dl className="glass-inset rounded-[13px] p-3 grid grid-cols-2 gap-3">
          {renderField(
            '输入 Tokens',
            formatDetailTokens(row.inputTokens, compactDetailTokens, transientExactDetail),
            { mono: true, toggleExact: MonitorModel.numeric(row.inputTokens) !== null },
          )}
          {renderField(
            '输出 Tokens',
            formatDetailTokens(row.outputTokens, compactDetailTokens, transientExactDetail),
            { mono: true, toggleExact: MonitorModel.numeric(row.outputTokens) !== null },
          )}
          {renderField(
            '缓存读取',
            formatDetailTokens(row.cacheReadTokens, compactDetailTokens, transientExactDetail),
            {
              mono: true,
              toggleExact: MonitorModel.numeric(row.cacheReadTokens) !== null,
              highlightClass: 'text-[var(--tm-success-text)]',
            },
          )}
          {renderField(
            '缓存写入',
            formatDetailTokens(row.cacheWriteTokens, compactDetailTokens, transientExactDetail),
            { mono: true, toggleExact: MonitorModel.numeric(row.cacheWriteTokens) !== null },
          )}
          {renderField('输入缓存命中率', cache ? `${cache.percent.toFixed(1)}%` : '—', {
            mono: true,
            highlightClass: cache ? 'text-[var(--tm-success-text)]' : undefined,
          })}
          <div className="min-w-0">
            <dt className="text-[11px] text-[var(--tm-text-muted)] truncate">最近使用模型</dt>
            <dd className="text-xs font-medium text-[var(--tm-text-primary)] font-mono-tabular mt-0.5 break-words [overflow-wrap:anywhere]">
              {latestModelLabel}
            </dd>
          </div>
          {renderField(
            '推理 Tokens',
            formatDetailTokens(row.reasoningTokens, compactDetailTokens, transientExactDetail),
            { mono: true, toggleExact: MonitorModel.numeric(row.reasoningTokens) !== null },
          )}
          {renderField(
            '未分类 Tokens',
            formatDetailTokens(row.unclassifiedTokens, compactDetailTokens, transientExactDetail),
            { mono: true, toggleExact: MonitorModel.numeric(row.unclassifiedTokens) !== null },
          )}
          {renderField(
            '匹配计时的输出',
            formatDetailTokens(row.timedOutputTokens, compactDetailTokens, transientExactDetail),
            { mono: true, toggleExact: MonitorModel.numeric(row.timedOutputTokens) !== null },
          )}
          {renderField(
            '匹配输出时长',
            timedDurationNum !== null && timedDurationNum >= 0
              ? `${(timedDurationNum / 1000).toFixed(2)} 秒`
              : '—',
          )}
        </dl>
        <p className="text-[11px] text-[var(--tm-text-muted)] leading-relaxed">
          计时是生成速率测算的依据，不等于会话从开始到结束的持续时间。
        </p>
      </MotionSection>

      <MotionSection
        as="section"
        stagger={5}
        className="glass-panel rounded-[18px] p-4 sm:p-5 space-y-3.5"
      >
        <SectionHeader
          icon={
            <span className="tm-icon-badge w-7 h-7">
              <Zap className="w-3.5 h-3.5" />
            </span>
          }
          title="上下文与性能"
        />

        <div className="pt-3 border-t border-[var(--tm-border-subtle)] space-y-3.5">
          {['antigravity', 'codex'].includes(row.client || '') && (
            <SessionRealtime
              key={`${detailKey}:${deviceId}`}
              stats={stats}
              detailKey={detailKey}
              deviceId={deviceId}
              available={liveAvailable}
              foreground={foreground}
            />
          )}

          <div className="grid grid-cols-2 gap-2.5">
            <div className="glass-inset rounded-[13px] p-3 min-w-0">
              <span className="text-[11px] font-medium text-[var(--tm-text-muted)] block">历史匹配均速</span>
              <div className="text-[22px] leading-tight font-bold tracking-[-0.025em] text-[var(--tm-accent-text)] font-display-tabular mt-1 break-words">
                {MonitorModel.numeric(data.tokensPerSecond) !== null ? (
                  <>
                    {data.tokensPerSecond!.toFixed(1)}{' '}
                    <span className="text-xs text-[var(--tm-text-muted)] font-mono-tabular font-normal">
                      tok/s
                    </span>
                  </>
                ) : (
                  '—'
                )}
              </div>
            </div>
            <div className="glass-inset rounded-[13px] p-3 min-w-0">
              <span className="text-[11px] font-medium text-[var(--tm-text-muted)] block">提示缓存租约</span>
              <div className="text-[22px] leading-tight font-bold tracking-[-0.025em] text-[var(--tm-success-text)] font-display-tabular mt-1 break-words">
                {data.promptCache ? (
                  <>
                    {data.promptCache.minutes}{' '}
                    <span className="text-xs text-[var(--tm-text-muted)] font-sans font-normal">
                      分钟
                    </span>
                  </>
                ) : (
                  '—'
                )}
              </div>
            </div>
          </div>

          <p className="text-[11px] text-[var(--tm-text-muted)] leading-relaxed">
            历史均速来自累计匹配计时（非实时）；缺失耗时时不估算。
          </p>

          {data.context ? (
            <div className="glass-inset rounded-[13px] p-3.5 space-y-2.5">
              <div className="space-y-0.5">
                <div className="flex items-baseline justify-between gap-2 text-xs">
                  <span className="text-[var(--tm-text-primary)] font-semibold">上下文窗口</span>
                  <span
                    className={`font-bold shrink-0 font-mono-tabular ${
                      data.context.percentUsed > 80
                        ? 'text-[var(--tm-danger-text)]'
                        : 'text-[var(--tm-accent-text)]'
                    }`}
                  >
                    {data.context.percentUsed}%
                  </span>
                </div>
                <p className="text-[11px] font-mono-tabular text-[var(--tm-text-muted)] break-words">
                  {formatExact(data.context.contextTokens)} / {formatExact(data.context.contextWindow)} tokens
                </p>
              </div>
              <ProgressMeter
                percent={data.context.percentUsed}
                tone={data.context.percentUsed > 80 ? 'danger' : 'sky'}
                heightClass="h-2"
                ariaLabel="上下文窗口占用比例"
              />
            </div>
          ) : (
            <p className="text-xs text-[var(--tm-text-muted)] pt-3 border-t border-[var(--tm-border-subtle)]">
              未提供可用的上下文读数
            </p>
          )}

          <p className="text-[11px] text-[var(--tm-text-muted)] leading-relaxed">
            {data.promptCache
              ? `提示缓存预计至 ${formatFullTime(data.promptCache.expiresAt)}；这不是服务端承诺的到期时间。`
              : '没有有效的提示缓存估计。'}{' '}
            上下文占用不计入累计 Token 总量。
          </p>
        </div>
      </MotionSection>

      <MotionSection
        as="section"
        stagger={6}
        className="glass-panel rounded-[18px] p-4 sm:p-5 space-y-3"
      >
        <SectionHeader
          icon={
            <span className="tm-icon-badge w-7 h-7">
              <Cpu className="w-3.5 h-3.5" />
            </span>
          }
          title="模型与提供方"
          badge={
            data.models.length > 0 ? (
              <Badge tone="neutral" size="xs">
                {data.models.length} 个模型
              </Badge>
            ) : undefined
          }
        />
        <div className="pt-2.5 border-t border-[var(--tm-border-subtle)] space-y-3">
          {data.models.length > 0 ? (
            data.models.map((model) => {
              const modelTokCount = Math.max(0, MonitorModel.count(model.tokens));
              const modelSharePct =
                totalModelTokens > 0 ? (modelTokCount / totalModelTokens) * 100 : null;
              return (
                <div key={model.id} className="space-y-2 text-xs">
                  <div className="space-y-1.5">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-[var(--tm-text-primary)] font-mono-tabular font-medium truncate min-w-0">
                        {model.label}
                      </span>
                      <div className="flex items-baseline gap-2 shrink-0 font-mono-tabular">
                        <span className="font-bold text-[var(--tm-number)]">
                          {MonitorModel.compact(model.tokens)}
                        </span>
                        <span className="text-[11px] font-medium text-[var(--tm-success-text)]">
                          {MonitorModel.money(model.cost)}
                        </span>
                      </div>
                    </div>
                    {modelSharePct !== null && (
                      <ProgressMeter
                        percent={modelSharePct}
                        tone="sky"
                        heightClass="h-[5px]"
                      />
                    )}
                  </div>
                  {model.components && (
                    <div
                      data-model-components={model.id}
                      className="glass-inset rounded-[12px] p-3 text-[11px] text-[var(--tm-text-secondary)] space-y-2"
                    >
                      <p className="text-[var(--tm-text-muted)] tabular-nums">
                        已观测组成：
                        <span className="font-mono-tabular text-[var(--tm-text-primary)] font-medium">
                          {formatExact(model.components.totalTokens)} / {formatExact(model.tokens)} Tokens
                        </span>
                      </p>
                      <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 tabular-nums">
                        <div className="min-w-0 flex items-baseline justify-between gap-1">
                          <dt className="text-[var(--tm-text-muted)]">输入</dt>
                          <dd className="font-mono-tabular text-[var(--tm-text-primary)]">
                            {formatExact(model.components.inputTokens)}
                          </dd>
                        </div>
                        <div className="min-w-0 flex items-baseline justify-between gap-1">
                          <dt className="text-[var(--tm-text-muted)]">输出</dt>
                          <dd className="font-mono-tabular text-[var(--tm-text-primary)]">
                            {formatExact(model.components.outputTokens)}
                          </dd>
                        </div>
                        <div className="min-w-0 flex items-baseline justify-between gap-1">
                          <dt className="text-[var(--tm-text-muted)]">缓存读取</dt>
                          <dd className="font-mono-tabular text-[var(--tm-success-text)]">
                            {formatExact(model.components.cacheReadTokens)}
                          </dd>
                        </div>
                        <div className="min-w-0 flex items-baseline justify-between gap-1">
                          <dt className="text-[var(--tm-text-muted)]">缓存写入</dt>
                          <dd className="font-mono-tabular text-[var(--tm-warning-text)]">
                            {formatExact(model.components.cacheWriteTokens)}
                          </dd>
                        </div>
                      </dl>
                      {model.components.totalTokens < model.tokens && (
                        <p className="text-[var(--tm-warning-text)] font-medium">
                          其余 Tokens 的组成未知
                        </p>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          ) : (
            <p className="text-xs text-[var(--tm-text-muted)]">未提供模型明细</p>
          )}

          {data.providers.length > 0 && (
            <div className="pt-2.5 border-t border-[var(--tm-border-subtle)] flex flex-wrap gap-1.5">
              {data.providers.map((prov) => (
                <span
                  key={prov.label}
                  className="inline-flex items-center px-2.5 py-1 rounded-full bg-[var(--tm-bg-control)] border border-[var(--tm-border-subtle)] text-[11px] text-[var(--tm-text-secondary)] font-mono-tabular"
                >
                  {prov.label} · {formatExact(prov.tokens)} tokens
                </span>
              ))}
            </div>
          )}
        </div>
      </MotionSection>

      <MotionSection
        as="section"
        stagger={7}
        className="glass-panel rounded-[18px] p-4 sm:p-5 space-y-3"
      >
        <SectionHeader
          icon={
            <span className="tm-icon-badge w-7 h-7">
              <Laptop className="w-3.5 h-3.5" />
            </span>
          }
          title="来源设备"
          badge={
            data.owners.length > 0 ? (
              <Badge tone="neutral" size="xs">
                {data.owners.length} 台
              </Badge>
            ) : undefined
          }
        />
        <div className="pt-2.5 border-t border-[var(--tm-border-subtle)] tm-feathered-list">
          {data.owners.length > 0 ? (
            data.owners.map((owner) => (
              <div key={owner.deviceId} className="py-3 first:pt-0 last:pb-0 space-y-2.5">
                <div className="flex items-start justify-between gap-2 text-xs">
                  <div className="inline-flex items-center gap-2 min-w-0 flex-1">
                    <span className="w-7 h-7 rounded-[9px] bg-[var(--tm-bg-control)] border border-[var(--tm-border-subtle)] inline-flex items-center justify-center shrink-0">
                      <DeviceIcon
                        kind={owner.deviceKind}
                        className="w-4 h-4 text-[var(--tm-accent-text)] shrink-0"
                      />
                    </span>
                    <span className="font-semibold text-[var(--tm-text-primary)] break-words min-w-0">
                      {owner.hostname}
                      {owner.platform ? (
                        <span className="text-[var(--tm-text-muted)] font-normal ml-1.5">
                          {owner.platform}
                        </span>
                      ) : null}
                    </span>
                  </div>
                  <Badge
                    tone={owner.stale ? 'warning' : 'success'}
                    size="xs"
                    className="shrink-0"
                  >
                    <StatusBeacon
                      tone={owner.stale ? 'warning' : 'success'}
                      pulse={!owner.stale}
                      size="sm"
                    />
                    <span>{owner.stale ? '上报过期' : '近期上报'}</span>
                  </Badge>
                </div>

                <dl className="grid grid-cols-2 gap-2.5 p-3 rounded-[12px] glass-inset text-[11px]">
                  <div className="col-span-2 min-w-0">
                    <dt className="text-[var(--tm-text-muted)]">设备 ID</dt>
                    <dd className="font-mono-tabular text-[var(--tm-text-secondary)] mt-0.5 break-all">
                      {owner.deviceId}
                    </dd>
                  </div>
                  <div className="min-w-0">
                    <dt className="text-[var(--tm-text-muted)]">用量更新</dt>
                    <dd className="font-mono-tabular text-[var(--tm-text-secondary)] mt-0.5 break-words">
                      {formatFullTime(owner.updatedAt)}
                    </dd>
                  </div>
                  <div className="min-w-0">
                    <dt className="text-[var(--tm-text-muted)]">Hub 接收</dt>
                    <dd className="font-mono-tabular text-[var(--tm-text-secondary)] mt-0.5 break-words">
                      {formatFullTime(owner.receivedAt)}
                    </dd>
                  </div>
                  <div className="col-span-2 min-w-0 pt-2 border-t border-[var(--tm-border-subtle)] flex items-baseline justify-between gap-2 flex-wrap">
                    <dt className="text-[var(--tm-text-muted)]">此设备的会话用量</dt>
                    <dd className="font-mono-tabular text-[var(--tm-number)] font-semibold">
                      {owner.session.tokenDataUnavailable === true &&
                      MonitorModel.numeric(owner.session.totalTokens) === null
                        ? '0'
                        : formatExact(owner.session.totalTokens)}{' '}
                      tokens ·{' '}
                      <span className="text-[var(--tm-success-text)]">
                        {MonitorModel.sessionUsageDisplay(owner.session).costText}
                      </span>
                    </dd>
                  </div>
                </dl>
              </div>
            ))
          ) : (
            <p className="text-xs text-[var(--tm-text-muted)]">未提供来源明细</p>
          )}
        </div>
      </MotionSection>

      <MotionSection
        as="section"
        stagger={8}
        className="glass-panel rounded-[18px] p-4 sm:p-5 space-y-3"
      >
        <SectionHeader
          icon={
            <span className="tm-icon-badge w-7 h-7">
              <GitBranch className="w-3.5 h-3.5" />
            </span>
          }
          title="父子会话关系"
        />
        <div className="pt-2.5 border-t border-[var(--tm-border-subtle)] space-y-2">
          {data.parentKey || row.t3ParentThreadId ? (
            data.parentKey && parentResolvable ? (
              <button
                type="button"
                onClick={() => onSelectSession(data.parentKey)}
                className="tm-pressable w-full min-h-[44px] px-3.5 py-2.5 rounded-[12px] bg-[var(--tm-accent-soft-bg)] hover:bg-[var(--tm-bg-control-hover)] border border-[var(--tm-accent-soft-border)] flex items-center justify-between gap-2 text-xs font-semibold text-[var(--tm-accent-text)] text-left"
              >
                <span className="min-w-0 flex-1 truncate">
                  {row.parentSessionId ? `父会话 ${row.parentSessionId}` : `父 T3 会话 ${row.t3ParentThreadId}`}
                </span>
                <ArrowRight className="w-4 h-4 shrink-0 text-[var(--tm-accent-text)]" aria-hidden="true" />
              </button>
            ) : (
              <div className="w-full px-3.5 py-2.5 rounded-[12px] glass-inset text-xs text-[var(--tm-text-muted)] flex items-center justify-between gap-2">
                <span className="min-w-0 flex-1 truncate font-mono-tabular">
                  {row.parentSessionId ? `父会话 ${row.parentSessionId}` : `父 T3 会话 ${row.t3ParentThreadId}`}
                </span>
                <Badge tone="neutral" size="xs" className="shrink-0">
                  不在当前快照中
                </Badge>
              </div>
            )
          ) : (
            <p className="text-xs text-[var(--tm-text-muted)]">未上报父会话</p>
          )}

          {data.children.length > 0 ? (
            data.children.map((child) => (
              <button
                key={child.key}
                type="button"
                onClick={() => onSelectSession(child.key)}
                className="tm-pressable w-full min-h-[44px] px-3.5 py-2.5 rounded-[12px] bg-[var(--tm-bg-control)] hover:bg-[var(--tm-bg-control-hover)] border border-[var(--tm-border-default)] hover:border-[var(--tm-border-strong)] border-l-2 border-l-[var(--tm-violet)] flex items-center justify-between gap-2 text-xs font-semibold text-[var(--tm-accent-text)] text-left"
              >
                <span className="min-w-0 flex-1 truncate">子会话：{child.label}</span>
                <ArrowRight className="w-4 h-4 shrink-0 text-[var(--tm-accent-text)]" aria-hidden="true" />
              </button>
            ))
          ) : (
            <p className="text-xs text-[var(--tm-text-muted)]">此快照没有已同步的子会话</p>
          )}

          <p className="text-[11px] text-[var(--tm-text-muted)] leading-relaxed pt-2 border-t border-[var(--tm-border-subtle)]">
            每条会话保留自己的用量，父子关系不会重复累加 Token。
          </p>
        </div>
      </MotionSection>

      <p className="text-[11px] text-[var(--tm-text-muted)] text-center leading-relaxed pt-1 pb-2">
        统计与元数据来自 Hub 快照；Antigravity 与 Codex 对话仅在查看时向在线设备查询。
        <br />
        缺失字段显示为 —，不代表零。
      </p>
    </div>
  );
};
