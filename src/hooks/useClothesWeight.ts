import { useState } from 'react';

export type ClothesUnit = 'g' | 'kg';

/**
 * Clothes weight entry: typed in grams by default, the parent can switch to kg (owner asked
 * Dec 2026). `kgText` is always kg, which is what the database stores (growth.clothes_weight).
 */
export function useClothesWeight() {
  const [input, setInput] = useState('');
  const [unit, setUnit] = useState<ClothesUnit>('g');

  const parsed = parseFloat(input);
  const kgText =
    input.trim() === '' || !Number.isFinite(parsed)
      ? input.trim() === '' ? '' : input
      : unit === 'g' ? String(Number((parsed / 1000).toFixed(4))) : input;

  const fromKg = (kg: number | null, to: ClothesUnit) =>
    kg === null ? '' : to === 'g' ? String(Number((kg * 1000).toFixed(1))) : String(kg);

  return {
    input,
    setInput,
    unit,
    kgText,
    /** Switches g ⇄ kg and converts what is typed. */
    toggleUnit: () => {
      const next: ClothesUnit = unit === 'g' ? 'kg' : 'g';
      const kg = kgText.trim() !== '' && Number.isFinite(parseFloat(kgText)) ? parseFloat(kgText) : null;
      setUnit(next);
      setInput(fromKg(kg, next));
    },
    /** Fills from a saved kg value (or clears with null), in grams. */
    setFromKg: (kg: number | null) => {
      setUnit('g');
      setInput(fromKg(kg, 'g'));
    },
    /** A kg value (for example the last clothes weight) in the current unit. */
    toUnit: (kg: number | null) => (kg === null ? null : unit === 'g' ? Number((kg * 1000).toFixed(1)) : kg),
    /** −/+ step in the current unit: 10 g or 0.01 kg. */
    step: unit === 'g' ? 10 : 0.01,
  };
}
