import { Droplets, LayoutDashboard, LineChart, type LucideIcon } from 'lucide-react';

/** One sub tab. `id` is a tab name that App's navigateToTab understands. */
export interface SubTab {
  id: string;
  label: string;
}

/**
 * The tabs of the bottom bar and the top menu (owner, Jan 2027): Overview, Rhythms (Routine and
 * Nursing) and Growth (measures, health and everything that was the Stages tab). `id` is the first
 * screen of the tab; `screens` are the values of App's `activeTab` that belong to it.
 */
export const NAV_TABS: { id: string; label: string; icon: LucideIcon; screens: string[] }[] = [
  { id: 'dashboard', label: 'Overview', icon: LayoutDashboard, screens: ['dashboard'] },
  { id: 'routine', label: 'Rhythms', icon: Droplets, screens: ['routine', 'breastfeeding'] },
  { id: 'charts', label: 'Growth', icon: LineChart, screens: ['charts', 'growth-health', 'stages-milestones'] },
];

/** The bar tab a screen belongs to (none for Settings). */
export const navTabOf = (screen: string) => NAV_TABS.find((t) => t.screens.includes(screen));

export const RHYTHMS_SUB_TABS: SubTab[] = [
  { id: 'routine', label: 'Routine' },
  { id: 'breastfeeding', label: 'Nursing' },
];

/** Vaccines and questions for the doctor need a born child, and a pregnancy has its hub in place of milestones. */
export const growthSubTabs = (profileType: 'baby' | 'fetal' | undefined): SubTab[] => [
  { id: 'charts', label: profileType === 'fetal' ? 'Scans' : 'Measures' },
  ...(profileType === 'baby' ? [{ id: 'growth-health', label: 'Health' }] : []),
  { id: 'stages', label: 'This stage' },
  { id: 'milestones', label: profileType === 'fetal' ? 'Pregnancy Hub' : 'Milestones' },
  { id: 'journal', label: 'Journal' },
];
