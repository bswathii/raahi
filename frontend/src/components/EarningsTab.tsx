import { IndianRupee, TrendingUp, Award, Clock } from 'lucide-react';
import type { EarningsSummary } from '../types';

interface EarningsTabProps {
  earnings: EarningsSummary;
}

export function EarningsTab({ earnings }: EarningsTabProps) {
  const maxDay = Math.max(1, ...earnings.daily.map((d) => d.earned_rupees));
  const diffYesterday = earnings.today.earned_rupees - earnings.yesterday.earned_rupees;

  return (
    <div style={{ display: 'grid', gap: 14 }}>
      <section className="card" aria-label="Earnings summary">
        <div className="row-between" style={{ marginBottom: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <IndianRupee size={18} color="var(--brand)" />
            <strong>Today&apos;s Earnings &amp; Incentives</strong>
          </div>
          {earnings.hasSeededData && (
            <span className="badge">SQLite Demo + Live Completed Trips</span>
          )}
        </div>

        <div className="kpi-grid">
          <div className="kpi-tile">
            <div className="muted" style={{ fontSize: 12 }}>TODAY TOTAL</div>
            <div className="kpi-val" style={{ color: 'var(--brand)' }}>₹{earnings.today.earned_rupees}</div>
            <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
              Base ₹{earnings.today.base_rupees} + Incentive ₹{earnings.today.incentive_rupees}
            </div>
          </div>

          <div className="kpi-tile">
            <div className="muted" style={{ fontSize: 12 }}>DELIVERIES TODAY</div>
            <div className="kpi-val">{earnings.today.trips}</div>
            <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
              {diffYesterday >= 0 ? `+₹${diffYesterday}` : `-₹${Math.abs(diffYesterday)}`} vs yesterday (₹{earnings.yesterday.earned_rupees})
            </div>
          </div>

          <div className="kpi-tile">
            <div className="muted" style={{ fontSize: 12 }}>LAST 7 DAYS</div>
            <div className="kpi-val" style={{ color: 'var(--emerald)' }}>₹{earnings.last7Days.earned_rupees}</div>
            <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
              {earnings.last7Days.trips} completed deliveries
            </div>
          </div>
        </div>

        <div
          style={{
            marginTop: 12,
            padding: 12,
            borderRadius: 14,
            background: 'var(--surface-raised)',
            border: '1px solid var(--border)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Award size={18} color="var(--emerald)" />
            <span>
              <strong>Next Milestone Bonus:</strong> Complete {earnings.nextMilestone.remainingTrips} more trip(s) to reach{' '}
              {earnings.nextMilestone.targetTrips} deliveries for +₹{earnings.nextMilestone.bonusRupees}
            </span>
          </div>
          <span className="badge emerald">+₹{earnings.nextMilestone.bonusRupees}</span>
        </div>
      </section>

      <section className="card" aria-label="7-day earnings breakdown">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
          <TrendingUp size={18} color="var(--brand)" />
          <strong>7-Day Breakdown</strong>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: 8, alignItems: 'end', height: 150 }}>
          {earnings.daily.map((d) => {
            const pct = Math.max(8, Math.round((d.earned_rupees / maxDay) * 100));
            return (
              <div key={d.date} style={{ display: 'grid', gap: 6, justifyItems: 'center', height: '100%', alignItems: 'end' }}>
                <div style={{ fontSize: 11, fontWeight: 700 }}>₹{d.earned_rupees}</div>
                <div
                  style={{
                    width: '100%',
                    maxWidth: 42,
                    height: `${pct}%`,
                    minHeight: 14,
                    borderRadius: 8,
                    background: d.label === 'Today' ? 'var(--brand)' : 'var(--emerald)',
                    opacity: d.label === 'Today' ? 1 : 0.72,
                  }}
                />
                <div className="muted" style={{ fontSize: 11 }}>{d.label}</div>
              </div>
            );
          })}
        </div>
      </section>

      <section className="card" aria-label="Recent delivery history">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
          <Clock size={18} color="var(--brand)" />
          <strong>Delivery History ({earnings.recentTrips.length})</strong>
        </div>
        <div style={{ display: 'grid', gap: 8 }}>
          {earnings.recentTrips.map((trip) => (
            <div
              key={trip.id}
              style={{
                padding: '10px 12px',
                borderRadius: 12,
                background: 'var(--surface-raised)',
                border: '1px solid var(--border)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 10,
              }}
            >
              <div>
                <div style={{ fontWeight: 600 }}>
                  {trip.area} · {trip.customer_name}
                </div>
                <div className="muted" style={{ fontSize: 12 }}>
                  {new Date(trip.ended_at).toLocaleString('en-IN', {
                    month: 'short',
                    day: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}{' '}
                  · {trip.source === 'live' ? 'Live completed' : 'Demo record'}
                </div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div style={{ fontWeight: 800 }}>₹{trip.earned_rupees + trip.incentive_rupees}</div>
                {trip.incentive_rupees > 0 && (
                  <div style={{ fontSize: 11, color: 'var(--emerald)' }}>incl. ₹{trip.incentive_rupees} bonus</div>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
