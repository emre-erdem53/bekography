"use client";

import {
  formatPhoneInput,
  isValidPhone,
  sanitizePhoneInput,
} from "@/lib/phone-utils";

type PhoneInputProps = {
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  className?: string;
  id?: string;
  showHint?: boolean;
};

export function PhoneInput({
  value,
  onChange,
  required,
  className,
  id,
  showHint = true,
}: PhoneInputProps) {
  const isInvalid = value.length > 0 && !isValidPhone(value);

  return (
    <div>
      <input
        id={id}
        type="tel"
        // "tel" klavyesinde + tuşu bulunur ("numeric" klavyede yok).
        inputMode="tel"
        autoComplete="tel"
        value={formatPhoneInput(value)}
        onChange={(event) => onChange(sanitizePhoneInput(event.target.value))}
        required={required}
        placeholder="5XX XXX XX XX"
        aria-invalid={isInvalid}
        className={className}
      />
      {showHint && isInvalid ? (
        <p className="mt-1 text-xs text-amber-400">
          {value.startsWith("5")
            ? "Cep telefonu 10 haneli olmalı"
            : "Yurt dışı numarayı + ve ülke koduyla yazın (örn. +49 151 234 567 89)"}
        </p>
      ) : null}
    </div>
  );
}
