/**
 * ============================================================================
 * baeblove Centralized Application Settings & Configuration (`src/appConfig.ts`)
 * ============================================================================
 *
 * Single source of truth for all configurable constants, clinical thresholds,
 * formula defaults, chart domains, storage/sync parameters, AI/import limits,
 * and UI presets across the frontend codebase.
 *
 * Organisation:
 *   1. UI & Theme Preferences          (`APP_CONFIG.ui`)
 *   2. Authentication & Cookies        (`APP_CONFIG.auth`)
 *   3. Database, Storage & Sync        (`APP_CONFIG.storage`)
 *   4. Calendar & Age Axis Rules       (`APP_CONFIG.calendar`)
 *   5. Feeding, Milk Targets & Prep    (`APP_CONFIG.feeding`)
 *   5B. Breastfeeding & Milk Stash     (`APP_CONFIG.breastfeeding`)
 *   6. Diaper, Hydration & Stool       (`APP_CONFIG.diaper`)
 *   7. Clinical, Temperature & Fetal   (`APP_CONFIG.clinical`)
 *   8. Charts, Zoom & Responsive Sizing(`APP_CONFIG.charts`)
 *   9. AI Assistant & Mass Import      (`APP_CONFIG.ai`)
 *  10. Lullaby & Song List Player      (`APP_CONFIG.songs`)
 */

import type {
  AlarmCategoryType,
  AlarmPreferences,
  AlarmRepeatRule,
  AlarmSoundPreset,
  AlarmStatus,
  FormulaSettings,
  MilkFreshnessConfig,
  QuietHoursMode,
  SongLabelMatch,
  SongLoopMode,
  SongPlayerSettings,
  ThemePreference,
  UnitSystem,
  DayTimes,
} from './types';

// ----------------------------------------------------------------------------
// Shared Configuration Types
// ----------------------------------------------------------------------------

export interface MilkFormulaConfig {
  /** Lower bound of recommended daily milk intake in mL per kg body weight. */
  minMlPerKg: number;
  /** Upper bound of recommended daily milk intake in mL per kg body weight. */
  maxMlPerKg: number;
  /** Target number of feeding sessions per day used for per-feed volume & cadence. */
  feedsPerDay: number;
  /** Target position within [minMlPerKg, maxMlPerKg] as a percentage (0–100). */
  targetRangePct: number;
  /**
   * Smallest and largest feed (mL) the user allows: an additional clamp on the per-feed range,
   * the suggested next feed and the planned feeds (owner, Dec 21 2026). Null or missing = not set.
   * See src/utils/feedSizeLimits.ts for where they are stored.
   */
  minFeedMl?: number | null;
  maxFeedMl?: number | null;
  /**
   * False: a breastfeed does not move the next feed, which is timed from the last bottle feed
   * (owner, Dec 28 2026). Missing = breastfeeds count. Stored beside the feed size limits.
   */
  breastfeedsCountForNextFeed?: boolean;
}

export interface ScoopPrepRow {
  /** Cooled boiled water volume in mL. */
  waterMl: number;
  /** Number of level scoops. */
  scoops: number;
  /** Total powder weight in grams. */
  powderG: number;
  /** Resulting prepared milk volume in mL. */
  resultantMl: number;
  /** Optional label verification note (e.g. "exact on label"). */
  note?: string;
  /** Exact caloric content in kcal. */
  caloriesKcal: number;
}

export type RoutineChartGranularity = 'daily' | 'weekly' | 'monthly';
export type DailySpanOption = 7 | 14 | 30 | 'all';
export type WeeklySpanOption = 4 | 8 | 12 | 'all';
export type MonthlySpanOption = 3 | 6 | 12 | 'all';

// ----------------------------------------------------------------------------
// Master Configuration Object
// ----------------------------------------------------------------------------

