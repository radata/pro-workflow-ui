import { X } from "lucide-react";
import {
  useEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from "react";
import { createPortal } from "react-dom";

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "default" | "primary" | "ghost" | "danger" | "soft";
  size?: "sm" | "md" | "icon";
};
export function Button({ variant = "default", size = "md", className, ...p }: BtnProps) {
  return (
    <button
      type="button"
      {...p}
      className={cx(
        "inline-flex select-none items-center justify-center gap-1.5 whitespace-nowrap rounded-md font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50",
        size === "sm" && "h-7 px-2.5 text-xs",
        size === "md" && "h-8 px-3 text-[13px]",
        size === "icon" && "size-7 shrink-0",
        variant === "default" && "border border-line bg-panel text-fg hover:border-accent",
        variant === "primary" && "border border-accent bg-accent text-panel hover:brightness-110",
        variant === "ghost" && "text-muted hover:bg-sunk hover:text-fg",
        variant === "soft" && "bg-accent-soft text-accent hover:brightness-95",
        variant === "danger" && "border border-line bg-panel text-bad hover:border-bad",
        className,
      )}
    />
  );
}

export function Pill({
  tone,
  className,
  children,
  ...p
}: {
  tone?: "acc" | "och" | "good" | "bad";
  className?: string;
  children: ReactNode;
  title?: string;
}) {
  return (
    <span
      {...p}
      className={cx(
        "inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-px text-[11px] font-medium",
        !tone && "bg-sunk text-muted",
        tone === "acc" && "bg-accent-soft text-accent",
        tone === "och" && "bg-ochre-soft text-ochre",
        tone === "good" && "bg-sunk text-good",
        tone === "bad" && "bg-sunk text-bad",
        className,
      )}
    >
      {children}
    </span>
  );
}

export const Panel = ({ className, children }: { className?: string; children: ReactNode }) => (
  <section className={cx("min-w-0 rounded-lg border border-line bg-panel p-4", className)}>
    {children}
  </section>
);
export const Eyebrow = ({ children, className }: { children: ReactNode; className?: string }) => (
  <h3 className={cx("text-[11px] font-semibold uppercase tracking-[0.07em] text-muted", className)}>
    {children}
  </h3>
);
export const Empty = ({ children, className }: { children: ReactNode; className?: string }) => (
  <div
    className={cx(
      "rounded-lg border border-dashed border-line p-6 text-center text-[13px] text-muted",
      className,
    )}
  >
    {children}
  </div>
);
export const Code = ({ children }: { children: ReactNode }) => (
  <code className="rounded bg-sunk px-1 py-px font-mono text-[12px] text-fg">{children}</code>
);
export const Kbd = ({ children }: { children: ReactNode }) => (
  <kbd className="rounded border border-line bg-sunk px-1.5 font-mono text-[10px] text-muted">
    {children}
  </kbd>
);

const field =
  "rounded-md border border-line bg-panel px-2.5 text-[13px] text-fg placeholder:text-muted/70 focus:border-accent focus:outline-none";
/** Full width unless the caller sets its own width. */
const width = (c?: string) => (/(^|\s)(w-|min-w-|max-w-|flex-1)/.test(c ?? "") ? "" : "w-full");
export const Input = ({ className, ...p }: InputHTMLAttributes<HTMLInputElement>) => (
  <input {...p} className={cx(field, width(className), "h-8", className)} />
);
export const Textarea = ({ className, ...p }: TextareaHTMLAttributes<HTMLTextAreaElement>) => (
  <textarea {...p} className={cx(field, width(className), "py-2 leading-relaxed", className)} />
);
export const Select = ({ className, ...p }: SelectHTMLAttributes<HTMLSelectElement>) => (
  <select {...p} className={cx(field, width(className), "h-8 pr-7", className)} />
);
export const Field = ({
  label,
  hint,
  children,
  className,
}: {
  label: string;
  hint?: ReactNode;
  children: ReactNode;
  className?: string;
}) => (
  <label className={cx("flex min-w-0 flex-col gap-1", className)}>
    <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-muted">
      {label}
    </span>
    {children}
    {hint && <span className="text-[12px] text-muted">{hint}</span>}
  </label>
);

function useEsc(on: () => void) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === "Escape" && on();
    addEventListener("keydown", h);
    return () => removeEventListener("keydown", h);
  }, [on]);
}

