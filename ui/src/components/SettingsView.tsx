import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowUpDown,
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  FileUp,
  HelpCircle,
  Laptop,
  Link2,
  Pencil,
  Play,
  Plus,
  Server,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Trash2,
  Unplug,
  X,
} from 'lucide-react';
import {
  ApprovalsState,
  CaCertDraftState,
  DisplayPrefs,
  NotificationState,
  AppUpdateState,
  HubProfile,
  MonitorStats,
  PeriodId,
} from '../types/monitor';
import { ALL_PERIOD_OPTIONS, PERIOD_LABELS } from '../utils/formatters';
import { scrollElementIntoView } from '../utils/motion';
import { CompletionSettingsCard } from './CompletionSettingsCard';
import { AppUpdateCard } from './AppUpdateCard';
import { ThemeStudioCard } from './ThemeStudioCard';
import { WidgetGalleryCard } from './WidgetGalleryCard';
import {
  AnimatedCollapse,
  Badge,
  CopyButton,
  InlineAlert,
  MotionSection,
  SectionHeader,
  StatusBeacon,
  ToggleSwitch,
} from './ui/Primitives';

function isPrivateOrLoopbackHttpUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed) return true;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return true;
  }
  if (parsed.protocol !== 'http:') return true;
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
  if (!host || host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host === '::1') {
    return true;
  }
  if (host.startsWith('127.') || host.startsWith('10.') || host.startsWith('192.168.') || host.startsWith('169.254.')) {
    return true;
  }
  const rfc172 = /^172\.(\d+)\./.exec(host);
  if (rfc172 && Number(rfc172[1]) >= 16 && Number(rfc172[1]) <= 31) return true;
  const cgnat = /^100\.(\d+)\./.exec(host);
  if (cgnat && Number(cgnat[1]) >= 64 && Number(cgnat[1]) <= 127) return true;
  if (host.includes(':') && (host.startsWith('fc') || host.startsWith('fd') || /^fe[89ab]/.test(host))) {
    return true;
  }
  return false;
}

function formatFingerprintShort(sha256: string | undefined): string {
  if (!sha256) return '';
  const clean = sha256.trim().toUpperCase();
  if (clean.length < 16) return clean;
  const pairs = clean.match(/.{1,2}/g) || [];
  if (pairs.length <= 12) return pairs.join(':');
  return `${pairs.slice(0, 6).join(':')}…${pairs.slice(-4).join(':')}`;
}

function formatCertDate(ms: number | undefined): string {
  if (!ms || !Number.isFinite(ms) || ms <= 0) return '未知';
  try {
    return new Date(ms).toLocaleDateString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit' });
  } catch {
    return '未知';
  }
}

interface SettingsViewProps {
  appUpdate: AppUpdateState;
  stats?: MonitorStats | null;
  fetchedAt?: number;
  connectionUrl: string;
  allowHttpInitial: boolean;
  hasCustomCaInitial?: boolean;
  hubProfiles?: HubProfile[];
  activeHubProfileId?: string;
  caDraft?: CaCertDraftState | null;
  connectPending: boolean;
  formError: string;
  displayPrefs?: DisplayPrefs;
  systemDark?: boolean;
  onChangeDisplayPrefs?: (next: DisplayPrefs) => void;
  notifications: NotificationState;
  monitorPending: boolean;
  approvals: ApprovalsState;
  approvalsPending: boolean;
  isBrowserPreview?: boolean;
  onConnect: (url: string, secret: string, allowHttp: boolean, caDraftToken?: string) => void;
  onSelectHubProfile?: (id: string) => void;
  onAddHubProfile?: (name: string, url: string, secret: string, allowHttp: boolean, caDraftToken?: string) => void;
  onSaveHubProfile?: (
    id: string,
    name: string,
    url: string,
    secret: string,
    allowHttp: boolean,
    caMode?: 'keep' | 'replace' | 'clear',
    caDraftToken?: string,
  ) => void;
  onDeleteHubProfile?: (id: string) => void;
  onPickCaCertificate?: () => void;
  onValidateCaPem?: (pem: string) => void;
  onClearCaDraft?: () => void;
  onDisconnect: () => void;
  onLoadDemo?: () => void;
  onToggleMonitor: (enabled: boolean) => void;
  onToggleApprovalAlerts: (enabled: boolean) => void;
  onTestNotification: () => void;
  onOpenSystemSettings: () => void;
  onSimulateUpdateCheck?: () => void;
  onSimulateAutoUpdateToggle?: (enabled: boolean) => void;
}

const INPUT_CLASS =
  'w-full min-h-[44px] px-3.5 py-2 rounded-[11px] glass-inset text-sm text-[var(--tm-text-primary)] placeholder:text-[var(--tm-text-subtle)] focus-visible:outline-none focus-visible:border-[var(--tm-border-accent)] focus-visible:bg-[var(--tm-bg-surface)] focus-visible:shadow-[0_0_0_3px_var(--tm-focus-glow),var(--tm-shadow-inset)] transition-[background-color,border-color,box-shadow] duration-150 ease-[var(--tm-ease-smooth)]';

