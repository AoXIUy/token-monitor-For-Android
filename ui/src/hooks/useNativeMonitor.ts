import { useCallback, useEffect, useRef, useState } from 'react';
import { createInitialState, receiveNativeMessage } from '../nativeState';
import type { DisplayPrefs, LimitsPrefs, MonitorState, PeriodId, RecapPrefs, ReportGranularity } from '../types/monitor';
import {
  createDemoAgManager,
  createDemoPayload,
  createDemoRecapHistory,
  createDemoReports,
  createDemoSystemMonitor,
} from '../utils/demoData';
import { beginConversation } from '../conversationState';
import { beginReportDetail, beginReportsList } from '../reportsState';
import { beginAgManagerQuery, setAgManagerFilter } from '../agManagerState.js';
import {
  beginSystemMonitorQuery,
  pauseSystemMonitorLoading,
  selectSystemMonitorDevice,
  selectSystemMonitorMetric,
  selectSystemMonitorWindow,
  setSystemMonitorSort,
  toggleSystemMonitorPause,
} from '../systemMonitorState.js';
import { beginFixedRangeQuery, pauseFixedRangeLoading } from '../fixedRangeState.js';
import { beginAllTimeProjectsQuery, pauseAllTimeProjectsLoading } from '../allTimeProjectsState.js';
import {
  beginRecapCardExport,
  beginRecapHistoryQuery,
  loadBrowserRecapPrefs,
  pauseRecapHistoryLoading,
  readInitialNativeRecapPrefs,
  sanitizeRecapPrefs,
  saveBrowserRecapPrefs,
} from '../recapState.js';
import { loadBrowserLimitsPrefs, saveBrowserLimitsPrefs, sanitizeLimitsPrefs } from '../utils/limitsPrefs';
import {
  loadBrowserDisplayPrefs,
  readInitialNativeDisplayPrefs,
  saveBrowserDisplayPrefs,
  sanitizeDisplayPrefs,
} from '../utils/displayPrefs';
import { applyDocumentTheme, detectBrowserSystemDark, resolveThemeId } from '../utils/themes';

const BACK_DIALOG_SELECTOR =
  '#app-update-dialog[open], #device-picker-dialog[open], #ag-device-picker-dialog[open], #report-window-dialog[open]';

function buildInitialMonitorState(): MonitorState {
  const base = createInitialState();
  const nativeBootstrap = readInitialNativeDisplayPrefs();
  const nativeRecapPrefs = readInitialNativeRecapPrefs();
  if (nativeBootstrap) {
    return {
      ...base,
      displayPrefs: nativeBootstrap.prefs,
      systemDark: nativeBootstrap.systemDark,
      recap: nativeRecapPrefs ? { ...base.recap, prefs: nativeRecapPrefs } : base.recap,
    };
  }
  if (typeof window !== 'undefined' && !window.HubNative) {
    return {
      ...base,
      displayPrefs: loadBrowserDisplayPrefs(),
      systemDark: detectBrowserSystemDark(),
      recap: { ...base.recap, prefs: loadBrowserRecapPrefs() },
    };
  }
  return base;
}

