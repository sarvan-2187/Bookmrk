import { useEffect, useId, useState, type ReactNode } from 'react';
import { X, Palette, Bookmark, Keyboard, MessageSquare } from 'lucide-react';
import { useStore } from '../../store/useStore';
import type { ColorMode, FontFamily, NavStyle, Settings, ThemeMode } from '../../shared/types';
import { resolveNavStyle } from '../../shared/utils';
import { THEMES } from '../../shared/commands';
import { ICON_COLORS, isDarkUi } from '../../shared/icons';
import { Modal } from '../Shared/Modal';
import { IconButton } from '../Shared/ui/IconButton';

type SettingsModalProps = {
  isOpen: boolean;
  onClose: () => void;
  onOpenShortcuts: () => void;
};

const FEEDBACK_URL = 'https://github.com/sarvan-2187/Bookmrk/issues/new/choose';

// Each option renders in its own face, so the dropdown doubles as the preview.
const FONT_OPTIONS = ([
  ['geist', 'Geist'],
  ['plus-jakarta-sans', 'Plus Jakarta Sans'],
  ['satoshi', 'Satoshi'],
  ['google-sans', 'Google Sans'],
  ['electrolize', 'Electrolize'],
  ['space-grotesk', 'Space Grotesk'],
  ['comic-sans', 'Comic Sans'],
  ['dm-mono', 'DM Mono'],
  ['jetbrains-mono', 'JetBrains Mono'],
] as const).map(([value, label]) => ({ value: value as FontFamily, label, fontFamily: `var(--font-${value})` }));

// A miniature of each theme: page colour plus one card, enough to tell them apart.
const THEME_PREVIEW: Record<ThemeMode, { page: string; card: string; border: string; shadow?: string }> = {
  glass: { page: 'linear-gradient(135deg, #3b2a6b, #8b5cf6 55%, #1e1b2e)', card: 'rgba(255,255,255,0.22)', border: '1px solid rgba(255,255,255,0.4)' },
  discord: { page: '#313338', card: '#2b2d31', border: '1px solid #1e1f22' },
  simple: { page: '#f4f4f5', card: '#ffffff', border: '1px solid #e4e4e7' },
  neobrutalist: { page: '#fde047', card: '#ffffff', border: '2px solid #000000' },
  neumorphism: { page: '#e6e9ef', card: '#e6e9ef', border: '0', shadow: '-4px -4px 8px #ffffff, 4px 4px 8px #c5cad6' },
};

// Compact and descriptions used to be two switches that undid each other;
// they are really one three-way choice.
type Rows = 'detailed' | 'simple' | 'compact';
const rowsOf = (s: Settings): Rows => (s.compactMode ? 'compact' : (s.showBookmarkDescriptions ?? true) ? 'detailed' : 'simple');
const ROWS_SETTINGS: Record<Rows, Partial<Settings>> = {
  detailed: { compactMode: false, showBookmarkDescriptions: true },
  simple: { compactMode: false, showBookmarkDescriptions: false },
  compact: { compactMode: true, showBookmarkDescriptions: false },
};
const ROWS_HINT: Record<Rows, string> = {
  detailed: 'Title and description',
  simple: 'Title only',
  compact: 'Title only, tighter spacing',
};

// Chosen options read as pressed-in, not accent-filled: blue is kept for
// switches that are on.
const SELECTED = { backgroundColor: 'color-mix(in srgb, var(--text) 14%, transparent)', color: 'var(--text)' };

