import type { DiagnosisReport, UserProfile } from '@demon-aim/core';

const PROFILE_KEY = 'demonaim_profile_v1';
const HISTORY_KEY = 'demonaim_history_v1';
const BYOK_KEY = 'demonaim_byok_v1';
const NICK_KEY = 'demonaim_nick_v1';
const SETTINGS_KEY = 'demonaim_settings_v1';

export interface ByokConfig {
  providerLabel: string;
  baseUrl: string;
  apiKey: string;
  model: string;
}

export interface AppSettings {
  soundEnabled: boolean;
  soundVolume: number;
  defaultArenaMode: 'diagnostic_60s' | 'deep_90s' | 'warmup_3m';
  defaultTargetDensity: 'multi_6' | 'single_1';
  crosshairColor: string;
  crosshairSize: number;
  showMemeTicker: boolean;
}

export const DEFAULT_SETTINGS: AppSettings = {
  soundEnabled: true,
  soundVolume: 0.85,
  defaultArenaMode: 'diagnostic_60s',
  defaultTargetDensity: 'multi_6',
  crosshairColor: '#00F0FF',
  crosshairSize: 10,
  showMemeTicker: true,
};

export const DEFAULT_PROFILE: UserProfile = {
  game: 'valorant',
  rolePref: 'entry_duelist',
  dpi: 800,
  sens: 0.35,
  cm360: 46.7,
  cs2Stretched: true,
  grip: 'relaxed_claw',
  palmGap: 'medium',
  forearmDepth: 'mid_forearm',
  deskErgonomics: 'neutral',
  handSize: 'medium',
  mouseFeel: 'balanced',
  pollingRateHz: undefined,
  pitfallChecks: {
    windowsAccelOff: true,
    rawInputOn: true,
    highRefreshRateOn: true,
  },
};

export function loadProfile(): UserProfile {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (!raw) return DEFAULT_PROFILE;
    return { ...DEFAULT_PROFILE, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_PROFILE;
  }
}

export function saveProfile(profile: UserProfile): void {
  try {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
  } catch {
    // ignore storage quota errors
  }
}

export function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: AppSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // ignore
  }
}

export function loadHistory(): DiagnosisReport[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

export function saveReportToHistory(report: DiagnosisReport): DiagnosisReport[] {
  const prev = loadHistory();
  const next = [report, ...prev].slice(0, 50);
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export function deleteHistoryItem(reportId: string): DiagnosisReport[] {
  const prev = loadHistory();
  const next = prev.filter((r) => r.id !== reportId);
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export function clearHistory(): void {
  localStorage.removeItem(HISTORY_KEY);
}

export function loadByok(): ByokConfig {
  try {
    const raw = localStorage.getItem(BYOK_KEY);
    if (raw) return JSON.parse(raw);
  } catch {
    // ignore
  }
  return {
    providerLabel: 'DeepSeek 官方 API',
    baseUrl: 'https://api.deepseek.com/v1',
    apiKey: '',
    model: 'deepseek-chat',
  };
}

export function saveByok(cfg: ByokConfig): void {
  try {
    localStorage.setItem(BYOK_KEY, JSON.stringify(cfg));
  } catch {
    // ignore
  }
}

export function loadNick(): string {
  return localStorage.getItem(NICK_KEY) || '恶魔测试者';
}

export function saveNick(nick: string): void {
  localStorage.setItem(NICK_KEY, nick.trim() || '恶魔测试者');
}

export interface LocalBackupBundle {
  app: 'DemonAim';
  version: 1;
  exportedAt: string;
  nick: string;
  profile: UserProfile;
  settings: AppSettings;
  history: DiagnosisReport[];
}

export function exportAllLocalData(): LocalBackupBundle {
  return {
    app: 'DemonAim',
    version: 1,
    exportedAt: new Date().toISOString(),
    nick: loadNick(),
    profile: loadProfile(),
    settings: loadSettings(),
    history: loadHistory(),
  };
}

export function importAllLocalData(rawJson: string): {
  nick: string;
  profile: UserProfile;
  settings: AppSettings;
  history: DiagnosisReport[];
} {
  const parsed = JSON.parse(rawJson) as Partial<LocalBackupBundle>;
  if (!parsed || parsed.app !== 'DemonAim') {
    throw new Error('文件不是有效的 DemonAim 本地备份 JSON');
  }
  const nick = typeof parsed.nick === 'string' && parsed.nick.trim() ? parsed.nick.trim() : loadNick();
  const profile: UserProfile = { ...DEFAULT_PROFILE, ...(parsed.profile || {}) };
  const settings: AppSettings = { ...DEFAULT_SETTINGS, ...(parsed.settings || {}) };
  const history: DiagnosisReport[] = Array.isArray(parsed.history) ? parsed.history.slice(0, 50) : [];

  saveNick(nick);
  saveProfile(profile);
  saveSettings(settings);
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
  } catch {
    // ignore
  }
  return { nick, profile, settings, history };
}

export function resetAllLocalData(): void {
  localStorage.removeItem(PROFILE_KEY);
  localStorage.removeItem(HISTORY_KEY);
  localStorage.removeItem(BYOK_KEY);
  localStorage.removeItem(NICK_KEY);
  localStorage.removeItem(SETTINGS_KEY);
}
