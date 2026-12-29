import { useEffect, useMemo, useState } from 'react';
import {
  Bot,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Eye,
  EyeOff,
  Info,
  Layers,
  MessageSquare,
  RefreshCw,
  Sparkles,
  Terminal,
  User,
} from 'lucide-react';
import type {
  SessionConversationItemDescriptor,
  SessionConversationState,
  SessionDevice,
} from '../types/monitor';
import {
  conversationError,
  groupConversationBlocks,
  isTerminalConversationError,
} from '../conversationState';
import { formatFullTime, formatShortTime } from '../utils/formatters';
import { prefersReducedMotion } from '../utils/motion';
import { MarkdownRenderer } from './MarkdownRenderer';
import {
  AnimatedCollapse,
  Badge,
  CopyButton,
  EmptyState,
  InlineAlert,
  SearchField,
  SectionHeader,
  StatusBeacon,
} from './ui/Primitives';

interface Props {
  detailKey: string;
  client?: string;
  owners: SessionDevice[];
  available: boolean;
  conversation: SessionConversationState | null;
  onQuery: (deviceId: string, key: string, cursor?: string) => void;
  onClear: () => void;
}

function eventCategoryMeta(category: SessionConversationItemDescriptor['category']): {
  badgeTone: 'violet' | 'info' | 'success' | 'warning' | 'neutral';
  railClass: string;
  Icon: typeof Sparkles;
} {
  switch (category) {
    case 'thinking':
      return {
        badgeTone: 'violet',
        railClass: 'border-l-[var(--tm-violet)]',
        Icon: Sparkles,
      };
    case 'tool_call':
      return {
        badgeTone: 'info',
        railClass: 'border-l-[var(--tm-info)]',
        Icon: Terminal,
      };
    case 'tool_result':
      return {
        badgeTone: 'success',
        railClass: 'border-l-[var(--tm-success)]',
        Icon: CheckCircle2,
      };
    case 'context':
      return {
        badgeTone: 'warning',
        railClass: 'border-l-[var(--tm-warning)]',
        Icon: Info,
      };
    default:
      return {
        badgeTone: 'neutral',
        railClass: 'border-l-[var(--tm-border-strong)]',
        Icon: Layers,
      };
  }
}

/**
 * Smoothly animates event group expansion while ensuring collapsed groups
 * never mount `[data-message-role="tool"]` before opening.
 */
function EventGroupCollapse({
  open,
  children,
}: {
  open: boolean;
  children: () => React.ReactNode;
}) {
  const [mounted, setMounted] = useState(open);

  useEffect(() => {
    if (open) {
      setMounted(true);
      return;
    }
    if (prefersReducedMotion()) {
      setMounted(false);
      return;
    }
    const timer = window.setTimeout(() => setMounted(false), 240);
    return () => window.clearTimeout(timer);
  }, [open]);

  const shouldRender = open || mounted;

  return (
    <AnimatedCollapse open={open}>
      {shouldRender ? children() : null}
    </AnimatedCollapse>
  );
}

