import React from 'react';

interface ToggleSwitchProps {
  id?: string;
  name?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  ariaLabel?: string;
}

/**
 * Accessible native checkbox rendered as a tactile cockpit switch.
 * Preserves keyboard Space toggle, screen reader switch role, and focus ring.
 */
export const ToggleSwitch: React.FC<ToggleSwitchProps> = ({
  id,
  name,
  checked,
  onChange,
  ariaLabel,
}) => (
  <span className="relative inline-flex items-center shrink-0">
    <input
      id={id}
      name={name}
      type="checkbox"
      role="switch"
      aria-label={ariaLabel}
      checked={checked}
      onChange={(e) => onChange(e.target.checked)}
      className="peer visually-hidden"
    />
    <span
      aria-hidden="true"
      className={`w-10 h-6 rounded-full transition-colors duration-150 flex items-center px-0.5 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[var(--accent-primary)] ${
        checked ? 'bg-[var(--accent-primary)]' : 'bg-[var(--bg-subtle)] border border-[var(--border-strong)]'
      }`}
    >
      <span
        className={`w-[18px] h-[18px] rounded-full bg-white shadow-sm transition-transform duration-150 ${
          checked ? 'translate-x-4' : 'translate-x-0.5'
        }`}
      />
    </span>
  </span>
);
