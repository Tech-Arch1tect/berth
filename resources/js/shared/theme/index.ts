export const theme = {
  layout: {
    appShell:
      'min-h-screen bg-zinc-50 text-zinc-900 antialiased dark:bg-zinc-950 dark:text-zinc-200',
    authShell: 'min-h-screen bg-zinc-50 dark:bg-zinc-950',
  },
  surface: {
    sidebar: 'bg-white border border-zinc-200 dark:bg-zinc-900 dark:border-zinc-800',
    panel: 'bg-white border border-zinc-200 shadow-sm dark:bg-zinc-900 dark:border-zinc-800',
    muted: 'bg-zinc-50 dark:bg-zinc-800',
    subtle: 'bg-zinc-50 dark:bg-zinc-800/50',
    code: 'bg-zinc-100 dark:bg-zinc-800',
  },
  text: {
    subtle: 'text-zinc-500 dark:text-zinc-400',
    muted: 'text-zinc-600 dark:text-zinc-400',
    standard: 'text-zinc-700 dark:text-zinc-300',
    strong: 'text-zinc-900 dark:text-white',
    success: 'text-emerald-600 dark:text-emerald-400',
    danger: 'text-rose-600 dark:text-rose-400',
    info: 'text-teal-600 dark:text-teal-400',
    warning: 'text-amber-600 dark:text-amber-400',
  },
  brand: {
    // Solid brand colors
    accent: 'bg-teal-600 text-white',
    titleColor: 'text-zinc-900 dark:text-white',
    serverOffline: 'bg-zinc-400 text-white',
    stack: 'bg-teal-600 text-white',
  },
  navigation: {
    itemBase:
      'group flex items-center rounded-lg px-3 py-2.5 text-sm font-medium transition-colors',
    itemActive: 'bg-teal-50 text-teal-700 dark:bg-teal-900/20 dark:text-teal-300',
    itemInactive:
      'text-zinc-700 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-white',
    iconBase: 'mr-3 h-5 w-5 transition-colors',
    iconActive: 'text-teal-600 dark:text-teal-400',
    iconInactive:
      'text-zinc-500 group-hover:text-zinc-700 dark:text-zinc-400 dark:group-hover:text-zinc-200',
    indicator: 'ml-auto h-2 w-2 rounded-full bg-teal-600 dark:bg-teal-400',
  },
  tabs: {
    container: 'flex items-center gap-1 border-b border-zinc-200 dark:border-zinc-700',
    trigger:
      'relative rounded-t-lg px-4 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500',
    active: 'border-b-2 border-teal-500 text-teal-600 dark:text-teal-400',
    inactive:
      'border-b-2 border-transparent text-zinc-500 hover:text-zinc-700 dark:text-zinc-400 dark:hover:text-zinc-200',
  },
  buttons: {
    ghost: 'rounded-lg p-2 transition-colors hover:bg-zinc-100 dark:hover:bg-zinc-800',
    info: 'inline-flex items-center justify-center gap-2 rounded-lg bg-teal-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-all hover:bg-teal-700 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-teal-600 dark:hover:bg-teal-700 dark:shadow-teal-500/20',
    primary:
      'inline-flex items-center justify-center gap-2 rounded-lg bg-teal-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-all hover:bg-teal-700 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-teal-600 dark:hover:bg-teal-700 dark:shadow-teal-500/20',
    secondary:
      'inline-flex items-center justify-center gap-2 rounded-lg border-2 border-zinc-200 bg-white px-4 py-2.5 text-sm font-semibold text-zinc-700 transition-all hover:border-zinc-300 hover:bg-zinc-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:border-zinc-600 dark:hover:bg-zinc-750',
    danger:
      'inline-flex items-center justify-center gap-2 rounded-lg bg-rose-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-all hover:bg-rose-700 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-rose-600 dark:hover:bg-rose-700 dark:shadow-rose-500/20',
    warning:
      'inline-flex items-center justify-center gap-2 rounded-lg bg-amber-500 px-4 py-2.5 text-sm font-semibold text-zinc-900 shadow-sm transition-all hover:bg-amber-600 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-amber-500 dark:hover:bg-amber-600 dark:text-zinc-900 dark:shadow-amber-500/20',
    icon: 'inline-flex items-center justify-center rounded-lg p-2 text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-200',
  },
  badges: {
    userInitials:
      'flex h-9 w-9 items-center justify-center rounded-lg bg-teal-600 text-sm font-bold text-white shadow-sm',
    tag: {
      base: 'inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold shadow-sm',
      neutral: 'bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300',
      info: 'bg-teal-100 text-teal-700 dark:bg-teal-900/40 dark:text-teal-300',
      success: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300',
      danger: 'bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300',
      warning: 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300',
    },
    dot: {
      base: 'h-2 w-2 rounded-full',
      success: 'bg-emerald-500',
      warning: 'bg-yellow-400',
      danger: 'bg-rose-500',
      info: 'bg-teal-500',
    },
  },
  cards: {
    auth: 'rounded-2xl border border-zinc-200 bg-white p-8 shadow-xl dark:border-zinc-800 dark:bg-zinc-900 dark:shadow-2xl dark:shadow-black/20 sm:px-8',
    translucent:
      'bg-white border-zinc-200 shadow-sm dark:bg-zinc-900 dark:border-zinc-800 dark:shadow-black/10',
    sectionDivider: 'border-t border-zinc-200 dark:border-zinc-800',
    stack: {
      compact: {
        base: 'group relative block rounded-xl border-2 transition-all duration-200 overflow-hidden bg-white dark:bg-zinc-900',
        success:
          'border-emerald-200 hover:border-emerald-400 dark:border-emerald-900/50 dark:hover:border-emerald-700',
        warning:
          'border-amber-200 hover:border-amber-400 dark:border-amber-900/50 dark:hover:border-amber-700',
        danger:
          'border-rose-200 hover:border-rose-400 dark:border-rose-900/50 dark:hover:border-rose-700',
        lift: 'hover:shadow-xl hover:-translate-y-0.5',
      },
      normal: {
        base: 'group relative block rounded-xl border transition-all duration-200 overflow-hidden bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 shadow-sm',
        hover:
          'hover:border-teal-300 hover:shadow-xl hover:-translate-y-1 dark:hover:border-teal-700',
      },
    },
  },
  toast: {
    container: 'backdrop-blur-sm',
  },
  containers: {
    panel:
      'rounded-2xl border border-zinc-200 bg-white p-6 shadow-lg dark:border-zinc-800 dark:bg-zinc-900 dark:shadow-black/10',
    inset:
      'rounded-xl border border-zinc-200 bg-zinc-50 p-4 dark:border-zinc-800 dark:bg-zinc-800/50',
    cardSoft:
      'rounded-xl border border-zinc-200 bg-white shadow-sm dark:border-zinc-800 dark:bg-zinc-900 dark:shadow-black/5',
    sectionHeader:
      'flex items-center justify-between border-b border-zinc-200 pb-4 mb-4 dark:border-zinc-800',
  },
  intent: {
    neutral: {
      surface: 'bg-zinc-50 dark:bg-zinc-700/50',
      surfaceSoft: 'bg-zinc-100/70 dark:bg-zinc-800/40',
      textStrong: 'text-zinc-900 dark:text-white',
      textMuted: 'text-zinc-600 dark:text-zinc-400',
      border: 'border-zinc-200 dark:border-zinc-700',
      icon: 'bg-zinc-500 text-white',
    },
    success: {
      surface: 'bg-emerald-50 dark:bg-emerald-900/20',
      surfaceSoft: 'bg-emerald-100/70 dark:bg-emerald-900/30',
      textStrong: 'text-emerald-700 dark:text-emerald-300',
      textMuted: 'text-emerald-600 dark:text-emerald-400',
      border: 'border-emerald-200 dark:border-emerald-800',
      icon: 'bg-emerald-500 text-white',
    },
    info: {
      surface: 'bg-teal-50 dark:bg-teal-900/20',
      textStrong: 'text-teal-700 dark:text-teal-300',
      textMuted: 'text-teal-600 dark:text-teal-400',
      border: 'border-teal-200 dark:border-teal-800',
      icon: 'bg-teal-500 text-white',
    },
    warning: {
      surface: 'bg-amber-50 dark:bg-amber-900/20',
      textStrong: 'text-amber-700 dark:text-amber-300',
      textMuted: 'text-amber-600 dark:text-amber-400',
      border: 'border-amber-200 dark:border-amber-800',
      icon: 'bg-amber-500 text-zinc-900',
    },
    danger: {
      surface: 'bg-rose-50 dark:bg-rose-900/20',
      textStrong: 'text-rose-700 dark:text-rose-300',
      textMuted: 'text-rose-600 dark:text-rose-400',
      border: 'border-rose-200 dark:border-rose-800',
      icon: 'bg-rose-500 text-white',
    },
  },
  progress: {
    warning: 'h-full bg-amber-500 rounded-full',
    healthyGradient:
      'h-full bg-gradient-to-r from-emerald-500 to-emerald-400 rounded-full transition-all',
    unhealthyGradient:
      'h-full bg-gradient-to-r from-rose-500 to-rose-400 rounded-full transition-all',
  },
  forms: {
    input:
      'w-full rounded-lg border-2 border-zinc-200 bg-white px-4 py-2.5 text-zinc-900 placeholder:text-zinc-400 shadow-sm transition-all focus:border-teal-500 focus:ring-4 focus:ring-teal-500/10 dark:border-zinc-700 dark:bg-zinc-800 dark:text-white dark:placeholder:text-zinc-500 dark:focus:border-teal-500',
    textarea:
      'w-full rounded-lg border-2 border-zinc-200 bg-white px-4 py-3 text-sm text-zinc-900 placeholder:text-zinc-400 shadow-sm transition-all focus:border-teal-500 focus:ring-4 focus:ring-teal-500/10 dark:border-zinc-700 dark:bg-zinc-800 dark:text-white dark:placeholder:text-zinc-500 dark:focus:border-teal-500',
    label: 'block text-sm font-semibold text-zinc-700 mb-2 dark:text-zinc-300',
    select:
      'w-full rounded-lg border-2 border-zinc-200 bg-white px-3 py-2.5 text-sm text-zinc-900 shadow-sm transition-all focus:border-teal-500 focus:ring-4 focus:ring-teal-500/10 dark:border-zinc-700 dark:bg-zinc-800 dark:text-white dark:focus:border-teal-500',
    checkbox:
      'h-4 w-4 rounded border-2 border-zinc-300 text-teal-600 transition-colors focus:ring-2 focus:ring-teal-500 focus:ring-offset-2 dark:border-zinc-700 dark:bg-zinc-800',
    compact: {
      heading: 'text-sm font-medium text-zinc-600 dark:text-zinc-400',
      label: 'mb-1 block text-xs text-zinc-500 dark:text-zinc-400',
      clearButton:
        'px-2 py-1 text-xs font-medium rounded text-zinc-500 hover:text-zinc-700 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:text-zinc-200 dark:hover:bg-zinc-800 disabled:opacity-50 disabled:cursor-not-allowed',
      iconButton:
        'inline-flex shrink-0 items-center justify-center rounded p-1.5 min-h-[44px] min-w-[44px] lg:min-h-0 lg:min-w-0 text-zinc-400 hover:text-zinc-600 hover:bg-zinc-100 dark:hover:text-zinc-300 dark:hover:bg-zinc-800 disabled:opacity-30 disabled:cursor-not-allowed',
      removeButton:
        'inline-flex shrink-0 items-center justify-center rounded p-1.5 min-h-[44px] min-w-[44px] lg:min-h-0 lg:min-w-0 text-zinc-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-900/20 disabled:opacity-50 disabled:cursor-not-allowed',
      input:
        'px-2 py-1.5 text-sm rounded border bg-white text-zinc-900 placeholder:text-zinc-400 dark:bg-zinc-900 dark:text-white dark:placeholder:text-zinc-500 border-zinc-200 dark:border-zinc-700 focus:border-teal-500 focus:ring-1 focus:ring-teal-500 disabled:opacity-50 disabled:cursor-not-allowed',
      select:
        'w-full px-2 py-1.5 text-sm rounded border bg-white text-zinc-900 dark:bg-zinc-900 dark:text-white border-zinc-200 dark:border-zinc-700 focus:border-teal-500 focus:ring-1 focus:ring-teal-500 disabled:opacity-50 disabled:cursor-not-allowed',
      selectSmall:
        'px-2 py-1 text-xs rounded border bg-white text-zinc-900 dark:bg-zinc-900 dark:text-white border-zinc-200 dark:border-zinc-700 focus:border-teal-500 focus:ring-1 focus:ring-teal-500 disabled:opacity-50 disabled:cursor-not-allowed',
      addButton:
        'inline-flex items-center gap-1 px-2 py-1 text-xs font-medium rounded bg-teal-100 text-teal-700 hover:bg-teal-200 dark:bg-teal-900/30 dark:text-teal-400 dark:hover:bg-teal-900/50 disabled:opacity-50 disabled:cursor-not-allowed',
    },
  },
  table: {
    panel:
      'overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-lg dark:border-zinc-800 dark:bg-zinc-900 dark:shadow-black/10',
    head: 'bg-zinc-50 dark:bg-zinc-800/50',
    headCell:
      'px-4 py-4 text-left text-xs font-bold uppercase tracking-wider text-zinc-700 dark:text-zinc-300',
    body: 'bg-white divide-y divide-zinc-100 dark:bg-zinc-900 dark:divide-zinc-800',
    cell: 'whitespace-nowrap px-4 py-4 text-sm text-zinc-600 dark:text-zinc-300',
  },
  modal: {
    overlay: 'fixed inset-0 z-50 flex items-center justify-center bg-zinc-900/80 p-4',
    header:
      'flex items-center justify-between border-b border-zinc-200 px-6 py-5 dark:border-zinc-800',
    title: 'text-xl font-bold text-zinc-900 dark:text-white',
    subtitle: 'text-sm text-zinc-500 dark:text-zinc-400',
    footer:
      'flex items-center justify-end gap-3 border-t border-zinc-200 bg-zinc-50 px-6 py-4 dark:border-zinc-800 dark:bg-zinc-800/50',
  },
  effects: {
    emptyAura: 'bg-zinc-50 dark:bg-zinc-800/30',
    spinner:
      'h-4 w-4 animate-spin rounded-full border-2 border-teal-600 border-t-transparent dark:border-teal-400',
    spinnerSm: 'h-3 w-3 animate-spin rounded-full border-2 border-current border-t-transparent',
  },
  selectable: {
    tileBase: 'rounded-lg border px-3 py-2 text-left text-sm transition-all duration-200',
    tileActive:
      'border-teal-500 bg-teal-50 text-teal-800 shadow-sm dark:border-teal-400 dark:bg-teal-900/30 dark:text-teal-200',
    tileInactive:
      'border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700',
    tileDisabled: 'cursor-not-allowed opacity-50',
  },
  logs: {
    level: {
      error: 'text-rose-400',
      success: 'text-emerald-400',
    },
  },
  selection: {
    tile: {
      selected: 'border-teal-500 bg-teal-50 dark:bg-teal-900/20',
      unselected:
        'border-zinc-200 dark:border-zinc-700 hover:border-zinc-300 dark:hover:border-zinc-600',
    },
  },
  link: {
    primary: 'text-teal-600 hover:text-teal-700 dark:text-teal-400 dark:hover:text-teal-300',
    subtle: 'text-zinc-600 hover:text-teal-600 dark:text-zinc-400 dark:hover:text-teal-400',
    underlined:
      'text-teal-600 hover:text-teal-700 dark:text-teal-400 dark:hover:text-teal-300 underline',
  },
  icon: {
    squareMd: 'flex h-10 w-10 items-center justify-center rounded-xl text-white',
    emptyState:
      'mx-auto mb-6 flex h-16 w-16 items-center justify-center rounded-2xl border border-zinc-200/50 bg-gradient-to-br from-zinc-100 to-zinc-200 text-zinc-400 dark:border-zinc-700/50 dark:from-zinc-800 dark:to-zinc-700 dark:text-zinc-500',
  },
  alerts: {
    variants: {
      error:
        'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-800 dark:bg-rose-900/40 dark:text-rose-300',
    },
  },
};

export type Theme = typeof theme;