export function SessionConversation({
  detailKey,
  client,
  owners,
  available,
  conversation,
  onQuery,
  onClear,
}: Props) {
  const [selected, setSelected] = useState('');
  const [showAllEvents, setShowAllEvents] = useState(false);
  const [openEventGroups, setOpenEventGroups] = useState<Set<string>>(() => new Set());
  const [searchQuery, setSearchQuery] = useState('');

  // Prefer explicit user selection; if a conversation is already loaded/loading for this detailKey,
  // retain its source device even if it briefly ticks stale so background polls never wipe loaded text.
  const loadedOwner =
    conversation?.key === detailKey &&
    conversation.deviceId &&
    (conversation.messages.length > 0 || conversation.loading)
      ? owners.find((source) => source.deviceId === conversation.deviceId)
      : undefined;

  const owner =
    owners.find((source) => source.deviceId === selected) ||
    loadedOwner ||
    owners.find((source) => !source.stale) ||
    owners[0];
  const target = owner?.deviceId || '';
  const supported = client === 'codex' || client === 'antigravity';
  const canRead = supported && available && Boolean(owner && !owner.stale);
  const current =
    conversation?.key === detailKey && conversation.deviceId === target
      ? conversation
      : null;

  useEffect(() => {
    onClear();
    setShowAllEvents(false);
    setOpenEventGroups(new Set());
    setSearchQuery('');
    return onClear;
  }, [detailKey, target, onClear]);

  const grouped = useMemo(
    () => groupConversationBlocks(current?.messages || [], searchQuery),
    [current?.messages, searchQuery],
  );

  const hasSearch = Boolean(searchQuery.trim());

  // Auto-expand matching event groups when search query changes, without overriding manual collapse afterwards.
  useEffect(() => {
    if (!hasSearch) return;
    const matchingEventIds = grouped.blocks
      .filter((block) => block.type === 'events')
      .map((block) => block.id);
    if (matchingEventIds.length === 0) return;
    setOpenEventGroups((previous) => {
      const next = new Set(previous);
      let changed = false;
      for (const id of matchingEventIds) {
        if (!next.has(id)) {
          next.add(id);
          changed = true;
        }
      }
      return changed ? next : previous;
    });
  }, [hasSearch, searchQuery, grouped.blocks]);

  if (!supported) return null;

  const hasMessages = Boolean(current && current.messages.length > 0);
  const isInitialLoading = Boolean(current?.loading && !hasMessages);
  const isLoadingMore = Boolean(current?.loading && hasMessages);
  const terminalError = Boolean(current && isTerminalConversationError(current.error));
  const retryableError = Boolean(current?.error && !terminalError);

  const handleReadConversation = (cursor?: string) => {
    if (target && !selected) setSelected(target);
    onQuery(target, detailKey, cursor);
  };

  const handleToggleEventGroup = (groupId: string) => {
    if (showAllEvents) {
      setShowAllEvents(false);
      const next = new Set(
        grouped.blocks
          .filter((b) => b.type === 'events' && b.id !== groupId)
          .map((b) => b.id),
      );
      setOpenEventGroups(next);
      return;
    }
    setOpenEventGroups((previous) => {
      const next = new Set(previous);
      if (next.has(groupId)) next.delete(groupId);
      else next.add(groupId);
      return next;
    });
  };

  const handleToggleAllEvents = () => {
    if (showAllEvents) {
      setShowAllEvents(false);
      setOpenEventGroups(new Set());
    } else {
      setShowAllEvents(true);
    }
  };

  const subtitleText = canRead
    ? `按需从 ${owner?.hostname || target} 读取本机会话（不受周期筛选），默认折叠工具与上下文事件`
    : !available
    ? '连接恢复且应用位于前台时，可查询在线设备的对话'
    : '这条会话暂无在线来源设备';

  return (
    <section
      id="session-conversation"
      className="glass-panel rounded-[18px] p-4 sm:p-5 space-y-3.5 scroll-mt-16"
      data-session-conversation="true"
      aria-busy={current?.loading || false}
    >
      <SectionHeader
        icon={
          <span className="tm-icon-badge w-7 h-7">
            <MessageSquare className="w-3.5 h-3.5" />
          </span>
        }
        title="对话与上下文"
        badge={
          canRead ? (
            <Badge tone="success" size="xs">
              <StatusBeacon tone="success" pulse size="sm" />
              <span>设备在线</span>
            </Badge>
          ) : undefined
        }
        subtitle={subtitleText}
        action={
          <button
            type="button"
            data-read-conversation="true"
            disabled={!canRead || current?.loading}
            onClick={() => handleReadConversation()}
            className="tm-pressable min-h-[44px] px-3.5 rounded-[11px] bg-[var(--tm-accent-soft-bg)] hover:bg-[var(--tm-bg-control-hover)] border border-[var(--tm-accent-soft-border)] text-[var(--tm-accent-text)] text-xs font-semibold disabled:opacity-40 flex items-center gap-1.5 shrink-0 whitespace-nowrap"
          >
            {current?.loading ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
            ) : null}
            <span>{current?.loading ? '读取中…' : current ? '刷新对话' : '查看对话'}</span>
          </button>
        }
      />

      {owners.length > 1 && (
        <label className="block text-xs text-[var(--tm-text-secondary)] space-y-1.5">
          <span className="font-medium">来源设备</span>
          <div className="relative">
            <select
              aria-label="对话来源设备"
              value={target}
              onChange={(event) => setSelected(event.target.value)}
              className="w-full min-h-[44px] appearance-none pl-3.5 pr-10 py-2 rounded-[11px] glass-inset border border-[var(--tm-border-default)] hover:border-[var(--tm-border-strong)] text-xs font-medium text-[var(--tm-text-primary)] focus-visible:outline-none focus-visible:border-[var(--tm-border-accent)] focus-visible:shadow-[0_0_0_3px_var(--tm-focus-glow),var(--tm-shadow-inset)] transition-[border-color,box-shadow] duration-150"
            >
              {owners.map((source) => (
                <option key={source.deviceId} value={source.deviceId} className="bg-[var(--tm-bg-dialog)] text-[var(--tm-text-primary)]">
                  {source.hostname} · {source.deviceId}
                  {source.stale ? '（离线）' : ''}
                </option>
              ))}
            </select>
            <ChevronDown
              aria-hidden="true"
              className="w-4 h-4 text-[var(--tm-text-muted)] pointer-events-none absolute right-3 top-1/2 -translate-y-1/2"
            />
          </div>
        </label>
      )}

      {current?.error && (
        <div data-conversation-error="true">
          <InlineAlert tone="amber" role="alert">
            {conversationError(current.error)}
          </InlineAlert>
        </div>
      )}

      {current?.incomplete && (
        <InlineAlert tone="amber">
          日志包含尚未写完或无法识别的记录，当前显示已读取内容。
        </InlineAlert>
      )}

      {isInitialLoading && (
        <div className="space-y-3 pt-2 border-t border-[var(--tm-border-subtle)] tm-enter-fade" aria-hidden="true">
          <div className="ml-6 rounded-[14px] glass-inset p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="tm-skeleton h-4 w-12 rounded-full" />
              <div className="tm-skeleton h-3.5 w-20 rounded-md" />
            </div>
            <div className="tm-skeleton h-3.5 w-4/5 rounded-md" />
          </div>
          <div className="rounded-[14px] glass-inset p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="tm-skeleton h-4 w-14 rounded-full" />
              <div className="tm-skeleton h-3.5 w-24 rounded-md" />
            </div>
            <div className="tm-skeleton h-3.5 w-full rounded-md" />
            <div className="tm-skeleton h-3.5 w-5/6 rounded-md" />
            <div className="tm-skeleton h-3.5 w-2/3 rounded-md" />
          </div>
        </div>
      )}

      {current && !current.loading && !current.error && current.messages.length === 0 && (
        <EmptyState
          compact
          tone="slate"
          title="暂无文字消息"
          description="日志中没有可显示的文字消息。"
        />
      )}

      {hasMessages && (
        <div className="space-y-2.5 pt-3 border-t border-[var(--tm-border-subtle)]">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2 text-[11px] tabular-nums text-[var(--tm-text-secondary)] flex-wrap">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[9px] glass-inset">
                <MessageSquare
                  className="w-3.5 h-3.5 text-[var(--tm-accent-text)] shrink-0"
                  aria-hidden="true"
                />
                <span>
                  对话{' '}
                  <strong className="font-mono-tabular text-[var(--tm-number)]">
                    {hasSearch
                      ? `${grouped.matchedDialogueCount}/${grouped.dialogueCount}`
                      : grouped.dialogueCount}
                  </strong>
                </span>
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[9px] glass-inset text-[var(--tm-text-secondary)]">
                <Layers className="w-3.5 h-3.5 text-[var(--tm-warning)] shrink-0" aria-hidden="true" />
                <span>
                  事件{' '}
                  <strong className="font-mono-tabular text-[var(--tm-number)]">
                    {hasSearch
                      ? `${grouped.matchedEventCount}/${grouped.eventCount}`
                      : grouped.eventCount}
                  </strong>
                </span>
              </span>
            </div>

            {grouped.eventCount > 0 && (
              <button
                type="button"
                data-toggle-conversation-events="true"
                aria-pressed={showAllEvents}
                onClick={handleToggleAllEvents}
                className={`tm-pressable min-h-[42px] px-3 rounded-[10px] text-xs font-semibold border inline-flex items-center gap-1.5 ${
                  showAllEvents
                    ? 'bg-[var(--tm-accent-soft-bg)] border-[var(--tm-accent-soft-border)] text-[var(--tm-accent-text)] shadow-[var(--tm-shadow-panel)]'
                    : 'bg-[var(--tm-bg-control)] hover:bg-[var(--tm-bg-control-hover)] border-[var(--tm-border-default)] hover:border-[var(--tm-border-strong)] text-[var(--tm-text-secondary)] hover:text-[var(--tm-text-primary)]'
                }`}
              >
                {showAllEvents ? (
                  <>
                    <EyeOff className="w-3.5 h-3.5 text-[var(--tm-accent-text)] shrink-0" aria-hidden="true" />
                    <span>隐藏事件详情</span>
                  </>
                ) : (
                  <>
                    <Eye className="w-3.5 h-3.5 text-[var(--tm-accent-text)] shrink-0" aria-hidden="true" />
                    <span className="tabular-nums">显示全部事件 ({grouped.eventCount})</span>
                  </>
                )}
              </button>
            )}
          </div>

          {(grouped.dialogueCount + grouped.eventCount > 2 || hasSearch) && (
            <SearchField
              value={searchQuery}
              onChange={setSearchQuery}
              placeholder="搜索已加载的对话、工具名称或上下文…"
              ariaLabel="搜索对话与上下文"
              clearAriaLabel="清除对话搜索"
              inputProps={{ 'data-conversation-search': 'true' }}
            />
          )}
        </div>
      )}

      <div className="space-y-3 relative" data-conversation-messages="true">
        {hasMessages && hasSearch && grouped.blocks.length === 0 && (
          <EmptyState
            compact
            tone="slate"
            title="未找到匹配记录"
            description={`当前已加载内容中未找到匹配「${searchQuery.trim()}」的记录。`}
          />
        )}

        {hasMessages &&
          !hasSearch &&
          grouped.dialogueCount === 0 &&
          grouped.eventCount > 0 &&
          !showAllEvents &&
          openEventGroups.size === 0 && (
            <InlineAlert tone="sky">
              当前页共有 {grouped.eventCount} 条上下文与工具事件，默认已收起；轻触下方「查看事件详情」或上方「显示全部事件」即可查看。
            </InlineAlert>
          )}

        {grouped.blocks.map((block, blockIndex) => {
          const isLastBlock = blockIndex === grouped.blocks.length - 1;
          if (block.type === 'dialogue') {
            const { item, meta } = block;
            const isUser = item.role === 'user';
            return (
              <div key={item.id} className="relative">
                {!isLastBlock && (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute left-4 -bottom-3 h-3 w-px bg-[var(--tm-border-default)]"
                  />
                )}
                <article
                  data-message-role={item.role}
                  className={`tm-enter-fade rounded-[14px] p-3.5 border shadow-[var(--tm-shadow-panel)] [content-visibility:auto] [contain-intrinsic-size:auto_120px] ${
                    isUser
                      ? 'ml-4 rounded-tr-[5px] border-[var(--tm-accent-soft-border)] border-l-2 border-l-[var(--tm-accent)] bg-[var(--tm-accent-soft-bg)]'
                      : 'rounded-tl-[5px] border-[var(--tm-border-default)] border-l-2 border-l-[var(--tm-success)] bg-[var(--tm-bg-surface-elevated)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-2.5">
                    <div className="flex items-center gap-2 min-w-0 flex-wrap">
                      <Badge tone={isUser ? 'accent' : 'success'} size="xs">
                        {isUser ? (
                          <User className="w-3 h-3 shrink-0" aria-hidden="true" />
                        ) : (
                          <Bot className="w-3 h-3 shrink-0" aria-hidden="true" />
                        )}
                        <span>{meta.badge}</span>
                      </Badge>
                      <span className="text-[11px] text-[var(--tm-text-muted)] tabular-nums">
                        <span className="font-mono-tabular">
                          {item.timestamp ? formatFullTime(item.timestamp) : '时间未提供'}
                        </span>
                        {item.parts > 1
                          ? ` · 已合并 ${item.parts} 段续文`
                          : item.continued
                          ? ' · 续文'
                          : ''}
                      </span>
                    </div>

                    <CopyButton text={item.text} ariaLabel={`复制${meta.badge}`} />
                  </div>

                  {isUser ? (
                    <div className="whitespace-pre-wrap break-words [overflow-wrap:anywhere] text-[13px] leading-relaxed text-[var(--tm-text-primary)] select-text">
                      {item.text}
                    </div>
                  ) : (
                    <MarkdownRenderer
                      markdown={item.text}
                      variant="compact"
                      fontScale="sm"
                      accent="sky"
                      className="select-text"
                    />
                  )}
                </article>
              </div>
            );
          }

          const groupOpen = showAllEvents || openEventGroups.has(block.id);
          return (
            <div key={block.id} className="relative pl-3">
              {/* Subtle vertical timeline connector */}
              <span
                aria-hidden="true"
                className="pointer-events-none absolute left-1 top-2 bottom-2 w-[2px] rounded-full bg-[var(--tm-border-default)]"
              />
              <div
                data-event-group={block.id}
                className={`rounded-[13px] border overflow-hidden transition-colors duration-150 ${
                  groupOpen
                    ? 'border-[var(--tm-border-strong)] bg-[var(--tm-bg-surface-elevated)]'
                    : 'border-[var(--tm-border-default)] bg-[var(--tm-bg-row)]'
                }`}
              >
                <button
                  type="button"
                  data-event-group-toggle={block.id}
                  aria-expanded={groupOpen}
                  onClick={() => handleToggleEventGroup(block.id)}
                  className="w-full min-h-[44px] px-3.5 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-[var(--tm-bg-row-hover)] active:bg-[var(--tm-bg-control)] transition-colors"
                >
                  <div className="flex items-center gap-2 min-w-0 flex-1 flex-wrap text-xs">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--tm-text-primary)] shrink-0">
                      <span className="w-6 h-6 rounded-[8px] bg-[var(--tm-bg-control)] border border-[var(--tm-border-subtle)] inline-flex items-center justify-center shrink-0">
                        {block.counts.tool > 0 ? (
                          <Terminal className="w-3.5 h-3.5 text-[var(--tm-info)] shrink-0" aria-hidden="true" />
                        ) : (
                          <Sparkles className="w-3.5 h-3.5 text-[var(--tm-violet)] shrink-0" aria-hidden="true" />
                        )}
                      </span>
                      <span>{groupOpen ? '事件详情' : '查看事件详情'}</span>
                    </span>
                    <span className="text-[11px] text-[var(--tm-text-muted)] tabular-nums truncate min-w-0">
                      {block.counts.total} 条（{block.summaryLabel}）
                    </span>
                  </div>

                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--tm-accent-text)] shrink-0">
                    <span>{groupOpen ? '收起' : '展开'}</span>
                    <ChevronDown
                      aria-hidden="true"
                      className={`w-4 h-4 transition-transform duration-[220ms] ease-[var(--tm-ease-spring)] ${
                        groupOpen ? 'rotate-180 text-[var(--tm-accent-text)]' : 'text-[var(--tm-text-muted)]'
                      }`}
                    />
                  </span>
                </button>

                <EventGroupCollapse open={groupOpen}>
                  {() => (
                    <div
                      data-event-group-list={block.id}
                      className="px-3 pb-3 pt-2.5 border-t border-[var(--tm-border-subtle)] space-y-2"
                    >
                      {block.events.map(({ item, meta }) => {
                        const cat = eventCategoryMeta(meta.category);
                        const CatIcon = cat.Icon;
                        return (
                          <details
                            key={item.id}
                            data-message-role={item.role}
                            data-event-kind={item.kind}
                            className={`group rounded-[11px] glass-inset border-l-2 ${cat.railClass} p-3 [content-visibility:auto] [contain-intrinsic-size:auto_64px]`}
                          >
                            <summary className="list-none [&::-webkit-details-marker]:hidden min-h-[44px] cursor-pointer flex flex-col justify-center gap-1 text-xs text-[var(--tm-text-primary)]">
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-1.5 min-w-0 flex-1 flex-wrap">
                                  <Badge tone={cat.badgeTone} size="xs" className="shrink-0">
                                    <CatIcon className="w-3 h-3 shrink-0" aria-hidden="true" />
                                    <span>{meta.badge}</span>
                                  </Badge>
                                  {meta.detail && meta.detail !== meta.badge && (
                                    <span className="font-mono-tabular text-[11px] text-[var(--tm-text-secondary)] truncate min-w-0">
                                      {meta.detail}
                                    </span>
                                  )}
                                  {item.parts > 1 ? (
                                    <span className="text-[11px] text-[var(--tm-text-muted)] shrink-0 tabular-nums">
                                      · 合并 {item.parts} 段
                                    </span>
                                  ) : item.continued ? (
                                    <span className="text-[11px] text-[var(--tm-text-muted)] shrink-0">
                                      · 续文
                                    </span>
                                  ) : null}
                                </div>

                                <div className="flex items-center gap-1.5 shrink-0 text-[11px] text-[var(--tm-text-muted)] font-mono-tabular">
                                  {item.timestamp && <span>{formatShortTime(item.timestamp)}</span>}
                                  <ChevronRight
                                    aria-hidden="true"
                                    className="w-4 h-4 text-[var(--tm-text-muted)] transition-transform duration-[220ms] ease-[var(--tm-ease-spring)] group-open:rotate-90 group-open:text-[var(--tm-accent-text)]"
                                  />
                                </div>
                              </div>

                              <p className="text-[11px] text-[var(--tm-text-muted)] font-mono-tabular truncate group-open:hidden">
                                {meta.preview}
                              </p>
                            </summary>

                            <div className="tm-details-body mt-2.5 pt-2.5 border-t border-[var(--tm-border-subtle)] space-y-2">
                              <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--tm-text-muted)] flex-wrap">
                                <span className="tabular-nums">
                                  <span className="font-mono-tabular">
                                    {item.timestamp ? formatFullTime(item.timestamp) : '时间未提供'}
                                  </span>
                                  {item.parts > 1
                                    ? ` · 已合并 ${item.parts} 段续文`
                                    : item.continued
                                    ? ' · 续文'
                                    : ''}
                                </span>
                                <CopyButton text={item.text} ariaLabel={`复制${meta.badge}`} />
                              </div>

                              <pre className="whitespace-pre-wrap break-words [overflow-wrap:anywhere] text-xs leading-5 font-mono-tabular text-[var(--tm-text-primary)] select-text max-h-80 overflow-y-auto">
                                {item.text}
                              </pre>
                            </div>
                          </details>
                        );
                      })}
                    </div>
                  )}
                </EventGroupCollapse>
              </div>
            </div>
          );
        })}

        {isLoadingMore && (
          <div className="rounded-[12px] glass-inset p-3 space-y-2 tm-enter-fade" aria-hidden="true">
            <div className="tm-skeleton h-3.5 w-1/3 rounded-md" />
            <div className="tm-skeleton h-3.5 w-3/4 rounded-md" />
          </div>
        )}
      </div>

      {current?.nextCursor && (
        <button
          type="button"
          data-more-conversation="true"
          disabled={!canRead || current.loading || terminalError}
          onClick={() => handleReadConversation(current.nextCursor)}
          className="tm-pressable min-h-[44px] w-full rounded-[12px] bg-[var(--tm-bg-control)] hover:bg-[var(--tm-bg-control-hover)] border border-[var(--tm-border-default)] hover:border-[var(--tm-border-strong)] text-xs font-semibold text-[var(--tm-accent-text)] disabled:opacity-40 inline-flex items-center justify-center gap-1.5"
        >
          {current.loading ? (
            <RefreshCw className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
          ) : null}
          <span>
            {current.loading
              ? '正在读取…'
              : retryableError
              ? '重试加载后续对话'
              : '加载后续对话'}
          </span>
        </button>
      )}

      {current &&
        !current.loading &&
        !current.error &&
        !current.nextCursor &&
        current.messages.length > 0 && (
          <p className="text-[11px] text-[var(--tm-text-muted)] text-center">
            已读到当前日志末尾 · 新消息可点击刷新
          </p>
        )}
    </section>
  );
}