export function useNativeMonitor() {
  const [state, setState] = useState<MonitorState>(buildInitialMonitorState);
  const current = useRef(state);
  const conversationSequence = useRef(0);
  const reportsSequence = useRef(0);
  const agManagerSequence = useRef(0);
  const systemMonitorSequence = useRef(0);
  const fixedRangeSequence = useRef(0);
  const allTimeProjectsSequence = useRef(0);
  const recapHistorySequence = useRef(0);
  const recapExportSequence = useRef(0);
  const caCertSequence = useRef(0);
  const lastBackInterceptRef = useRef<boolean | null>(null);
  const isBrowserPreview = typeof window !== 'undefined' && !window.HubNative;

  const syncBackIntercept = useCallback(() => {
    const canHandleBack =
      current.current.page === 'reports' ||
      current.current.page === 'recap' ||
      current.current.page === 'sessionDetail' ||
      (current.current.page === 'devices' && Boolean(current.current.systemMonitor.selectedDeviceId)) ||
      Boolean(typeof document !== 'undefined' && document.querySelector(BACK_DIALOG_SELECTOR));
    if (lastBackInterceptRef.current === canHandleBack) return;
    lastBackInterceptRef.current = canHandleBack;
    window.HubNative?.setBackInterceptEnabled?.(canHandleBack);
  }, []);

  const update = useCallback((change: (previous: MonitorState) => MonitorState) => {
    // Android can send connection, data and notification links in one task.
    // Keep the imperative back callback current even before React commits.
    const next = change(current.current);
    current.current = next;
    setState(next);
  }, []);

  // Keep document theme & color-scheme synced whenever displayPrefs.theme or systemDark updates.
  const resolvedTheme = resolveThemeId(state.displayPrefs.theme, state.systemDark);
  useEffect(() => {
    applyDocumentTheme(resolvedTheme, false);
  }, [resolvedTheme]);

  // In browser preview mode, track OS color scheme changes live for 'auto' theme.
  useEffect(() => {
    if (!isBrowserPreview || typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const handleChange = (event: MediaQueryListEvent) => {
      update((previous) => ({ ...previous, systemDark: event.matches }));
    };
    media.addEventListener('change', handleChange);
    return () => media.removeEventListener('change', handleChange);
  }, [isBrowserPreview, update]);

  const clearConversation = useCallback(() => {
    window.HubNative?.cancelConversation?.();
    update((previous) => (previous.conversation ? { ...previous, conversation: null } : previous));
  }, [update]);

  const clearReports = useCallback(() => {
    window.HubNative?.cancelReports?.();
    update((previous) =>
      previous.reports.listLoading || previous.reports.detailLoading
        ? { ...previous, reports: { ...previous.reports, listLoading: false, detailLoading: false } }
        : previous,
    );
  }, [update]);

  const queryAntigravityManager = useCallback(() => {
    const requestId = `agm-${Date.now()}-${++agManagerSequence.current}`;
    update((previous) => ({
      ...previous,
      agManager: beginAgManagerQuery(previous.agManager, { requestId }),
    }));
    if (window.HubNative?.queryAntigravityManager) {
      window.HubNative.queryAntigravityManager(requestId);
    } else if (isBrowserPreview) {
      const demo = createDemoAgManager();
      update((previous) =>
        receiveNativeMessage(previous, {
          type: 'antigravityManagerResult',
          requestId,
          payload: demo,
        }),
      );
    } else {
      update((previous) =>
        receiveNativeMessage(previous, {
          type: 'antigravityManagerError',
          requestId,
          code: 'unsupported_hub',
        }),
      );
    }
  }, [update, isBrowserPreview]);

  const cancelAntigravityManager = useCallback(() => {
    window.HubNative?.cancelAntigravityManager?.();
    update((previous) =>
      previous.agManager.loading
        ? { ...previous, agManager: { ...previous.agManager, loading: false } }
        : previous,
    );
  }, [update]);

  const querySystemMonitor = useCallback(() => {
    const requestId = `sys-${Date.now()}-${++systemMonitorSequence.current}`;
    update((previous) => ({
      ...previous,
      systemMonitor: beginSystemMonitorQuery(previous.systemMonitor, { requestId }),
    }));
    if (window.HubNative?.querySystemMonitor) {
      window.HubNative.querySystemMonitor(requestId);
    } else if (isBrowserPreview) {
      const now = Date.now();
      update((previous) =>
        receiveNativeMessage(previous, {
          type: 'systemMonitorResult',
          requestId,
          fetchedAt: now,
          data: createDemoSystemMonitor(now),
        }),
      );
    } else {
      update((previous) =>
        receiveNativeMessage(previous, {
          type: 'systemMonitorResult',
          requestId,
          fetchedAt: Date.now(),
          error: 'unsupported_hub',
        }),
      );
    }
  }, [update, isBrowserPreview]);

  const cancelSystemMonitor = useCallback(() => {
    window.HubNative?.cancelSystemMonitor?.();
    update((previous) => {
      const paused = pauseSystemMonitorLoading(previous.systemMonitor);
      return paused === previous.systemMonitor ? previous : { ...previous, systemMonitor: paused };
    });
  }, [update]);

  const updateSystemMonitorSort = useCallback(
    (sortBy: MonitorState['systemMonitor']['sortBy']) => {
      update((previous) => ({
        ...previous,
        systemMonitor: setSystemMonitorSort(previous.systemMonitor, sortBy),
      }));
    },
    [update],
  );

  const toggleSystemPause = useCallback(
    (orderedIds: string[]) => {
      update((previous) => ({
        ...previous,
        systemMonitor: toggleSystemMonitorPause(previous.systemMonitor, orderedIds),
      }));
    },
    [update],
  );

  const updateSystemMonitorDevice = useCallback(
    (deviceId: string) => {
      update((previous) => ({
        ...previous,
        systemMonitor: selectSystemMonitorDevice(previous.systemMonitor, deviceId),
      }));
    },
    [update],
  );

  const updateSystemMonitorMetric = useCallback(
    (metric: MonitorState['systemMonitor']['selectedMetric']) => {
      update((previous) => ({
        ...previous,
        systemMonitor: selectSystemMonitorMetric(previous.systemMonitor, metric),
      }));
    },
    [update],
  );

  const updateSystemMonitorWindow = useCallback(
    (minutes: 1 | 5 | 15) => {
      update((previous) => ({
        ...previous,
        systemMonitor: selectSystemMonitorWindow(previous.systemMonitor, minutes),
      }));
    },
    [update],
  );

  const queryFixedRange = useCallback(
    (period: PeriodId, signature: string) => {
      const requestId = `fr-${Date.now()}-${++fixedRangeSequence.current}`;
      update((previous) => ({
        ...previous,
        fixedRange: beginFixedRangeQuery(previous.fixedRange, {
          period,
          requestId,
          signature,
          revisions: previous.stats?.fixedRangeRevisions ?? null,
        }),
      }));
      if (window.HubNative?.queryFixedRange) {
        window.HubNative.queryFixedRange(period, requestId);
      } else {
        update((previous) =>
          receiveNativeMessage(previous, {
            type: 'fixedRangeResult',
            period,
            requestId,
            error: isBrowserPreview ? '' : 'unsupported_app',
          }),
        );
      }
    },
    [update, isBrowserPreview],
  );

  const cancelFixedRange = useCallback(() => {
    window.HubNative?.cancelFixedRange?.();
    update((previous) => {
      const paused = pauseFixedRangeLoading(previous.fixedRange);
      return paused === previous.fixedRange ? previous : { ...previous, fixedRange: paused };
    });
  }, [update]);

  const queryAllTimeProjects = useCallback(
    (signature: string) => {
      const requestId = `atp-${Date.now()}-${++allTimeProjectsSequence.current}`;
      update((previous) => ({
        ...previous,
        allTimeProjects: beginAllTimeProjectsQuery(previous.allTimeProjects, {
          requestId,
          signature,
          revisions: previous.stats?.allTimeProjectRevisions ?? null,
        }),
      }));
      if (window.HubNative?.queryAllTimeProjects) {
        window.HubNative.queryAllTimeProjects(requestId);
      } else {
        update((previous) =>
          receiveNativeMessage(previous, {
            type: 'allTimeProjectsResult',
            requestId,
            devices: {},
          }),
        );
      }
    },
    [update],
  );

  const cancelAllTimeProjects = useCallback(() => {
    window.HubNative?.cancelAllTimeProjects?.();
    update((previous) => {
      const paused = pauseAllTimeProjectsLoading(previous.allTimeProjects);
      return paused === previous.allTimeProjects ? previous : { ...previous, allTimeProjects: paused };
    });
  }, [update]);

  const queryRecapHistory = useCallback(() => {
    const requestId = `rh-${Date.now()}-${++recapHistorySequence.current}`;
    update((previous) => ({
      ...previous,
      recap: beginRecapHistoryQuery(previous.recap, { requestId }),
    }));
    if (window.HubNative?.queryRecapHistory) {
      window.HubNative.queryRecapHistory(requestId);
    } else if (isBrowserPreview) {
      update((previous) =>
        receiveNativeMessage(previous, {
          type: 'recapHistoryResult',
          requestId,
          historyRevision: previous.stats?.historyRevision || 'demo-recap',
          data: createDemoRecapHistory(),
        }),
      );
    } else {
      update((previous) =>
        receiveNativeMessage(previous, {
          type: 'recapHistoryResult',
          requestId,
          error: 'unsupported_hub',
        }),
      );
    }
  }, [update, isBrowserPreview]);

  const cancelRecapHistory = useCallback(() => {
    window.HubNative?.cancelRecapHistory?.();
    update((previous) => {
      const paused = pauseRecapHistoryLoading(previous.recap);
      return paused === previous.recap ? previous : { ...previous, recap: paused };
    });
  }, [update]);

  const saveRecapPrefs = useCallback(
    (prefs: RecapPrefs) => {
      const clean = sanitizeRecapPrefs(prefs);
      update((previous) => ({ ...previous, recap: { ...previous.recap, prefs: clean } }));
      if (window.HubNative?.saveRecapPrefs) {
        window.HubNative.saveRecapPrefs(JSON.stringify(clean));
      } else {
        saveBrowserRecapPrefs(clean);
      }
    },
    [update],
  );

  const exportRecapCard = useCallback(
    (dataUrl: string, filename: string, mode: 'save' | 'share') => {
      const requestId = `rc-${Date.now()}-${++recapExportSequence.current}`;
      update((previous) => ({
        ...previous,
        recap: beginRecapCardExport(previous.recap, { requestId, mode }),
      }));
      if (window.HubNative?.exportRecapCard) {
        window.HubNative.exportRecapCard(dataUrl, filename, mode, requestId);
        return;
      }
      // Browser preview fallback: download PNG directly or open Web Share API.
      try {
        const link = document.createElement('a');
        link.href = dataUrl;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        update((previous) =>
          receiveNativeMessage(previous, {
            type: 'recapCardExportResult',
            requestId,
            mode,
            ok: true,
            message: mode === 'share' ? '已导出卡片 PNG（浏览器预览）' : '已保存卡片 PNG',
          }),
        );
      } catch {
        update((previous) =>
          receiveNativeMessage(previous, {
            type: 'recapCardExportResult',
            requestId,
            mode,
            ok: false,
            message: '无法导出 PNG',
          }),
        );
      }
    },
    [update],
  );

  const updateAgManagerFilter = useCallback(
    (patch: {
      deviceId?: string;
      tierFilter?: 'all' | 'ULTRA' | 'PRO' | 'PLUS' | 'ENTERPRISE' | 'FREE';
      statusFilter?: 'all' | 'available' | 'abnormal';
      searchQuery?: string;
    }) => {
      update((previous) => ({ ...previous, agManager: setAgManagerFilter(previous.agManager, patch) }));
    },
    [update],
  );

  const queryReportsList = useCallback(
    (granularity: '' | ReportGranularity = '', limit = 50) => {
      const requestId = `rl-${Date.now()}-${++reportsSequence.current}`;
      update((previous) => ({
        ...previous,
        reports: beginReportsList(previous.reports, { granularity, requestId }),
      }));
      if (window.HubNative?.listReports) {
        window.HubNative.listReports(granularity, limit, requestId);
      } else if (isBrowserPreview) {
        const demo = createDemoReports();
        const filtered = granularity
          ? demo.items.filter((item) => item.granularity === granularity)
          : demo.items;
        update((previous) =>
          receiveNativeMessage(previous, {
            type: 'reportsList',
            granularity,
            requestId,
            data: { ok: true, config: demo.config, integrations: demo.integrations, reports: filtered },
          }),
        );
      } else {
        update((previous) =>
          receiveNativeMessage(previous, {
            type: 'reportsList',
            granularity,
            requestId,
            error: 'unsupported_hub',
          }),
        );
      }
    },
    [update, isBrowserPreview],
  );

  const queryReportDetail = useCallback(
    (granularity: ReportGranularity, periodKey = 'current') => {
      const requestId = `rd-${Date.now()}-${++reportsSequence.current}`;
      update((previous) => ({
        ...previous,
        reports: beginReportDetail(previous.reports, { granularity, periodKey, requestId }),
      }));
      if (window.HubNative?.getReport) {
        window.HubNative.getReport(granularity, periodKey, requestId);
      } else if (isBrowserPreview) {
        const demo = createDemoReports();
        const entry =
          demo.details[`${granularity}:${periodKey}`] || demo.details[`${granularity}:current`];
        update((previous) =>
          receiveNativeMessage(previous, {
            type: 'reportDetail',
            granularity,
            periodKey,
            requestId,
            ...(entry
              ? {
                  data: {
                    ok: true,
                    report: entry.report,
                    markdown: entry.markdown,
                    aiAnalysis: entry.aiAnalysis,
                  },
                }
              : { error: 'not_found' }),
          }),
        );
      } else {
        update((previous) =>
          receiveNativeMessage(previous, {
            type: 'reportDetail',
            granularity,
            periodKey,
            requestId,
            error: 'unsupported_hub',
          }),
        );
      }
    },
    [update, isBrowserPreview],
  );

  const queryConversation = useCallback(
    (deviceId: string, key: string, cursor = '') => {
      const query = {
        deviceId,
        key,
        cursor,
        requestId: `${Date.now()}-${++conversationSequence.current}`,
      };
      update((previous) => ({
        ...previous,
        conversation: beginConversation(previous.conversation, query),
      }));
      if (window.HubNative?.conversation) {
        window.HubNative.conversation(deviceId, key, cursor, query.requestId);
      } else {
        update((previous) =>
          receiveNativeMessage(previous, {
            type: 'conversation',
            ...query,
            page: { error: window.HubNative ? 'unsupported_app' : 'preview_unavailable' },
          }),
        );
      }
    },
    [update],
  );

  const saveLimitsPrefs = useCallback(
    (prefs: LimitsPrefs) => {
      const clean = sanitizeLimitsPrefs(prefs);
      update((previous) => ({ ...previous, limitsPrefs: clean }));
      if (window.HubNative?.saveLimitsPrefs) {
        window.HubNative.saveLimitsPrefs(JSON.stringify(clean));
      } else {
        saveBrowserLimitsPrefs(clean);
      }
    },
    [update],
  );

  const saveDisplayPrefs = useCallback(
    (prefs: DisplayPrefs) => {
      const clean = sanitizeDisplayPrefs(prefs);
      const nextResolved = resolveThemeId(clean.theme, current.current.systemDark);
      applyDocumentTheme(nextResolved, true);
      update((previous) => ({ ...previous, displayPrefs: clean }));
      if (window.HubNative?.saveDisplayPrefs) {
        window.HubNative.saveDisplayPrefs(JSON.stringify(clean));
      } else {
        saveBrowserDisplayPrefs(clean);
      }
    },
    [update],
  );

  const loadBrowserDemo = useCallback(
    (customUrl?: string, allowHttpFlag?: boolean, targetProfileId?: string) => {
      const now = Date.now();
      const demo = createDemoPayload(now);
      const targetUrl = customUrl?.trim() || demo.connectionUrl;
      const allowHttp = Boolean(allowHttpFlag);
      update((previous) => {
        const matched = targetProfileId
          ? previous.hubProfiles.find((profile) => profile.id === targetProfileId)
          : previous.hubProfiles.find(
              (profile) => profile.url === targetUrl && profile.allowHttp === allowHttp,
            );
        const nextId = matched
          ? matched.id
          : previous.hubProfiles.length === 0
            ? 'demo-primary'
            : `demo-${Date.now().toString(36)}`;
        const hubProfiles = matched
          ? previous.hubProfiles
          : [
              ...previous.hubProfiles,
              {
                id: nextId,
                name: previous.hubProfiles.length === 0 ? '示例 Hub' : targetUrl,
                url: targetUrl,
                allowHttp,
              },
            ];
        let next = receiveNativeMessage(previous, {
          type: 'connection',
          url: matched ? matched.url : targetUrl,
          allowHttp: matched ? matched.allowHttp : allowHttp,
          hasCustomCa: Boolean(matched?.hasCustomCa),
          activeHubProfileId: nextId,
          hubProfiles,
        });
        next = receiveNativeMessage(next, { type: 'status', state: 'online' });
        next = receiveNativeMessage(next, { type: 'stats', data: demo.stats, fetchedAt: now });
        next = receiveNativeMessage(next, {
          type: 'limitAccountPresentation',
          data: demo.limitAccountPresentation,
        });
        next = receiveNativeMessage(next, { type: 'quotaHistory', ...demo.quotaHistory });
        next = receiveNativeMessage(next, { type: 'subscriptions', data: demo.subscriptions });
        next = receiveNativeMessage(next, {
          type: 'notifications',
          enabled: demo.notifications.enabled,
          permission: demo.notifications.permission,
          message: demo.notifications.message,
          lastReadAt: demo.notifications.lastReadAt,
        });
        next = receiveNativeMessage(next, {
          type: 'approvalAlerts',
          ...demo.approvals,
        });
        next = receiveNativeMessage(next, {
          type: 'appUpdate',
          ...demo.appUpdate,
        });
        next = receiveNativeMessage(next, {
          type: 'antigravityManagerResult',
          payload: createDemoAgManager(now),
        });
        next = receiveNativeMessage(next, {
          type: 'systemMonitorResult',
          fetchedAt: now,
          data: createDemoSystemMonitor(now),
        });
        next = receiveNativeMessage(next, {
          type: 'recapHistoryResult',
          historyRevision: 'demo-recap',
          data: createDemoRecapHistory(now),
        });
        return next;
      });
    },
    [update],
  );

  useEffect(() => {
    const receive = (serialized: string | Record<string, unknown>) => {
      let message: unknown;
      try {
        message = typeof serialized === 'string' ? JSON.parse(serialized) : serialized;
      } catch {
        return;
      }
      if (!message || typeof message !== 'object' || Array.isArray(message)) return;
      update((previous) => receiveNativeMessage(previous, message as Record<string, unknown>));
    };
    const back = () => {
      if (document.querySelector('#app-update-dialog[open]')) {
        update((previous) => ({
          ...previous,
          dismissedUpdatePrompt: previous.appUpdate.promptToken,
        }));
        window.HubNative?.dismissAppUpdatePrompt?.();
        return true;
      }
      if (document.querySelector('#device-picker-dialog[open]')) {
        window.dispatchEvent(new CustomEvent('tm-close-device-picker'));
        return true;
      }
      if (document.querySelector('#ag-device-picker-dialog[open]')) {
        window.dispatchEvent(new CustomEvent('tm-close-ag-device-picker'));
        return true;
      }
      if (document.querySelector('#report-window-dialog[open]')) {
        window.dispatchEvent(new CustomEvent('tm-close-report-window'));
        return true;
      }
      if (current.current.page === 'devices' && current.current.systemMonitor.selectedDeviceId) {
        update((previous) => ({
          ...previous,
          systemMonitor: selectSystemMonitorDevice(previous.systemMonitor, ''),
        }));
        window.scrollTo(0, 0);
        return true;
      }
      if (current.current.page === 'reports' || current.current.page === 'recap') {
        update((previous) => ({ ...previous, page: 'overview' }));
        window.scrollTo(0, 0);
        return true;
      }
      if (current.current.page !== 'sessionDetail') return false;
      update((previous) => ({ ...previous, page: 'sessions' }));
      window.scrollTo(0, 0);
      return true;
    };
    window.receiveNative = receive;
    window.handleBackNavigation = back;
    if (window.HubNative?.ready) {
      window.HubNative.ready();
    } else {
      const savedPrefs = loadBrowserLimitsPrefs();
      const savedDisplayPrefs = loadBrowserDisplayPrefs();
      const browserDark = detectBrowserSystemDark();
      loadBrowserDemo();
      update((previous) => {
        let next = receiveNativeMessage(previous, { type: 'limitsPrefs', ...savedPrefs });
        next = receiveNativeMessage(next, {
          type: 'displayPrefs',
          ...savedDisplayPrefs,
          systemDark: browserDark,
        });
        return next;
      });
    }
    return () => {
      if (window.receiveNative === receive) delete window.receiveNative;
      if (window.handleBackNavigation === back) delete window.handleBackNavigation;
    };
  }, [update, loadBrowserDemo]);

  // Keep Android's OnBackInvokedCallback registered only when JS actually owns back navigation,
  // preserving Android 16 predictive back-to-home transitions on root tabs.
  useEffect(() => {
    syncBackIntercept();
  }, [
    state.page,
    state.foreground,
    state.systemMonitor.selectedDeviceId,
    state.appUpdate.promptToken,
    state.dismissedUpdatePrompt,
    state.appUpdate.download.phase,
    syncBackIntercept,
  ]);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.HubNative?.setBackInterceptEnabled) return;
    if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return;
    syncBackIntercept();
    const observer = new MutationObserver(() => {
      syncBackIntercept();
    });
    observer.observe(document.body, {
      attributes: true,
      attributeFilter: ['open'],
      childList: true,
      subtree: true,
    });
    return () => {
      observer.disconnect();
      lastBackInterceptRef.current = null;
    };
  }, [syncBackIntercept]);

  const pickCaCertificate = useCallback(() => {
    const requestId = `ca-${Date.now()}-${++caCertSequence.current}`;
    update((previous) => ({
      ...previous,
      caDraft: {
        requestId,
        loading: true,
        draftToken: previous.caDraft?.draftToken || '',
        cert: previous.caDraft?.cert || null,
        error: '',
      },
    }));
    if (window.HubNative?.pickCaCertificate) {
      window.HubNative.pickCaCertificate(requestId);
    } else {
      update((previous) =>
        receiveNativeMessage(previous, {
          type: 'caCertDraft',
          requestId,
          ok: false,
          error: '浏览器预览模式不支持系统文件选择器，请在 Android 客户端导入证书',
        }),
      );
    }
  }, [update]);

  const validateCaCertificatePem = useCallback(
    (pem: string) => {
      const requestId = `ca-${Date.now()}-${++caCertSequence.current}`;
      update((previous) => ({
        ...previous,
        caDraft: {
          requestId,
          loading: true,
          draftToken: previous.caDraft?.draftToken || '',
          cert: previous.caDraft?.cert || null,
          error: '',
        },
      }));
      if (window.HubNative?.validateCaCertificatePem) {
        window.HubNative.validateCaCertificatePem(pem, requestId);
      } else if (isBrowserPreview) {
        const trimmed = pem.trim();
        if (!trimmed.includes('-----BEGIN CERTIFICATE-----')) {
          update((previous) =>
            receiveNativeMessage(previous, {
              type: 'caCertDraft',
              requestId,
              ok: false,
              error: '请输入有效的 PEM CERTIFICATE 证书',
            }),
          );
        } else {
          update((previous) =>
            receiveNativeMessage(previous, {
              type: 'caCertDraft',
              requestId,
              ok: true,
              draftToken: `preview-${requestId}`,
              cert: {
                sha256: 'a'.repeat(64),
                subject: 'CN=Preview Hub CA',
                issuer: 'CN=Preview Hub CA',
                notBefore: Date.now() - 86400_000,
                notAfter: Date.now() + 365 * 86400_000,
                certCount: 1,
                isCa: true,
              },
            }),
          );
        }
      } else {
        update((previous) =>
          receiveNativeMessage(previous, {
            type: 'caCertDraft',
            requestId,
            ok: false,
            error: '当前客户端不支持自定义 CA 证书导入',
          }),
        );
      }
    },
    [update, isBrowserPreview],
  );

  const clearCaCertificateDraft = useCallback(() => {
    const token = current.current.caDraft?.draftToken;
    if (token) window.HubNative?.clearCaCertificateDraft?.(token);
    update((previous) => (previous.caDraft ? { ...previous, caDraft: null } : previous));
  }, [update]);

  return {
    state,
    update,
    isBrowserPreview,
    loadBrowserDemo,
    queryConversation,
    clearConversation,
    queryReportsList,
    queryReportDetail,
    clearReports,
    queryAntigravityManager,
    cancelAntigravityManager,
    updateAgManagerFilter,
    querySystemMonitor,
    cancelSystemMonitor,
    updateSystemMonitorSort,
    toggleSystemPause,
    updateSystemMonitorDevice,
    updateSystemMonitorMetric,
    updateSystemMonitorWindow,
    queryFixedRange,
    cancelFixedRange,
    queryAllTimeProjects,
    cancelAllTimeProjects,
    queryRecapHistory,
    cancelRecapHistory,
    saveRecapPrefs,
    exportRecapCard,
    saveLimitsPrefs,
    saveDisplayPrefs,
    pickCaCertificate,
    validateCaCertificatePem,
    clearCaCertificateDraft,
  };
}