export function Modal({
  title,
  onClose,
  children,
  footer,
  wide,
}: {
  title: ReactNode;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
}) {
  useEsc(onClose);
  return createPortal(
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-fg/30 p-4 backdrop-blur-[2px]"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        role="dialog"
        aria-modal
        className={cx(
          "anim-pop flex max-h-[90vh] w-full flex-col rounded-xl border border-line bg-panel shadow-card",
          wide ? "max-w-3xl" : "max-w-lg",
        )}
      >
        <div className="flex items-center justify-between gap-4 border-b border-line px-5 py-3">
          <h2 className="text-[15px] font-semibold">{title}</h2>
          <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close">
            <X size={16} />
          </Button>
        </div>
        <div className="scroll-thin overflow-y-auto px-5 py-4">{children}</div>
        {footer && (
          <div className="flex justify-end gap-2 border-t border-line px-5 py-3">{footer}</div>
        )}
      </div>
    </div>,
    document.body,
  );
}

export function Drawer({
  onClose,
  children,
  label,
}: {
  onClose: () => void;
  children: ReactNode;
  label: string;
}) {
  useEsc(onClose);
  return createPortal(
    <div
      className="fixed inset-0 z-40 flex justify-end bg-fg/20"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <aside
        aria-label={label}
        className="anim-slide scroll-thin flex h-full w-full max-w-[560px] flex-col overflow-y-auto border-l border-line bg-panel shadow-card"
      >
        {children}
      </aside>
    </div>,
    document.body,
  );
}

/** Small anchored dropdown. */
export function Menu({
  trigger,
  children,
  align = "right",
}: {
  trigger: (open: () => void) => ReactNode;
  children: (close: () => void) => ReactNode;
  align?: "left" | "right";
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const k = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", h);
    addEventListener("keydown", k);
    return () => {
      document.removeEventListener("mousedown", h);
      removeEventListener("keydown", k);
    };
  }, [open]);
  return (
    <div ref={ref} className="relative">
      {trigger(() => setOpen((o) => !o))}
      {open && (
        <div
          className={cx(
            "anim-pop absolute top-full z-30 mt-1 min-w-48 rounded-lg border border-line bg-panel p-1 shadow-card",
            align === "right" ? "right-0" : "left-0",
          )}
        >
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}
export const MenuItem = ({
  onClick,
  children,
  danger,
  icon,
}: {
  onClick: () => void;
  children: ReactNode;
  danger?: boolean;
  icon?: ReactNode;
}) => (
  <button
    type="button"
    onClick={onClick}
    className={cx(
      "flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-[13px] hover:bg-sunk",
      danger ? "text-bad" : "text-fg",
    )}
  >
    {icon && <span className="text-muted">{icon}</span>}
    {children}
  </button>
);

/** Text that becomes an input on click, committing on Enter/blur. */
export function InlineEdit({
  value,
  onSave,
  className,
  placeholder,
  autoFocus,
}: {
  value: string;
  onSave: (v: string) => void;
  className?: string;
  placeholder?: string;
  autoFocus?: boolean;
}) {
  const [v, setV] = useState(value);
  useEffect(() => {
    setV(value);
  }, [value]);
  return (
    <input
      value={v}
      autoFocus={autoFocus}
      placeholder={placeholder}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => (v.trim() && v !== value ? onSave(v.trim()) : setV(value))}
      onKeyDown={(e) => {
        if (e.key === "Enter") (e.target as HTMLInputElement).blur();
        if (e.key === "Escape") {
          setV(value);
          (e.target as HTMLInputElement).blur();
        }
      }}
      className={cx(
        "min-w-0 rounded-md border border-transparent bg-transparent px-1.5 hover:border-line focus:border-accent focus:bg-panel focus:outline-none",
        className,
      )}
    />
  );
}

export function Segmented<T extends string | number>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { v: T; label: ReactNode }[];
  onChange: (v: T) => void;
}) {
  return (
    <div className="inline-flex rounded-md border border-line bg-sunk p-0.5">
      {options.map((o) => (
        <button
          key={String(o.v)}
          type="button"
          aria-pressed={o.v === value}
          onClick={() => onChange(o.v)}
          className={cx(
            "rounded px-2.5 py-1 text-xs font-medium",
            o.v === value ? "bg-panel text-fg shadow-sm" : "text-muted hover:text-fg",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const t = document.createElement("textarea");
    t.value = text;
    document.body.appendChild(t);
    t.select();
    document.execCommand("copy");
    t.remove();
  }
}