function Segmented<T extends string>({ label, options, value, onChange }: {
  label: string;
  options: Array<{ value: T; label: string }>;
  value: T;
  onChange: (next: T) => void;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex shrink-0 gap-0.5 rounded-control p-0.5" style={{ backgroundColor: 'color-mix(in srgb, var(--text) 6%, transparent)' }}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={value === option.value}
          onClick={() => onChange(option.value)}
          className="h-8 rounded-[calc(var(--radius-control)-2px)] px-3 text-[13px] font-medium transition-colors"
          style={value === option.value ? SELECTED : { color: 'var(--text-muted)' }}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

function Switch({ checked, onChange, label }: { checked: boolean; onChange: () => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={onChange}
      className="relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors"
      style={{ backgroundColor: checked ? 'var(--accent)' : 'color-mix(in srgb, var(--text) 28%, transparent)' }}
    >
      <span
        className="inline-block h-4.5 w-4.5 rounded-full bg-white shadow-sm transition-transform"
        style={{ transform: checked ? 'translateX(1.375rem)' : 'translateX(0.1875rem)' }}
      />
    </button>
  );
}

/** Label (plus optional hint) on the left, its control on the right. */
function Row({ label, hint, htmlFor, children }: { label: string; hint?: string; htmlFor?: string; children: ReactNode }) {
  const Label = htmlFor ? 'label' : 'span';
  return (
    <div className="flex min-h-10 items-center justify-between gap-4">
      <div className="min-w-0">
        <Label htmlFor={htmlFor} className="block text-sm font-medium" style={{ color: 'var(--text)' }}>{label}</Label>
        {hint && <span className="block text-xs" style={{ color: 'var(--text-muted)' }}>{hint}</span>}
      </div>
      {children}
    </div>
  );
}

function Section({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <section className="space-y-2">
      <h3 className="flex items-center gap-2 text-[13px] font-semibold" style={{ color: 'var(--text-muted)' }}>
        <span className="ui-icon-tint inline-flex">{icon}</span>
        {title}
      </h3>
      {children}
    </section>
  );
}

/**
 * One pane, no tabs, no Save button: every control applies the moment it's
 * changed. Support and Account tabs are gone (Account was a placeholder; the
 * help form is now a link to GitHub issues), and deleting the page is a quiet
 * two-step link in the footer instead of a red panel with a checkbox.
 */
export function SettingsModal({ isOpen, onClose, onOpenShortcuts }: SettingsModalProps) {
  const { data, updateSettings, addToast, activePageId, deletePage } = useStore();
  const titleId = useId();
  const fontId = useId();
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => { if (isOpen) setConfirmDelete(false); }, [isOpen]);

  if (!isOpen) return null;

  const settings = data?.settings ?? {};
  const set = (patch: Partial<Settings>) => updateSettings(patch);
  const theme = settings.themeMode ?? 'discord';
  const isDark = isDarkUi();
  const activePage = data?.pages.find((p) => p.id === activePageId);

  const handleDelete = () => {
    if ((data?.pages.length ?? 0) <= 1) {
      addToast('Cannot delete the last remaining page', 'error');
      return;
    }
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    // deletePage() shows the "Deleted..." toast with an Undo action itself.
    if (activePageId) deletePage(activePageId);
    onClose();
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} titleId={titleId} className="my-auto flex max-h-[calc(100vh-2rem)] w-full max-w-xl flex-col overflow-hidden rounded-surface">
      <header className="flex items-center justify-between px-6 pb-2 pt-5">
        <h2 id={titleId} className="text-lg font-semibold" style={{ color: 'var(--text)' }}>Settings</h2>
        <IconButton onClick={onClose} aria-label="Close settings">
          <X className="h-5 w-5" />
        </IconButton>
      </header>

      <div className="no-scrollbar flex-1 space-y-5 overflow-y-auto px-6 pb-4 pt-1">
        <Section icon={<Palette className="h-4 w-4" />} title="Appearance">
          <div role="radiogroup" aria-label="Theme" className="grid grid-cols-5 gap-2.5 pb-1">
            {THEMES.map(({ value, label }) => {
              const p = THEME_PREVIEW[value];
              const on = theme === value;
              return (
                <button key={value} type="button" role="radio" aria-checked={on} onClick={() => set({ themeMode: value })} className="group flex flex-col gap-1.5 text-left">
                  <span
                    className="flex h-15 items-end justify-center overflow-hidden rounded-control transition-shadow"
                    style={{ background: p.page, boxShadow: on ? '0 0 0 2px var(--text)' : '0 0 0 1px var(--border)' }}
                  >
                    <span className="h-8 w-[64%] rounded-t-md border-b-0" style={{ background: p.card, border: p.border, borderBottom: 0, boxShadow: p.shadow }} />
                  </span>
                  <span className="truncate text-xs" style={{ color: on ? 'var(--text)' : 'var(--text-muted)', fontWeight: on ? 600 : 400 }}>{label}</span>
                </button>
              );
            })}
          </div>

          <Row label="Icon colour" hint="Icons only; buttons stay as they are">
            <div role="radiogroup" aria-label="Icon colour" className="flex shrink-0 flex-wrap justify-end gap-1.5">
              <ColorDot label="Default" fill="var(--text-muted)" selected={!settings.iconAccent} onSelect={() => set({ iconAccent: undefined })} />
              {Object.entries(ICON_COLORS).map(([key, c]) => (
                <ColorDot key={key} label={c.label} fill={isDark ? c.dark : c.light} selected={settings.iconAccent === key} onSelect={() => set({ iconAccent: key })} />
              ))}
            </div>
          </Row>

          <Row label="Colour mode">
            {theme === 'glass' ? (
              <span className="text-xs" style={{ color: 'var(--text-muted)' }}>Glass is always dark</span>
            ) : (
              <Segmented<ColorMode>
                label="Colour mode"
                value={settings.colorMode ?? 'system'}
                onChange={(colorMode) => set({ colorMode })}
                options={[{ value: 'system', label: 'System' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }]}
              />
            )}
          </Row>

          <Row label="Pages">
            <Segmented<NavStyle>
              label="Page navigation"
              value={resolveNavStyle(settings)}
              onChange={(navStyle) => set({ navStyle })}
              options={[{ value: 'sidebar', label: 'Sidebar' }, { value: 'tabs', label: 'Tabs' }]}
            />
          </Row>

          <Row label="Font" htmlFor={fontId}>
            <select
              id={fontId}
              value={settings.fontFamily ?? 'geist'}
              onChange={(event) => set({ fontFamily: event.target.value as FontFamily })}
              className="ui-select shrink-0 text-sm"
              // Inline width: .ui-select's own `width: 100%` outranks a w-* utility.
              style={{ width: '12rem', fontFamily: FONT_OPTIONS.find((o) => o.value === (settings.fontFamily ?? 'geist'))?.fontFamily }}
            >
              {FONT_OPTIONS.map((option) => (
                <option key={option.value} value={option.value} style={{ fontFamily: option.fontFamily }}>{option.label}</option>
              ))}
            </select>
          </Row>
        </Section>

        <Section icon={<Bookmark className="h-4 w-4" />} title="Bookmarks">
          <Row label="Rows" hint={ROWS_HINT[rowsOf(settings)]}>
            <Segmented<Rows>
              label="Bookmark rows"
              value={rowsOf(settings)}
              onChange={(rows) => set(ROWS_SETTINGS[rows])}
              options={[{ value: 'detailed', label: 'Detailed' }, { value: 'simple', label: 'Simple' }, { value: 'compact', label: 'Compact' }]}
            />
          </Row>
          <Row label="Open bookmarks in a new tab">
            <Switch label="Open bookmarks in a new tab" checked={settings.openLinksInNewTab ?? false} onChange={() => set({ openLinksInNewTab: !settings.openLinksInNewTab })} />
          </Row>
          <Row label="Show the bookmrk logo">
            <Switch label="Show the bookmrk logo" checked={settings.showBranding !== false} onChange={() => set({ showBranding: settings.showBranding === false })} />
          </Row>
          <Row label="Pinned sites in the sidebar">
            <Switch label="Pinned sites in the sidebar" checked={settings.showSidebarPins !== false} onChange={() => set({ showSidebarPins: settings.showSidebarPins === false })} />
          </Row>
        </Section>
      </div>

      <footer className="flex items-center justify-between gap-2 px-4 py-3 ui-divider-t">
        <div className="flex gap-1">
          <button type="button" onClick={onOpenShortcuts} className="inline-flex h-9 items-center gap-2 rounded-control px-2.5 text-[13px] hover:bg-[color-mix(in_srgb,var(--text)_8%,transparent)]" style={{ color: 'var(--text)' }}>
            <Keyboard className="ui-icon-tint h-4 w-4" />
            Shortcuts
          </button>
          <a href={FEEDBACK_URL} target="_blank" rel="noopener noreferrer" className="inline-flex h-9 items-center gap-2 rounded-control px-2.5 text-[13px] hover:bg-[color-mix(in_srgb,var(--text)_8%,transparent)]" style={{ color: 'var(--text)' }}>
            <MessageSquare className="ui-icon-tint h-4 w-4" />
            Send feedback
          </a>
        </div>
        <button
          type="button"
          onClick={handleDelete}
          onBlur={() => setConfirmDelete(false)}
          className="h-9 max-w-[16rem] truncate rounded-control px-2.5 text-[13px] hover:bg-[color-mix(in_srgb,var(--danger)_12%,transparent)]"
          style={{ color: 'var(--danger)', fontWeight: confirmDelete ? 600 : 400 }}
        >
          {confirmDelete ? `Click again to delete "${activePage?.name ?? 'this page'}"` : 'Delete this page…'}
        </button>
      </footer>
    </Modal>
  );
}

function ColorDot({ label, fill, selected, onSelect }: { label: string; fill: string; selected: boolean; onSelect: () => void }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      aria-label={label}
      title={label}
      onClick={onSelect}
      className="h-6 w-6 rounded-full"
      style={{ backgroundColor: fill, boxShadow: selected ? `0 0 0 2px var(--surface), 0 0 0 4px ${fill}` : undefined }}
    />
  );
}
