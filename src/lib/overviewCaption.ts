import { APP_CONFIG } from '../appConfig';

const cfg = APP_CONFIG.ui.overviewCaption;

/** The caption template in use: the child's own words, or the default when unset or blank. */
export function overviewCaptionTemplate(saved: string | null | undefined): string {
  const trimmed = (saved ?? '').trim();
  return trimmed ? trimmed : cfg.defaultTemplate;
}

/** Caption text shown under the Day number: the template with `{age}` replaced by the age in words. */
export function formatOverviewCaption(saved: string | null | undefined, ageLabel: string): string {
  return overviewCaptionTemplate(saved).split(cfg.ageToken).join(ageLabel).replace(/\s+/g, ' ').trim();
}

/** What to save for an edited caption: undefined (use the default) when blank or the same as the default. */
export function normaliseOverviewCaption(input: string): string | undefined {
  const trimmed = input.replace(/\s+/g, ' ').trim().slice(0, cfg.maxLength);
  if (!trimmed || trimmed === cfg.defaultTemplate) return undefined;
  return trimmed;
}
