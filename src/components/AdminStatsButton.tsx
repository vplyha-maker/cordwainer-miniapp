import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type * as echarts from 'echarts';
import {
  BarChart3,
  Check,
  ChevronDown,
  Copy,
  Download,
  FileSpreadsheet,
  FileText,
  KeyRound,
  LogOut,
  RefreshCw,
  ScrollText,
  Search,
  ShieldAlert,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import {
  ActivityStudioChart,
  ConversionFunnelChart,
  DonutCard,
  PagesBarChart,
} from './admin/AdminCharts';
import { AdminSystemTab } from './admin/AdminSystemTab';
import {
  buildExcelXml,
  buildPagesCsv,
  buildReportSummaryText,
  buildUsersCsv,
  copyTextToClipboard,
  exportExcelWorkbook,
  exportPagesCsv,
  exportUsersCsv,
  printEditorialReport,
} from './admin/exportUtils';
import type {
  AdminStats,
  AdminTab,
  DayDetail,
  FilterPreset,
  UserProfile,
} from './admin/types';
import {
  DARK_INPUT_STYLE,
  PALETTE,
  PRO_CATALOG,
  countryFlag,
  formatDelta,
  formatShortDate,
} from './admin/types';

type UserProfileMap = Record<string, UserProfile>;
type PresetList = FilterPreset[];
type AuthMode = 'none' | 'telegram' | 'web';

type TgWindow = {
  Telegram?: {
    WebApp?: {
      initData?: string;
    };
  };
};

type ConfirmAction = {
  title: string;
  description: string;
  confirmLabel: string;
  danger: boolean;
  onConfirm: () => Promise<void>;
};

type PreviewModalData = {
  title: string;
  content: string;
  hint: string;
};

const WEB_TOKEN_STORAGE = 'cordwaine_admin_web_token';
const PRESETS_STORAGE = 'cordwaine_admin_presets_v1';

const TABS: Array<{ id: AdminTab; label: string }> = [
  { id: 'overview', label: 'Обзор' },
  { id: 'analytics', label: 'Аналитика' },
  { id: 'crm', label: 'PRO · CRM' },
  { id: 'users', label: 'Люди' },
  { id: 'audit', label: 'Журнал' },
  { id: 'system', label: 'Система' },
];

function getTgInitData(): string {
  if (typeof window === 'undefined') return '';
  return (window as unknown as TgWindow).Telegram?.WebApp?.initData || '';
}

function extractUrlAdminToken(): string {
  if (typeof window === 'undefined') return '';
  const m = window.location.hash.match(/admin_token=([0-9a-f.]+)/i);
  return m ? m[1] : '';
}

function hasAdminHash(): boolean {
  if (typeof window === 'undefined') return false;
  const h = window.location.hash.toLowerCase();
  const q = new URLSearchParams(window.location.search);
  return h === '#admin' || q.get('admin') === '1';
}

function loadPresets(): PresetList {
  try {
    const raw = localStorage.getItem(PRESETS_STORAGE);
    if (!raw) return [{ id: 'p_7_no', label: '7д · Без меня', days: 7, hideAdmin: true }];
    const parsed = JSON.parse(raw) as PresetList;
    return Array.isArray(parsed) && parsed.length > 0
      ? parsed
      : [{ id: 'p_7_no', label: '7д · Без меня', days: 7, hideAdmin: true }];
  } catch {
    return [{ id: 'p_7_no', label: '7д · Без меня', days: 7, hideAdmin: true }];
  }
}

export const AdminStatsButton: React.FC = () => {
  const [authMode, setAuthMode] = useState<AuthMode>('none');
  const [webToken, setWebToken] = useState<string>('');

  const [showOtpModal, setShowOtpModal] = useState<boolean>(false);
  const [otpChallengeId, setOtpChallengeId] = useState<string>('');
  const [otpCode, setOtpCode] = useState<string>('');
  const [otpBusy, setOtpBusy] = useState<boolean>(false);
  const [otpError, setOtpError] = useState<string>('');
  const [otpInfo, setOtpInfo] = useState<string>('');

  const [open, setOpen] = useState<boolean>(false);
  const [tab, setTab] = useState<AdminTab>('overview');
  const [days, setDays] = useState<number>(7);
  const [hideAdmin, setHideAdmin] = useState<boolean>(true);
  const [hideOneHit, setHideOneHit] = useState<boolean>(false);
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string>('');

  const [showSearchBar, setShowSearchBar] = useState<boolean>(false);
  const [showExportBar, setShowExportBar] = useState<boolean>(false);
  const [smartQuery, setSmartQuery] = useState<string>('');
  const [presets, setPresets] = useState<PresetList>(loadPresets);
  const [toast, setToast] = useState<string>('');

  const [chartChannel, setChartChannel] = useState<'all' | 'tg' | 'web'>('all');
  const [chartKind, setChartKind] = useState<'area' | 'line' | 'bar'>('area');
  const [dayDetail, setDayDetail] = useState<DayDetail | null>(null);
  const [dayLoading, setDayLoading] = useState<boolean>(false);
  const activityChartRef = useRef<echarts.ECharts | null>(null);

  const [crmUserId, setCrmUserId] = useState<string>('');
  const [crmProduct, setCrmProduct] = useState<string>('pro_pigments');
  const [crmDropdownOpen, setCrmDropdownOpen] = useState<boolean>(false);
  const [banReason, setBanReason] = useState<string>('');
  const [crmBusy, setCrmBusy] = useState<boolean>(false);
  const [confirmAction, setConfirmAction] = useState<ConfirmAction | null>(null);

  const [userSearch, setUserSearch] = useState<string>('');
  const [userSourceFilter, setUserSourceFilter] = useState<'all' | 'telegram' | 'web'>('all');
  const [userSort, setUserSort] = useState<'recent' | 'events' | 'pro'>('recent');
  const [expandedUserId, setExpandedUserId] = useState<string | null>(null);
  const [userProfiles, setUserProfiles] = useState<UserProfileMap>({});
  const [profileLoadingId, setProfileLoadingId] = useState<string | null>(null);

  const [previewModal, setPreviewModal] = useState<PreviewModalData | null>(null);

  const authModeRef = useRef<AuthMode>(authMode);
  authModeRef.current = authMode;

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? '' : prev));
    }, 2800);
  }, []);

  const buildAuthHeaders = useCallback(
    (overrideToken?: string): Record<string, string> => {
      const headers: Record<string, string> = {};
      const initData = getTgInitData();
      if (initData) headers['X-Telegram-Init-Data'] = initData;
      const tok = overrideToken !== undefined ? overrideToken : webToken;
      if (tok) headers['X-Admin-Token'] = tok;
      return headers;
    },
    [webToken],
  );

  useEffect(() => {
    let active = true;

    const verifyAuth = async () => {
      const initData = getTgInitData();
      if (initData) {
        try {
          const r = await fetch('/api/check-purchase?action=stats&check=1', {
            headers: { 'X-Telegram-Init-Data': initData },
          });
          if (r.ok && active) {
            setAuthMode('telegram');
            return;
          }
        } catch {
          // ignore
        }
      }

      const urlToken = extractUrlAdminToken();
      if (urlToken) {
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
        try {
          const r = await fetch('/api/check-purchase?action=stats&check=1', {
            headers: { 'X-Admin-Token': urlToken },
          });
          if (r.ok && active) {
            localStorage.setItem(WEB_TOKEN_STORAGE, urlToken);
            setWebToken(urlToken);
            setAuthMode('web');
            setOpen(true);
            return;
          }
        } catch {
          // ignore
        }
      }

      const savedToken = localStorage.getItem(WEB_TOKEN_STORAGE) || '';
      if (savedToken) {
        try {
          const r = await fetch('/api/check-purchase?action=stats&check=1', {
            headers: { 'X-Admin-Token': savedToken },
          });
          if (r.ok && active) {
            setWebToken(savedToken);
            setAuthMode('web');
            if (hasAdminHash()) {
              window.history.replaceState(null, '', window.location.pathname + window.location.search);
              setOpen(true);
            }
            return;
          }
          localStorage.removeItem(WEB_TOKEN_STORAGE);
        } catch {
          // ignore
        }
      }

      if (hasAdminHash() && active) {
        setShowOtpModal(true);
      }
    };

    verifyAuth();

    const onHashChange = () => {
      if (hasAdminHash()) {
        if (authModeRef.current === 'none') setShowOtpModal(true);
        else setOpen(true);
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => {
      active = false;
      window.removeEventListener('hashchange', onHashChange);
    };
  }, []);

  const handleRequestOtp = async () => {
    setOtpBusy(true);
    setOtpError('');
    setOtpInfo('');
    try {
      const r = await fetch('/api/check-purchase?action=otp-request', { method: 'POST' });
      const data = (await r.json()) as { ok?: boolean; challengeId?: string; error?: string };
      if (!r.ok || !data.ok || !data.challengeId) {
        setOtpError(data.error || 'Не удалось отправить код');
      } else {
        setOtpChallengeId(data.challengeId);
        setOtpCode('');
        setOtpInfo('Код отправлен в ваш Telegram. Действует 2 минуты.');
      }
    } catch {
      setOtpError('Ошибка сети');
    } finally {
      setOtpBusy(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = otpCode.replace(/\D/g, '');
    if (clean.length !== 6 || !otpChallengeId) {
      setOtpError('Введите 6 цифр из Telegram');
      return;
    }
    setOtpBusy(true);
    setOtpError('');
    try {
      const r = await fetch('/api/check-purchase?action=otp-verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ challengeId: otpChallengeId, code: clean }),
      });
      const data = (await r.json()) as { ok?: boolean; token?: string; error?: string };
      if (!r.ok || !data.ok || !data.token) {
        setOtpError(data.error || 'Неверный код');
        return;
      }
      localStorage.setItem(WEB_TOKEN_STORAGE, data.token);
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
      setWebToken(data.token);
      setAuthMode('web');
      setShowOtpModal(false);
      setOtpChallengeId('');
      setOtpCode('');
      setOpen(true);
    } catch {
      setOtpError('Ошибка сети при проверке кода');
    } finally {
      setOtpBusy(false);
    }
  };

  const handleWebLogout = () => {
    localStorage.removeItem(WEB_TOKEN_STORAGE);
    setWebToken('');
    setAuthMode('none');
    setOpen(false);
  };

  const fetchStats = useCallback(async () => {
    if (authMode === 'none') return;
    setLoading(true);
    setError('');
    try {
      const url = `/api/check-purchase?action=stats&days=${days}&hideAdmin=${hideAdmin ? '1' : '0'}&hideOneHit=${hideOneHit ? '1' : '0'}`;
      const r = await fetch(url, { headers: buildAuthHeaders() });
      const data = (await r.json()) as AdminStats & { error?: string };
      if (r.status === 403 && authMode === 'web') {
        localStorage.removeItem(WEB_TOKEN_STORAGE);
        setAuthMode('none');
        setOpen(false);
        return;
      }
      if (!r.ok || !data.ok) {
        setError(data.error || 'Ошибка загрузки статистики из Neon');
      } else {
        setStats(data);
      }
    } catch {
      setError('Не удалось подключиться к серверу');
    } finally {
      setLoading(false);
    }
  }, [authMode, days, hideAdmin, hideOneHit, buildAuthHeaders]);

  useEffect(() => {
    if (open && authMode !== 'none') fetchStats();
  }, [open, authMode, fetchStats]);

  const handleSelectDay = useCallback(
    async (dayIso: string) => {
      setDayLoading(true);
      try {
        const url = `/api/check-purchase?action=day&date=${encodeURIComponent(dayIso)}&hideAdmin=${hideAdmin ? '1' : '0'}&hideOneHit=${hideOneHit ? '1' : '0'}`;
        const r = await fetch(url, { headers: buildAuthHeaders() });
        const data = (await r.json()) as DayDetail & { ok?: boolean };
        if (r.ok && data.ok) setDayDetail(data);
      } catch {
        showToast('Не удалось загрузить детализацию дня');
      } finally {
        setDayLoading(false);
      }
    },
    [hideAdmin, hideOneHit, buildAuthHeaders, showToast],
  );

  const handleToggleUser = async (uid: string) => {
    if (expandedUserId === uid) {
      setExpandedUserId(null);
      return;
    }
    setExpandedUserId(uid);
    if (userProfiles[uid]) return;
    setProfileLoadingId(uid);
    try {
      const r = await fetch(
        `/api/check-purchase?action=user&targetId=${encodeURIComponent(uid)}`,
        { headers: buildAuthHeaders() },
      );
      const data = (await r.json()) as UserProfile & { ok?: boolean };
      if (r.ok && data.ok) {
        setUserProfiles((prev) => ({ ...prev, [uid]: data }));
      }
    } catch {
      // ignore
    } finally {
      setProfileLoadingId(null);
    }
  };

  const executeCrmGrant = async (mode: 'grant' | 'revoke') => {
    const uid = crmUserId.trim();
    if (!uid) {
      showToast('Введите ID пользователя');
      return;
    }
    setCrmBusy(true);
    try {
      const r = await fetch('/api/check-purchase?action=grant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...buildAuthHeaders() },
        body: JSON.stringify({ targetId: uid, productId: crmProduct, mode }),
      });
      const data = (await r.json()) as { ok?: boolean; error?: string };
      if (!r.ok || !data.ok) {
        showToast(data.error || 'Ошибка операции');
      } else {
        showToast(mode === 'grant' ? 'PRO-доступ выдан' : 'PRO-доступ снят');
        setUserProfiles((prev) => {
          const copy = { ...prev };
          delete copy[uid];
          return copy;
        });
        fetchStats();
      }
    } catch {
      showToast('Ошибка сети');
    } finally {
      setCrmBusy(false);
    }
  };

  const executeCrmBan = async (mode: 'ban' | 'unban', targetOverride?: string) => {
    const uid = (targetOverride || crmUserId).trim();
    if (!uid) {
      showToast('Введите ID пользователя');
      return;
    }
    setCrmBusy(true);
    try {
      const r = await fetch('/api/check-purchase?action=ban', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...buildAuthHeaders() },
        body: JSON.stringify({ targetId: uid, mode, reason: banReason.trim() }),
      });
      const data = (await r.json()) as { ok?: boolean; error?: string };
      if (!r.ok || !data.ok) {
        showToast(data.error || 'Ошибка операции');
      } else {
        showToast(mode === 'ban' ? `Пользователь ${uid} заблокирован` : `Блокировка снята`);
        setBanReason('');
        fetchStats();
      }
    } catch {
      showToast('Ошибка сети');
    } finally {
      setCrmBusy(false);
    }
  };

  const handleSavePreset = () => {
    const label = `${days >= 3650 ? 'Всё' : `${days}д`} · ${hideAdmin ? 'Без меня' : 'Все'}`;
    if (presets.some((p) => p.days === days && p.hideAdmin === hideAdmin)) {
      showToast('Такой пресет уже сохранён');
      return;
    }
    const next: PresetList = [{ id: `p_${Date.now()}`, label, days, hideAdmin }, ...presets].slice(0, 4);
    setPresets(next);
    try {
      localStorage.setItem(PRESETS_STORAGE, JSON.stringify(next));
    } catch {
      // ignore
    }
    showToast(`Пресет «${label}» сохранён`);
  };

  const handleExportAction = async (kind: 'users_csv' | 'pages_csv' | 'excel' | 'pdf') => {
    if (!stats) return;
    setShowExportBar(false);

    if (kind === 'pdf') {
      const printed = printEditorialReport(stats, days);
      if (printed) {
        showToast('Окно печати PDF открыто');
      } else {
        setPreviewModal({
          title: 'Отчёт CORDWAINE (для Telegram)',
          content: buildReportSummaryText(stats, days),
          hint: 'Telegram WebView блокирует печать. Скопируйте отчёт ниже или откройте панель в Chrome.',
        });
      }
      return;
    }

    if (kind === 'users_csv') {
      const res = await exportUsersCsv(stats);
      if (res === 'shared') showToast('Открыто меню отправки CSV');
      else if (res === 'downloaded') showToast('CSV пользователей скачан');
      else {
        setPreviewModal({
          title: 'CSV · Пользователи',
          content: buildUsersCsv(stats),
          hint: 'Скопируйте CSV ниже или откройте панель в Chrome.',
        });
      }
      return;
    }

    if (kind === 'pages_csv') {
      const res = await exportPagesCsv(stats);
      if (res === 'shared') showToast('Открыто меню отправки CSV');
      else if (res === 'downloaded') showToast('CSV разделов скачан');
      else {
        setPreviewModal({
          title: 'CSV · Разделы',
          content: buildPagesCsv(stats),
          hint: 'Скопируйте CSV ниже или откройте панель в Chrome.',
        });
      }
      return;
    }

    const res = await exportExcelWorkbook(stats, days);
    if (res === 'shared') showToast('Открыто меню отправки Excel (.xls)');
    else if (res === 'downloaded') showToast('Excel (.xls) скачан');
    else {
      setPreviewModal({
        title: 'Excel XML (резервный просмотр)',
        content: buildExcelXml(stats, days),
        hint: 'Для прямого скачивания .xls откройте панель в Chrome.',
      });
    }
  };

  const handleExportChartPng = async () => {
    const chart = activityChartRef.current;
    if (!chart) return;
    try {
      const dataUrl = chart.getDataURL({ type: 'png', pixelRatio: 2, backgroundColor: '#141412' });
      const res = await fetch(dataUrl);
      const blob = await res.blob();
      const file = new File([blob], 'cordwaine-activity.png', { type: 'image/png' });
      const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
      if (typeof nav.share === 'function' && (!nav.canShare || nav.canShare({ files: [file] }))) {
        await nav.share({ files: [file], title: 'CORDWAINE Activity' });
        showToast('График отправлен');
        return;
      }
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = 'cordwaine-activity.png';
      a.click();
      showToast('PNG графика сохранён');
    } catch {
      showToast('Экспорт PNG доступен в Chrome');
    }
  };

  const ipUserCounts = useMemo(() => {
    const map: Record<string, number> = {};
    if (!stats) return map;
    for (const u of stats.users) {
      if (u.ip) map[u.ip] = (map[u.ip] || 0) + 1;
    }
    return map;
  }, [stats]);

  const filteredUsers = useMemo(() => {
    if (!stats) return [];
    const q = (userSearch || smartQuery).trim().toLowerCase();
    return stats.users
      .filter((u) => {
        if (userSourceFilter !== 'all' && u.source !== userSourceFilter) return false;
        if (!q) return true;
        return (
          u.user_id.toLowerCase().includes(q) ||
          u.username.toLowerCase().includes(q) ||
          u.first_name.toLowerCase().includes(q) ||
          u.last_page.toLowerCase().includes(q) ||
          (u.ip || '').toLowerCase().includes(q) ||
          (u.city || '').toLowerCase().includes(q) ||
          (u.country || '').toLowerCase().includes(q) ||
          (u.browser || '').toLowerCase().includes(q) ||
          (u.os || '').toLowerCase().includes(q) ||
          (u.ref || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (userSort === 'events') return b.events - a.events;
        if (userSort === 'pro') return b.pro_count - a.pro_count || b.events - a.events;
        return new Date(b.last_seen).getTime() - new Date(a.last_seen).getTime();
      });
  }, [stats, userSearch, smartQuery, userSourceFilter, userSort]);

  const smartMatches = useMemo(() => {
    const q = smartQuery.trim().toLowerCase();
    if (!q || !stats) return null;
    const users = stats.users
      .filter(
        (u) =>
          u.user_id.toLowerCase().includes(q) ||
          u.username.toLowerCase().includes(q) ||
          u.first_name.toLowerCase().includes(q) ||
          (u.ip || '').toLowerCase().includes(q) ||
          (u.city || '').toLowerCase().includes(q) ||
          (u.country || '').toLowerCase().includes(q),
      )
      .slice(0, 4);
    const pages = stats.pages.filter((p) => p.page.toLowerCase().includes(q)).slice(0, 4);
    return { users, pages };
  }, [smartQuery, stats]);

  const selectedProductObj =
    PRO_CATALOG.find((p) => p.id === crmProduct) || PRO_CATALOG[0];

  if (authMode === 'none') {
    if (!showOtpModal) return null;
    return (
      <div className="fixed inset-0 z-[120] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
        <div className="w-full max-w-sm rounded-2xl border border-[#C9A86A]/35 bg-[#141412] p-5 shadow-2xl space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-[#C9A86A]">
              <KeyRound className="w-4 h-4" />
              <span className="text-[11px] font-semibold tracking-[0.14em] uppercase">
                CORDWAINE · TELEGRAM OTP
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                setShowOtpModal(false);
                window.history.replaceState(null, '', window.location.pathname + window.location.search);
              }}
              className="p-1.5 rounded-lg text-[#9A9389] hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div>
            <h3 className="text-[17px] font-semibold text-[#F5F1EB]">Вход по коду в Telegram</h3>
            <p className="text-[12px] text-[#8D867C] mt-1">
              Одноразовый 6-значный код придёт в личный чат с ботом (действует 2 минуты, до 3 попыток).
            </p>
          </div>

          {!otpChallengeId ? (
            <button
              type="button"
              disabled={otpBusy}
              onClick={handleRequestOtp}
              className="w-full rounded-xl bg-[#C9A86A] py-2.5 text-[14px] font-semibold text-[#121210] disabled:opacity-50"
            >
              {otpBusy ? 'Отправка в Telegram...' : 'Прислать код в Telegram'}
            </button>
          ) : (
            <form onSubmit={handleVerifyOtp} className="space-y-3">
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={otpCode}
                onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="000000"
                style={DARK_INPUT_STYLE}
                className="w-full rounded-xl border border-white/15 px-4 py-3 text-center text-[22px] tracking-[0.35em] font-mono focus:outline-none focus:border-[#C9A86A]"
                autoFocus
              />
              <button
                type="submit"
                disabled={otpBusy || otpCode.length !== 6}
                className="w-full rounded-xl bg-[#C9A86A] py-2.5 text-[14px] font-semibold text-[#121210] disabled:opacity-45"
              >
                {otpBusy ? 'Проверка...' : 'Войти в Command Center'}
              </button>
              <button
                type="button"
                disabled={otpBusy}
                onClick={handleRequestOtp}
                className="w-full rounded-xl border border-white/10 py-2 text-[12px] text-[#BDB6AC]"
              >
                Отправить новый код
              </button>
            </form>
          )}

          {otpInfo && <div className="text-[12px] text-[#3FD08F]">{otpInfo}</div>}
          {otpError && <div className="text-[12px] text-[#F06A7E]">{otpError}</div>}
        </div>
      </div>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="CORDWAINE Command Center"
        className="fixed bottom-5 left-4 z-[90] flex items-center gap-2 rounded-full border border-[#C9A86A]/45 bg-[#141412]/95 px-3.5 py-2.5 text-[#C9A86A] shadow-[0_8px_28px_rgba(0,0,0,0.45)] backdrop-blur-md active:scale-95 transition"
      >
        <BarChart3 className="w-4 h-4" />
        <span className="text-[12px] font-semibold tracking-wide hidden sm:inline">Admin</span>
      </button>

      {open && (
        <div className="fixed inset-0 z-[110] bg-black/75 backdrop-blur-sm flex items-end md:items-center justify-center md:p-4">
          <div className="w-full h-[95dvh] md:h-[90dvh] md:max-w-4xl lg:max-w-[1260px] rounded-t-[26px] md:rounded-[26px] border border-white/[0.1] bg-[#0D0D0C] text-[#F5F1EB] flex flex-col lg:flex-row overflow-hidden shadow-2xl">
            <aside className="hidden lg:flex w-[240px] shrink-0 flex-col border-r border-white/[0.08] bg-[#111110] p-4">
              <div className="flex items-center gap-2 mb-1">
                <span className="w-2 h-2 rounded-full bg-[#3FD08F]" />
                <span className="text-[11px] font-semibold tracking-[0.16em] text-[#C9A86A] uppercase">
                  CORDWAINE
                </span>
              </div>
              <div className="text-[18px] font-bold tracking-tight mb-5">Command Center</div>

              <nav className="space-y-1 flex-1">
                {TABS.map((t) => {
                  const active = tab === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setTab(t.id)}
                      className={`w-full flex items-center justify-between rounded-xl px-3.5 py-2.5 text-[13px] font-medium transition ${
                        active
                          ? 'bg-[#C9A86A] text-[#121210] font-semibold'
                          : 'text-[#BDB6AC] hover:bg-white/[0.05]'
                      }`}
                    >
                      <span>{t.label}</span>
                      {t.id === 'audit' && stats && stats.auditLog.length > 0 && (
                        <span className={`text-[11px] font-mono ${active ? 'text-[#121210]/70' : 'text-[#8D867C]'}`}>
                          {stats.auditLog.length}
                        </span>
                      )}
                    </button>
                  );
                })}
              </nav>

              <div className="pt-3 border-t border-white/[0.08] space-y-2">
                <div className="text-[11px] text-[#8D867C]">
                  Сессия: <span className="text-[#DED7CC]">{authMode === 'web' ? 'Chrome (12ч)' : 'Telegram'}</span>
                </div>
                {authMode === 'web' && (
                  <button
                    type="button"
                    onClick={handleWebLogout}
                    className="w-full flex items-center justify-center gap-2 rounded-xl border border-white/10 py-2 text-[12px] text-[#F06A7E] hover:bg-[#F06A7E]/10"
                  >
                    <LogOut className="w-3.5 h-3.5" /> Завершить Web-сессию
                  </button>
                )}
              </div>
            </aside>

            <div className="flex-1 flex flex-col min-w-0 min-h-0">
              <header className="shrink-0 border-b border-white/[0.08] bg-[#111110]/95 px-3.5 pt-3 pb-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-2 h-2 rounded-full bg-[#3FD08F] shrink-0" />
                    <span className="text-[15px] font-bold tracking-tight truncate">
                      {TABS.find((t) => t.id === tab)?.label || 'Обзор'}
                    </span>
                    <span className="hidden sm:inline text-[11px] text-[#8D867C] font-mono">
                      · {authMode === 'web' ? 'WEB' : 'TG'}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setShowSearchBar((v) => !v);
                        setShowExportBar(false);
                      }}
                      title="Поиск"
                      className={`p-2 rounded-xl border transition ${
                        showSearchBar
                          ? 'border-[#C9A86A] bg-[#C9A86A]/15 text-[#C9A86A]'
                          : 'border-white/10 bg-white/[0.03] text-[#D6CFC4]'
                      }`}
                    >
                      <Search className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowExportBar((v) => !v);
                        setShowSearchBar(false);
                      }}
                      title="Экспорт"
                      className={`p-2 rounded-xl border transition ${
                        showExportBar
                          ? 'border-[#C9A86A] bg-[#C9A86A]/15 text-[#C9A86A]'
                          : 'border-white/10 bg-white/[0.03] text-[#D6CFC4]'
                      }`}
                    >
                      <Download className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={fetchStats}
                      title="Обновить"
                      className="p-2 rounded-xl border border-[#C9A86A]/35 bg-[#C9A86A]/10 text-[#C9A86A]"
                    >
                      <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
                    </button>
                    {authMode === 'web' && (
                      <button
                        type="button"
                        onClick={handleWebLogout}
                        title="Выйти"
                        className="lg:hidden p-2 rounded-xl border border-white/10 bg-white/[0.03] text-[#F06A7E]"
                      >
                        <LogOut className="w-4 h-4" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setOpen(false)}
                      title="Закрыть"
                      className="p-2 rounded-xl border border-white/10 bg-white/[0.03] text-[#BDB6AC]"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="lg:hidden grid grid-cols-3 gap-1.5 mt-2.5">
                  {TABS.map((t) => {
                    const active = tab === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setTab(t.id)}
                        className={`rounded-xl py-1.5 px-2 text-[12px] font-semibold text-center transition ${
                          active
                            ? 'bg-[#C9A86A] text-[#121210]'
                            : 'bg-white/[0.04] text-[#BDB6AC] border border-white/[0.06]'
                        }`}
                      >
                        {t.label}
                      </button>
                    );
                  })}
                </div>

                {showSearchBar && (
                  <div className="mt-2.5">
                    <input
                      type="text"
                      value={smartQuery}
                      onChange={(e) => setSmartQuery(e.target.value)}
                      placeholder="Поиск: Telegram ID, @username, IP, город, раздел..."
                      style={DARK_INPUT_STYLE}
                      className="w-full rounded-xl border border-white/15 px-3 py-2 text-[13px] focus:outline-none focus:border-[#C9A86A]"
                      autoFocus
                    />
                    {smartMatches && (
                      <div className="mt-2 rounded-xl border border-white/10 bg-[#161614] p-2.5 space-y-2 text-[12px]">
                        {smartMatches.users.length === 0 && smartMatches.pages.length === 0 && (
                          <div className="text-[#8D867C]">Ничего не найдено</div>
                        )}
                        {smartMatches.users.map((u) => (
                          <button
                            key={u.user_id}
                            type="button"
                            onClick={() => {
                              setTab('users');
                              setUserSearch(u.user_id);
                              setShowSearchBar(false);
                            }}
                            className="w-full flex items-center justify-between px-2 py-1.5 rounded-lg hover:bg-white/[0.06] text-left"
                          >
                            <span className="truncate">
                              {u.username
                                ? `@${u.username}`
                                : u.first_name ||
                                  (u.city || u.country
                                    ? `${countryFlag(u.country)} ${u.city || u.country}`
                                    : 'Guest')}{' '}
                              <span className="font-mono text-[#8D867C]">
                                #{u.user_id}
                                {u.ip ? ` · ${u.ip}` : ''}
                              </span>
                            </span>
                            <span className="text-[#C9A86A] shrink-0">Люди →</span>
                          </button>
                        ))}
                        {smartMatches.pages.map((p) => (
                          <button
                            key={p.page}
                            type="button"
                            onClick={() => {
                              setTab('analytics');
                              setShowSearchBar(false);
                            }}
                            className="w-full flex items-center justify-between px-2 py-1.5 rounded-lg hover:bg-white/[0.06] text-left"
                          >
                            <span>Раздел: {p.page}</span>
                            <span className="font-mono text-[#5B9BFF]">{p.events} соб.</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {showExportBar && (
                  <div className="mt-2.5 grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleExportAction('users_csv')}
                      className="flex items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] py-2 px-2.5 text-[12px] text-[#F5F1EB]"
                    >
                      <FileText className="w-3.5 h-3.5 text-[#C9A86A]" /> CSV Люди
                    </button>
                    <button
                      type="button"
                      onClick={() => handleExportAction('pages_csv')}
                      className="flex items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] py-2 px-2.5 text-[12px] text-[#F5F1EB]"
                    >
                      <FileText className="w-3.5 h-3.5 text-[#5B9BFF]" /> CSV Разделы
                    </button>
                    <button
                      type="button"
                      onClick={() => handleExportAction('excel')}
                      className="flex items-center justify-center gap-1.5 rounded-xl border border-[#C9A86A]/35 bg-[#C9A86A]/10 py-2 px-2.5 text-[12px] text-[#C9A86A]"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5" /> Excel (.xls)
                    </button>
                    <button
                      type="button"
                      onClick={() => handleExportAction('pdf')}
                      className="flex items-center justify-center gap-1.5 rounded-xl border border-[#3FD08F]/35 bg-[#3FD08F]/10 py-2 px-2.5 text-[12px] text-[#3FD08F]"
                    >
                      <Download className="w-3.5 h-3.5" /> Отчёт / PDF
                    </button>
                  </div>
                )}
              </header>

              <div className="flex-1 overflow-y-auto px-3.5 py-3.5 space-y-3.5">
                {(tab === 'overview' || tab === 'analytics' || tab === 'users') && (
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="inline-flex rounded-xl border border-white/[0.08] bg-[#141412] p-0.5">
                      {[
                        { label: '24ч', v: 1 },
                        { label: '7д', v: 7 },
                        { label: '30д', v: 30 },
                        { label: 'Всё', v: 3650 },
                      ].map((p) => (
                        <button
                          key={p.v}
                          type="button"
                          onClick={() => setDays(p.v)}
                          className={`rounded-lg px-2.5 py-1 text-[12px] font-medium transition ${
                            days === p.v ? 'bg-white/[0.12] text-[#F5F1EB]' : 'text-[#8D867C]'
                          }`}
                        >
                          {p.label}
                        </button>
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={() => setHideAdmin((v) => !v)}
                      className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[12px] font-medium transition ${
                        hideAdmin
                          ? 'border-[#C9A86A]/45 bg-[#C9A86A]/12 text-[#C9A86A]'
                          : 'border-white/10 bg-[#141412] text-[#9A9389]'
                      }`}
                    >
                      {hideAdmin && <Check className="w-3.5 h-3.5" />}
                      Без меня
                    </button>

                    <button
                      type="button"
                      onClick={() => setHideOneHit((v) => !v)}
                      className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[12px] font-medium transition ${
                        hideOneHit
                          ? 'border-[#5B9BFF]/50 bg-[#5B9BFF]/15 text-[#5B9BFF]'
                          : 'border-white/10 bg-[#141412] text-[#9A9389]'
                      }`}
                    >
                      {hideOneHit && <Check className="w-3.5 h-3.5" />}
                      Без 1-хит
                    </button>

                    <button
                      type="button"
                      onClick={handleSavePreset}
                      className="rounded-xl border border-white/10 bg-[#141412] px-2.5 py-1.5 text-[11px] text-[#BDB6AC]"
                    >
                      + Пресет
                    </button>

                    {presets.map((pr) => (
                      <button
                        key={pr.id}
                        type="button"
                        onClick={() => {
                          setDays(pr.days);
                          setHideAdmin(pr.hideAdmin);
                        }}
                        className="rounded-xl border border-white/[0.07] bg-white/[0.03] px-2.5 py-1 text-[11px] text-[#A8A095]"
                      >
                        ★ {pr.label}
                      </button>
                    ))}
                  </div>
                )}

                {error && (
                  <div className="rounded-2xl border border-[#F06A7E]/40 bg-[#F06A7E]/10 px-4 py-3 text-[13px] text-[#F06A7E]">
                    {error}
                  </div>
                )}

                {!stats && loading && tab !== 'system' && (
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                    {[1, 2, 3, 4].map((i) => (
                      <div key={i} className="h-24 rounded-2xl bg-white/[0.04] animate-pulse" />
                    ))}
                  </div>
                )}

                {/* TAB 1: OVERVIEW */}
                {stats && tab === 'overview' && (
                  <div className="space-y-3.5">
                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
                      {(() => {
                        const tgDelta = formatDelta(stats.summary.tgUnique, stats.summary.prevTgUnique);
                        const webDelta = formatDelta(stats.summary.webUnique, stats.summary.prevWebUnique);
                        return (
                          <>
                            <div className="rounded-2xl border border-white/[0.08] bg-[#141412] p-3.5">
                              <div className="flex items-center justify-between text-[11px] text-[#8D867C]">
                                <span>Telegram уник.</span>
                                {!tgDelta.neutral && (
                                  <span className={tgDelta.positive ? 'text-[#3FD08F]' : 'text-[#F06A7E]'}>
                                    {tgDelta.text}
                                  </span>
                                )}
                              </div>
                              <div className="mt-1.5 text-[24px] font-bold font-mono text-[#C9A86A]">
                                {stats.summary.tgUnique}
                              </div>
                              <div className="mt-1 text-[11px] text-[#8D867C]">
                                Событий: {stats.summary.totalEvents}
                              </div>
                            </div>

                            <div className="rounded-2xl border border-white/[0.08] bg-[#141412] p-3.5">
                              <div className="flex items-center justify-between text-[11px] text-[#8D867C]">
                                <span>Браузер (Web)</span>
                                {!webDelta.neutral && (
                                  <span className={webDelta.positive ? 'text-[#5B9BFF]' : 'text-[#F06A7E]'}>
                                    {webDelta.text}
                                  </span>
                                )}
                              </div>
                              <div className="mt-1.5 text-[24px] font-bold font-mono text-[#5B9BFF]">
                                {stats.summary.webUnique}
                              </div>
                              <div className="mt-1 text-[11px] text-[#8D867C]">
                                IP: {stats.summary.webUniqueIps ?? 0} · 1-хит: {stats.summary.webOneHit ?? 0}
                              </div>
                              <div className="mt-0.5 text-[10px] text-[#787269]">
                                Сред. соб./чел: {stats.summary.avgEventsPerUser}
                              </div>
                            </div>

                            <div className="rounded-2xl border border-white/[0.08] bg-[#141412] p-3.5">
                              <div className="text-[11px] text-[#8D867C]">Новые / Возвраты</div>
                              <div className="mt-1.5 text-[24px] font-bold font-mono text-[#F5F1EB]">
                                {stats.summary.newUsers}{' '}
                                <span className="text-[#8D867C] font-normal">/</span>{' '}
                                {stats.summary.returningUsers}
                              </div>
                              <div className="mt-1 text-[11px] text-[#8D867C]">
                                Retention 30д: {stats.summary.retention30d}%
                              </div>
                            </div>

                            <div className="rounded-2xl border border-[#3FD08F]/25 bg-[#0F1B15] p-3.5">
                              <div className="text-[11px] text-[#3FD08F]">PRO в Neon</div>
                              <div className="mt-1.5 text-[19px] font-bold font-mono text-[#3FD08F] leading-tight">
                                {stats.summary.proUsers ?? 0} чел. · {stats.summary.proTotal} мод.
                              </div>
                              <div className="mt-1 text-[11px] text-[#8D867C]">
                                {stats.summary.proStars.toLocaleString('ru-RU')} ★ · усл. ~${stats.summary.proUsdEst}
                              </div>
                            </div>
                          </>
                        );
                      })()}
                    </div>

                    <div className="rounded-2xl border border-white/[0.08] bg-[#141412] p-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                        <div>
                          <div className="text-[14px] font-semibold text-[#F5F1EB]">
                            Динамика активности (14 дней)
                          </div>
                          <div className="text-[11px] text-[#8D867C]">
                            Тап по колонке дня = детализация
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={handleExportChartPng}
                          className="rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11px] text-[#D6CFC4]"
                        >
                          PNG
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 mb-2">
                        <div className="inline-flex rounded-xl border border-white/[0.08] bg-[#0D0D0C] p-0.5 text-[11px]">
                          {(['all', 'tg', 'web'] as const).map((c) => (
                            <button
                              key={c}
                              type="button"
                              onClick={() => setChartChannel(c)}
                              className={`px-2.5 py-1 rounded-lg ${
                                chartChannel === c ? 'bg-white/[0.12] text-[#F5F1EB]' : 'text-[#8D867C]'
                              }`}
                            >
                              {c === 'all' ? 'Все' : c === 'tg' ? 'TG' : 'Web'}
                            </button>
                          ))}
                        </div>
                        <div className="inline-flex rounded-xl border border-white/[0.08] bg-[#0D0D0C] p-0.5 text-[11px]">
                          {(['area', 'line', 'bar'] as const).map((k) => (
                            <button
                              key={k}
                              type="button"
                              onClick={() => setChartKind(k)}
                              className={`px-2.5 py-1 rounded-lg capitalize ${
                                chartKind === k ? 'bg-white/[0.12] text-[#F5F1EB]' : 'text-[#8D867C]'
                              }`}
                            >
                              {k}
                            </button>
                          ))}
                        </div>
                      </div>

                      <ActivityStudioChart
                        data={stats.daily}
                        channel={chartChannel}
                        chartKind={chartKind}
                        onSelectDay={handleSelectDay}
                        chartRefOut={activityChartRef}
                      />

                      {(dayLoading || dayDetail) && (
                        <div className="mt-3 rounded-xl border border-[#C9A86A]/30 bg-[#0F0F0E] p-3">
                          <div className="flex items-center justify-between mb-2">
                            <span className="text-[12px] font-semibold text-[#C9A86A]">
                              {dayLoading ? 'Загрузка дня...' : `Детализация за ${dayDetail?.date}`}
                            </span>
                            <button
                              type="button"
                              onClick={() => setDayDetail(null)}
                              className="text-[11px] text-[#8D867C]"
                            >
                              Скрыть
                            </button>
                          </div>
                          {dayDetail && !dayLoading && (
                            <div className="space-y-2 text-[12px]">
                              <div className="flex gap-4 font-mono">
                                <span className="text-[#C9A86A]">TG: {dayDetail.tg}</span>
                                <span className="text-[#5B9BFF]">Web: {dayDetail.web}</span>
                                <span className="text-[#DED7CC]">Событий: {dayDetail.events}</span>
                              </div>
                              {dayDetail.topPages.length > 0 && (
                                <div className="flex flex-wrap gap-1.5">
                                  {dayDetail.topPages.map((p) => (
                                    <span
                                      key={p.page}
                                      className="rounded-lg bg-white/[0.05] px-2 py-0.5 text-[11px] text-[#D6CFC4]"
                                    >
                                      {p.page}: {p.count}
                                    </span>
                                  ))}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      <DonutCard
                        title="Каналы трафика"
                        items={[
                          { name: 'Telegram', value: stats.summary.tgUnique },
                          { name: 'Web', value: stats.summary.webUnique },
                        ]}
                        centerText={String(stats.summary.tgUnique + stats.summary.webUnique)}
                        colors={[PALETTE.gold, PALETTE.blue]}
                      />
                      <DonutCard
                        title="Языки аудитории"
                        items={stats.languages}
                        centerText={String(stats.languages.reduce((a, b) => a + b.value, 0))}
                      />
                      <DonutCard
                        title="Платформы устройств"
                        items={stats.platforms}
                        centerText={String(stats.platforms.reduce((a, b) => a + b.value, 0))}
                        colors={[PALETTE.blue, PALETTE.gold, PALETTE.emerald, PALETTE.violet]}
                      />
                    </div>
                  </div>
                )}

                {/* TAB 2: ANALYTICS */}
                {stats && tab === 'analytics' && (
                  <div className="space-y-3.5">
                    <PagesBarChart pages={stats.pages} />
                    <ConversionFunnelChart
                      totalVisits={stats.summary.tgUnique + stats.summary.webUnique}
                      tgUsers={stats.summary.tgUnique}
                      returningUsers={stats.summary.returningUsers}
                      proActivations={stats.summary.proTotal}
                    />
                    <div className="rounded-2xl border border-white/[0.08] bg-[#141412] p-4">
                      <div className="text-[14px] font-semibold mb-2.5">События системы</div>
                      <div className="divide-y divide-white/[0.06]">
                        {stats.events.map((ev) => (
                          <div key={ev.event} className="py-2 flex items-center justify-between text-[13px]">
                            <span className="font-mono text-[#E7E1D7]">{ev.event}</span>
                            <span className="font-mono text-[12px]">
                              <span className="text-[#C9A86A]">{ev.users} чел</span>
                              <span className="text-[#8D867C]"> · {ev.count}×</span>
                            </span>
                          </div>
                        ))}
                        {stats.events.length === 0 && (
                          <div className="text-[12px] text-[#8D867C] py-3">Событий за период нет</div>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {/* TAB 3: PRO · CRM */}
                {stats && tab === 'crm' && (
                  <div className="space-y-3.5">
                    <div className="rounded-2xl border border-white/[0.08] bg-[#141412] p-4 space-y-3.5">
                      <div>
                        <div className="text-[15px] font-semibold flex items-center gap-2">
                          <Sparkles className="w-4 h-4 text-[#C9A86A]" />
                          Управление PRO-доступом
                        </div>
                        <div className="text-[12px] text-[#8D867C] mt-0.5">
                          Все операции записываются в «Журнал»
                        </div>
                      </div>

                      <div>
                        <label className="block text-[12px] text-[#A8A095] mb-1.5">ID пользователя</label>
                        <input
                          type="text"
                          value={crmUserId}
                          onChange={(e) => setCrmUserId(e.target.value)}
                          placeholder="Telegram ID (или web_... для бана)"
                          style={DARK_INPUT_STYLE}
                          className="w-full rounded-xl border border-white/15 px-3.5 py-2.5 text-[14px] font-mono focus:outline-none focus:border-[#C9A86A]"
                        />
                      </div>

                      <div className="relative">
                        <label className="block text-[12px] text-[#A8A095] mb-1.5">Модуль PRO</label>
                        <button
                          type="button"
                          onClick={() => setCrmDropdownOpen((v) => !v)}
                          className="w-full flex items-center justify-between rounded-xl border border-white/15 bg-[#0E0E0D] px-3.5 py-2.5 text-[14px] text-[#F5F1EB]"
                        >
                          <span>{selectedProductObj.label}</span>
                          <span className="flex items-center gap-2 text-[#C9A86A] font-mono text-[13px]">
                            {selectedProductObj.price}
                            <ChevronDown className="w-4 h-4 text-[#8D867C]" />
                          </span>
                        </button>
                        {crmDropdownOpen && (
                          <div className="mt-1.5 rounded-xl border border-white/15 bg-[#121210] overflow-hidden divide-y divide-white/[0.06]">
                            {PRO_CATALOG.map((item) => (
                              <button
                                key={item.id}
                                type="button"
                                onClick={() => {
                                  setCrmProduct(item.id);
                                  setCrmDropdownOpen(false);
                                }}
                                className={`w-full flex items-center justify-between px-3.5 py-2.5 text-[13px] ${
                                  crmProduct === item.id
                                    ? 'bg-[#C9A86A]/15 text-[#C9A86A] font-semibold'
                                    : 'text-[#E7E1D7]'
                                }`}
                              >
                                <span>{item.label}</span>
                                <span className="font-mono text-[#C9A86A]">{item.price}</span>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="grid grid-cols-2 gap-2.5">
                        <button
                          type="button"
                          disabled={crmBusy || !crmUserId.trim()}
                          onClick={() =>
                            setConfirmAction({
                              title: 'Выдать PRO-доступ?',
                              description: `Пользователь #${crmUserId.trim()} получит «${selectedProductObj.label}» в Neon.`,
                              confirmLabel: 'Выдать PRO',
                              danger: false,
                              onConfirm: () => executeCrmGrant('grant'),
                            })
                          }
                          className="rounded-xl bg-[#C9A86A] py-2.5 text-[13px] font-semibold text-[#121210] disabled:opacity-40"
                        >
                          Выдать PRO
                        </button>
                        <button
                          type="button"
                          disabled={crmBusy || !crmUserId.trim()}
                          onClick={() =>
                            setConfirmAction({
                              title: 'Забрать PRO-доступ?',
                              description: `Удалить «${selectedProductObj.label}» у пользователя #${crmUserId.trim()}?`,
                              confirmLabel: 'Забрать PRO',
                              danger: true,
                              onConfirm: () => executeCrmGrant('revoke'),
                            })
                          }
                          className="rounded-xl border border-white/15 bg-white/[0.04] py-2.5 text-[13px] font-semibold text-[#F5F1EB] disabled:opacity-40"
                        >
                          Забрать PRO
                        </button>
                      </div>

                      <div className="pt-3 border-t border-white/[0.08] space-y-2.5">
                        <div className="text-[14px] font-semibold text-[#F06A7E] flex items-center gap-1.5">
                          <ShieldAlert className="w-4 h-4" /> Блокировка пользователя
                        </div>
                        <input
                          type="text"
                          value={banReason}
                          onChange={(e) => setBanReason(e.target.value)}
                          placeholder="Причина блокировки (необязательно)"
                          style={DARK_INPUT_STYLE}
                          className="w-full rounded-xl border border-white/15 px-3.5 py-2.5 text-[13px] focus:outline-none focus:border-[#F06A7E]"
                        />
                        <div className="grid grid-cols-2 gap-2.5">
                          <button
                            type="button"
                            disabled={crmBusy || !crmUserId.trim()}
                            onClick={() =>
                              setConfirmAction({
                                title: 'Заблокировать пользователя?',
                                description: `Доступ для #${crmUserId.trim()} будет мгновенно закрыт.`,
                                confirmLabel: 'Заблокировать',
                                danger: true,
                                onConfirm: () => executeCrmBan('ban'),
                              })
                            }
                            className="rounded-xl bg-[#D94A64] py-2.5 text-[13px] font-semibold text-white disabled:opacity-40"
                          >
                            Заблокировать
                          </button>
                          <button
                            type="button"
                            disabled={crmBusy || !crmUserId.trim()}
                            onClick={() => executeCrmBan('unban')}
                            className="rounded-xl border border-[#3FD08F]/40 bg-[#3FD08F]/10 py-2.5 text-[13px] font-semibold text-[#3FD08F] disabled:opacity-40"
                          >
                            Разблокировать
                          </button>
                        </div>
                      </div>
                    </div>

                    <div className="rounded-2xl border border-white/[0.08] bg-[#141412] p-4">
                      <div className="text-[14px] font-semibold mb-2">
                        Заблокированные ({stats.banned.length})
                      </div>
                      {stats.banned.length === 0 ? (
                        <div className="text-[12px] text-[#8D867C]">Список пуст</div>
                      ) : (
                        <div className="space-y-2">
                          {stats.banned.map((b) => (
                            <div
                              key={b.user_id}
                              className="flex items-center justify-between rounded-xl border border-white/[0.06] bg-[#0F0F0E] px-3 py-2"
                            >
                              <div className="min-w-0">
                                <div className="font-mono text-[13px] text-[#F5F1EB]">#{b.user_id}</div>
                                <div className="text-[11px] text-[#8D867C] truncate">{b.reason}</div>
                              </div>
                              <button
                                type="button"
                                onClick={() => executeCrmBan('unban', b.user_id)}
                                className="shrink-0 rounded-lg border border-[#3FD08F]/35 px-2.5 py-1 text-[11px] text-[#3FD08F]"
                              >
                                Снять
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    <DonutCard
                      title="Распределение PRO-модулей (★)"
                      subtitle={`${stats.summary.proUsers ?? 0} чел. · ${stats.summary.proTotal} мод. · усл. экв. ~$${stats.summary.proUsdEst}`}
                      items={stats.proBreakdown.map((p) => ({
                        name: `${p.product_id} (${p.count})`,
                        value: p.stars,
                      }))}
                      centerText={`${stats.summary.proStars.toLocaleString('ru-RU')} ★`}
                    />
                  </div>
                )}

                {/* TAB 4: USERS */}
                {stats && tab === 'users' && (
                  <div className="space-y-3">
                    <div className="space-y-2">
                      <input
                        type="text"
                        value={userSearch}
                        onChange={(e) => setUserSearch(e.target.value)}
                        placeholder="Поиск: ID, @username, IP, город, браузер..."
                        style={DARK_INPUT_STYLE}
                        className="w-full rounded-xl border border-white/15 px-3.5 py-2 text-[13px] focus:outline-none focus:border-[#C9A86A]"
                      />
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="inline-flex rounded-xl border border-white/[0.08] bg-[#141412] p-0.5 text-[11px]">
                          {(['all', 'telegram', 'web'] as const).map((s) => (
                            <button
                              key={s}
                              type="button"
                              onClick={() => setUserSourceFilter(s)}
                              className={`px-2.5 py-1 rounded-lg ${
                                userSourceFilter === s
                                  ? 'bg-[#C9A86A] text-[#121210] font-semibold'
                                  : 'text-[#8D867C]'
                              }`}
                            >
                              {s === 'all' ? 'Все' : s === 'telegram' ? 'TG' : 'Web'}
                            </button>
                          ))}
                        </div>
                        <div className="inline-flex rounded-xl border border-white/[0.08] bg-[#141412] p-0.5 text-[11px]">
                          {(
                            [
                              { id: 'recent', label: 'Новые' },
                              { id: 'events', label: 'Актив.' },
                              { id: 'pro', label: 'PRO' },
                            ] as const
                          ).map((s) => (
                            <button
                              key={s.id}
                              type="button"
                              onClick={() => setUserSort(s.id)}
                              className={`px-2.5 py-1 rounded-lg ${
                                userSort === s.id
                                  ? 'bg-white/[0.12] text-[#F5F1EB] font-semibold'
                                  : 'text-[#8D867C]'
                              }`}
                            >
                              {s.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    <div className="text-[12px] text-[#8D867C] flex items-center gap-1.5">
                      <Users className="w-3.5 h-3.5" /> Найдено пользователей: {filteredUsers.length}
                    </div>

                    <div className="space-y-2">
                      {filteredUsers.map((u) => {
                        const isOpen = expandedUserId === u.user_id;
                        const prof = userProfiles[u.user_id];
                        return (
                          <div
                            key={u.user_id}
                            className="rounded-2xl border border-white/[0.08] bg-[#141412] overflow-hidden"
                          >
                            <button
                              type="button"
                              onClick={() => handleToggleUser(u.user_id)}
                              className="w-full p-3 flex items-center justify-between gap-2 text-left"
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <span
                                  className={`w-9 h-9 rounded-xl flex items-center justify-center text-[11px] font-bold shrink-0 ${
                                    u.source === 'telegram'
                                      ? 'bg-[#C9A86A]/15 text-[#C9A86A]'
                                      : 'bg-[#5B9BFF]/15 text-[#5B9BFF]'
                                  }`}
                                >
                                  {u.source === 'telegram' ? 'TG' : 'WEB'}
                                </span>
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className="text-[13px] font-semibold text-[#F5F1EB] truncate">
                                      {u.username
                                        ? `@${u.username}`
                                        : u.first_name ||
                                          (u.city || u.country
                                            ? `${countryFlag(u.country)} ${u.city || u.country}`
                                            : 'Guest')}
                                    </span>
                                    {u.source === 'web' && u.events <= 1 && (
                                      <span className="rounded-md bg-[#F5B041]/15 px-1.5 py-0.5 text-[10px] font-mono text-[#F5B041]">
                                        1-хит
                                      </span>
                                    )}
                                    {u.ip && (ipUserCounts[u.ip] || 0) > 1 && (
                                      <span className="rounded-md bg-[#A87BFF]/15 px-1.5 py-0.5 text-[10px] font-mono text-[#A87BFF]">
                                        IP ×{ipUserCounts[u.ip]}
                                      </span>
                                    )}
                                    {u.pro_count > 0 && (
                                      <span className="rounded-md bg-[#3FD08F]/15 px-1.5 py-0.5 text-[10px] font-mono text-[#3FD08F]">
                                        PRO ×{u.pro_count}
                                      </span>
                                    )}
                                    {u.is_banned && (
                                      <span className="rounded-md bg-[#F06A7E]/15 px-1.5 py-0.5 text-[10px] text-[#F06A7E]">
                                        BAN
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-[11px] font-mono text-[#8D867C] truncate">
                                    #{u.user_id} · {u.last_page} · {u.events} соб.
                                  </div>
                                  {(u.ip || u.browser || u.os || u.city || u.country) && (
                                    <div className="text-[10.5px] text-[#A8A095] truncate mt-0.5">
                                      {[
                                        u.country || u.city
                                          ? `${countryFlag(u.country)} ${[u.city, u.country].filter(Boolean).join(', ')}`
                                          : '',
                                        [u.browser, u.os].filter(Boolean).join(' / '),
                                        u.ip || '',
                                      ]
                                        .filter(Boolean)
                                        .join(' · ')}
                                    </div>
                                  )}
                                </div>
                              </div>
                              <div className="text-right shrink-0">
                                <div className="text-[11px] font-mono text-[#A8A095]">
                                  {formatShortDate(u.last_seen)}
                                </div>
                              </div>
                            </button>

                            {isOpen && (
                              <div className="px-3 pb-3 pt-2 border-t border-white/[0.06] bg-[#10100F] space-y-2.5 text-[12px]">
                                {(u.ip || u.browser || u.os || u.country || u.city || u.ref) && (
                                  <div className="rounded-xl border border-white/[0.06] bg-[#151513] p-2.5 space-y-1 text-[11px]">
                                    {u.ip && (
                                      <div className="flex items-center justify-between gap-2">
                                        <span className="text-[#8D867C]">
                                          IP: <span className="font-mono text-[#F5F1EB]">{u.ip}</span>
                                        </span>
                                        <div className="flex items-center gap-1.5">
                                          <button
                                            type="button"
                                            onClick={async () => {
                                              const ok = await copyTextToClipboard(u.ip || '');
                                              showToast(ok ? 'IP скопирован' : 'Не удалось скопировать');
                                            }}
                                            className="rounded-md border border-white/10 px-1.5 py-0.5 text-[10px] text-[#BDB6AC]"
                                          >
                                            Копировать
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => setUserSearch(u.ip || '')}
                                            className="rounded-md border border-[#A87BFF]/35 bg-[#A87BFF]/10 px-1.5 py-0.5 text-[10px] text-[#A87BFF]"
                                          >
                                            Все с IP
                                          </button>
                                        </div>
                                      </div>
                                    )}
                                    {(u.country || u.city) && (
                                      <div className="text-[#8D867C]">
                                        Гео:{' '}
                                        <span className="text-[#DED7CC]">
                                          {countryFlag(u.country)} {[u.city, u.country].filter(Boolean).join(', ')}
                                        </span>
                                      </div>
                                    )}
                                    {(u.browser || u.os || u.device) && (
                                      <div className="text-[#8D867C]">
                                        Устройство:{' '}
                                        <span className="text-[#DED7CC]">
                                          {[u.browser, u.os, u.device].filter(Boolean).join(' · ')}
                                        </span>
                                      </div>
                                    )}
                                    {u.ref && (
                                      <div className="text-[#8D867C] truncate">
                                        Откуда: <span className="font-mono text-[#5B9BFF]">{u.ref}</span>
                                      </div>
                                    )}
                                  </div>
                                )}

                                <div className="flex items-center justify-between gap-2">
                                  <div className="text-[#A8A095]">
                                    PRO:{' '}
                                    <span className="text-[#3FD08F] font-mono">
                                      {prof
                                        ? prof.products.length > 0
                                          ? prof.products.join(', ')
                                          : 'нет'
                                        : '...'}
                                    </span>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setCrmUserId(u.user_id);
                                      setTab('crm');
                                    }}
                                    className="rounded-lg border border-[#C9A86A]/40 bg-[#C9A86A]/10 px-2.5 py-1 text-[11px] font-semibold text-[#C9A86A]"
                                  >
                                    В CRM / Бан →
                                  </button>
                                </div>

                                {profileLoadingId === u.user_id && (
                                  <div className="text-[#8D867C]">Загрузка истории...</div>
                                )}

                                {prof && prof.events.length > 0 && (
                                  <div className="space-y-1 max-h-40 overflow-y-auto">
                                    {prof.events.slice(0, 12).map((ev, idx) => (
                                      <div
                                        key={`${ev.created_at}-${idx}`}
                                        className="flex items-center justify-between gap-2 font-mono text-[11px] text-[#BDB6AC]"
                                      >
                                        <span className="truncate">
                                          {ev.event} · <span className="text-[#C9A86A]">{ev.page}</span>
                                          {ev.city || ev.ip ? (
                                            <span className="text-[#7E786E]">
                                              {' '}
                                              · {[ev.city, ev.ip].filter(Boolean).join(' ')}
                                            </span>
                                          ) : null}
                                        </span>
                                        <span className="text-[#7E786E] shrink-0">
                                          {formatShortDate(ev.created_at)}
                                        </span>
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                      {filteredUsers.length === 0 && (
                        <div className="rounded-2xl border border-white/[0.08] bg-[#141412] p-6 text-center text-[13px] text-[#8D867C]">
                          Пользователи не найдены
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* TAB 5: AUDIT LOG */}
                {stats && tab === 'audit' && (
                  <div className="rounded-2xl border border-white/[0.08] bg-[#141412] p-4">
                    <div className="flex items-center gap-2 mb-3">
                      <ScrollText className="w-4 h-4 text-[#C9A86A]" />
                      <div>
                        <div className="text-[14px] font-semibold">Журнал действий администратора</div>
                        <div className="text-[11px] text-[#8D867C]">
                          PRO, блокировки, R2 и входы в Chrome
                        </div>
                      </div>
                    </div>

                    {stats.auditLog.length === 0 ? (
                      <div className="text-[12px] text-[#8D867C] py-6 text-center">
                        Пока нет записей.
                      </div>
                    ) : (
                      <div className="divide-y divide-white/[0.06]">
                        {stats.auditLog.map((entry) => (
                          <div key={entry.id} className="py-2.5 flex items-start justify-between gap-2 text-[12px]">
                            <div className="min-w-0">
                              <div className="font-mono text-[#F5F1EB]">
                                <span
                                  className={
                                    entry.event.includes('ban') && !entry.event.includes('unban')
                                      ? 'text-[#F06A7E]'
                                      : entry.event.includes('grant')
                                        ? 'text-[#3FD08F]'
                                        : 'text-[#C9A86A]'
                                  }
                                >
                                  {entry.event}
                                </span>{' '}
                                → {entry.target}
                              </div>
                              <div className="text-[11px] text-[#8D867C] truncate">
                                {entry.meta || '—'} · via {entry.via}
                              </div>
                            </div>
                            <div className="shrink-0 font-mono text-[11px] text-[#8D867C]">
                              {formatShortDate(entry.created_at)}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* TAB 6: SYSTEM (HEALTH + NEON EXPLORER + CLOUDFLARE R2) */}
                {tab === 'system' && (
                  <AdminSystemTab
                    authMode={authMode}
                    buildAuthHeaders={buildAuthHeaders}
                    showToast={showToast}
                  />
                )}
              </div>
            </div>
          </div>

          {toast && (
            <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[140] rounded-xl border border-[#C9A86A]/40 bg-[#171614] px-4 py-2.5 text-[13px] text-[#F5F1EB] shadow-2xl">
              {toast}
            </div>
          )}

          {confirmAction && (
            <div className="fixed inset-0 z-[130] bg-black/75 flex items-center justify-center p-4">
              <div className="w-full max-w-sm rounded-2xl border border-white/15 bg-[#151513] p-5 space-y-4">
                <div>
                  <div className="text-[16px] font-semibold text-[#F5F1EB]">{confirmAction.title}</div>
                  <div className="text-[13px] text-[#A8A095] mt-1">{confirmAction.description}</div>
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setConfirmAction(null)}
                    className="rounded-xl border border-white/15 py-2.5 text-[13px] text-[#DED7CC]"
                  >
                    Отмена
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const fn = confirmAction.onConfirm;
                      setConfirmAction(null);
                      await fn();
                    }}
                    className={`rounded-xl py-2.5 text-[13px] font-semibold ${
                      confirmAction.danger
                        ? 'bg-[#D94A64] text-white'
                        : 'bg-[#C9A86A] text-[#121210]'
                    }`}
                  >
                    {confirmAction.confirmLabel}
                  </button>
                </div>
              </div>
            </div>
          )}

          {previewModal && (
            <div className="fixed inset-0 z-[135] bg-black/80 flex items-center justify-center p-4">
              <div className="w-full max-w-lg max-h-[82dvh] rounded-2xl border border-white/15 bg-[#141412] flex flex-col overflow-hidden">
                <div className="flex items-center justify-between px-4 py-3 border-b border-white/[0.08]">
                  <span className="text-[14px] font-semibold text-[#F5F1EB]">{previewModal.title}</span>
                  <button
                    type="button"
                    onClick={() => setPreviewModal(null)}
                    className="p-1 text-[#8D867C]"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="px-4 pt-3 text-[12px] text-[#C9A86A]">{previewModal.hint}</div>
                <pre className="flex-1 overflow-auto m-4 p-3 rounded-xl bg-[#0B0B0A] border border-white/[0.07] text-[11px] font-mono text-[#E7E1D7] whitespace-pre-wrap break-all">
                  {previewModal.content}
                </pre>
                <div className="px-4 pb-4 flex gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      const ok = await copyTextToClipboard(previewModal.content);
                      showToast(ok ? 'Скопировано в буфер' : 'Не удалось скопировать');
                    }}
                    className="flex-1 flex items-center justify-center gap-2 rounded-xl bg-[#C9A86A] py-2.5 text-[13px] font-semibold text-[#121210]"
                  >
                    <Copy className="w-4 h-4" /> Скопировать всё
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewModal(null)}
                    className="rounded-xl border border-white/15 px-4 py-2.5 text-[13px] text-[#DED7CC]"
                  >
                    Закрыть
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </>
  );
};

export default AdminStatsButton;
