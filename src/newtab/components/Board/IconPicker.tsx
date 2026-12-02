import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { BOARD_ICONS, ICON_COLORS, iconColor } from '../../shared/icons';

type IconPickerProps = {
  /** Viewport point to open at (the trigger's bottom-left corner). */
  position: { x: number; y: number };
  icon?: string;
  color?: string;
  isDark: boolean;
  onPick: (icon: string) => void;
  onColor: (color: string) => void;
  onRemove: () => void;
  onClose: () => void;
};

/**
 * Notion-style board icon picker: a colour row over a grid of icons. Portalled
 * and fixed like ContextMenu, since board cards clip their overflow. Picking
 * applies immediately and keeps the picker open, so icon and colour can both
 * be tried without reopening it.
 */
export function IconPicker({ position, icon, color, isDark, onPick, onColor, onRemove, onClose }: IconPickerProps) {
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (el) {
      // Flip back inside the viewport near the right/bottom edges.
      const rect = el.getBoundingClientRect();
      if (rect.right > window.innerWidth - 8) el.style.left = `${Math.max(8, window.innerWidth - rect.width - 8)}px`;
      if (rect.bottom > window.innerHeight - 8) el.style.top = `${Math.max(8, position.y - rect.height - 48)}px`;
      el.querySelector<HTMLElement>('[aria-checked="true"], button')?.focus();
    }
    const onPointerDown = (event: PointerEvent) => { if (ref.current && !ref.current.contains(event.target as Node)) onClose(); };
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', onClose);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onClose);
    };
  }, [position, onClose]);

  const tint = iconColor(color, isDark);

  return createPortal(
    <div
      ref={ref}
      role="dialog"
      aria-label="Board icon"
      className="ui-menu fixed z-70 w-80 p-3"
      style={{ left: position.x, top: position.y }}
      // Portal events still bubble through React to the board card.
      onClick={(event) => event.stopPropagation()}
      onPointerDown={(event) => event.stopPropagation()}
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <div role="radiogroup" aria-label="Icon colour" className="flex flex-wrap gap-1.5">
          <ColorDot label="Default" value="" fill="var(--text)" selected={!color} onSelect={onColor} />
          {Object.entries(ICON_COLORS).map(([key, c]) => (
            <ColorDot key={key} label={c.label} value={key} fill={isDark ? c.dark : c.light} selected={color === key} onSelect={onColor} />
          ))}
        </div>
        {icon && (
          <button type="button" onClick={onRemove} className="rounded-control px-2 py-1 text-xs hover:opacity-80" style={{ color: 'var(--text-muted)' }}>
            Remove
          </button>
        )}
      </div>
      <div role="radiogroup" aria-label="Icon" className="grid grid-cols-8 gap-1">
        {Object.entries(BOARD_ICONS).map(([key, Icon]) => (
          <button
            key={key}
            type="button"
            role="radio"
            aria-checked={icon === key}
            aria-label={key}
            title={key}
            onClick={() => onPick(key)}
            className="flex h-8 items-center justify-center rounded-control transition-colors hover:bg-[color-mix(in_srgb,var(--text)_10%,transparent)]"
            style={{ color: tint ?? 'var(--text)', backgroundColor: icon === key ? 'color-mix(in srgb, var(--text) 16%, transparent)' : undefined }}
          >
            <Icon className="h-4.5 w-4.5" />
          </button>
        ))}
      </div>
    </div>,
    document.body
  );
}

function ColorDot({ label, value, fill, selected, onSelect }: { label: string; value: string; fill: string; selected: boolean; onSelect: (v: string) => void }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      aria-label={label}
      title={label}
      onClick={() => onSelect(value)}
      className="h-5 w-5 rounded-full"
      style={{ backgroundColor: fill, boxShadow: selected ? `0 0 0 2px var(--surface), 0 0 0 4px ${fill}` : 'inset 0 0 0 1px color-mix(in srgb, var(--text) 20%, transparent)' }}
    />
  );
}
