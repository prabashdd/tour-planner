import type { InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from "react";

const CONTROL =
  "w-full rounded-md border bg-surface px-3.5 text-sm text-ink placeholder:text-placeholder focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/25 disabled:opacity-60";

function controlClass(error?: string, extra = "") {
  return `${CONTROL} ${error ? "border-brand" : "border-line-input"} ${extra}`.trim();
}

export function FieldShell({
  id,
  label,
  error,
  hint,
  children,
  required,
}: {
  id: string;
  label: string;
  error?: string;
  hint?: string;
  required?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-semibold text-ink-2">
        {label}
        {required ? <span className="text-brand-ink"> *</span> : null}
      </label>
      {children}
      {hint && !error ? (
        <p id={`${id}-hint`} className="text-xs text-muted">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={`${id}-error`} role="alert" className="text-xs font-semibold text-brand-ink">
          {error}
        </p>
      ) : null}
    </div>
  );
}

type Common = { label: string; error?: string; hint?: string };

export function TextField({
  label,
  error,
  hint,
  name,
  id = name,
  required,
  className,
  ...props
}: Common & InputHTMLAttributes<HTMLInputElement> & { name: string }) {
  return (
    <FieldShell id={id!} label={label} error={error} hint={hint} required={required}>
      <input
        id={id}
        name={name}
        required={required}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined}
        className={controlClass(error, `h-11 ${className ?? ""}`)}
        {...props}
      />
    </FieldShell>
  );
}

export function TextAreaField({
  label,
  error,
  hint,
  name,
  id = name,
  required,
  className,
  ...props
}: Common & TextareaHTMLAttributes<HTMLTextAreaElement> & { name: string }) {
  return (
    <FieldShell id={id!} label={label} error={error} hint={hint} required={required}>
      <textarea
        id={id}
        name={name}
        required={required}
        rows={3}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined}
        className={controlClass(error, `py-2.5 ${className ?? ""}`)}
        {...props}
      />
    </FieldShell>
  );
}

export function SelectField({
  label,
  error,
  hint,
  name,
  id = name,
  required,
  className,
  children,
  ...props
}: Common & SelectHTMLAttributes<HTMLSelectElement> & { name: string }) {
  return (
    <FieldShell id={id!} label={label} error={error} hint={hint} required={required}>
      <select
        id={id}
        name={name}
        required={required}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined}
        className={controlClass(error, `h-11 ${className ?? ""}`)}
        {...props}
      >
        {children}
      </select>
    </FieldShell>
  );
}

export function CheckboxField({
  label,
  error,
  name,
  id = name,
  hint,
  ...props
}: Common & InputHTMLAttributes<HTMLInputElement> & { name: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="flex min-h-11 cursor-pointer items-start gap-3 text-sm text-ink-2">
        <input
          id={id}
          name={name}
          type="checkbox"
          aria-invalid={error ? true : undefined}
          className="mt-0.5 h-5 w-5 shrink-0 rounded border-line-input accent-brand"
          {...props}
        />
        <span>
          <span className="font-semibold">{label}</span>
          {hint ? <span className="mt-0.5 block text-xs text-muted">{hint}</span> : null}
        </span>
      </label>
      {error ? (
        <p role="alert" className="text-xs font-semibold text-brand-ink">
          {error}
        </p>
      ) : null}
    </div>
  );
}