export const SettingsView: React.FC<SettingsViewProps> = ({
  appUpdate,
  stats,
  fetchedAt,
  connectionUrl,
  allowHttpInitial,
  hasCustomCaInitial = false,
  hubProfiles = [],
  activeHubProfileId = '',
  caDraft = null,
  connectPending,
  formError,
  displayPrefs = {
    separateQoderClients: false,
    exactTrendTokens: false,
    compactDetailTokens: false,
    theme: 'obsidian',
    periodTabOrder: [],
  },
  systemDark = true,
  onChangeDisplayPrefs,
  notifications,
  monitorPending,
  approvals,
  approvalsPending,
  isBrowserPreview,
  onConnect,
  onSelectHubProfile,
  onAddHubProfile,
  onSaveHubProfile,
  onDeleteHubProfile,
  onPickCaCertificate,
  onValidateCaPem,
  onClearCaDraft,
  onDisconnect,
  onLoadDemo,
  onToggleMonitor,
  onToggleApprovalAlerts,
  onTestNotification,
  onOpenSystemSettings,
  onSimulateUpdateCheck,
  onSimulateAutoUpdateToggle,
}) => {
  const formRef = useRef<HTMLFormElement>(null);
  const [formMode, setFormMode] = useState<'connect' | 'add' | 'edit'>('connect');
  const [editingProfileId, setEditingProfileId] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState('');
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);
  const [periodOrderOpen, setPeriodOrderOpen] = useState(false);
  const [name, setName] = useState('');
  const [url, setUrl] = useState(connectionUrl);
  const [secret, setSecret] = useState('');
  const [showSecret, setShowSecret] = useState(false);
  const [allowHttp, setAllowHttp] = useState(allowHttpInitial);
  const [caSectionOpen, setCaSectionOpen] = useState(false);
  const [caClearRequested, setCaClearRequested] = useState(false);
  const [pasteMode, setPasteMode] = useState(false);
  const [pemInput, setPemInput] = useState('');

  useEffect(() => {
    setConfirmDisconnect(false);
  }, [connectionUrl]);

  // Clear pasted PEM immediately once native accepts it so raw cert text never lingers in DOM state.
  useEffect(() => {
    if (caDraft?.draftToken && caDraft.cert) {
      setPemInput('');
      setPasteMode(false);
      setCaClearRequested(false);
      setCaSectionOpen(true);
    }
  }, [caDraft?.draftToken, caDraft?.cert]);

  const activeProfile = activeHubProfileId
    ? hubProfiles.find((profile) => profile.id === activeHubProfileId) || null
    : null;

  const editingProfile =
    formMode === 'edit'
      ? hubProfiles.find((profile) => profile.id === editingProfileId) || null
      : null;

  // Collapse the raw connection form when already connected to a saved profile
  // so users edit the active profile (preserving its custom CA) or explicitly add a new one.
  const showConnectionForm =
    !connectionUrl ||
    !activeProfile ||
    formMode === 'add' ||
    formMode === 'edit';

  const trimmedUrl = url.trim();
  const isHttpScheme = trimmedUrl.toLowerCase().startsWith('http://');
  const showCaSection = !isHttpScheme;
  const effectiveEditCaMode: 'keep' | 'replace' | 'clear' =
    isHttpScheme && editingProfile?.hasCustomCa
      ? 'clear'
      : caDraft?.draftToken
        ? 'replace'
        : caClearRequested
          ? 'clear'
          : 'keep';
  const caChanged = Boolean(
    editingProfile &&
      ((effectiveEditCaMode === 'clear' && editingProfile.hasCustomCa) ||
        (effectiveEditCaMode === 'replace' &&
          Boolean(caDraft?.draftToken) &&
          caDraft?.cert?.sha256 !== editingProfile.caFingerprint)),
  );
  const destinationChanged = Boolean(
    editingProfile && (trimmedUrl !== editingProfile.url || allowHttp !== editingProfile.allowHttp || caChanged),
  );
  const secretRequired = !editingProfile || destinationChanged;
  const publicHttpWarning = allowHttp && isHttpScheme && !isPrivateOrLoopbackHttpUrl(trimmedUrl);

  const startAddProfile = () => {
    onClearCaDraft?.();
    setFormMode('add');
    setEditingProfileId('');
    setConfirmDeleteId('');
    setConfirmDisconnect(false);
    setName('');
    setUrl('');
    setSecret('');
    setAllowHttp(false);
    setCaClearRequested(false);
    setCaSectionOpen(false);
    setPasteMode(false);
    setPemInput('');
    window.requestAnimationFrame(() => {
      scrollElementIntoView(formRef.current, { block: 'nearest' });
    });
  };

  const startEditProfile = (profile: HubProfile) => {
    onClearCaDraft?.();
    setFormMode('edit');
    setEditingProfileId(profile.id);
    setConfirmDeleteId('');
    setConfirmDisconnect(false);
    setName(profile.name);
    setUrl(profile.url);
    setSecret('');
    setAllowHttp(profile.allowHttp);
    setCaClearRequested(false);
    setCaSectionOpen(Boolean(profile.hasCustomCa));
    setPasteMode(false);
    setPemInput('');
    window.requestAnimationFrame(() => {
      scrollElementIntoView(formRef.current, { block: 'nearest' });
    });
  };

  const cancelFormMode = () => {
    onClearCaDraft?.();
    setFormMode('connect');
    setEditingProfileId('');
    setName('');
    setUrl(connectionUrl);
    setSecret('');
    setAllowHttp(allowHttpInitial);
    setCaClearRequested(false);
    setCaSectionOpen(false);
    setPasteMode(false);
    setPemInput('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const draftToken = !isHttpScheme && caDraft?.draftToken ? caDraft.draftToken : '';
    if (formMode === 'edit' && editingProfile && onSaveHubProfile) {
      onSaveHubProfile(editingProfile.id, name.trim(), trimmedUrl, secret, allowHttp, effectiveEditCaMode, draftToken);
      return;
    }
    if (formMode === 'add' && onAddHubProfile) {
      onAddHubProfile(name.trim(), trimmedUrl, secret, allowHttp, draftToken);
      return;
    }
    onConnect(trimmedUrl, secret, allowHttp, draftToken);
  };

  const renderDisconnectConfirmPanel = () => (
    <AnimatedCollapse open={confirmDisconnect}>
      <div className="pt-2.5">
        <div className="rounded-[12px] bg-[var(--tm-danger-soft-bg)] border border-[var(--tm-danger-soft-border)] p-3.5 space-y-2.5">
          <p className="text-xs text-[var(--tm-danger-text)] leading-relaxed">
            {hubProfiles.length > 0
              ? '确认断开当前 Hub 连接？已保存的 Hub 列表仍会保留，可随时重新切换连接。'
              : '确认断开连接并清除本机加密保存的 Hub 地址与共享密钥？清除后需重新输入凭据。'}
          </p>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setConfirmDisconnect(false)}
              className="tm-pressable min-h-[44px] px-3 py-2 rounded-[10px] bg-[var(--tm-bg-control)] hover:bg-[var(--tm-bg-control-hover)] border border-[var(--tm-border-default)] text-xs font-medium text-[var(--tm-text-primary)]"
            >
              取消
            </button>
            <button
              id={confirmDisconnect ? 'disconnect' : undefined}
              type="button"
              onClick={() => {
                setConfirmDisconnect(false);
                onDisconnect();
              }}
              className="tm-pressable min-h-[44px] px-3 py-2 rounded-[10px] bg-[var(--tm-danger)] hover:brightness-105 text-xs font-semibold text-[var(--tm-text-inverse)]"
            >
              {hubProfiles.length > 0 ? '确认断开' : '确认清除并断开'}
            </button>
          </div>
        </div>
      </div>
    </AnimatedCollapse>
  );

  const renderStandaloneDisconnect = () =>
    connectionUrl ? (
      <div>
        {!confirmDisconnect && (
          <button
            id="disconnect"
            type="button"
            onClick={() => setConfirmDisconnect(true)}
            className="tm-pressable w-full min-h-[44px] rounded-[11px] hover:bg-[var(--tm-danger-soft-bg)] text-xs font-medium text-[var(--tm-danger-text)] text-center px-3 inline-flex items-center justify-center gap-1.5"
          >
            <Unplug className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{hubProfiles.length > 0 ? '断开当前连接（保留已保存列表）' : '断开连接并清除凭据'}</span>
          </button>
        )}
        {renderDisconnectConfirmPanel()}
      </div>
    ) : null;

  return (
    <div id="settings" className="space-y-3.5">
      {connectionUrl ? (
        <MotionSection stagger={1} className="glass-hero rounded-[18px] p-3.5 sm:p-4 space-y-2.5">
          <div className="flex items-start justify-between gap-2.5">
            <div className="flex items-start gap-2.5 min-w-0 flex-1">
              <div className="w-9 h-9 rounded-[10px] bg-[var(--tm-success-soft-bg)] border border-[var(--tm-success-soft-border)] shadow-[inset_0_1px_0_rgba(255,255,255,0.14)] flex items-center justify-center text-[var(--tm-success)] shrink-0 mt-0.5">
                <Activity className="w-4 h-4" aria-hidden="true" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="inline-flex items-center gap-1.5 text-[15px] font-semibold tracking-[-0.015em] text-[var(--tm-text-primary)] truncate">
                    <StatusBeacon tone="success" pulse size="sm" />
                    <span className="truncate">{activeProfile?.name || '已连接 Hub'}</span>
                  </span>
                  {allowHttpInitial && (
                    <Badge tone="warning" className="font-mono-tabular shrink-0">
                      HTTP
                    </Badge>
                  )}
                  {(hasCustomCaInitial || activeProfile?.hasCustomCa) && (
                    <Badge tone="info" className="shrink-0">
                      <ShieldCheck className="w-3 h-3 shrink-0" aria-hidden="true" />
                      <span>自定义 CA</span>
                    </Badge>
                  )}
                </div>
                <p className="text-[11.5px] font-mono-tabular text-[var(--tm-text-secondary)] break-all mt-0.5 leading-snug">
                  {connectionUrl}
                </p>
              </div>
            </div>
            <CopyButton
              text={connectionUrl}
              ariaLabel="复制当前 Hub 地址"
              label="复制"
              copiedLabel="已复制"
            />
          </div>

          {activeProfile && !showConnectionForm && (
            <div className="pt-2.5 border-t border-[var(--tm-border-subtle)]">
              {formError && (
                <InlineAlert id="form-error" tone="rose" role="alert" className="mb-2.5">
                  {formError}
                </InlineAlert>
              )}
              <div className="flex flex-wrap gap-2">
                {onSaveHubProfile && (
                  <button
                    type="button"
                    disabled={connectPending}
                    onClick={() => startEditProfile(activeProfile)}
                    className="tm-pressable flex-1 min-h-[42px] px-3.5 py-2 rounded-[10px] bg-[var(--tm-bg-control)] hover:bg-[var(--tm-bg-control-hover)] border border-[var(--tm-border-default)] text-xs font-semibold text-[var(--tm-text-primary)] inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                  >
                    <Pencil className="w-3.5 h-3.5 text-[var(--tm-accent-text)]" aria-hidden="true" />
                    <span>编辑当前连接</span>
                  </button>
                )}
                <button
                  id={confirmDisconnect ? undefined : 'disconnect'}
                  type="button"
                  disabled={connectPending}
                  onClick={() => setConfirmDisconnect((prev) => !prev)}
                  className={`tm-pressable min-h-[42px] px-3.5 py-2 rounded-[10px] border text-xs font-medium inline-flex items-center justify-center gap-1.5 disabled:opacity-50 ${
                    confirmDisconnect
                      ? 'bg-[var(--tm-danger-soft-bg)] border-[var(--tm-danger-soft-border)] text-[var(--tm-danger-text)]'
                      : 'bg-[var(--tm-bg-control)] hover:bg-[var(--tm-danger-soft-bg)] border-[var(--tm-border-default)] hover:border-[var(--tm-danger-soft-border)] text-[var(--tm-danger-text)]'
                  }`}
                >
                  <Unplug className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>断开连接</span>
                </button>
              </div>
              {renderDisconnectConfirmPanel()}
            </div>
          )}
        </MotionSection>
      ) : (
        <MotionSection stagger={1} className="glass-hero rounded-[18px] p-4 sm:p-5 flex items-center gap-3.5">
          <div className="flex-1 min-w-0">
            <h2 className="text-base font-semibold tracking-tight text-[var(--tm-text-primary)]">
              集中查看设备用量
            </h2>
            <p className="text-xs text-[var(--tm-text-secondary)] leading-relaxed mt-1">
              连接已有 Hub，查看各设备的用量和额度。手机仅供查看，不参与采集。
            </p>
          </div>
          <div
            aria-hidden="true"
            className="flex items-center gap-1.5 px-3 py-2 rounded-[13px] bg-[var(--tm-accent-soft-bg)] border border-[var(--tm-accent-soft-border)] text-[var(--tm-accent-text)] shrink-0"
          >
            <Laptop size={26} strokeWidth={1.65} />
            <span className="w-3 border-t-2 border-dotted border-[var(--tm-border-accent)]" />
            <Smartphone size={20} strokeWidth={1.65} />
          </div>
        </MotionSection>
      )}

      {hubProfiles.length > 0 && (
        <MotionSection
          id="saved-hubs"
          stagger={2}
          className="glass-panel rounded-[18px] p-3.5 sm:p-4 space-y-2.5"
        >
          <SectionHeader
            headingLevel="h2"
            icon={
              <span className="tm-icon-badge w-8 h-8 rounded-[9px]">
                <Server className="w-4 h-4" />
              </span>
            }
            title="已保存的 Hub"
            subtitle="切换或管理已绑定节点"
            badge={
              <Badge tone="neutral" className="font-mono-tabular">
                {hubProfiles.length}
              </Badge>
            }
            action={
              onAddHubProfile ? (
                <button
                  id="add-hub-profile"
                  type="button"
                  onClick={startAddProfile}
                  disabled={connectPending}
                  className="tm-pressable inline-flex items-center gap-1 min-h-[40px] px-3 py-1.5 rounded-[10px] bg-[var(--tm-accent-soft-bg)] border border-[var(--tm-accent-soft-border)] text-[var(--tm-accent-text)] text-xs font-semibold hover:brightness-105 disabled:opacity-50 whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>新增 Hub</span>
                </button>
              ) : undefined
            }
            className="pb-2.5 border-b border-[var(--tm-border-subtle)]"
          />

          <ul id="saved-hubs-list" className="space-y-2">
            {hubProfiles.map((profile) => {
              const isActive = profile.id === activeHubProfileId && Boolean(connectionUrl);
              const isEditing = formMode === 'edit' && editingProfileId === profile.id;
              const isConfirmDelete = confirmDeleteId === profile.id;
              const isCompactSingleActive =
                hubProfiles.length === 1 && isActive && !isEditing && !showConnectionForm;
              if (isCompactSingleActive) {
                return (
                  <li
                    key={profile.id}
                    data-hub-profile-id={profile.id}
                    className="rounded-[12px] px-3 py-2 border bg-[var(--tm-bg-surface-elevated)] border-[var(--tm-success-soft-border)] shadow-[var(--tm-shadow-panel)] flex items-center justify-between gap-2 flex-wrap"
                  >
                    <div className="flex items-center gap-1.5 min-w-0 flex-1">
                      <StatusBeacon tone="success" pulse size="sm" />
                      <span className="text-[13px] font-semibold text-[var(--tm-text-primary)] truncate">
                        {profile.name}
                      </span>
                      <Badge tone="success" className="shrink-0">
                        <Check className="w-3 h-3 shrink-0" aria-hidden="true" />
                        <span>当前已连接</span>
                      </Badge>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {onDeleteHubProfile && (
                        <>
                          {isConfirmDelete && (
                            <button
                              type="button"
                              disabled={connectPending}
                              onClick={() => setConfirmDeleteId('')}
                              className="tm-pop-in tm-pressable inline-flex items-center gap-1 min-h-[40px] px-2.5 py-1.5 rounded-[10px] bg-[var(--tm-bg-control)] border border-[var(--tm-border-default)] text-[var(--tm-text-secondary)] hover:text-[var(--tm-text-primary)] text-xs font-medium disabled:opacity-50"
                            >
                              取消
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={connectPending}
                            onClick={() => {
                              if (!isConfirmDelete) {
                                setConfirmDeleteId(profile.id);
                                return;
                              }
                              setConfirmDeleteId('');
                              if (editingProfileId === profile.id) cancelFormMode();
                              onDeleteHubProfile(profile.id);
                            }}
                            className={`tm-pressable inline-flex items-center gap-1 min-h-[40px] px-2.5 py-1.5 rounded-[10px] text-xs border disabled:opacity-50 ${
                              isConfirmDelete
                                ? 'bg-[var(--tm-danger)] border-transparent text-[var(--tm-text-inverse)] font-semibold'
                                : 'bg-[var(--tm-bg-control)] border-[var(--tm-border-default)] text-[var(--tm-danger-text)] hover:bg-[var(--tm-danger-soft-bg)] hover:border-[var(--tm-danger-soft-border)]'
                            }`}
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>{isConfirmDelete ? '确认删除' : '删除'}</span>
                          </button>
                        </>
                      )}
                    </div>
                  </li>
                );
              }
              return (
                <li
                  key={profile.id}
                  data-hub-profile-id={profile.id}
                  className={`rounded-[13px] p-3.5 border transition-[background-color,border-color,box-shadow] duration-[200ms] ease-[var(--tm-ease-smooth)] ${
                    isEditing
                      ? 'bg-[var(--tm-bg-surface-elevated)] border-[var(--tm-border-accent)] ring-1 ring-[var(--tm-accent-soft-border)] shadow-[var(--tm-shadow-panel-hover)]'
                      : isActive
                        ? 'bg-[var(--tm-bg-surface-elevated)] border-[var(--tm-success-soft-border)] shadow-[var(--tm-shadow-panel)]'
                        : 'glass-inset border-[var(--tm-border-default)]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {isActive && <StatusBeacon tone="success" pulse size="sm" />}
                      <span className="text-[13px] font-semibold text-[var(--tm-text-primary)] truncate">
                        {profile.name}
                      </span>
                      {isActive && (
                        <Badge tone="success">
                          <Check className="w-3 h-3 shrink-0" aria-hidden="true" />
                          <span>当前已连接</span>
                        </Badge>
                      )}
                      {isEditing && <Badge tone="accent">编辑中</Badge>}
                      {profile.allowHttp && (
                        <Badge tone="warning" className="font-mono-tabular">
                          HTTP
                        </Badge>
                      )}
                      {profile.hasCustomCa && (
                        <Badge tone="info">
                          <ShieldCheck className="w-3 h-3 shrink-0" aria-hidden="true" />
                          <span>自定义 CA</span>
                        </Badge>
                      )}
                    </div>
                    <p className="text-[11.5px] font-mono-tabular text-[var(--tm-text-muted)] break-all mt-1.5">
                      {profile.url}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-2 mt-3 pt-2.5 border-t border-[var(--tm-border-subtle)]">
                    {!isActive && onSelectHubProfile && (
                      <button
                        type="button"
                        disabled={connectPending}
                        onClick={() => {
                          setConfirmDeleteId('');
                          onSelectHubProfile(profile.id);
                        }}
                        className="tm-pressable min-h-[44px] px-3 py-1.5 rounded-[10px] bg-[var(--tm-accent-soft-bg)] border border-[var(--tm-accent-soft-border)] text-[var(--tm-accent-text)] text-xs font-semibold hover:brightness-105 disabled:opacity-50"
                      >
                        切换连接
                      </button>
                    )}
                    {onSaveHubProfile && (
                      <button
                        type="button"
                        disabled={connectPending}
                        onClick={() => startEditProfile(profile)}
                        className="tm-pressable inline-flex items-center gap-1.5 min-h-[44px] px-3 py-1.5 rounded-[10px] bg-[var(--tm-bg-control)] border border-[var(--tm-border-default)] text-[var(--tm-text-primary)] text-xs font-medium hover:bg-[var(--tm-bg-control-hover)] disabled:opacity-50"
                      >
                        <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>编辑</span>
                      </button>
                    )}
                    {onDeleteHubProfile && (
                      <>
                        {isConfirmDelete && (
                          <button
                            type="button"
                            disabled={connectPending}
                            onClick={() => setConfirmDeleteId('')}
                            className="tm-pop-in tm-pressable inline-flex items-center gap-1 min-h-[44px] px-3 py-1.5 rounded-[10px] bg-[var(--tm-bg-control)] border border-[var(--tm-border-default)] text-[var(--tm-text-secondary)] hover:text-[var(--tm-text-primary)] text-xs font-medium disabled:opacity-50"
                          >
                            取消
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={connectPending}
                          onClick={() => {
                            if (!isConfirmDelete) {
                              setConfirmDeleteId(profile.id);
                              return;
                            }
                            setConfirmDeleteId('');
                            if (editingProfileId === profile.id) cancelFormMode();
                            onDeleteHubProfile(profile.id);
                          }}
                          className={`tm-pressable inline-flex items-center gap-1.5 min-h-[44px] px-3 py-1.5 rounded-[10px] text-xs border disabled:opacity-50 ${
                            isConfirmDelete
                              ? 'bg-[var(--tm-danger)] border-transparent text-[var(--tm-text-inverse)] font-semibold'
                              : 'bg-[var(--tm-bg-control)] border-[var(--tm-border-default)] text-[var(--tm-danger-text)] hover:bg-[var(--tm-danger-soft-bg)] hover:border-[var(--tm-danger-soft-border)]'
                          }`}
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{isConfirmDelete ? '确认删除' : '删除'}</span>
                        </button>
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </MotionSection>
      )}

      {showConnectionForm && (
        <form
          ref={formRef}
          id="connection-form"
          onSubmit={handleSubmit}
          className={`tm-enter-up glass-panel rounded-[18px] p-4 sm:p-5 space-y-4 transition-colors ${
            formMode === 'edit'
              ? 'border-[var(--tm-border-accent)]'
              : formMode === 'add'
                ? 'border-[var(--tm-success-soft-border)]'
                : ''
          }`}
        >
          <SectionHeader
            headingLevel="h2"
            icon={
              <span className="tm-icon-badge w-9 h-9">
                <Link2 className="w-4 h-4" />
              </span>
            }
            title={
              formMode === 'edit' && editingProfile
                ? `编辑连接 · ${editingProfile.name}`
                : formMode === 'add'
                  ? '新增 Hub 连接'
                  : 'Hub 连接凭据'
            }
            subtitle={
              formMode === 'edit'
                ? '修改地址、协议或密钥后将重新验证连接'
                : '凭据使用 Android Keystore 加密存储于本机'
            }
            action={
              formMode !== 'connect' ? (
                <button
                  type="button"
                  onClick={cancelFormMode}
                  className="tm-pressable inline-flex items-center gap-1 min-h-[44px] px-3 rounded-[10px] bg-[var(--tm-bg-control)] hover:bg-[var(--tm-bg-control-hover)] border border-[var(--tm-border-default)] text-xs font-medium text-[var(--tm-text-primary)] shrink-0"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>取消</span>
                </button>
              ) : undefined
            }
            className="pb-3 border-b border-[var(--tm-border-subtle)]"
          />

          {formMode !== 'connect' && (
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-[var(--tm-text-secondary)] block">
                显示名称（可选）
              </span>
              <input
                id="hub-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="例如：公司台式机 / 家里 Mac"
                maxLength={64}
                autoComplete="off"
                className={INPUT_CLASS}
              />
            </label>
          )}

          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-[var(--tm-text-secondary)] block">Hub 地址</span>
            <input
              id="hub-url"
              type="text"
              inputMode="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://monitor.example.com"
              required
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              className={`${INPUT_CLASS} font-mono-tabular`}
            />
          </label>

          <div className="space-y-1.5">
            <label htmlFor="hub-secret" className="text-xs font-medium text-[var(--tm-text-secondary)] block">
              共享密钥 (Shared secret)
            </label>
            <div className="relative flex items-center">
              <input
                id="hub-secret"
                type={showSecret ? 'text' : 'password'}
                value={secret}
                onChange={(e) => setSecret(e.target.value)}
                placeholder={
                  editingProfile
                    ? destinationChanged
                      ? '地址、协议或自定义 CA 已变更，请重新输入密钥'
                      : '留空将沿用当前保存的密钥'
                    : '输入 Hub 中配置的共享密钥'
                }
                required={secretRequired}
                autoComplete="new-password"
                spellCheck={false}
                className={`${INPUT_CLASS} pr-12`}
              />
              <button
                type="button"
                onClick={() => setShowSecret((prev) => !prev)}
                aria-label={showSecret ? '隐藏共享密钥' : '显示共享密钥'}
                aria-pressed={showSecret}
                className="tm-pressable w-11 h-11 flex items-center justify-center absolute right-0.5 text-[var(--tm-text-muted)] hover:text-[var(--tm-text-primary)] rounded-[10px]"
              >
                {showSecret ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            {editingProfile && (
              <p
                className={`text-[11.5px] leading-relaxed ${
                  destinationChanged ? 'text-[var(--tm-warning-text)]' : 'text-[var(--tm-text-muted)]'
                }`}
              >
                {destinationChanged
                  ? '检测到 Hub 地址、HTTP 选项或自定义 CA 证书已变更，出于安全校验需要重新填写共享密钥。'
                  : '留空将沿用本机加密保存的原密钥；仅在轮换 Hub 密钥时填写新值。'}
              </p>
            )}
          </div>

          {showCaSection && (
            <div
              id="ca-cert-section"
              className="rounded-[13px] border border-[var(--tm-border-subtle)] bg-[var(--tm-bg-row)] overflow-hidden"
            >
              <button
                id="ca-cert-toggle"
                type="button"
                onClick={() => setCaSectionOpen((prev) => !prev)}
                aria-expanded={caSectionOpen}
                className="w-full min-h-[44px] px-3.5 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-[var(--tm-bg-row-hover)] transition-colors"
              >
                <span className="flex items-center gap-2 min-w-0">
                  <ShieldCheck className="w-4 h-4 text-[var(--tm-accent-text)] shrink-0" aria-hidden="true" />
                  <span className="text-xs font-semibold text-[var(--tm-text-primary)] truncate">
                    自签名 / 私有 CA 证书（可选）
                  </span>
                  {caDraft?.cert ? (
                    <Badge tone="success" className="shrink-0">
                      已载入待保存
                    </Badge>
                  ) : editingProfile?.hasCustomCa && !caClearRequested ? (
                    <Badge tone="info" className="shrink-0">
                      已配置
                    </Badge>
                  ) : caClearRequested ? (
                    <Badge tone="warning" className="shrink-0">
                      保存后移除
                    </Badge>
                  ) : null}
                </span>
                <ChevronDown
                  aria-hidden="true"
                  className={`w-4 h-4 text-[var(--tm-text-muted)] transition-transform duration-[220ms] ease-[var(--tm-ease-spring)] shrink-0 ${
                    caSectionOpen ? 'rotate-180 text-[var(--tm-accent-text)]' : ''
                  }`}
                />
              </button>

              <AnimatedCollapse open={caSectionOpen}>
                <div className="px-3.5 pb-3.5 pt-2.5 space-y-3 border-t border-[var(--tm-border-subtle)]">
                  <p className="text-[11.5px] text-[var(--tm-text-muted)] leading-relaxed">
                    若 Hub 使用自签名或私有 CA 签发的 HTTPS 证书，可导入公钥 CA 证书（.pem / .crt / .der）。证书仅作用于当前连接并强制校验证书 SAN 域名/IP，绝不影响应用更新。
                  </p>

                  {caDraft?.cert ? (
                    <div className="tm-enter-fade rounded-[11px] bg-[var(--tm-success-soft-bg)] border border-[var(--tm-success-soft-border)] p-3 space-y-1.5 text-[11.5px]">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[var(--tm-success-text)]">新证书已校验（待保存）</span>
                        <button
                          id="clear-ca-draft"
                          type="button"
                          onClick={() => onClearCaDraft?.()}
                          className="tm-pressable min-h-[44px] px-3 py-1.5 rounded-[10px] bg-[var(--tm-bg-control)] hover:bg-[var(--tm-danger-soft-bg)] border border-[var(--tm-border-default)] text-xs text-[var(--tm-danger-text)] font-medium"
                        >
                          取消
                        </button>
                      </div>
                      {caDraft.cert.subject && (
                        <p className="text-[var(--tm-text-primary)] break-all">Subject: {caDraft.cert.subject}</p>
                      )}
                      {caDraft.cert.issuer && (
                        <p className="text-[var(--tm-text-muted)] break-all">Issuer: {caDraft.cert.issuer}</p>
                      )}
                      <p className="font-mono-tabular text-[var(--tm-accent-text)] break-all">
                        SHA-256: {formatFingerprintShort(caDraft.cert.sha256)}
                      </p>
                      <p className="text-[var(--tm-text-muted)]">
                        有效期至 {formatCertDate(caDraft.cert.notAfter)}
                        {caDraft.cert.certCount > 1 ? ` · 共 ${caDraft.cert.certCount} 个证书` : ''}
                      </p>
                    </div>
                  ) : editingProfile?.hasCustomCa && !caClearRequested ? (
                    <div className="rounded-[11px] glass-inset border border-[var(--tm-info-soft-border)] p-3 space-y-1.5 text-[11.5px]">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[var(--tm-info-text)]">当前已绑定自定义 CA</span>
                        <button
                          id="clear-ca-cert"
                          type="button"
                          onClick={() => setCaClearRequested(true)}
                          className="tm-pressable min-h-[44px] px-3 py-1.5 rounded-[10px] bg-[var(--tm-bg-control)] hover:bg-[var(--tm-danger-soft-bg)] border border-[var(--tm-border-default)] text-xs text-[var(--tm-danger-text)] font-medium"
                        >
                          移除证书
                        </button>
                      </div>
                      {editingProfile.caSubject && (
                        <p className="text-[var(--tm-text-primary)] break-all">Subject: {editingProfile.caSubject}</p>
                      )}
                      {editingProfile.caFingerprint && (
                        <p className="font-mono-tabular text-[var(--tm-accent-text)] break-all">
                          SHA-256: {formatFingerprintShort(editingProfile.caFingerprint)}
                        </p>
                      )}
                      <p className="text-[var(--tm-text-muted)]">
                        有效期至 {formatCertDate(editingProfile.caNotAfter)}
                        {editingProfile.caNotAfter && editingProfile.caNotAfter < Date.now() ? '（已过期）' : ''}
                      </p>
                    </div>
                  ) : caClearRequested && editingProfile?.hasCustomCa ? (
                    <div className="tm-enter-fade rounded-[11px] bg-[var(--tm-warning-soft-bg)] border border-[var(--tm-warning-soft-border)] p-3 flex items-center justify-between gap-2 text-[11.5px] text-[var(--tm-warning-text)]">
                      <span>保存后将移除自定义 CA 并恢复系统默认根证书校验。</span>
                      <button
                        type="button"
                        onClick={() => setCaClearRequested(false)}
                        className="tm-pressable min-h-[44px] px-3 py-1.5 rounded-[10px] bg-[var(--tm-bg-control)] border border-[var(--tm-border-default)] text-xs font-medium text-[var(--tm-text-primary)] shrink-0"
                      >
                        撤销
                      </button>
                    </div>
                  ) : null}

                  <div className="flex flex-wrap gap-2">
                    <button
                      id="pick-ca-cert"
                      type="button"
                      disabled={connectPending || Boolean(caDraft?.loading)}
                      onClick={() => onPickCaCertificate?.()}
                      className="tm-pressable inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 rounded-[10px] bg-[var(--tm-accent-soft-bg)] border border-[var(--tm-accent-soft-border)] text-[var(--tm-accent-text)] text-xs font-semibold hover:brightness-105 disabled:opacity-50"
                    >
                      <FileUp className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{caDraft?.loading ? '正在校验…' : '选择证书文件'}</span>
                    </button>
                    <button
                      id="toggle-paste-ca"
                      type="button"
                      disabled={connectPending || Boolean(caDraft?.loading)}
                      onClick={() => setPasteMode((prev) => !prev)}
                      className="tm-pressable inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 rounded-[10px] bg-[var(--tm-bg-control)] border border-[var(--tm-border-default)] text-[var(--tm-text-primary)] text-xs font-medium hover:bg-[var(--tm-bg-control-hover)] disabled:opacity-50"
                    >
                      <span>{pasteMode ? '收起粘贴框' : '粘贴 PEM 证书'}</span>
                    </button>
                  </div>

                  <AnimatedCollapse open={pasteMode}>
                    <div className="space-y-2 pt-1">
                      <label htmlFor="ca-pem-input" className="sr-only">
                        粘贴 PEM 格式 CA 证书
                      </label>
                      <textarea
                        id="ca-pem-input"
                        aria-label="粘贴 PEM 格式 CA 证书"
                        rows={4}
                        value={pemInput}
                        onChange={(e) => setPemInput(e.target.value)}
                        placeholder="-----BEGIN CERTIFICATE-----&#10;...&#10;-----END CERTIFICATE-----"
                        spellCheck={false}
                        autoComplete="off"
                        className="w-full px-3 py-2 rounded-[10px] glass-inset text-xs font-mono-tabular text-[var(--tm-text-primary)] placeholder:text-[var(--tm-text-subtle)] focus-visible:outline-none focus-visible:border-[var(--tm-border-accent)] focus-visible:shadow-[0_0_0_3px_var(--tm-focus-glow),var(--tm-shadow-inset)] transition-[border-color,box-shadow] duration-150"
                      />
                      <button
                        id="validate-ca-pem"
                        type="button"
                        disabled={!pemInput.trim() || Boolean(caDraft?.loading)}
                        onClick={() => onValidateCaPem?.(pemInput)}
                        className="tm-pressable min-h-[44px] px-3.5 py-2 rounded-[10px] bg-[var(--tm-success-soft-bg)] border border-[var(--tm-success-soft-border)] text-[var(--tm-success-text)] text-xs font-semibold disabled:opacity-50"
                      >
                        校验并载入证书
                      </button>
                    </div>
                  </AnimatedCollapse>

                  {caDraft?.error && (
                    <InlineAlert id="ca-cert-error" tone="rose" role="alert">
                      {caDraft.error}
                    </InlineAlert>
                  )}
                </div>
              </AnimatedCollapse>
            </div>
          )}

          <label
            className={`flex items-start gap-3 cursor-pointer rounded-[12px] border px-3.5 py-2.5 min-h-[44px] transition-colors ${
              allowHttp
                ? 'bg-[var(--tm-warning-soft-bg)] border-[var(--tm-warning-soft-border)]'
                : 'bg-[var(--tm-bg-row)] border-[var(--tm-border-subtle)] hover:border-[var(--tm-border-default)]'
            }`}
          >
            <input
              id="allow-http"
              type="checkbox"
              checked={allowHttp}
              onChange={(e) => setAllowHttp(e.target.checked)}
              className="sr-only peer"
            />
            <span
              aria-hidden="true"
              className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 mt-0.5 transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-[var(--tm-focus-ring)] peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-[var(--tm-bg-surface)] ${
                allowHttp
                  ? 'bg-[var(--tm-warning)] border-[var(--tm-warning)] text-[var(--tm-text-inverse)]'
                  : 'glass-inset border-[var(--tm-border-strong)] text-transparent'
              }`}
            >
              <Check className="w-3.5 h-3.5 stroke-[3]" />
            </span>
            <span className="text-xs min-w-0 flex-1">
              <strong
                className={`font-semibold block ${
                  allowHttp ? 'text-[var(--tm-warning-text)]' : 'text-[var(--tm-text-primary)]'
                }`}
              >
                允许 HTTP
              </strong>
              <span
                className={`text-[11.5px] leading-relaxed block mt-0.5 ${
                  allowHttp ? 'text-[var(--tm-warning-text)]' : 'text-[var(--tm-text-muted)]'
                }`}
              >
                仅用于可信局域网；地址与密钥将明文传输。
              </span>
            </span>
          </label>

          {publicHttpWarning && (
            <InlineAlert id="public-http-warning" tone="rose" role="alert">
              <span className="inline-flex items-start gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  检测到非局域网 / 公网 HTTP 地址：共享密钥与用量数据将在公网明文传输，极易被窃听或劫持。请为 Hub 启用 HTTPS（自签证书可在上方导入自定义 CA）。
                </span>
              </span>
            </InlineAlert>
          )}

          {formError && (
            <InlineAlert id="form-error" tone="rose" role="alert">
              {formError}
            </InlineAlert>
          )}

          <button
            id="connect"
            type="submit"
            disabled={connectPending}
            className="tm-pressable w-full min-h-[48px] px-5 py-3 rounded-[14px] [background-image:var(--tm-accent-gradient)] text-[var(--tm-text-inverse)] font-bold text-sm flex items-center justify-between hover:brightness-105 disabled:opacity-50 shadow-[0_8px_22px_-10px_var(--tm-accent)]"
          >
            <span>
              {connectPending
                ? '正在连接 Hub…'
                : formMode === 'edit'
                  ? '保存更改并连接'
                  : formMode === 'add'
                    ? '添加并连接'
                    : '保存并连接'}
            </span>
            <ArrowUpRight className="w-4 h-4 stroke-[2.5]" aria-hidden="true" />
          </button>

          {renderStandaloneDisconnect()}
        </form>
      )}

      {onChangeDisplayPrefs && (
        <ThemeStudioCard
          themePreference={displayPrefs.theme}
          systemDark={systemDark}
          onSelectTheme={(theme) => onChangeDisplayPrefs({ ...displayPrefs, theme })}
        />
      )}

      {isBrowserPreview && onLoadDemo && (
        <MotionSection
          stagger={3}
          className="glass-panel rounded-[18px] p-4 border-[var(--tm-border-accent)] flex flex-wrap items-center justify-between gap-3"
        >
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-[var(--tm-accent-text)]">Web 交互预览模式</p>
            <p className="text-[11.5px] text-[var(--tm-text-muted)] mt-0.5 leading-snug">
              当前在浏览器中运行，可加载完整多设备与子代理演示数据。
            </p>
          </div>
          <button
            type="button"
            onClick={onLoadDemo}
            className="tm-pressable min-h-[44px] px-3.5 py-2 rounded-[10px] bg-[var(--tm-accent-soft-bg)] hover:brightness-105 border border-[var(--tm-accent-soft-border)] text-xs font-semibold text-[var(--tm-accent-text)] flex items-center gap-1.5 shrink-0"
          >
            <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
            <span>加载演示数据</span>
          </button>
        </MotionSection>
      )}

      {onChangeDisplayPrefs && (
        <MotionSection
          id="settings-display"
          stagger={4}
          className="glass-panel rounded-[18px] p-4 sm:p-5 space-y-3"
        >
          <SectionHeader
            headingLevel="h2"
            icon={
              <span className="tm-icon-badge w-9 h-9">
                <SlidersHorizontal className="w-4 h-4" />
              </span>
            }
            title="显示偏好"
            subtitle="自定义用量合并方式、数值精度与周期栏"
            className="pb-3 border-b border-[var(--tm-border-subtle)]"
          />

          <div className="tm-feathered-list">
            <div className="py-2.5 first:pt-0.5 flex items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <h3 className="text-[13.5px] font-semibold text-[var(--tm-text-primary)]">
                  分开显示 Qoder 与 Qoder CN
                </h3>
                <p className="text-xs text-[var(--tm-text-muted)] leading-relaxed mt-0.5">
                  关闭时将 Qoder 与 Qoder CN 的用量合并为 Qoder（含总览、设备明细与桌面微件）；会话与额度仍保留独立来源。
                </p>
              </div>
              <ToggleSwitch
                id="separate-qoder-clients"
                checked={displayPrefs.separateQoderClients}
                onChange={(checked) =>
                  onChangeDisplayPrefs({ ...displayPrefs, separateQoderClients: checked })
                }
                ariaLabel="分开显示 Qoder 与 Qoder CN"
              />
            </div>

            <div className="py-3 flex items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <h3 className="text-[13.5px] font-semibold text-[var(--tm-text-primary)]">
                  趋势详情显示精确 Token 数
                </h3>
                <p className="text-xs text-[var(--tm-text-muted)] leading-relaxed mt-0.5">
                  开启后在总览每日趋势选中卡片、曲线提示和数值明细中显示精确千分位 Token 计数；关闭时使用紧凑格式。
                </p>
              </div>
              <ToggleSwitch
                id="exact-trend-tokens"
                checked={displayPrefs.exactTrendTokens}
                onChange={(checked) =>
                  onChangeDisplayPrefs({ ...displayPrefs, exactTrendTokens: checked })
                }
                ariaLabel="趋势详情显示精确 Token 数"
              />
            </div>

            <div className="py-3 flex items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <h3 className="text-[13.5px] font-semibold text-[var(--tm-text-primary)]">
                  明细 Token 紧凑显示
                </h3>
                <p className="text-xs text-[var(--tm-text-muted)] leading-relaxed mt-0.5">
                  开启后在总览分布、会话及设备明细中使用紧凑计数，点击数值可临时切换为精确计数。
                </p>
              </div>
              <ToggleSwitch
                id="compact-detail-tokens"
                checked={displayPrefs.compactDetailTokens}
                onChange={(checked) =>
                  onChangeDisplayPrefs({ ...displayPrefs, compactDetailTokens: checked })
                }
                ariaLabel="明细 Token 紧凑显示"
              />
            </div>

            <div id="period-tabs-customization" className="pt-3.5 space-y-3">
              {(() => {
                const isCustomized = displayPrefs.periodTabOrder.length >= 3;
                const activeTabs: PeriodId[] = isCustomized
                  ? displayPrefs.periodTabOrder
                  : ['today', 'month', 'allTime'];
                const toggleTab = (pId: PeriodId) => {
                  if (activeTabs.includes(pId)) {
                    if (activeTabs.length <= 3) return;
                    onChangeDisplayPrefs({
                      ...displayPrefs,
                      periodTabOrder: activeTabs.filter((id) => id !== pId),
                    });
                  } else {
                    if (activeTabs.length >= 6) return;
                    onChangeDisplayPrefs({
                      ...displayPrefs,
                      periodTabOrder: [...activeTabs, pId],
                    });
                  }
                };
                const moveTab = (idx: number, delta: -1 | 1) => {
                  const target = idx + delta;
                  if (target < 0 || target >= activeTabs.length) return;
                  const next = activeTabs.slice();
                  const [item] = next.splice(idx, 1);
                  next.splice(target, 0, item);
                  onChangeDisplayPrefs({ ...displayPrefs, periodTabOrder: next });
                };
                return (
                  <>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="text-[13.5px] font-semibold text-[var(--tm-text-primary)]">
                            统计周期按钮
                          </h3>
                          <Badge tone={isCustomized ? 'accent' : 'neutral'}>
                            {isCustomized ? `自定义 ${activeTabs.length} 项` : '默认三栏'}
                          </Badge>
                        </div>
                        <p className="text-xs text-[var(--tm-text-muted)] leading-relaxed mt-1">
                          可在顶部周期栏固定 3–6 个常用范围（含昨日、本周、近7天、近30天）并调整排列顺序。
                        </p>
                      </div>
                      {isCustomized && (
                        <button
                          id="reset-period-tabs"
                          type="button"
                          onClick={() =>
                            onChangeDisplayPrefs({ ...displayPrefs, periodTabOrder: [] })
                          }
                          className="tm-pressable min-h-[44px] px-3 rounded-[10px] bg-[var(--tm-bg-control)] hover:bg-[var(--tm-bg-control-hover)] border border-[var(--tm-border-default)] text-xs font-medium text-[var(--tm-accent-text)] shrink-0"
                        >
                          恢复默认
                        </button>
                      )}
                    </div>

                    <div
                      role="group"
                      aria-label="选择显示的统计周期按钮"
                      className="flex flex-wrap gap-1.5"
                    >
                      {ALL_PERIOD_OPTIONS.map((pId) => {
                        const selected = activeTabs.includes(pId);
                        const disabled =
                          (selected && activeTabs.length <= 3) ||
                          (!selected && activeTabs.length >= 6);
                        return (
                          <button
                            key={pId}
                            type="button"
                            data-period-pref-toggle={pId}
                            aria-pressed={selected}
                            disabled={disabled}
                            onClick={() => toggleTab(pId)}
                            className={`tm-pressable min-h-[40px] px-3 rounded-[10px] text-xs font-semibold border inline-flex items-center gap-1.5 ${
                              selected
                                ? 'bg-[var(--tm-accent-soft-bg)] border-[var(--tm-accent-soft-border)] text-[var(--tm-accent-text)] disabled:opacity-90'
                                : 'bg-[var(--tm-bg-control)] hover:bg-[var(--tm-bg-control-hover)] border-[var(--tm-border-default)] text-[var(--tm-text-secondary)] hover:text-[var(--tm-text-primary)] hover:border-[var(--tm-border-strong)] disabled:opacity-45'
                            }`}
                          >
                            {selected && (
                              <Check className="tm-pop-in w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            )}
                            <span>{PERIOD_LABELS[pId]}</span>
                          </button>
                        );
                      })}
                    </div>

                    <div className="rounded-[12px] border border-[var(--tm-border-subtle)] bg-[var(--tm-bg-row)] overflow-hidden">
                      <button
                        type="button"
                        aria-expanded={periodOrderOpen}
                        onClick={() => setPeriodOrderOpen((prev) => !prev)}
                        className="w-full min-h-[44px] px-3.5 py-2 flex items-center justify-between gap-2 text-xs font-medium text-[var(--tm-text-secondary)] hover:text-[var(--tm-text-primary)] hover:bg-[var(--tm-bg-row-hover)] transition-colors"
                      >
                        <span className="inline-flex items-center gap-2 min-w-0">
                          <ArrowUpDown
                            className="w-3.5 h-3.5 text-[var(--tm-accent-text)] shrink-0"
                            aria-hidden="true"
                          />
                          <span className="truncate">调整周期栏排列顺序</span>
                          <span className="text-[11px] text-[var(--tm-text-muted)] font-mono-tabular shrink-0">
                            {activeTabs.map((pId) => PERIOD_LABELS[pId]).join(' · ')}
                          </span>
                        </span>
                        <ChevronDown
                          aria-hidden="true"
                          className={`w-4 h-4 text-[var(--tm-text-muted)] transition-transform duration-[220ms] ease-[var(--tm-ease-spring)] shrink-0 ${
                            periodOrderOpen ? 'rotate-180 text-[var(--tm-accent-text)]' : ''
                          }`}
                        />
                      </button>

                      <AnimatedCollapse open={periodOrderOpen}>
                        <div className="px-3 pb-3 pt-1.5 space-y-1.5 border-t border-[var(--tm-border-subtle)]">
                          {activeTabs.map((pId, idx) => (
                            <div
                              key={pId}
                              data-period-pref-item={pId}
                              className="flex items-center justify-between gap-2 px-3 py-1 rounded-[10px] glass-inset text-xs"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="font-mono-tabular text-[11px] text-[var(--tm-text-muted)] w-4">
                                  {idx + 1}.
                                </span>
                                <span className="font-medium text-[var(--tm-text-primary)]">
                                  {PERIOD_LABELS[pId]}
                                </span>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  data-period-move-up={pId}
                                  disabled={idx === 0}
                                  aria-label={`上移 ${PERIOD_LABELS[pId]}`}
                                  onClick={() => moveTab(idx, -1)}
                                  className="tm-pressable min-h-[44px] min-w-[44px] rounded-[9px] bg-[var(--tm-bg-control)] hover:bg-[var(--tm-bg-control-hover)] border border-[var(--tm-border-default)] flex items-center justify-center text-[var(--tm-text-secondary)] hover:text-[var(--tm-text-primary)] disabled:bg-transparent disabled:border-[var(--tm-border-subtle)] disabled:text-[var(--tm-text-subtle)] disabled:opacity-45"
                                >
                                  <ChevronUp className="w-4 h-4" aria-hidden="true" />
                                </button>
                                <button
                                  type="button"
                                  data-period-move-down={pId}
                                  disabled={idx === activeTabs.length - 1}
                                  aria-label={`下移 ${PERIOD_LABELS[pId]}`}
                                  onClick={() => moveTab(idx, 1)}
                                  className="tm-pressable min-h-[44px] min-w-[44px] rounded-[9px] bg-[var(--tm-bg-control)] hover:bg-[var(--tm-bg-control-hover)] border border-[var(--tm-border-default)] flex items-center justify-center text-[var(--tm-text-secondary)] hover:text-[var(--tm-text-primary)] disabled:bg-transparent disabled:border-[var(--tm-border-subtle)] disabled:text-[var(--tm-text-subtle)] disabled:opacity-45"
                                >
                                  <ChevronDown className="w-4 h-4" aria-hidden="true" />
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      </AnimatedCollapse>
                    </div>
                  </>
                );
              })()}
            </div>
          </div>
        </MotionSection>
      )}

      <MotionSection as="div" id="settings-notifications" stagger={5}>
        <CompletionSettingsCard
          notifications={notifications}
          monitorPending={monitorPending}
          approvals={approvals}
          approvalsPending={approvalsPending}
          connected={Boolean(connectionUrl)}
          onToggleMonitor={onToggleMonitor}
          onToggleApprovalAlerts={onToggleApprovalAlerts}
          onTestNotification={onTestNotification}
          onOpenSystemSettings={onOpenSystemSettings}
        />
      </MotionSection>

      <WidgetGalleryCard
        stats={stats ?? null}
        connected={Boolean(connectionUrl)}
        fetchedAt={fetchedAt ?? 0}
        separateQoderClients={displayPrefs.separateQoderClients}
      />

      <AppUpdateCard
        state={appUpdate}
        onSimulateCheck={onSimulateUpdateCheck}
        onSimulateAutoToggle={onSimulateAutoUpdateToggle}
      />

      <MotionSection stagger={8} className="glass-panel rounded-[18px] p-4 sm:p-5 space-y-2.5">
        <SectionHeader
          headingLevel="h2"
          icon={
            <span className="tm-icon-badge w-9 h-9">
              <HelpCircle className="w-4 h-4" />
            </span>
          }
          title="如何找到 Hub？"
        />
        <p className="text-xs text-[var(--tm-text-secondary)] leading-relaxed">
          电脑端打开「设置 → 多设备同步 → 在这台设备托管 Hub」，复制显示的地址和共享密钥。也支持已部署的 Node Hub 和 Cloudflare Worker。
        </p>
        <p className="text-xs text-[var(--tm-text-muted)] leading-relaxed">
          手机与电脑须网络互通。localhost 指手机自身，局域网请填写电脑的 IP 地址。
        </p>
      </MotionSection>

      <p className="text-[11.5px] text-[var(--tm-text-muted)] text-center leading-relaxed pt-2 pb-2 tabular-nums">
        Token Monitor for Android
        {appUpdate.currentVersion ? ` · ${appUpdate.currentVersion}` : ''}
        <br />
        凭据加密保存在本机 · 后台提醒按开关运行
      </p>
    </div>
  );
};
