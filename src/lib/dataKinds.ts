/**
 * One name, colour and icon per kind of logged data, shared by log forms, charts, record rows
 * and Overview cards so a kind looks the same everywhere (data organisation plan, Dec 2026).
 * Class names are written out in full so Tailwind keeps them.
 */
import type { LucideIcon } from 'lucide-react';
import { Bath, Baby, Blocks, Droplets, Frown, HeartPulse, Milk, Moon, NotebookPen, Pill, Refrigerator, Ruler, Stethoscope, Syringe, Utensils } from 'lucide-react';

export type DataKind =
  | 'feed'
  | 'milk'
  | 'meal'
  | 'diaper'
  | 'sleep'
  | 'bath'
  | 'activity'
  | 'fussy'
  | 'latch'
  | 'pump'
  | 'stash'
  | 'growth'
  | 'medicine'
  | 'immunisation'
  | 'visit'
  | 'note';

export interface DataKindStyle {
  label: string;
  icon: LucideIcon;
  /** Selected chip or solid button. */
  solid: string;
  /** Icon or small text on a plain card. */
  text: string;
  /** Soft tile behind an icon. */
  soft: string;
  /** Chart colour (hex), readable on light and dark cards. */
  chart: string;
}

export const DATA_KINDS: Record<DataKind, DataKindStyle> = {
  /** Milk and meals together (button, log form, Records, Rhythms); its parts keep their own colours. */
  feed: {
    label: 'Feed',
    icon: Milk,
    solid: 'bg-emerald-700 border-emerald-700 text-white',
    text: 'text-emerald-700 dark:text-emerald-300',
    soft: 'bg-emerald-50 dark:bg-emerald-950/40',
    chart: '#059669',
  },
  milk: {
    label: 'Milk',
    icon: Milk,
    solid: 'bg-emerald-700 border-emerald-700 text-white',
    text: 'text-emerald-700 dark:text-emerald-300',
    soft: 'bg-emerald-50 dark:bg-emerald-950/40',
    chart: '#059669',
  },
  meal: {
    label: 'Meal',
    icon: Utensils,
    solid: 'bg-orange-700 border-orange-700 text-white',
    text: 'text-orange-700 dark:text-orange-300',
    soft: 'bg-orange-50 dark:bg-orange-950/40',
    chart: '#ea580c',
  },
  diaper: {
    label: 'Diaper',
    icon: Droplets,
    solid: 'bg-sky-700 border-sky-700 text-white',
    text: 'text-sky-700 dark:text-sky-300',
    soft: 'bg-sky-50 dark:bg-sky-950/40',
    chart: '#0284c7',
  },
  sleep: {
    label: 'Sleep',
    icon: Moon,
    solid: 'bg-indigo-700 border-indigo-700 text-white',
    text: 'text-indigo-700 dark:text-indigo-300',
    soft: 'bg-indigo-50 dark:bg-indigo-950/40',
    chart: '#4f46e5',
  },
  bath: {
    label: 'Bath',
    icon: Bath,
    solid: 'bg-cyan-700 border-cyan-700 text-white',
    text: 'text-cyan-800 dark:text-cyan-300',
    soft: 'bg-cyan-50 dark:bg-cyan-950/40',
    chart: '#22a3b8',
  },
  /** Tummy time, play, reading and so on (Routine Activity card). */
  activity: {
    label: 'Activity',
    icon: Blocks,
    solid: 'bg-yellow-800 border-yellow-800 text-white',
    text: 'text-yellow-800 dark:text-yellow-300',
    soft: 'bg-yellow-50 dark:bg-yellow-950/40',
    chart: '#66580c',
  },
  /** Fussy or crying spells (Routine Activity card). */
  fussy: {
    label: 'Fussy',
    icon: Frown,
    solid: 'bg-fuchsia-600 border-fuchsia-600 text-white',
    text: 'text-fuchsia-700 dark:text-fuchsia-300',
    soft: 'bg-fuchsia-50 dark:bg-fuchsia-950/40',
    chart: '#ee6cfb',
  },
  latch: {
    label: 'Latch',
    icon: Baby,
    solid: 'bg-violet-700 border-violet-700 text-white',
    text: 'text-violet-700 dark:text-violet-300',
    soft: 'bg-violet-50 dark:bg-violet-950/40',
    chart: '#7c3aed',
  },
  pump: {
    label: 'Pump',
    icon: HeartPulse,
    solid: 'bg-emerald-700 border-emerald-700 text-white',
    text: 'text-emerald-700 dark:text-emerald-300',
    soft: 'bg-emerald-50 dark:bg-emerald-950/40',
    chart: '#059669',
  },
  stash: {
    label: 'Stash',
    icon: Refrigerator,
    solid: 'bg-blue-700 border-blue-700 text-white',
    text: 'text-blue-700 dark:text-blue-300',
    soft: 'bg-blue-50 dark:bg-blue-950/40',
    chart: '#2563eb',
  },
  growth: {
    label: 'Measure',
    icon: Ruler,
    solid: 'bg-teal-700 border-teal-700 text-white',
    text: 'text-teal-700 dark:text-teal-300',
    soft: 'bg-teal-50 dark:bg-teal-950/40',
    chart: '#0f766e',
  },
  medicine: {
    label: 'Medicine',
    icon: Pill,
    solid: 'bg-pink-800 border-pink-800 text-white',
    text: 'text-pink-800 dark:text-pink-300',
    soft: 'bg-pink-50 dark:bg-pink-950/40',
    chart: '#a81f7a',
  },
  immunisation: {
    label: 'Vaccine',
    icon: Syringe,
    solid: 'bg-cyan-700 border-cyan-700 text-white',
    text: 'text-cyan-700 dark:text-cyan-300',
    soft: 'bg-cyan-50 dark:bg-cyan-950/40',
    chart: '#0e7490',
  },
  visit: {
    label: 'Visit',
    icon: Stethoscope,
    solid: 'bg-stone-600 border-stone-600 text-white dark:bg-stone-600 dark:border-stone-600 dark:text-white',
    text: 'text-stone-800 dark:text-stone-100',
    soft: 'bg-stone-100 dark:bg-stone-800',
    chart: '#44403c',
  },
  note: {
    label: 'Note',
    icon: NotebookPen,
    solid: 'bg-stone-700 border-stone-700 text-white',
    text: 'text-stone-600 dark:text-stone-300',
    soft: 'bg-stone-100 dark:bg-stone-800',
    chart: '#78716c',
  },
};
