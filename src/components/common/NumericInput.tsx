import {
  useState,
  type FocusEvent,
  type InputHTMLAttributes,
  type KeyboardEvent,
} from 'react';

export interface NumericInputProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'> {
  value: number;
  onValueChange: (val: number) => void;
  fallback?: number;
  min?: number;
  max?: number;
  integer?: boolean;
  allowNegative?: boolean;
  formatDecimals?: number;
}

function formatDisplayValue(val: number, formatDecimals?: number): string {
  if (!Number.isFinite(val)) return '';
  if (formatDecimals !== undefined) {
    return String(Number(val.toFixed(formatDecimals)));
  }
  return String(val);
}

export function NumericInput({
  value,
  onValueChange,
  fallback,
  min,
  max,
  integer = false,
  allowNegative = false,
  formatDecimals,
  onFocus,
  onBlur,
  onKeyDown,
  ...rest
}: NumericInputProps) {
  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState('');

  const displayStr = focused ? draft : formatDisplayValue(value, formatDecimals);

  const handleFocus = (e: FocusEvent<HTMLInputElement>) => {
    setDraft(formatDisplayValue(value, formatDecimals));
    setFocused(true);
    onFocus?.(e);
  };

  const handleChange = (raw: string) => {
    const pattern = integer
      ? allowNegative
        ? /^-?\d*$/
        : /^\d*$/
      : allowNegative
        ? /^-?\d*\.?\d*$/
        : /^\d*\.?\d*$/;

    if (!pattern.test(raw)) return;
    setDraft(raw);

    if (raw === '' || raw === '-' || raw === '.' || raw === '-.') return;
    const parsed = integer ? parseInt(raw, 10) : parseFloat(raw);
    if (!Number.isFinite(parsed)) return;

    const candidate = integer ? Math.trunc(parsed) : parsed;
    if (!allowNegative && candidate < 0) return;
    if (min !== undefined && candidate < min) return;
    if (max !== undefined && candidate > max) return;

    onValueChange(candidate);
  };

  const handleBlur = (e: FocusEvent<HTMLInputElement>) => {
    const trimmed = draft.trim();
    let nextVal: number;
    if (trimmed === '' || trimmed === '-' || trimmed === '.' || trimmed === '-.') {
      nextVal = fallback ?? value;
    } else {
      const parsed = integer ? parseInt(trimmed, 10) : parseFloat(trimmed);
      nextVal = Number.isFinite(parsed) ? (integer ? Math.round(parsed) : parsed) : (fallback ?? value);
    }
    if (!allowNegative && nextVal < 0) nextVal = 0;
    if (min !== undefined && nextVal < min) nextVal = min;
    if (max !== undefined && nextVal > max) nextVal = max;

    setFocused(false);
    setDraft(formatDisplayValue(nextVal, formatDecimals));
    if (nextVal !== value) {
      onValueChange(nextVal);
    }
    onBlur?.(e);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.currentTarget.blur();
    }
    onKeyDown?.(e);
  };

  return (
    <input
      {...rest}
      type="text"
      inputMode={integer ? (allowNegative ? 'text' : 'numeric') : 'decimal'}
      value={displayStr}
      onFocus={handleFocus}
      onChange={(e) => handleChange(e.target.value)}
      onBlur={handleBlur}
      onKeyDown={handleKeyDown}
    />
  );
}
