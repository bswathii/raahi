import { Moon, ShieldAlert, Sun } from 'lucide-react';
import type { RiderState, RiderStatus } from '../types';

const STATUS_OPTIONS: Array<{ value: RiderStatus; label: string; dot: string }> = [
  { value: 'available', label: 'Available', dot: '#10B981' },
  { value: 'on_delivery', label: 'On delivery', dot: '#F59E0B' },
  { value: 'break', label: 'Break', dot: '#38BDF8' },
  { value: 'offline', label: 'Offline', dot: '#6B7280' },
];

interface TopBarProps {
  rider: RiderState;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  onStatusChange: (status: RiderStatus) => void;
  onOpenSos: () => void;
}

export function TopBar({ rider, theme, onToggleTheme, onStatusChange, onOpenSos }: TopBarProps) {
  return (
    <header>
      <div className="topbar">
        <div className="brand-lockup">
          <div className="brand-mark" aria-hidden="true">R</div>
          <div>
            <div className="brand-title">Raahi</div>
            <div className="brand-sub">{rider.name} · {rider.city} · Voice Companion</div>
          </div>
        </div>
        <div className="topbar-controls">
          <button
            type="button"
            className="icon-btn"
            onClick={onToggleTheme}
            aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
            title="Toggle outdoor light / night dark mode"
          >
            {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
            <span>{theme === 'dark' ? 'Day' : 'Night'}</span>
          </button>
          <button type="button" className="sos-pill" onClick={onOpenSos}>
            <ShieldAlert size={16} />
            SOS
          </button>
        </div>
      </div>

      <div className="status-strip" role="group" aria-label="Rider status">
        {STATUS_OPTIONS.map((opt) => (
          <button
            key={opt.value}
            type="button"
            className={`status-chip ${rider.status === opt.value ? 'active' : ''}`}
            onClick={() => onStatusChange(opt.value)}
            aria-pressed={rider.status === opt.value}
          >
            <span className="status-dot" style={{ background: opt.dot }} />
            <span>{opt.label}</span>
          </button>
        ))}
      </div>
    </header>
  );
}