export const APP_CONFIG = {
  // ==========================================================================
  // 1. UI & THEME PREFERENCES
  // ==========================================================================
  ui: {
    /** Default measurement display system ('metric' = kg/cm/°C, 'imperial' = lb/in/°F). */
    defaultUnitSystem: 'metric' as UnitSystem,

    /** Default theme preference ('auto' follows local time schedule). */
    defaultThemePreference: 'auto' as ThemePreference,

    /** Browser cache & cookie storage keys for all Settings → Preferences tab configuration. */
    preferencesCache: {
      storageKey: 'bae_preferences_v1',
      cookieName: 'bae_preferences_v1',
      /** Session storage keys to keep the current tab across automatic page refreshes. */
      sessionTabKey: 'bae_active_tab_v1',
      sessionStagesSubTabKey: 'bae_stages_subtab_v1',
      sessionSettingsSubTabKey: 'bae_settings_subtab_v1',
      /** localStorage flag: baeblove is installed (or the user said so) on this device; hides "Install app". */
      installedStorageKey: 'bae_app_installed_v1',
    },

    /** Sections the top bar settings menu shows at once; the rest are reached by scrolling. */
    settingsMenuVisibleItems: 5,

    /** Automatic Light / Dark theme: light by day, dark at night (times: `dayTimes`). */
    themeSchedule: {
      /** Interval (ms) to re-check local time while the app stays open (1 minute). */
      pollIntervalMs: 60_000,
    },

    /** Responsive viewport breakpoints and fluid scale-factor bounds (`useViewportArea`). */
    viewport: {
      ssrFallbackWidth: 1200,
      ssrFallbackHeight: 800,
      mobileMaxPx: 768,
      tabletMaxPx: 1024,
      compactMaxWidthPx: 640,
      compactMaxHeightPx: 680,
      laptopMaxPx: 1440,
      desktopMaxPx: 1920,
      scaleReferenceWidthPx: 1280,
      minScaleFactor: 0.88,
      maxScaleFactor: 1.05,
      /**
       * Automatic device scale (src/utils/deviceScale.ts). Multiplies the root font size,
       * so all rem-based type, spacing, cards and widths grow or shrink together; charts
       * pick it up through `getFigureZoomScale`. Anchors are CSS-px viewport widths, and
       * the scale is interpolated linearly between them (clamped at both ends). The user's
       * Overall / Word / Figure zoom in Settings is applied on top of this.
       */
      deviceScale: {
        anchors: [
          { widthPx: 320, scale: 0.95 },
          { widthPx: 390, scale: 1 },
          { widthPx: 768, scale: 1 },
          { widthPx: 1024, scale: 1.03 },
          { widthPx: 1440, scale: 1.08 },
          { widthPx: 1920, scale: 1.15 },
          { widthPx: 2560, scale: 1.3 },
        ] as ReadonlyArray<{ widthPx: number; scale: number }>,
        /** Landscape phones: viewports shorter than this (CSS px) are scaled down. */
        shortLandscapeMaxHeightPx: 500,
        shortLandscapeScale: 0.95,
        /** Ignore re-renders of charts for scale changes smaller than this. */
        minChange: 0.005,
      },
    },

    /**
     * Words under the Day number on the Overview header card. Each child can change them
     * (tap the words); saved on the profile (`entries` payload `overviewCaption`).
     * `{age}` is replaced by the child's age in words, for example "3 months 26 days".
     */
    overviewCaption: {
      ageToken: '{age}' as string,
      defaultTemplate: '{age} of loving you' as string,
      maxLength: 80,
    },

    /** Preset emojis & defaults for the Love Notes modal. */
    loveNotes: {
      emojiOptions: ['💖', '🌟', '✨', '🌱', '🧸', '🌈', '🥑', '🌙', '☀️', '🦋'] as const,
      defaultAuthor: 'Mama' as string,
      defaultEmoji: '💖' as string,
    },

    /** Maximum number of most recent entries displayed in foldable log cards before clicking Expand. */
    foldedLogPreviewCount: 5,
    /** Days listed in a Records card (Routine, Growth, Nursing) before "Show all days"; each day opens folded. */
    foldedRecordDaysCount: 7,
    /** Days shown per page in the Settings → History day-grouped timeline ("Show older days" adds this many). */
    historyTimelineDaysStep: 7,
    /** History: entries shown in the folded "Today" card (latest first). */
    historyTodayPreviewCount: 5,
    /** Default one-tap caregiver choices until the family edits the list in Settings, Family (entries row setting:caregivers). */
    caregiverPresets: ['Mum', 'Dad'] as string[],
    /** Limits for the editable caregiver list. */
    caregiverMaxCount: 8,
    caregiverMaxLength: 24,
    /** Joins presets picked together into one caregiver name, e.g. "Mum & Dad". */
    caregiverJoiner: ' & ' as string,

    /** Persistent percent zoom configuration (saved locally in browser cache & cookies). */
    zoom: {
      storageKey: 'bae_display_zoom_v1',
      cookieName: 'bae_display_zoom_v1',
      defaultOverallPct: 100,
      defaultWordPct: 100,
      defaultFigurePct: 100,
      minPct: 75,
      maxPct: 200,
      stepPct: 5,
      presets: [80, 90, 100, 110, 120] as const,
      /** Combined (overall × word) root font-size clamp bounds (%). */
      effectiveWordMinPct: 70,
      effectiveWordMaxPct: 200,
      /** Combined (overall × figure) SVG figure scale clamp bounds. */
      effectiveFigureMinScale: 0.7,
      effectiveFigureMaxScale: 1.55,
    },

    /** Persistent page auto-refresh configuration (default 30 minutes, saved in browser cache). */
    autoRefresh: {
      defaultEnabled: true,
      defaultIntervalMinutes: 30,
      minMinutes: 1,
      maxMinutes: 1440,
      presetsMinutes: [5, 10, 15, 30, 60, 120] as const,
      /** Polling cadence (ms) to check if the scheduled reload time has elapsed. */
      checkIntervalMs: 10_000,
      /** Brief defer window (ms) if the user is actively typing in an input field. */
      typingDeferMs: 15_000,
    },

    /** Reload by itself into a new version (hooks/useAppUpdate.ts). */
    appUpdate: {
      /** First question after the app starts: on a weak signal it may have opened from its saved copy. */
      firstCheckAfterMs: 3_000,
      /** How often to ask the server while the app stays open (5 minutes). */
      checkEveryMs: 5 * 60_000,
      /** Shortest time between two checks when the app is opened again and again. */
      minCheckGapMs: 60_000,
      checkTimeoutMs: 8_000,
      /** How often a waiting update looks for a quiet moment. */
      tickMs: 15_000,
      /** The screen must be left alone this long before a reload while it stays open. */
      idleBeforeReloadMs: 60_000,
      /** Wait this long before reloading for the same version again. */
      retryAfterMs: 10 * 60_000,
      /** sessionStorage: the version last reloaded for. */
      triedStorageKey: 'bae_update_tried_v1',
      /** The list of releases made by the build (vite.config.ts), copied into the app_versions table. */
      historyUrl: '/version-history.json',
      /** localStorage: the version this device last copied the list for. */
      loggedStorageKey: 'bae_version_logged_v1',
      /** Copy the list this long after the start, so it never slows the opening. */
      logAfterMs: 10_000,
    },

    /** Minutes of inactivity before expanded Log Daily Growth / Routine / Nursing cards auto-fold. */
    logFormAutoFoldMinutes: 15,
  },

  // ==========================================================================
  // 2. AUTHENTICATION & COOKIES
  // ==========================================================================
  auth: {
    /** Browser cookie name storing site-wide password gate unlock state. */
    cookieName: 'bae_site_authenticated',
    /** Number of days the authenticated site session cookie remains valid. */
    sessionDurationDays: 30 as number,
    /** Browser storage key holding the token /api/login returns after a correct site password. */
    siteTokenStorageKey: 'bae_site_token_v1',
    /** Server route that checks the site password (the password itself never reaches the app's code). */
    loginEndpoint: '/api/login',
    /** Browser storage key holding the email sign-in session (Supabase Auth). */
    sessionStorageKey: 'bae_auth_session_v1',
    /** Shortest password accepted when a signed-in person changes theirs. */
    minPasswordLength: 8 as number,
    /** Default expiration in days for general helper cookies (`cookieUtils`). */
    defaultCookieDays: 365 as number,
    /** Fallback confirmation words accepted for profile deletion when no `bae_Key` env var is set. */
    deleteFallbackKeywords: ['DELETE', 'confirm'] as const,
  },

  // ==========================================================================
  // 3. DATABASE, STORAGE & SYNC
  // ==========================================================================
  /** Photos on Journal entries (src/lib/photoClient.ts, api/photos.ts). */
  photos: {
    /** Pictures are shrunk in the browser so the longer edge is at most this many pixels. */
    maxEdgePx: 1600,
    jpegQuality: 0.82,
    /** Photo links last one hour on the server; ask for new ones after this long. */
    linkRefreshMs: 45 * 60 * 1000,
  },
  storage: {
    /** Supabase table identifiers. */
    tables: {
      entries: 'entries' as const,
      growth: 'growth' as const,
      routine: 'routine' as const,
      notes: 'notes' as const,
      nursing: 'nursing' as const,
      songs: 'songs' as const,
      alarms: 'alarms' as const,
      milkFormula: 'appConfig' as const,
      /** Newer tables (Dec 2026). Created by the owner with the setup SQL; the app copes until then. */
      sleep: 'sleep' as const,
      health: 'health' as const,
      meals: 'meals' as const,
      immunisations: 'immunisations' as const,
      /** Bath and activities (Routine Activity card), one table with a `kind` column. */
      activities: 'activities' as const,
      /** Shared device state (Dec 2026): running timers, bottle plan, Ask Gemini chat. */
      activeTimers: 'active_timers' as const,
      bottlePlans: 'bottle_plans' as const,
      /** Draft record per timer run (Dec 2026): unfinished logs to complete later (src/lib/timerDrafts.ts). */
      timerDrafts: 'timer_drafts' as const,
      aiMessages: 'ai_messages' as const,
      /** Every version of the app (Jan 2027), written by src/lib/appVersionLog.ts. */
      appVersions: 'app_versions' as const,
    },
    /** Sharing running timers and the bottle plan between devices (src/lib/sharedState.ts). */
    sharedState: {
      /** localStorage key: when each shared item last changed here and whether that was sent. */
      syncStorageKey: 'bae_shared_sync_v1',
      /** Wait this long after a change before sending, so quick taps send once. */
      pushDelayMs: 600 as number,
      /** Checks that start together read their table once; above this many rows each asks for its own row. */
      tableReadLimit: 200 as number,
    },
    /** Fallback table names checked automatically if `appConfig` uses another name in Supabase. */
    milkFormulaTableFallbacks: ['appConfig', 'milk_formula', 'milk_prep'] as const,
    /** Offline logging (src/lib/offlineQueue.ts). */
    offline: {
      /** localStorage key: new logs made while offline, waiting to be sent. */
      queueStorageKey: 'bae_offline_queue_v1',
      /** Cache Storage name: last answers of database reads, used while offline. */
      readCacheName: 'bae-data-v1',
      /** Cache Storage name used by the service worker for the app's own files. */
      shellCacheName: 'bae-shell-v1',
      maxQueuedWrites: 500,
      startupFlushDelayMs: 1500,
      /** localStorage key: whether this database has the client_id column ("yes", or "no:<time>"). */
      clientIdStateKey: 'bae_client_id_state_v1',
      /** After a "no", ask the database again after this long (the owner may have run the SQL). */
      clientIdRecheckMs: 6 * 60 * 60 * 1000,
      /** A save with no answer within this time is kept on the device and sent again later. */
      saveTimeoutMs: 8000,
      /** While saves are waiting and the device says it is online, try again this often. */
      retryDelayMs: 20000,
    },
    /** Reading the tables that fill the screens (src/lib/completeFetch.ts, src/lib/unfinishedReads.ts). */
    reads: {
      /** Give up on a read when nothing arrives for this long. */
      idleTimeoutMs: 8000,
      /** The same for refreshing the sign-in, which every read waits for. */
      signInIdleTimeoutMs: 12000,
      /** Pauses before asking again for what is missing; the last one repeats. */
      retryDelaysMs: [2000, 5000, 15000, 30000, 60000],
      /** Missing longer than this: say so on the screen. */
      noticeDelayMs: 3000,
    },
    /** Answers to "was baby asleep?" and Check records, so they are not asked again (src/lib/answeredChecks.ts). */
    answeredChecks: {
      storageKeys: { answered_sleep_gaps: 'bae_answered_sleep_gaps_v1', answered_record_checks: 'bae_answered_record_checks_v1', answered_feed_limits: 'bae_answered_feed_limits_v1' },
      keep: 200,
    },
    /** Settings that used to stay on one device, saved to the database too (src/lib/syncedPreferences.ts). */
    syncedPreferences: {
      /** localStorage key: when each was last changed on this device (ms), so an older saved value never undoes it. */
      changedStorageKey: 'bae_preferences_changed_v1',
      saveDelayMs: 600,
    },
    /** GMT times and time zone columns (src/lib/gmtTimes.ts, supabase/schema.sql part 10). */
    gmtTimes: {
      /** Zone of rows saved before the time zone column existed (the family's home). */
      olderRowsZone: 'Asia/Singapore',
      /** localStorage key: per table, when the database last said it has no such columns. */
      missingStateKey: 'bae_gmt_missing_v1',
    },
    /**
     * Recent-history loading (src/lib/historyWindow.ts). When enabled, the busy tables load
     * only about the last `days` days at start; older rows load when a screen needs them.
     */
    historyWindow: {
      enabled: true,
      days: 90,
    },
    /** Maximum rows fetched per PostgREST paginated range request. */
    pageSize: 1000,
    /** Supabase Realtime client throttle (events per second). */
    realtimeEventsPerSecond: 10,
    /** Minimum interval (ms) between automatic visibility/focus background resyncs (20s). */
    autoSyncThrottleMs: 20_000,
  },

  // ==========================================================================
  // 4. CALENDAR & AGE AXIS RULES
  // ==========================================================================
  calendar: {
    daysPerWeek: 7,
    /** WHO clinical average month length: 365.25 / 12. */
    daysPerMonth: 30.4375,
    daysPerYear: 365.25,
    msPerDay: 86_400_000,

    /** Automatic X-axis unit selection thresholds (`selectAutoAgeUnit`). */
    autoAgeAxisThresholds: {
      daysMaxAge: 35,
      daysMaxSpan: 24,
      daysSpanMaxAge: 56,
      weeksMaxAge: 140,
      weeksMaxSpan: 84,
      weeksSpanMaxAge: 210,
      monthsMaxYears: 2,
    },

    /** Adaptive age string formatting cutoffs (`formatAdaptiveAgeFromDays`). */
    adaptiveAgeLabelThresholds: {
      /** Under 4 weeks (1–27 days) -> display in days. */
      daysMaxExclusive: 28,
      /** 4–16 weeks (28–111 days) -> display in weeks + days. */
      weeksMaxExclusive: 112,
      /** Under 2 years -> display in months + days; 2+ years -> years + months. */
      monthsMaxYears: 2,
    },
  },

  // ==========================================================================
  // 5. FEEDING, MILK TARGETS & FORMULA PREPARATION
  // ==========================================================================
  /**
   * When the day, night and week start (owner, Dec 26 2026). The family changes them in Settings,
   * Day, units & display (saved as `setting:day_times`); these are the values before that. The one
   * place for night hours: nap or night sleep, the night band in Rhythms Align, next feed, pump
   * gaps, quiet hours and the automatic theme all read them through src/lib/dayTimes.ts.
   */
  dayTimes: {
    defaults: { dayStart: '07:00', nightStart: '21:00', dayBreak: '00:00', weekStart: 1, feedGroupMin: 30, quietHoursFollowNight: false, timeZone: 'auto' } as DayTimes,
    /**
     * Choices (minutes) for `feedGroupMin`: feeds logged within this of the one before are counted and
     * summed as one feed in every chart, average, count and prediction (owner, Dec 26 2026).
     */
    feedGroupChoicesMin: [10, 15, 20, 30, 45, 60, 90],
    /** Choices for the first day of the week, 0 = Sunday. */
    weekdays: [
      { id: 1, short: 'Mon', label: 'Monday' },
      { id: 2, short: 'Tue', label: 'Tuesday' },
      { id: 3, short: 'Wed', label: 'Wednesday' },
      { id: 4, short: 'Thu', label: 'Thursday' },
      { id: 5, short: 'Fri', label: 'Friday' },
      { id: 6, short: 'Sat', label: 'Saturday' },
      { id: 0, short: 'Sun', label: 'Sunday' },
    ],
  },

  /** Daily and weekly reports (Overview and Settings, Reports & backup; src/lib/careReport.ts). */
  reports: {
    /** "Usual" in the daily report: the middle value of this many days before it. */
    usualDays: 7,
    /** With fewer logged days than this, nothing is called usual. */
    usualMinDays: 3,
    /** Milk within this share of the usual amount counts as about the same. */
    milkCloseRatio: 0.1,
    /** Sleep within this many minutes of the usual counts as about the same. */
    sleepCloseMin: 30,
    /** The weekly weight change looks back at most this many days before the week for a weigh-in. */
    weightLookbackDays: 10,
    /** The weekly weight change gives grams a day only over at least this many days. */
    weightPerDayMinDays: 3,
    /** Remarks written on records that a report lists before "and N more". */
    maxRemarks: 8,
  },

  /** Hints in the log forms when two times cannot both be right. */
  timeChecks: {
    /** A log may start, or a feed end, this many minutes after now before the form asks about it. */
    feedAheadMin: 5,
    /** Overlaps with a sleep shorter than this are rounding, not a mistake. */
    overlapMin: 3,
  },

  /** "Worth checking" card on Overview: shown only when the last 24 hours differ from the usual. */
  worthChecking: {
    /** Older children vary too much from day to day. */
    maxAgeDays: 365,
    windowHours: 24,
    /** "Usual" is the middle of this many 24-hour stretches before, each ending at the same time of day. */
    usualDays: 7,
    usualMinDays: 3,
    /** Milk below this share of the usual. */
    lowMilkRatio: 0.85,
    /** Wet diapers (wet or mixed) in 24 hours at or below this, when the usual is higher. */
    lowWetCount: 4,
    /** Nothing logged for this long: the records say nothing about today. */
    quietHours: 8,
    /** Recent vaccines are named on the card for this many days. */
    vaccineDays: 7,
    /**
     * NHS, Dehydration (read 27 Dec 2026): in a baby, fewer wet nappies than usual and being drowsy
     * are signs; a sunken soft spot or few tears need an urgent appointment, and being hard to wake
     * needs emergency help. https://www.nhs.uk/conditions/dehydration/
     */
    fluidAdvice:
      'Less milk, watery stool or fewer wet diapers can dry a baby out. Call your doctor if it goes on. Get help at once if baby is hard to wake, or the soft spot on the head sinks in.' as string,
    hiddenStorageKey: 'bae_worth_checking_hidden_v1',
  },

  sleep: {
    /** Running sleep timer, per profile, on this device only (survives refresh and a locked phone). */
    timerStorageKey: 'bae_sleep_timer_v1',
    /** How many recent sleeps the Routine sleep card lists. */
    recentCount: 5,
    /**
     * While a sleep runs, its start time can be changed. A time later than now is read as
     * yesterday (a sleep that crossed midnight), allowed only up to this many hours back.
     */
    maxRunningEditHours: 16,
    /**
     * A sleep that starts within this many minutes of the last one ending is the same sleep, moved
     * to another place (bouncer, then arms, then bed): nap counts take them as one.
     */
    joinGapMin: 2,
    /**
     * With no sleep logged for longer than this, the cards say so instead of "awake": a sleep was
     * most likely not logged (owner, Dec 27 2026).
     */
    unloggedAfterHours: 4,
    /**
     * Usual awake time on the Sleep sub tab: the middle half of the daytime awake stretches of the
     * last `lookBackDays`, from `minCount` stretches. Shorter than `minStretchMin` is a stir.
     */
    usualAwake: { lookBackDays: 14, minStretchMin: 10, minCount: 10, roundMin: 5 },
    /**
     * "Was baby asleep?" on the Sleep sub tab: gaps of over `unloggedAfterHours` in the last
     * `lookBackDays`, with the times nothing was logged for `minQuietMin` or more. A feed or diaper
     * takes at least `settleMin`; right after waking and before sleep baby is awake for a while.
     */
    gaps: { lookBackDays: 14, minQuietMin: 60, settleMin: 10, awakeAroundSleepMin: 45 },
    /** Nights shown in the longest night stretch trend. */
    nightTrendDays: 14,
    types: [
      { id: 'nap', label: 'Nap' },
      { id: 'night', label: 'Night' },
    ] as Array<{ id: 'nap' | 'night'; label: string }>,
    /** Sleep place chips. "Other" beside them lets the family type any place instead. */
    places: ['Cot', 'Bed', 'Bouncer', 'Pram', 'Arms', 'Carrier', 'Car seat'] as string[],
    /** Place filled in on every new sleep record (timer or past); tap it again to clear. */
    defaultPlace: 'Bed',
    /** Longest typed ("Other") sleep place. */
    placeMaxLength: 40,
  },

  /**
   * Routine Activity card: Sleep, Bath, Activity and Fussy sub tabs. All but sleep are saved to the
   * `activities` table (kind 'bath', 'activity' or 'fussy'); their running timers are shared like sleep.
   */
  /**
   * Timer drafts (Dec 2026): every timer start creates an incomplete record in `timer_drafts`,
   * kept up to date with the timer's progress and closed when the record is saved or the timer is
   * reset. "Finish later" keeps a stopped draft that can be completed from the Activity card.
   */
  timerDrafts: {
    /** localStorage key: drafts on this device, including changes not yet sent. */
    storageKey: 'bae_timer_drafts_v1',
    /** Wait this long after a change before sending, so quick taps send once. */
    pushDelayMs: 800 as number,
    /** A running draft whose timer is gone for this long (reset on an older app) shows as unfinished. */
    orphanGraceMs: 2 * 60_000,
    /** Most unfinished drafts loaded per profile. */
    loadLimit: 50,
  },

  /** Deleted records and cancelled timers that can still be put back (src/lib/recentlyDeleted.ts; owner, Jan 1 2027). */
  recentlyDeleted: {
    keepDays: 3 as number,
    /** `__entry_type` of the copies kept in `entries`. */
    entryType: 'deleted_record',
    /** Most copies read at once. */
    loadLimit: 300,
    /** Records deleted within this time of each other, and linked, are put back together. */
    togetherMs: 60_000,
  },

  /** Carrying on with the timer of a saved, deleted or cancelled record (src/lib/timerResume.ts). */
  timerResume: {
    /** Offered only for records that started at most this long ago. */
    maxAgeHours: 24 as number,
  },

  /** Feed stopwatch in the Routine feed form: per profile, on this device (mirrored to active_timers 'feed'). */
  feedTimer: {
    storageKey: 'bae_feed_timer_v1',
    /** A start set at least this many minutes before the timer's is a past feed: the timer does not fill its minutes. */
    pastFeedGapMin: 5,
  },

  activities: {
    /** Running bath / activity timers, per profile, on this device (mirrored to active_timers). */
    timerStorageKey: 'bae_activity_timer_v1',
    /** Last sub tab opened on the Activity card. */
    tabStorageKey: 'bae_activity_card_tab_v1',
    /** A running timer's start can be moved back by at most this many hours. */
    maxRunningEditHours: 12,
    /** Default length of a past session in the "Log a past ..." form (minutes). */
    defaultPastMinutes: { bath: 15, activity: 20, fussy: 20 } as Record<'bath' | 'activity' | 'fussy', number>,
    /** Pick list for the Activity sub tab; "Other" lets the parent type their own. */
    activityKinds: ['Tummy time', 'Tummy exercise', 'Play', 'Reading', 'Singing', 'Outdoor walk', 'Massage', 'Swimming'] as string[],
    /** Pick list for the Bath sub tab. */
    bathKinds: ['Bath', 'Sponge bath', 'Wipe down', 'Hair wash', 'Shower'] as string[],
    /** Fussy sub tab: what helped (optional), saved in `activity`. */
    fussyHelps: ['Feeding', 'Burping', 'Diaper change', 'Carrying', 'Rocking', 'Pacifier', 'White noise', 'Sleep', 'Nothing'] as string[],
    /**
     * Tummy time line on the Activity sub tab. The AAP suggests 3 to 5 minutes two or three times a
     * day for a newborn, building up to 15 to 30 minutes a day by 7 weeks. Hidden once babies move by themselves.
     */
    tummyTime: {
      quickAddMin: 5,
      dailyFromDays: 49,
      untilAgeDays: 240,
      dailyRangeMin: [15, 30] as [number, number],
      sourceUrl: 'https://www.healthychildren.org/English/ages-stages/baby/sleep/Pages/back-to-sleep-tummy-to-play.aspx',
    },
    /** Usual time of day of fussy spells: shown once the logs span `minDays` and hold `minSpells`. */
    fussyPattern: { lookBackDays: 28, minDays: 14, minSpells: 6, windowHours: 3, minShare: 0.5 },
  },

  stages: {
    /**
     * Leap calendar (lib/leapCalendar.ts). The own fussy logs are compared after `minDays`, with
     * `minDaysEach` inside and outside its weeks; a difference is clear from `clearMinutes` and `clearShare` of the larger one.
     */
    leapCalendar: { stripWeeks: 30, stripWeeksBefore: 20, maxEarlyDays: 126, maxLateDays: 28, minDays: 14, minDaysEach: 5, clearMinutes: 10, clearShare: 0.25 },
  },

  medicine: {
    doseUnits: ['mL', 'µL', 'mg', 'drops', 'tablets'] as string[],
    /** Unit shown after a dose of exactly 1. */
    singularUnits: { drops: 'drop', tablets: 'tablet' } as Record<string, string>,
    /** Choices for "wait before the next dose" (hours). The parent picks from the label or doctor. */
    intervalHourChoices: [4, 6, 8, 12, 24] as number[],
    /** A medicine stays in the "next dose" list this long after its last dose. */
    activeWindowHours: 48,
    recentCount: 5,
    /** Dose slider per unit (slider first, tap the number to type any value). */
    doseSlider: {
      mL: { min: 0, max: 10, step: 0.1, buttonStep: 0.5 },
      mg: { min: 0, max: 500, step: 5 },
      'µL': { min: 0, max: 1000, step: 10 },
      drops: { min: 0, max: 20, step: 1 },
      tablets: { min: 0, max: 4, step: 0.25 },
    } as Record<string, { min: number; max: number; step: number; buttonStep?: number }>,
    /** Dose slider for a unit typed under "Others". */
    doseSliderOther: { min: 0, max: 20, step: 0.5 },
    /** Registered courses (Medicine card → Courses). */
    courses: {
      timesPerDayMax: 12,
      /** "Only when needed": choices for the most doses in any 24 hours (the parent can also pick no limit). */
      asNeededMaxChoices: [1, 2, 3, 4, 5, 6] as number[],
      /** Feed form: a feed-tied course counts as due when its next planned time is within this many minutes after the feed. */
      dueAheadMinutes: 90,
      /** How long ended courses stay listed under "Ended". */
      endedListDays: 60,
      /** "For how many days" choices; the parent can also pick an end date or "until I stop". */
      dayChoices: [3, 5, 7, 10, 14] as number[],
      /** "Relative to a feed": the range slider spans this many minutes before and after the feed. */
      feedRelativeSpanMinutes: 120,
      feedRelativeStep: 5,
      /** Window a new relative course starts with (minutes, negative = before the feed). */
      feedRelativeDefault: [-30, 0] as [number, number],
      feedTimingLabels: {
        none: 'Not tied to feeds',
        with: 'With a feed',
        relative: 'Relative to a feed',
        before: 'Before a feed',
        after: 'After a feed',
      } as Record<'none' | 'with' | 'relative' | 'before' | 'after', string>,
    },
  },

  immunisation: {
    /** Time of day for a "remind me on the day" vaccination reminder. */
    reminderTime: '09:00',
    /** Stages due more than this many months from today are folded together as Later vaccines. */
    laterAfterMonths: 6,
    /** Tags a vaccine can have, in the order the chips show them. */
    tags: [
      { value: 'required', label: 'Required' },
      { value: 'recommended', label: 'Recommended' },
      { value: 'optional', label: 'Optional' },
    ] as Array<{ value: 'required' | 'recommended' | 'optional'; label: string }>,
    /** Tag picked first when the family adds a vaccine. */
    defaultOwnTag: 'optional' as const,
    /** One-tap names in the Add a vaccine form: common vaccines outside the schedule's dose table. */
    suggestedVaccines: ['Influenza', 'Rotavirus', 'Hepatitis A', 'Meningococcal', 'COVID-19'] as string[],
  },

  /** Settings, Check records (utils/recordChecks.ts). */
  recordChecks: {
    /** A remark is read as scale and clothes weight only within these. */
    minScaleKg: 2,
    maxClothesKg: 1,
    /** Two sleeps overlapping by more than this are shown to look at, without a fix. */
    maxOverlapFixMin: 30,
  },

  /** "Measures due" on Overview: length or head size not measured for this many days, by age (utils/measuresDue.ts). */
  measuresDue: [
    { untilAgeDays: 365, everyDays: 28 },
    { untilAgeDays: 730, everyDays: 91 },
    { untilAgeDays: 1826, everyDays: 182 },
  ],

  meals: {
    /** Solid foods start at about 6 months (WHO); before this the card shows a short note. */
    startAgeDays: 183,
    /** Meal cards stay hidden before this age (about 4 months), unless a meal is logged or they are switched on in Settings. */
    cardsFromAgeDays: 122,
    amounts: ['A taste', 'A few spoons', 'Half portion', 'Full portion'] as string[],
    /** Foods that can trigger allergic reactions (NHS list, the common ones). */
    allergens: ['Egg', 'Peanut', 'Tree nuts', "Cow's milk", 'Wheat', 'Soya', 'Fish', 'Shellfish', 'Sesame'] as string[],
    reactions: ['None', 'Rash', 'Swelling', 'Vomiting', 'Diarrhoea', 'Other'] as string[],
    noReaction: 'None',
    recentCount: 5,
    allergySourceLabel: 'NHS: Food allergies in babies and young children',
    allergySourceUrl: 'https://www.nhs.uk/conditions/baby/weaning-and-feeding/food-allergies-in-babies-and-young-children/',
  },

  feeding: {
    /**
     * A "next feed" or "next pump" time more than this many hours in the past is no longer shown
     * as due: logging has paused, so the card says when the last one was instead.
     */
    nextDueStaleHours: 12 as number,
    /**
     * Cap (mL) for the weight-based daily milk min, target and max: a value the formula puts above
     * it is held at it; nothing is raised from below (owner, Dec 19 2026: cap 1200, no floor).
     */
    maxDailyMilkMl: 1200 as number,
    /** Feed plan card: feeds a day × largest feed against the recommended amount (utils/feedPlanCheck.ts). */
    planCheck: {
      minShortMl: 10,
      /** Full days with feeds needed before the logged feeds a day are used. */
      minDays: 4,
      maxFeeds: 12,
      /** The offered larger maximum is rounded up to this step and never goes above maxFeedMl (AAP: 240 mL a feed). */
      sizeStepMl: 5,
      maxFeedMl: 240,
      askAgainKg: 0.5,
      /** AAP: usually no more than about 32 ounces (960 mL) of formula in 24 hours. */
      askDoctorAboveMl: 960,
      sourceUrl: 'https://www.healthychildren.org/English/ages-stages/baby/formula-feeding/Pages/amount-and-schedule-of-formula-feedings.aspx',
    },
    /**
     * From toddlerFromMonths a flat daily milk range replaces mL per kg (milk then sits beside
     * meals), unless the mL per kg range was changed in the milk formula settings.
     */
    ageBands: {
      toddlerFromMonths: 12,
      toddlerDailyMinMl: 350,
      toddlerDailyMaxMl: 500,
    },
    /**
     * The suggested amount per feed follows the baby's own recent bottle feeds: the median of
     * bottle-only feeds over the last lookbackDays full days, kept inside the per-feed range.
     * With fewer than minFeeds such feeds, the target share (daily target / feeds a day) is used.
     */
    /**
     * Next feed amount (mL), all per feed: a weighted blend of the usual amount (usualWeight),
     * what is left of today's target ÷ feeds that still fit before the day ends (todayWeight), and
     * the per-feed target plus the moving 24 hour shortfall ÷ feeds a day (rollingWeight). Then
     * yesterdayCarry × (target − yesterday's total) ÷ feeds a day is added, and lastFeedWeight ×
     * (usual − last feed). Kept inside the per-feed range and rounded to 5 mL.
     */
    nextFeedAmount: {
      usualWeight: 0.4,
      todayWeight: 0.3,
      rollingWeight: 0.3,
      yesterdayCarry: 0.3,
      lastFeedWeight: 0.25,
      /**
       * Each feed stays within this share of the usual feed (0.2 = 20% either way), so a short
       * or long day is caught up mainly by timing, not by one big or tiny bottle (owner, Dec 18 2026).
       */
      maxChangePct: 0.2,
    },
    /**
     * Diaper output as a sign of intake (AAP: about 6 wet diapers a day from day 5-6, and in the
     * first weeks 3 or more stools a day). Wet and mixed diapers in the last 24 hours, counted by
     * diaper load (x2 counts twice), below diaper.dailyWetHydrationBenchmark nudge the next feed
     * up (at most maxBoostPct) and a little earlier (at most maxEarlierMin, never at night).
     * Under newbornStoolDays old, no stool for newbornStoolGapHours adds stoolBoostPct.
     * Plenty of output never lowers a feed. Only judged when diapers were logged across the day.
     */
    outputSignal: {
      maxBoostPct: 0.1,
      maxEarlierMin: 15,
      coveredHours: 20,
      newbornStoolDays: 42,
      newbornStoolGapHours: 24,
      stoolBoostPct: 0.05,
      /**
       * A stool since the last feed brings the next feed earlier: perLoadMin for each diaper load
       * (x1 10 minutes, x2 20, x3 30), at most maxPullMin. Full while the stool is under freshHours
       * old, fading to nothing at fadeHours. At night (dayTimes) half as much.
       */
      stoolPull: {
        perLoadMin: 10,
        maxPullMin: 30,
        freshHours: 1,
        fadeHours: 3,
        nightFactor: 0.5,
      },
    },
    ownFeedAmount: {
      lookbackDays: 3,
      minFeeds: 4,
    },
    /** Default weight-based daily milk intake formula parameters. */
    defaultMilkFormula: {
      minMlPerKg: 150,
      maxMlPerKg: 200,
      feedsPerDay: 6,
      targetRangePct: 50,
    } as MilkFormulaConfig,

    /** Minimum infant age in days before weight-based milk intake targets apply (Day 6+). */
    minMilkTargetAgeDays: 6,

    /** How many ready stash bags (thawed, fridge, room) the Routine feed form offers. */
    stashChoicesInFeedForm: 4,
    /** Step (mL) of the −/+ buttons for EBM and Formula in the Routine log sheet (amounts keep one decimal). */
    quickStepMl: 0.1,

    /**
     * EBM and Formula sliders in the feed form. The slider runs from 0 to the larger of
     * defaultMaxMl and recommendedFactor × the recommended feed (capped at upperMaxMl), and
     * grows to fit a larger typed amount. Typing with the keyboard accepts any amount.
     */
    amountSlider: {
      stepMl: 1,
      defaultMaxMl: 200,
      recommendedFactor: 1.5,
      upperMaxMl: 400,
    },

    /**
     * Quick amount chips under EBM and Formula in the feed form. The chips are the amounts
     * logged most often in the last `lookbackFeeds` feeds that used that milk (rounded to
     * `roundToMl`), shown smallest first. Fewer than `count` → filled from `defaultsMl`.
     * Tapping a chip sets the amount; the slider, −/+ and keyboard still override it.
     */
    quickAmounts: {
      count: 5,
      lookbackFeeds: 40,
      roundToMl: 5,
      defaultsMl: [30, 60, 90, 120, 150],
    },

    /**
     * A feed in two bottles: soon after a small bottle the feed form suggests the rest of that feed
     * instead of a full one (owner, Dec 27 2026).
     */
    restOfFeed: {
      /** Minutes after the small bottle's start. */
      withinMin: 40,
      /** Small = under this share of the usual feed. */
      smallRatio: 0.6,
      /** A small bottle this soon after a full feed is a top-up, not a first bottle. */
      topUpWithinMin: 120,
      roundToMl: 5,
    },

    /**
     * Feed duration in the feed form: slider range (minutes) and the built-in timer.
     * The slider grows to fit a longer typed or timed duration.
     */
    durationSlider: {
      maxMin: 60,
      stepMin: 1,
    },

    /** Next-feed timing recommendation & rhythm-blending model parameters. */
    nextFeedPrediction: {
      /** Upper bound for valid inter-feed rhythm intervals (10 hours). */
      maxIntervalMin: 600,
      /** Under this age (days) no suggested gap is longer than newbornMaxGapMin (4 hours). */
      newbornDays: 28,
      newbornMaxGapMin: 240,
      /** Rolling lookback window (days) prioritized for observed feeding rhythm. */
      recentWindowDays: 14,
      /** Maximum number of recent inter-feed intervals included in rhythm median. */
      maxRecentIntervals: 30,
      /** Circular hour window (+/- hours) for time-of-day matched rhythm median. */
      timeOfDayWindowHours: 3,
      /** Minimum samples required in the time-of-day window to apply time-of-day weighting. */
      minTimeOfDaySamples: 3,
      /** Blend weight for time-of-day median vs overall median when enough samples exist. */
      timeOfDayMedianWeight: 0.9,
      /**
       * Recent gaps count more: a gap this many days old counts half as much as one from today,
       * so the rhythm follows the baby as it changes (owner, Dec 18 2026: learn the rhythm).
       */
      recencyHalfLifeDays: 4,
      /**
       * Keep the baby's own shape of the day (for example longer gaps after late night feeds, so
       * baby and parents sleep longer): 24 hours ÷ feeds a day is stretched or shortened by how this
       * time of day compares with the baby's usual gap, so the setting sets the average, not every gap.
       */
      keepDayShape: true,
      /**
       * How much of that shape is applied to 24 hours ÷ feeds a day (1 = all of it, 0 = none), so
       * the even gap keeps most of its weight (owner, Dec 21 2026).
       */
      dayShapeStrength: 0.5,
      /**
       * Blend weight for observed rhythm vs configured `feedsPerDay` cadence (>= 3 samples). The even
       * gap from feeds a day weighs more than the learned rhythm (owner, Dec 21 2026).
       */
      rhythmWeightHighSamples: 0.35,
      /** Blend weight for observed rhythm vs configured `feedsPerDay` cadence (1–2 samples). */
      rhythmWeightLowSamples: 0.25,
      /**
       * At night the gap to the next feed varies by hours, so the Next feed card shows a range
       * (owner, Dec 27 2026): the suggested time up to the longer of the gaps after feeds that
       * started at about this time (windowHours either way) in the last nights. "Due" waits for its end.
       */
      nightRange: {
        lookbackDays: 10,
        windowHours: 1.5,
        minSamples: 4,
        /** The range ends at this quantile of those gaps. */
        toQuantile: 0.85,
        /** Ends are rounded to this many minutes. */
        roundMin: 15,
        /** A narrower range than this is shown as one time. */
        minWidthMin: 45,
      },
      /** Floor for safe adjusted feeding interval (minutes). */
      minSafeIntervalMin: 90,
      /** Lower clamp (minutes) for combined daily-gap + last-feed timing adjustment. */
      minAdjustmentMin: -50,
      /** Upper clamp (minutes) for combined daily-gap + last-feed timing adjustment. */
      maxAdjustmentMin: 30,
      /**
       * Ratio threshold to absorb a small trailing remainder into the final projected feed slice
       * on the Intake vs Recommended horizontal bar (<= 120% of one per-feed target).
       */
      projectedRemainderAbsorbRatio: 1.2,
      /** Maximum projected feed slices rendered on a single day bar. */
      maxProjectedSlices: 24,
      /**
       * Treats (owner, Dec 21 2026): a small feed well inside the usual gap is a treat, not a feed.
       * Its milk counts towards the day, but its gaps do not shape the rhythm or the next feed time,
       * and it does not use up one of the day's feeds.
       */
      treatFeed: {
        enabled: true,
        /** Smaller than this share of the usual feed (mL). */
        maxAmountRatio: 0.5,
        /** And closer than this share of 24 hours / feeds a day to the feed before or after it. */
        maxGapRatio: 0.6,
        /**
         * A treat still moves the next feed later, with less weight than a feed: by this share of
         * (treat time − last full feed) × (treat mL ÷ usual feed mL). A full feed would count 1.
         */
        nextFeedWeight: 0.5,
      },
    },

    /**
     * Planned feeds changed by hand on the Milk intake bar (tap a projected slice, Dec 2026).
     * A changed feed keeps its time and amount; the other projected feeds share what is left.
     */
    milkPlanEdits: {
      storageKey: 'bae_milk_plan_edits_v1',
      /** Changes for days older than this many days before today are dropped. */
      keepDays: 2,
      /** A planned feed this close (minutes) after a feed logged since is that feed: the plan is used up. */
      replaceWithinMin: 90,
      /**
       * An added feed whose number is already logged stays while it is at least this share of the
       * usual gap after the last feed logged: it comes on top of the other feeds (Dec 27 2026).
       */
      keepAfterGapRatio: 0.75,
      /**
       * Suggested feeds before a feed set by hand are squeezed or stretched to end at it (owner,
       * Dec 27 2026: all projected times adjust).
       */
      aroundHand: {
        /** Never closer together than this share of the usual gaps. */
        minSqueeze: 0.65,
        /** Squeezing one more feed in must fit the usual gaps nearly this well compared with stretching. */
        squeezeBias: 0.9,
      },
      /** A projected feed is never planned below this share of the usual feed (no tiny leftovers). */
      minShareRatio: 0.5,
      /**
       * One last feed of the smallest size may take the day this share of the target past it, when
       * that closes a gap (owner, Dec 22 2026: slightly over the target is fine).
       */
      maxOverTargetPct: 0.05,
      /**
       * The day may end this share of the target short before one more feed is squeezed in: in the
       * real records the feeds stay a usual gap apart rather than closer (Dec 27 2026).
       */
      maxUnderTargetPct: 0.05,
      /**
       * Today's shared planned feeds are rounded to this step (mL); the last one takes what is
       * left, so sizes can differ slightly but add up (owner, Dec 21 2026).
       */
      shareStepMl: 5,
      /**
       * When the milk left today does not fit in the feeds planned at the suggested gap (each
       * would be above the per-feed maximum), feeds are added and spread evenly, so feeds don't
       * get so big (owner, Dec 21 2026). A new day adds feeds past feeds a day the same way, also
       * when it would end a feed short of the target (owner, Dec 22 2026).
       */
      fitMilk: {
        /** Never closer together than this share of the suggested gap. */
        minGapRatio: 0.75,
        /** The last added feed is at least this long before the day ends (the next daily breakpoint). */
        lastFeedBeforeDayEndMin: 30,
      },
    },

    /**
     * Next-day forecast on the Milk intake card (tap the next-day arrow past today).
     * Built only from logged feeds: the average of the most recent days with milk logged.
     */
    milkForecast: {
      /** Days before today searched for logged milk (today is left out, it is not finished). */
      lookbackDays: 7,
      /** How many of the most recent days with milk logged are averaged. */
      daysAveraged: 3,
      /** Fewer days with milk logged than this shows "not enough data" instead of a forecast. */
      minDaysWithMilk: 2,
      /**
       * Weight of the daily target in the forecast total (the rest is the recent average), so a
       * run of short or long days is not simply repeated.
       */
      targetWeight: 0.4,
      /**
       * Tomorrow's usual feed times, used when no feed is planned today to follow on from: how much
       * they lean toward an even feeds-a-day spacing (owner, Dec 21 2026).
       */
      newDayCadenceWeight: 0.7,
    },

    /** Interval trend chart bounds (Feeding & Diaper interval box plots). */
    intervalSummary: {
      /** Maximum inter-feed interval included in interval summaries (18 hours). */
      feedMaxIntervalMin: 18 * 60,
      /** Near-duplicate diaper timestamps within this gap (min) are merged as one change. */
      diaperClusterGapMin: 5,
      /** Maximum inter-diaper interval included in interval summaries (24 hours). */
      diaperMaxIntervalMin: 24 * 60,
    },

    /** Standardized feeding method dropdown options. */
    methodOptions: [
      { value: 'bottle', label: 'Bottle' },
      { value: 'latch', label: 'Latch' },
      { value: 'cup', label: 'Cup' },
      { value: 'stringe', label: 'Syringe' },
    ] as const,

    /** Formula tin scoop & weighed exact-volume preparation reference settings. */
    milkPrep: {
      /** Verified tin ratio: 90 ml water + 13.2 g powder = 100 ml prepared (66.0 kcal). */
      waterMlPerMl: 0.9,
      powderGPerMl: 0.132,
      kcalPerMl: 0.66,
      gramsPerScoop: 4.4,
      defaultTargetVolumeMl: 100,
      minCustomVolumeMl: 10,
      maxCustomVolumeMl: 500,
      suggestedHighlightMinMl: 20,
      suggestedHighlightMaxMl: 350,
      presetTargetVolumesMl: [50, 60, 70, 80, 90, 100, 110, 120, 130, 140, 150, 160, 180, 200, 220] as const,
      standardScoopRows: [
        { waterMl: 30, scoops: 1, powderG: 4.4, resultantMl: 33.3, caloriesKcal: 22.0 },
        { waterMl: 60, scoops: 2, powderG: 8.8, resultantMl: 66.7, caloriesKcal: 44.0 },
        {
          waterMl: 90,
          scoops: 3,
          powderG: 13.2,
          resultantMl: 100.0,
          note: 'exact on label',
          caloriesKcal: 66.0,
        },
        { waterMl: 120, scoops: 4, powderG: 17.6, resultantMl: 133.3, caloriesKcal: 88.0 },
        { waterMl: 150, scoops: 5, powderG: 22.0, resultantMl: 166.7, caloriesKcal: 110.0 },
        {
          waterMl: 180,
          scoops: 6,
          powderG: 26.4,
          resultantMl: 200.0,
          note: 'exact',
          caloriesKcal: 132.0,
        },
        { waterMl: 210, scoops: 7, powderG: 30.8, resultantMl: 233.3, caloriesKcal: 154.0 },
      ] as readonly ScoopPrepRow[],
    },
  },

  // ==========================================================================
  // 5B. BREASTFEEDING, EXPRESSION SCHEDULING & MILK STORAGE INVENTORY
  // ==========================================================================
  breastfeeding: {
    defaultSchedule: {
      intervalHours: 3,
      dailySessionsTarget: 8,
      dailyVolumeTargetMl: 600,
      preferredMethod: 'pump' as const,
      firstSessionTime: '06:00',
    },
    intervalHoursBounds: {
      min: 1,
      max: 8,
      step: 0.5,
    },
    sessionsTargetBounds: {
      min: 1,
      max: 16,
      step: 1,
    },
    volumeTargetBounds: {
      min: 1,
      max: 3000,
      step: 1,
    },
    /** Goals from the last 7 days are rounded up to the next step: the small one below largeFromMl. */
    weekGoals: { smallStepMl: 5, largeStepMl: 25, largeFromMl: 200 },
    /** Live timer & freshness countdown refresh cadences (ms). */
    timerTickActiveMs: 1_000,
    /** Browser storage key for the running live timer (so it survives tab switches, refresh and screen lock). */
    timerStorageKey: 'bae_nursing_timer_v1',
    /** A timer left running by mistake stops counting after this many minutes per run. */
    /** A paused latch or pump timer older than this is shown as never saved. */
    leftoverTimerHours: 12,
    timerMaxRunMinutes: 180,
    /**
     * Power pump: minutes per step, alternating pump, rest, pump, ... (the pattern lactation
     * consultants commonly suggest: 20 on, 10 off, 10 on, 10 off, 10 on). The owner can change the
     * steps in Nursing → Schedule; sessions are tagged with `noteTag` in the remark.
     */
    /** Latch weighed before and after (lib/weighedLatch.ts). The weight before is kept on the phone for `keepBeforeHours`. */
    weighedLatch: { minKg: 1.5, maxKg: 25, maxGainG: 300, keepBeforeHours: 3, storageKey: 'bae_weigh_before_v1' },
    powerPump: {
      /** Steps for the Custom mode until the owner edits them (pump, rest, pump, ... in minutes). */
      defaultStepsMin: [20, 10, 10, 10, 10] as number[],
      maxSteps: 9,
      maxStepMin: 60,
      /** Named recipes the owner can save (Nursing → Power pump); stored in the breastfeeding schedule setting. */
      maxRecipes: 3,
      maxRecipeNameLength: 30,
      /** Name given to the older single custom mode when it is shown as the first recipe. */
      legacyRecipeName: 'My recipe',
      noteTag: 'Power pump',
      /**
       * Guided modes. These are the patterns lactation consultants commonly hand out, not an
       * official standard. Each step is [what, minutes]; "both" pumps both sides.
       */
      modes: [
        {
          id: 'classic',
          label: 'Classic hour',
          hint: 'Pump 20, rest 10, pump 10, rest 10, pump 10',
          steps: [['both', 20], ['rest', 10], ['both', 10], ['rest', 10], ['both', 10]],
        },
        {
          id: 'even',
          label: 'Even hour',
          hint: 'Pump 10, rest 10, three times. Gentler.',
          steps: [['both', 10], ['rest', 10], ['both', 10], ['rest', 10], ['both', 10], ['rest', 10]],
        },
        {
          id: 'short',
          label: 'Short',
          hint: 'Pump 10, rest 5, pump 5, rest 5, pump 5. For busy days.',
          steps: [['both', 10], ['rest', 5], ['both', 5], ['rest', 5], ['both', 5]],
        },
        {
          id: 'single',
          label: 'Single pump',
          hint: 'Left 10, right 10, three times. One side rests while the other pumps.',
          steps: [['left', 10], ['right', 10], ['left', 10], ['right', 10], ['left', 10], ['right', 10]],
        },
      ] as Array<{ id: string; label: string; hint: string; steps: Array<['both' | 'left' | 'right' | 'rest', number]> }>,
      defaultModeId: 'classic',
      /** Shown on rest steps, one per rest in turn. */
      restTips: [
        'Drink some water.',
        'Massage gently towards the nipple.',
        'Drop your shoulders and breathe slowly.',
        'Look at a photo or video of your baby.',
      ],
      /** Minutes added by the "+1 min" button. */
      extendStepMin: 1,
      /** Course: one power pump a day for this many days. */
      course: { defaultDays: 5, minDays: 3, maxDays: 14, defaultReminderTime: '20:00', compareDays: 7 },
    },
    clockRefreshIdleMs: 30_000,
    /** Expression schedule slot generation clamps. */
    minScheduleSlotGapMin: 30,
    maxScheduleSlots: 16,
    /** Default Breastfeeding trend chart time windows and "All" daily cap. */
    defaultChartSpans: {
      daily: 14 as DailySpanOption,
      weekly: 8 as WeeklySpanOption,
      monthly: 6 as MonthlySpanOption,
      maxAllDailyDays: 90,
    },
    /** Nursing quick-log sheet stepper sizes (mL per tap for volumes, minutes per tap for latch sides). */
    quickStepMl: 10,
    quickStepMin: 1,
    /** Comfort note: show the "see a doctor" guidance when discomfort repeats within the window. */
    comfortWatch: { lookbackDays: 3, flagCloggedCount: 2, flagAnyCount: 3 },
    /** Cluster feeding note: this many latches within the window. */
    clusterFeeding: { windowHours: 2, minLatches: 3 },
    /** Night interval and weaning defaults for Nursing → Schedule. */
    nightInterval: { defaultHours: 5 },
    weaning: { defaultStepDays: 5, minStepDays: 2, maxStepDays: 30, holdDays: 3 },
    /** Windows used by the Nursing insights card and the stash planner. */
    insights: {
      /** Days of Routine feeds used for the average daily expressed-milk intake. */
      intakeLookbackDays: 7,
      sideLookbackDays: 14,
      hourLookbackDays: 30,
      hourBlockHours: 3,
      /** A time-of-day block needs this many sessions before it can be called the best. */
      minSessionsPerBlock: 2,
    },
    /** "Bottles for tomorrow" checklist in the milk stash (kept on this device). */
    bottlePlan: {
      storageKey: 'bae_nursing_bottle_plan_v1',
      defaultCount: 3,
      defaultMl: 120,
      maxCount: 12,
      stepMl: 10,
      maxMl: 400,
    },
    /** Default caregiver label for Nursing tab sessions, stash batches, and movements. */
    defaultLoggedBy: 'Mum' as string,
    /** Standardized milk storage container types & short codes used for default `type_time` batch labels. */
    containerTypes: [
      { value: 'storage-bag' as const, label: 'Storage Bag', code: 'Bag' },
      { value: 'bottle' as const, label: 'Bottle', code: 'Bottle' },
      { value: 'glass-jar' as const, label: 'Glass Jar', code: 'Jar' },
      { value: 'silicone-pouch' as const, label: 'Silicone Pouch', code: 'Pouch' },
      { value: 'cube-tray' as const, label: 'Freezer Tray', code: 'Tray' },
      { value: 'other' as const, label: 'Other', code: 'Batch' },
    ],
    /** Default configurable freshness/status formula rules per storage condition (CDC / AAP baseline). */
    defaultFreshnessConfig: {
      calculationMode: 'cumulative_fraction',
      rules: {
        room: { maxHours: 4, warnHours: 1 },
        fridge: { maxHours: 96, warnHours: 24 },
        freezer: { maxHours: 4380, warnHours: 336 },
        'deep-freezer': { maxHours: 8760, warnHours: 720 },
        thawedInFridge: { maxHours: 24, warnHours: 6 },
        thawedAtRoom: { maxHours: 2, warnHours: 0.5 },
      },
    } as MilkFreshnessConfig,
    /** CDC / AAP breastmilk storage freshness limits (in hours). */
    storageShelfLifeHours: {
      room: 4, // Up to 4 hours at room temp (<= 25°C / 77°F)
      fridge: 96, // Up to 4 days at 4°C / 40°F
      freezer: 4380, // Optimal 6 months in standard freezer (-18°C)
      'deep-freezer': 8760, // Up to 12 months in deep freezer (-20°C)
      thawedInFridge: 24, // Use within 24 hours once thawed in fridge
      thawedAtRoom: 2, // Use within 2 hours once thawed at room temp
    },
    /** Warning threshold (hours remaining) to highlight batches as "Use Soon". */
    expiringSoonThresholdHours: {
      room: 1,
      fridge: 24,
      freezer: 336, // 14 days
      'deep-freezer': 720, // 30 days
      thawedInFridge: 6,
      thawedAtRoom: 0.5,
    },
    expressionMethods: [
      { value: 'pump' as const, label: 'Pump' },
      { value: 'hand' as const, label: 'Hand Expression' },
    ],
    breastSides: [
      { value: 'left' as const, label: 'Left' },
      { value: 'right' as const, label: 'Right' },
      { value: 'both' as const, label: 'Both' },
    ],
    storageLocations: [
      { value: 'fed-fresh' as const, label: 'Fed Fresh' },
      { value: 'room' as const, label: 'Room Temp' },
      { value: 'fridge' as const, label: 'Fridge' },
      { value: 'freezer' as const, label: 'Freezer' },
      { value: 'deep-freezer' as const, label: 'Deep Freezer' },
    ],
    stashLocations: [
      { value: 'room' as const, label: 'Room Temp', guideline: 'Up to 4 hours (<= 25°C / 77°F)' },
      { value: 'fridge' as const, label: 'Fridge', guideline: 'Up to 4 days (4°C / 40°F)' },
      { value: 'freezer' as const, label: 'Freezer', guideline: 'Best within 6 months (-18°C / 0°F)' },
      { value: 'deep-freezer' as const, label: 'Deep Freezer', guideline: 'Up to 12 months (-20°C / -4°F)' },
    ],
    comfortLevels: [
      { value: 'comfortable' as const, label: 'Comfortable' },
      { value: 'tender' as const, label: 'Tender' },
      { value: 'engorged' as const, label: 'Engorged' },
      { value: 'clogged' as const, label: 'Clogged / Firm' },
    ],
  },

  // ==========================================================================
  // 6. DIAPER, HYDRATION & STOOL
  // ==========================================================================
  diaper: {
    /** Default diaper load multiplier for newly created logs. */
    defaultLoad: 'x1' as string,
    /** Quick-select diaper type preset buttons. */
    presets: ['Wet', 'Dirty', 'Mixed'] as const,
    /** Pediatric hydration benchmark: minimum healthy wet + mixed diapers per day. */
    dailyWetHydrationBenchmark: 6,
    /** Standardized infant stool color codes. */
    stoolTypeOptions: [
      { code: 'M', label: 'M - Meconium' },
      { code: 'G', label: 'G - Greenish' },
      { code: 'GY', label: 'GY - Greenish Yellow' },
      { code: 'Y', label: 'Y - Yellow' },
      { code: 'BR', label: 'BR - Brown' },
      { code: 'P', label: 'P - Pale, white or clay' },
      { code: 'R', label: 'R - Red' },
      { code: 'BL', label: 'BL - Black (after the first days)' },
    ] as const,
    /** Plain words shown instead of the stool code in lists. */
    stoolTypeWords: {
      M: 'Meconium',
      G: 'Green',
      GY: 'Green-yellow',
      Y: 'Yellow',
      BR: 'Brown',
      P: 'Pale',
      R: 'Red',
      BL: 'Black',
    } as Record<string, string>,
    /**
     * Stool codes that should prompt a call to the doctor. Pale stool can be an early sign of
     * biliary atresia (Newborn Screening Ontario); red or black can mean blood.
     */
    stoolWarningCodes: ['P', 'R', 'BL'] as string[],
    stoolWarningText: 'Pale, white, red or black stool: talk to your doctor soon.' as string,
    /** How the stool was, saved in `routine.stool_texture`; picked next to the colour. */
    stoolTextures: [
      { id: 'watery', label: 'Watery' },
      { id: 'loose', label: 'Loose' },
      { id: 'soft', label: 'Soft' },
      { id: 'firm', label: 'Firm' },
      { id: 'hard', label: 'Hard' },
    ] as Array<{ id: string; label: string }>,
    /**
     * Fill colour of a diaper dot on the Rhythms day timeline, by stool code. Any logged stool
     * colour wins; a wet diaper is diaper blue; stool with no colour logged uses
     * stoolUnknownChartColour. Every dot keeps an outline (red for pale, red or black
     * stool, which the doctor should hear about), so pale and black stay visible on light and dark cards.
     */
    stoolChartColours: {
      M: '#3f3f1f',
      G: '#15803d',
      GY: '#84cc16',
      Y: '#eab308',
      BR: '#92400e',
      P: '#e7e5e4',
      R: '#dc2626',
      BL: '#0c0a09',
    } as Record<string, string>,
    /**
     * Wet diaper colour on the Rhythms card (day timeline dots and outlines, Diapers trend bars).
     * Dodger blue (owner, Dec 18 2026: the old sky blue was too blue).
     */
    wetChartColour: '#1e90ff' as string,
    /** Rhythms day timeline fill for a dirty diaper with no stool colour logged. */
    stoolUnknownChartColour: '#a8a29e' as string,
    /** Diaper load (x1, x2, ...) at which the Rhythms day timeline dot reaches full size; x1 is the smallest dot. */
    chartFullSizeLoad: 4,
  },

  // ==========================================================================
  // 7. CLINICAL, TEMPERATURE, FETAL & GROWTH PROJECTION
  // ==========================================================================
  clinical: {
    /** Infant body temperature severity thresholds (°C). */
    temperatureC: {
      /** Strictly below this value -> Low Temp (< 36.0°C). */
      lowMaxExclusive: 36.0,
      /** Up to and including this value -> Normal (36.0–37.4°C). */
      normalMaxInclusive: 37.4,
      /** At or above this value -> Fever (>= 38.0°C / 100.4°F); between normal & fever -> Mildly Elevated. */
      feverMinInclusive: 38.0,
      /**
       * When a fever needs urgent medical help, by age (NHS, "Is your baby or toddler seriously ill?"):
       * under 3 months at 38°C or more; 3 to 6 months at 39°C or more.
       */
      urgentByAge: [
        { underDays: 91, minC: 38.0, ageText: 'under 3 months' },
        { underDays: 183, minC: 39.0, ageText: '3 to 6 months old' },
      ],
      urgentSourceLabel: 'NHS: Is your baby or toddler seriously ill?',
      urgentSourceUrl: 'https://www.nhs.uk/conditions/baby/health/is-your-baby-or-toddler-seriously-ill',
    },

    /** Default biometric & gestational formula settings (`AppContext` & `formulaSources`). */
    defaultFormulaSettings: {
      fetalEfwFormula: 'hadlock4',
      gestationalMethod: 'naegele',
      customGestationalDays: 280,
      growthStandard: 'who',
      projectionTrendDays: 30,
      customFormula: {
        name: 'Custom Clinic Fit',
        equationDescription: 'Custom polynomial fit for EFW',
        baseIntercept: 1.35,
        acCoeff: 0.042,
        flCoeff: 0.174,
        hcCoeff: 0.006,
        bpdCoeff: 0.0006,
        acFlInteractionCoeff: -0.0038,
      },
    } as FormulaSettings,

    /** Fetal pregnancy & kick-counter clinical defaults. */
    fetal: {
      standardGestationDays: 280,
      minWeek: 4,
      maxWeek: 42,
      /** Standard ACOG "Count to 10" kick-counting session target. */
      kickCounterTarget: 10,
    },

    /**
     * Cole (1995) Conditional WHO 2006 LMS weight-projection parameters
     * (`InteractiveGrowthChart`): r(t1, t2) = [(t1 + t0) / (t2 + t0)]^k,
     * anchored on the configured smoothing method & day window (`appConfig`).
     */
    weightProjection: {
      coleLogAgeOffsetMonths: 1.0,
      coleAutocorrDecayK: 0.42,
      movingAverageWindowDays: 14,
      /** LOESS over 7 days: a trailing average lags behind a growing baby (checked on real weigh-ins). */
      defaultGrowthSmooth: 'loess' as const,
      defaultGrowthDays: 7,
      /** LOESS: a weigh-in far off its neighbours (typing slip, other scale) counts for little. */
      loess: {
        robustPasses: 3,
        /** With fewer readings than this every one counts in full. */
        robustMinPoints: 6,
        /** Readings within this many z-scores of the line are never treated as far off. */
        minOutlierZ: 0.2,
        /** Steadies the end of the line, where readings are on one side only. */
        slopeRidge: 10,
      },
      defaultVelocityDays: 14,
      /** Grams a day are not worked out over fewer days than this: weigh-ins swing more than a baby gains. */
      minGainSpanDays: 3,
      /**
       * Growth velocity chart for length and head size (weight uses the g/day settings above).
       * They grow by millimetres a week, less than a tape measure can tell, so they are compared over a month.
       */
      sizeVelocity: { lookbackDays: 30, minSpanDays: 14, minFittedReadings: 4 },
      /**
       * Fitted weight velocity measured from birth is left out up to this age: a newborn first loses weight,
       * and the fitted line passes under the birth weight, so it would show a gain that did not happen.
       */
      newbornLossDays: 14,
      minWindowDays: 1,
      maxWindowDays: 365,
      minForwardDays: 21,
      maxForwardDays: 180,
      defaultForwardDays: 45,
      forwardSpanMultiplier: 1.5,
      recentLookbackDays: 180,
      channelShrinkagePriorWeight: 2.0,
      /**
       * Recent trend of the fitted weight carried into the projection (src/utils/weightTrend.ts).
       * The days looked back are a setting (`formula_settings.projectionTrendDays`).
       */
      trend: {
        defaultDays: 30,
        maxDays: 365,
        choices: [
          { days: 0, label: 'Off' },
          { days: 14, label: 'Last 2 weeks' },
          { days: 30, label: 'Last month' },
          { days: 61, label: 'Last 2 months' },
          { days: 91, label: 'Last 3 months' },
          { days: 183, label: 'Last 6 months' },
        ],
        /** Fewer fitted points, or a shorter stretch, than this: no trend is used. */
        minPoints: 3,
        minSpanDays: 7,
        /** The trend counts for points / (points + this). */
        priorPoints: 2,
        /** A fitted point this many days old counts half as much as today's. */
        halfLifeDays: 7,
        /** The trend levels off over about this many days ahead. */
        fadeDays: 10,
        /** The trend never moves the projection by more than this many z-scores. */
        maxShiftZ: 1,
      },
      /** Likely range around the projection, sized by replaying earlier weigh-ins. */
      range: {
        /** Earlier days replayed. */
        historyDays: 60,
        minHistoryPoints: 6,
        /** Each replay is compared with weigh-ins this many days later (from, to). */
        checkAheadDays: [3, 21],
        /** Neighbouring replays overlap: this many count as one. */
        overlap: 10,
        /** Cole's range for babies in general counts as this many checks. */
        priorChecks: 1,
        /** The range is never narrower than this share of Cole's. */
        minScale: 0.15,
      },
    },
  },

  // ==========================================================================
  // 8. CHARTS, ZOOM & TREND SPANS
  // ==========================================================================
  /**
   * Sliders in the Growth weight log form (keyboard entry stays: tap the number). With an
   * earlier record the slider is centred on it, ± halfRange; without one it spans min to max.
   */
  growthLogSliders: {
    /** Daily weigh-in on the Growth tab (1 g steps, owner asked Dec 2026). */
    daily: {
      weightKg: { min: 1.5, max: 20, step: 0.001, halfRange: 0.5 },
    },
    metric: {
      weightKg: { min: 1.5, max: 20, step: 0.001, halfRange: 1 },
      lengthCm: { min: 40, max: 110, step: 0.1, halfRange: 5 },
      headCm: { min: 28, max: 55, step: 0.1, halfRange: 3 },
    },
    imperial: {
      weightLb: { min: 3, max: 44, step: 1, halfRange: 3 },
      weightOz: { min: 0, max: 15.9, step: 0.1 },
      lengthIn: { min: 16, max: 44, step: 0.1, halfRange: 2 },
      headIn: { min: 11, max: 22, step: 0.1, halfRange: 1.2 },
    },
    temperatureC: { min: 35, max: 41, step: 0.1 },
  },

  charts: {
    /** Maximum baby growth chart age domain in months (0–36 months WHO curve). */
    growthDomainMaxMonths: 36,
    /** Minimum X-axis zoom span (days) when pinching/zooming baby growth charts. */
    growthMinPinchSpanDays: 2,
    /** Single-point auto-zoom fallback span (days) for baby growth charts. */
    growthSinglePointFallbackDays: 7,
    /** Minimum X-axis zoom span (weeks) when pinching/zooming fetal biometric charts. */
    fetalMinPinchSpanWeeks: 2,
    /** Single-point auto-zoom fallback span (weeks) for fetal biometric charts. */
    fetalSinglePointFallbackWeeks: 6,
    /** Auto-zoom multiplier relative to available data span (2 = 200% of data range). */
    autoZoomRangeMultiplier: 2,

    /** Routine trend chart span & granularity selector options. */
    routineSpans: {
      daily: [
        { value: 7 as DailySpanOption, label: '7D' },
        { value: 14 as DailySpanOption, label: '14D' },
        { value: 30 as DailySpanOption, label: '30D' },
        { value: 'all' as DailySpanOption, label: 'All' },
      ],
      weekly: [
        { value: 4 as WeeklySpanOption, label: '4W' },
        { value: 8 as WeeklySpanOption, label: '8W' },
        { value: 12 as WeeklySpanOption, label: '12W' },
        { value: 'all' as WeeklySpanOption, label: 'All' },
      ],
      monthly: [
        { value: 3 as MonthlySpanOption, label: '3M' },
        { value: 6 as MonthlySpanOption, label: '6M' },
        { value: 12 as MonthlySpanOption, label: '12M' },
        { value: 'all' as MonthlySpanOption, label: 'All' },
      ],
      granularity: [
        { value: 'daily' as RoutineChartGranularity, label: 'Daily' },
        { value: 'weekly' as RoutineChartGranularity, label: 'Weekly' },
        { value: 'monthly' as RoutineChartGranularity, label: 'Monthly' },
      ],
    },

    /** Milk Intake horizontal progress bar label spacing thresholds. */
    milkIntakeBar: {
      /** Minimum percentage separation between adjacent top/bottom time labels. */
      timeLabelMinGapPct: 13,
      /** Minimum slice width (%) required to print the unit-free volume label inside the bar. */
      insideVolumeMinWidthPct: 5.5,
      /**
       * A breastfeed's slice has no millilitres. Its width (% of the bar) is room for the baby icon
       * plus a bit per minute, so a longer one is wider (owner, Dec 28 2026: icon in, minutes outside the bar).
       */
      breastfeedIconWidthPct: 4,
      breastfeedPctPerMin: 0.15,
      breastfeedMaxWidthPct: 14,
      /** All breastfeed slots of a day together take at most this much of the bar (%). */
      breastfeedSlotsMaxPct: 60,
    },

    /** Milk intake card day strip: days side by side, scrolled sideways (owner, Dec 18 2026). */
    /** Rhythms Day timeline as one continuous sideways strip of days (owner, Dec 18 2026). */
    dayRhythmStrip: {
      /** Days drawn on each side of the day in view; the rest are empty placeholders until scrolled near. */
      renderNearbyDays: 2,
      /** Oldest day reachable by scrolling, counted back from today. */
      maxDays: 1100,
      /** Days reachable before the first logged day when no birth date is known. */
      minDays: 7,
      /** Jumps (date selector, Today) further than this many days move at once instead of gliding. */
      smoothJumpMaxDays: 7,
      /** Pinch zoom limits: out to this many days in one width, in to this many times one day. */
      minZoomDays: 7,
      maxZoom: 12,
    },
    /**
     * Rhythms charts as one continuous sideways strip (owner, Dec 18 2026). The span pill sets how
     * many days, weeks or months fit in one width; the strip holds everything back to these limits.
     */
    trendStrip: {
      /** Oldest day reachable by scrolling, counted back from today. */
      maxDays: 400,
      /** Days in the strip at least, before the first logged day when no birth date is known. */
      minDays: 30,
      /** Date selector jumps further than this many days move at once instead of gliding. */
      smoothJumpMaxDays: 31,
      /** Same for the Weekly and Monthly strips, in weeks or months. */
      smoothJumpMaxPeriods: 12,
      /** Oldest week and month reachable by scrolling in the Weekly and Monthly strips. */
      maxWeeks: 160,
      maxMonths: 48,
    },
    /**
     * Touch on the Rhythms charts (owner, Dec 23 2026: as smooth as the growth chart). Details show
     * while the finger is down; after a hold they follow it. Moving sooner scrolls the strip.
     */
    touchInspect: {
      /** Finger down this long shows the details. */
      showAfterMs: 60,
      /** Finger held still this long: the details follow it instead of the strip scrolling. */
      followAfterMs: 220,
      /** Finger travel that counts as scrolling before that. */
      moveTolerancePx: 8,
      /** A touch this soon after the strip moved only stops the glide. */
      afterScrollMs: 120,
    },
    /** Rhythms, Align: time of day down, days across (owner, Dec 25 2026). */
    alignRhythm: {
      /** Rhythms and x axis last chosen on this device. */
      storageKey: 'bae_align_rhythm_v1',
      /** Height of the 24 hours before zooming. */
      baseHeightPx: 288,
      /**
       * Colour by sequence number (owner, Dec 25 2026): every rhythm keeps its own colour, light for
       * the 1st of the day and darker for each later one, reaching the darkest at this number.
       */
      sequenceSteps: { milk: 8, meal: 5, diaper: 8, sleep: 6, bath: 3, activity: 5, medicine: 5, fussy: 5 },
      /** Share of white in the 1st and of black in the last shade. */
      sequenceTint: { first: 0.35, last: 0.45 },
      /** Largest dot radius and bar width, and the bar's share of a day's width (owner, Dec 25 2026: keep marks small). */
      marks: { dotMaxRadius: 4.5, barMaxWidth: 16, barShare: 0.45, /** Lining of every mark (owner, Dec 31 2026: all as thin as the milk one). */ lineWidth: 1.1, /** How solid the linings are, milk bands too (owner, Dec 31 2026). The red warning ring stays solid. */ lineOpacity: 0.6, /** Short baths, activities and fussy spells stay tall enough to show their shape. */ shapeMinHeight: 8 },
      /** Bands joining the same feed number from day to day (owner, Dec 25 2026): thinnest height in px, and how solid. */
      feedBand: { minHeight: 5, opacity: 0.72, lineWidth: 0.6 },
      /** Milk is milky white with a gold lining (owner, Dec 31 2026); Sequence shades the lining. */
      milk: { fill: '#fffaf0', line: '#c8960c', /** As sequenceTint, but closer to plain gold, which is lost on white when paler. */ tint: { first: 0.15, last: 0.35 } },
      /** Solid food in a deeper orange than its chip, away from the milk lining. */
      mealColour: '#9a3412',
      /** Pinch zoom limits: fewest and most days in one width, and how many times taller the hours get. */
      minDaysInView: 2,
      maxDaysInView: 90,
      maxHourZoom: 8,
      /** Each tap on the zoom buttons. */
      buttonStep: 1.5,
      /** Days drawn at least on each side of the days in view. */
      renderNearbyDays: 35,
    },
    /** Moving 24-hour charts under Rhythms, Feed: milk always (owner, Dec 30 2026), solid food in Both. */
    movingTotal: {
      /** Length of the moving window. */
      windowHours: 24,
      /** Days at least this wide also show every feed, as a thin line behind the smoothed one. */
      everyFeedMinDayPx: 28,
      /**
       * The smoothed line averages the moving total over the shortest of these stretches (hours)
       * that is at least `minStretchPx` wide. 4 hours evens out feeds given a little earlier or
       * later than the day before.
       */
      stretchHours: [4, 6, 8, 12, 24],
      minStretchPx: 3,
      baseHeightPx: 150,
      /** Vertical stool lines: thickness from load x1 to the full size, when days are `fullDayPx` wide. */
      stoolLine: { minPx: 1, maxPx: 3, fullDayPx: 24, /** Hidden when days are narrower than this. */ minDayPx: 8 },
    },
    milkIntakeStrip: {
      /** Days drawn on each side of the day in view; the rest are empty placeholders until scrolled near. */
      renderNearbyDays: 3,
      /** Day marks in the small row under the card header. */
      rulerDays: 15,
      /** Oldest day reachable by scrolling, counted back from tomorrow. */
      maxDays: 1100,
      /** Jumps (Today, date picker, day marks) further than this many days move at once instead of gliding. */
      smoothJumpMaxDays: 7,
      /** Coming back to the app after this long away shows today again. */
      backToTodayAfterMs: 5 * 60_000,
    },

    /** Dynamic fit-to-viewing-width SVG dimensions & label-stride thresholds across all chart suites. */
    responsive: {
      /** Minimum container width delta (px) before ResizeObserver updates state. */
      resizeThresholdPx: 2,
      /** Default fallback width (px) before first ResizeObserver measurement. */
      defaultFallbackWidthPx: 640,
      /** Primary Baby Growth WHO chart (`InteractiveGrowthChart`). */
      growthMain: {
        fallbackWidthPx: 760,
        minWidthPx: 300,
        maxWidthPx: 1120,
        minHeightPx: 340,
        maxHeightPx: 580,
        heightAspectRatio: 0.65,
        compactBreakpointPx: 440,
      },
      /** Growth velocity chart under the main one; it shares that chart's width and age axis. */
      growthVelocity: { minHeightPx: 190, maxHeightPx: 300, heightAspectRatio: 0.34 },
      /** Primary Fetal Biometrics chart (`FetalBiometricsChart`). */
      fetalMain: {
        fallbackWidthPx: 760,
        minWidthPx: 300,
        maxWidthPx: 1120,
        minHeightPx: 340,
        maxHeightPx: 560,
        heightAspectRatio: 0.65,
        compactBreakpointPx: 440,
      },
      /** Always-2×2 Growth Vitals & Biometrics cards (Temperature, Length, BMI, Cranial). */
      growthSecondaryGrid: {
        fallbackWidthPx: 420,
        minWidthPx: 200,
        maxWidthPx: 580,
        minHeightPx: 180,
        maxHeightPx: 290,
        heightAspectRatio: 0.68,
        compactBreakpointPx: 280,
      },
      /** Routine feeding, diaper & interval charts (`RoutineTrendCharts`). */
      routine: {
        fallbackWidthPx: 520,
        intervalFallbackWidthPx: 440,
        minBoxPlotWidthPx: 240,
        minIntervalWidthPx: 200,
        boxPlotBaseHeightPx: 166,
        dailyBarBaseHeightPx: 96,
        intervalBaseHeightPx: 172,
        boxPlotMinColPx: 56,
        dailyBarMinColPx: 40,
        dailyDiaperMinColPx: 38,
        intervalDailyMinColPx: 44,
        intervalPeriodMinColPx: 62,
        boxPlotMinLabelPx: 38,
        dailyBarMinLabelPx: 34,
        intervalMinLabelPx: 36,
      },
      /** Nursing (Breastfeeding) output & duration trend charts (`BreastfeedingTrendCharts`). */
      breastfeeding: {
        fallbackWidthPx: 620,
        minWidthPx: 280,
        maxWidthPx: 880,
        baseHeightPx: 196,
        minHeightPx: 175,
        maxHeightPx: 230,
        heightAspectRatio: 0.34,
        compactBreakpointPx: 380,
        dailyMinColPx: 42,
        periodMinColPx: 56,
        minLabelPx: 36,
      },
    },
  },

  // ==========================================================================
  // 9. AI ASSISTANT, MASS IMPORT & HISTORY OPTIMIZATION
  // ==========================================================================
  ai: {
    /** Server-side proxy endpoint for Gemini requests. */
    geminiEndpoint: '/api/gemini',
    /** Server-side health check endpoint. */
    healthEndpoint: '/api/health',

    /** History cleanup / optimization batching parameters (`OptimizeHistoryModal`). */
    optimizeHistory: {
      batchSize: 45,
      thinkingLevel: 'LOW' as const,
      /** localStorage key: the jobs picked and the custom instruction, remembered on this device. */
      storageKey: 'bae_optimize_history_v1',
      /** Server route for the two-step plan-then-work run (streams results). */
      endpoint: '/api/optimize-history',
      /** Step 1 (plan) uses a fast, cheap model; step 2 uses the default Gemini model. */
      planModel: 'gemini-3.1-flash-lite',
      /** Rows per planning call (slim rows, short instruction, tiny answer). */
      planBatchSize: 200,
      /** Gemini calls running at the same time on the server. */
      concurrency: 3,
      /**
       * Stop starting new batches after this long and hand the rest back to the browser, which
       * calls again. Keeps each call well inside the route's 60 s limit (vercel.json).
       */
      timeBudgetMs: 40_000,
      /** Most follow-up calls the browser makes for rows left when a call hit its time limit. */
      maxRounds: 12,
    },

    /** Multi-file & photo recognition limits (`MassImportModal`). */
    massImport: {
      maxMultiFiles: 12,
      imageMimeTypes: ['image/png', 'image/jpeg', 'image/webp', 'image/gif'] as const,
      binaryMimeTypes: [
        'application/pdf',
        'image/png',
        'image/jpeg',
        'image/webp',
        'image/gif',
      ] as const,
    },

    /** Maximum recent rows serialized into Gemini chat context (`geminiContextBuilder`). */
    contextLimits: {
      maxGrowthRows: 40,
      maxClinicalMeasurements: 25,
      maxRoutineRows: 60,
      maxNotes: 10,
      maxSleepDays: 14,
      maxMealRows: 30,
      maxMedicineRows: 15,
      maxNursingRows: 30,
      maxMilestones: 40,
    },

    /** Most messages of a saved Ask Gemini conversation loaded back when the pop-up opens. */
    savedChatMaxMessages: 100 as number,
    /** Suggested quick-start questions shown in the Ask Gemini modal. */
    starterPrompts: {
      growth: [
        'Summarize recent weight & length trends and WHO percentiles.',
        'How is the daily weight gain rate (g/day) looking?',
        'Review recent temperature logs and any patterns to watch.',
        'Compare growth progress with recent feeding intake.',
      ],
      routine: [
        "Summarize today's milk intake vs recommended daily target.",
        'Review recent diaper output and stool color patterns.',
        'How do feeding volumes and durations trend over recent days?',
        'Is feeding intake aligning well with recent weight gain?',
      ],
      overview: [
        "Summarize today so far: feeds, diapers, sleep and anything unusual.",
        'What changed this week compared with last week?',
        'What should I keep an eye on over the next few days?',
        'What is coming up next: checkup, stage or reminders?',
      ],
      nursing: [
        'Summarize recent latch and pumping sessions.',
        'How does pumped volume compare with what the baby drinks?',
        'Is the milk stash keeping up with daily use?',
        'Are there patterns between left and right sides?',
      ],
      stages: [
        'What does the current stage mean for daily care?',
        'Which milestones are ticked, and what usually comes next?',
        'What should I prepare for the next checkup?',
        'Summarize the foods tried so far and any reactions.',
      ],
    },
  },

  // ==========================================================================
  // 10. LULLABY & SONG LIST PLAYER (`public.songs`)
  // ==========================================================================
  songs: {
    /** Maximum number of saved songs allowed in Lullabies. */
    maxSongs: 30,
    /** Maximum number of labels on one song. */
    maxLabelsPerSong: 5,
    /** Longest label, in characters. */
    maxLabelLength: 24,
    /** Labels offered in the song form before the family has made its own. */
    labelSuggestions: ['Bedtime', 'Nap', 'Calming', 'White noise', 'Playtime'] as const,
    /** Default caregiver / logger name when adding a song. */
    defaultLoggedBy: 'Mum' as string,
    /** One-tap playback speeds. */
    playbackRates: [0.5, 0.75, 1, 1.25, 1.5, 2] as const,
    /** Playback speed drag bar. */
    playbackRateRange: { min: 0.5, max: 2, step: 0.05 },
    /** Optional sleep timer presets in minutes (0 = Off). */
    sleepTimerPresetsMin: [0, 15, 30, 45, 60] as const,
    /** Loop mode choices. */
    loopModes: [
      { value: 'off' as SongLoopMode, label: 'Off' },
      { value: 'one' as SongLoopMode, label: 'One' },
      { value: 'all' as SongLoopMode, label: 'All' },
      { value: 'label' as SongLoopMode, label: 'Labels' },
    ] as const,
    /** How a label loop combines the picked labels. */
    labelMatchModes: [
      { value: 'all' as SongLabelMatch, label: 'Has all' },
      { value: 'any' as SongLabelMatch, label: 'Has any' },
    ] as const,
    /**
     * Loop One on YouTube: seconds before the end at which the song jumps back to the start, so it
     * never fully stops (phones refuse to restart a stopped song while the app is in the background).
     */
    loopRestartLeadSec: 1.2,
    /** A YouTube PAUSED report this close to the end (seconds) counts as the song finishing. */
    endOfTrackPauseSec: 2,
    /** Default playback settings (loaded from entries when the app opens; after play starts, only speed and mute stay synced). Loop One loops the selected song. */
    defaultPlayerSettings: {
      loopMode: 'one',
      playbackRate: 1,
      volume: 80,
      muted: false,
      shuffle: false,
      autoNext: true,
      sleepTimerMin: 0,
      selectedSongId: null,
      loopLabels: [],
      loopLabelMatch: 'all',
    } as SongPlayerSettings,
  },

  // ==========================================================================
  // 11. CARE ALARMS & REMINDERS (`public.alarms` & `public."appConfig"`)
  // ==========================================================================
  alarms: {
    /** localStorage key: name of the Apple Shortcut that sets an alarm (also saved as `setting:apple_shortcut`). */
    appleShortcutStorageKey: 'baelove_apple_shortcut_cfg_v1',
    /** Default caregiver name when creating an alarm. */
    defaultLoggedBy: 'Mum' as string,
    /** Default sound preset for newly created alarms. */
    defaultSound: 'nursery-chime' as AlarmSoundPreset,
    /** Default volume percentage (0–100) for newly created alarms (`public.alarms."alarmVolume"`). */
    defaultVolume: 80,
    /** Default status when creating an alarm. */
    defaultStatus: 'active' as AlarmStatus,
    /** Default repeat rule when creating an alarm. */
    defaultRepeatRule: 'once' as AlarmRepeatRule,
    /** Default category when creating an alarm. */
    defaultCategory: 'custom' as AlarmCategoryType,
    /** Default snooze duration (minutes). */
    defaultSnoozeMinutes: 5,
    /** Quick snooze options shown on ringing alarm popups and settings. */
    snoozePresetsMinutes: [5, 10, 15, 20, 30] as const,
    /** Default profile-level alarm preferences (synced to `appConfig` row `remark = 'alarm_settings'`). */
    defaultPreferences: {
      defaultSound: 'nursery-chime',
      defaultVolumePct: 80,
      defaultSnoozeMinutes: 5,
      quietHoursEnabled: false,
      quietHoursStart: '22:00',
      quietHoursEnd: '06:30',
      quietHoursMode: 'visual-only',
      autoCleanupEnabled: true,
      autoCleanupHours: 24,
    } as AlarmPreferences,
    /** Quick alarm label presets in Settings → Alarms (paired with default category & repeat). */
    labelPresets: [
      { label: 'Next Feed', category: 'feed' as AlarmCategoryType, repeatRule: 'once' as AlarmRepeatRule },
      { label: 'Next Expression', category: 'expression' as AlarmCategoryType, repeatRule: 'once' as AlarmRepeatRule },
      { label: 'Paediatric Checkup', category: 'checkup' as AlarmCategoryType, repeatRule: 'once' as AlarmRepeatRule },
      { label: 'Vaccination Visit', category: 'vaccination' as AlarmCategoryType, repeatRule: 'once' as AlarmRepeatRule },
      { label: 'Vitamin D Drops', category: 'supplement' as AlarmCategoryType, repeatRule: 'daily' as AlarmRepeatRule },
      { label: 'Tummy Time', category: 'routine' as AlarmCategoryType, repeatRule: 'daily' as AlarmRepeatRule },
      { label: 'Medication', category: 'medication' as AlarmCategoryType, repeatRule: 'once' as AlarmRepeatRule },
      { label: 'Bedtime Routine', category: 'routine' as AlarmCategoryType, repeatRule: 'daily' as AlarmRepeatRule },
    ] as const,
    /** Available synthesized Safari-compatible alarm sound presets. */
    soundOptions: [
      { value: 'nursery-chime' as AlarmSoundPreset, label: 'Nursery Chime' },
      { value: 'gentle-bell' as AlarmSoundPreset, label: 'Gentle Bell' },
      { value: 'lullaby-box' as AlarmSoundPreset, label: 'Lullaby Box' },
      { value: 'soft-pulse' as AlarmSoundPreset, label: 'Soft Pulse' },
      { value: 'silent' as AlarmSoundPreset, label: 'Silent (Visual Only)' },
    ] as const,
    /** Standardized alarm status values persisted in `public.alarms.status`. */
    statusOptions: [
      { value: 'active' as AlarmStatus, label: 'Active' },
      { value: 'paused' as AlarmStatus, label: 'Paused' },
      { value: 'snoozed' as AlarmStatus, label: 'Snoozed' },
      { value: 'triggered' as AlarmStatus, label: 'Triggered' },
      { value: 'dismissed' as AlarmStatus, label: 'Dismissed' },
    ] as const,
    /** Standardized repeat rule values persisted in `public.alarms.repeat_rule`. */
    repeatRuleOptions: [
      { value: 'once' as AlarmRepeatRule, label: 'Once' },
      { value: 'daily' as AlarmRepeatRule, label: 'Daily' },
      { value: 'every_2h' as AlarmRepeatRule, label: 'Every 2 hours' },
      { value: 'every_3h' as AlarmRepeatRule, label: 'Every 3 hours' },
      { value: 'every_4h' as AlarmRepeatRule, label: 'Every 4 hours' },
      { value: 'weekdays' as AlarmRepeatRule, label: 'Weekdays (Mon–Fri)' },
      { value: 'weekends' as AlarmRepeatRule, label: 'Weekends (Sat–Sun)' },
    ] as const,
    /** Standardized category values persisted in `public.alarms.category`. */
    categoryOptions: [
      { value: 'feed' as AlarmCategoryType, label: 'Feed' },
      { value: 'expression' as AlarmCategoryType, label: 'Expression' },
      { value: 'checkup' as AlarmCategoryType, label: 'Paediatric Checkup' },
      { value: 'vaccination' as AlarmCategoryType, label: 'Vaccination' },
      { value: 'medication' as AlarmCategoryType, label: 'Medication' },
      { value: 'supplement' as AlarmCategoryType, label: 'Supplement' },
      { value: 'routine' as AlarmCategoryType, label: 'Routine' },
      { value: 'custom' as AlarmCategoryType, label: 'Custom' },
    ] as const,
    /** Quiet hours behavior options. */
    quietHoursModeOptions: [
      {
        value: 'visual-only' as QuietHoursMode,
        label: 'Visual Only (Mute Sound)',
        description: 'Shows the ringing banner & notification silently during quiet hours.',
      },
      {
        value: 'gentle-low' as QuietHoursMode,
        label: 'Gentle Low Chime (25% vol)',
        description: 'Plays a soft low-volume chime during quiet hours.',
      },
    ] as const,
    /** Auto-cleanup age threshold options (hours). */
    autoCleanupHoursOptions: [
      { value: 6, label: 'After 6 hours' },
      { value: 12, label: 'After 12 hours' },
      { value: 24, label: 'After 24 hours' },
      { value: 48, label: 'After 2 days' },
      { value: 72, label: 'After 3 days' },
      { value: 168, label: 'After 7 days' },
    ] as const,
  },
} as const;
