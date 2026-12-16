import { APP_CONFIG } from '../appConfig';

/** Slider range for a dose in this unit; a typed ("Others") unit gets the general range. */
export function doseSliderFor(unit: string) {
  return APP_CONFIG.medicine.doseSlider[unit] ?? APP_CONFIG.medicine.doseSliderOther;
}

/** Unit text after a dose: "1 drop", "1 tablet", "2 tablets", "5 mL". Unknown units stay as saved. */
export function formatDoseUnit(dose: number, unit: string | null | undefined): string {
  const u = unit ?? '';
  if (dose === 1 && APP_CONFIG.medicine.singularUnits[u]) return APP_CONFIG.medicine.singularUnits[u];
  return u;
}

/** True when the unit is one of the built-in chips (otherwise it shows under "Others"). */
export const isPresetUnit = (unit: string) => APP_CONFIG.medicine.doseUnits.includes(unit);
