import { useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useStore } from '../../store/useStore';
import { cn } from '../../shared/utils';
import { useLiquidGlass, useWallpaperGlass } from '../../shared/glass';

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

type ModalProps = {
  isOpen: boolean;
  onClose: () => void;
  /** Accessible name for the dialog — visually rendered by the caller as the title, but also wired to aria-labelledby. */
  titleId: string;
  children: ReactNode;
  className?: string;
  /** Skip the click-outside-to-close backdrop handler (rare: nested confirm dialogs). */
  disableBackdropClose?: boolean;
};

// Shared modal shell: portal to document.body, themed backdrop, Escape to
// close, focus trapped inside while open, and focus restored to whatever
// triggered the modal on close. Every modal in the app composes this instead
// of re-implementing backdrop/focus handling per component.
export function Modal({ isOpen, onClose, titleId, children, className, disableBackdropClose }: ModalProps) {
  const { data } = useStore();
  const glass = useWallpaperGlass();
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const previouslyFocused = useRef<HTMLElement | null>(null);
  useLiquidGlass(dialogRef, isOpen && glass);

  useEffect(() => {
    if (!isOpen) return;

    previouslyFocused.current = document.activeElement as HTMLElement | null;
    const firstFocusable = dialogRef.current?.querySelector<HTMLElement>(FOCUSABLE_SELECTOR);
    (firstFocusable ?? dialogRef.current)?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
        return;
      }

      if (event.key !== 'Tab' || !dialogRef.current) return;

      const focusable = Array.from(dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
      if (focusable.length === 0) return;

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;

      if (event.shiftKey && active === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('keydown', onKeyDown, true);
      previouslyFocused.current?.focus?.();
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const dialogBackground = glass
    ? undefined // .glass owns it
    : data?.background?.type === 'color' && data.background.value
      ? data.background.value
      : 'var(--surface)';

  return createPortal(
    <div
      className="fixed inset-0 z-60 flex items-center justify-center p-4"
      onMouseDown={(event) => {
        if (!disableBackdropClose && event.target === event.currentTarget) onClose();
      }}
    >
      {/* The page blur is a sibling layer, never the dialog's parent: a parent
          with backdrop-filter becomes a backdrop root, and the dialog's glass
          would then have nothing behind it to refract. Clicks pass through to
          the root's close handler via pointer-events-none. */}
      <div
        aria-hidden="true"
        className={cn('ui-modal-scrim pointer-events-none absolute inset-0', glass && 'ui-modal-scrim-glass')}
      />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={cn('relative', glass ? 'glass' : 'ui-surface', className ?? 'w-full max-w-md rounded-surface overflow-hidden')}
        style={{ backgroundColor: dialogBackground, color: 'var(--text)' }}
        onMouseDown={(event) => event.stopPropagation()}
      >
        {children}
      </div>
    </div>,
    document.body
  );
}
