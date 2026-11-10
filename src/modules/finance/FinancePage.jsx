/**
 * Finance — copie de koumi-pay/src/screens/FinanceScreen.js.
 * KPI Solde / Bénéfice / CA / Dépenses et graphique 6 mois calculés sur
 * TOUTES les ventes et dépenses de la période (pagination suivie : le serveur
 * plafonne `page_size` à 100). Solde = encaissé des ventes − payé des dépenses
 * (trésorerie de la comptabilité du vendeur, ce n'est pas le Wallet KOUMI).
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { PageHeader, Spinner } from '../../components/layout/ModulePage';
import { AppButton, AppModal } from '../../components/ui';
import { formatGnf } from '../../utils/money';
import { listExpenses, listSales } from './api';
import { API_PAGE_SIZE, fetchAllPages } from './pagination';
import { DateRangeFields, FilterChip } from './components';
import { expenseDetailPath, fmtDate, fmtShort, isoDay, saleDetailPath } from './expenseUtils';

/* ── Périodes ── */
const PERIOD_OPTIONS = [
  { key: 'today', label: 'Auj.' },
  { key: 'week', label: 'Semaine' },
  { key: 'month', label: 'Mois' },
  { key: 'year', label: 'Année' },
  { key: 'custom', label: 'Personnalisé', icon: '📅' },
];

const DETAIL_PERIODS = [
  { key: 'today', label: 'Auj.' },
  { key: 'week', label: '7j' },
  { key: 'month', label: 'Mois' },
  { key: 'year', label: 'Année' },
  { key: 'custom', label: 'Perso.' },
];

/** customFrom / customTo : chaînes AAAA-MM-JJ. */
function getPeriodRange(period, customFrom, customTo) {
  const now = new Date();
  switch (period) {
    case 'today': {
      const t = isoDay(now);
      return { from: t, to: t };
    }
    case 'week': {
      const from = new Date(now);
      from.setDate(now.getDate() - 6);
      return { from: isoDay(from), to: isoDay(now) };
    }
    case 'month':
      return { from: isoDay(new Date(now.getFullYear(), now.getMonth(), 1)), to: isoDay(now) };
    case 'year':
      return { from: isoDay(new Date(now.getFullYear(), 0, 1)), to: isoDay(now) };
    case 'custom':
      return { from: customFrom || null, to: customTo || null };
    default:
      return { from: null, to: null };
  }
}

function periodLabel(period, customFrom, customTo) {
  const now = new Date();
  const { from, to } = getPeriodRange(period, customFrom, customTo);
  if (period === 'today') return `Aujourd'hui — ${fmtDate(from)}`;
  if (period === 'week') return `7 derniers jours · ${fmtDate(from)} → ${fmtDate(to)}`;
  if (period === 'month') return now.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
  if (period === 'custom') {
    if (from && to && from === to) return fmtDate(from);
    if (from && to) return `${fmtShort(from)} → ${fmtShort(to)}`;
    return 'Période personnalisée';
  }
  return `Année ${now.getFullYear()}`;
}

function monthKey(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function monthLabelFromKey(key) {
  const [year, month] = key.split('-');
  return new Date(Number(year), Number(month) - 1, 1).toLocaleDateString('fr-FR', { month: 'short' }).replace('.', '');
}

const saleRef = (s) => s.document_number || s.customer_name || `Vente #${String(s.id).slice(-4)}`;

/* ── Export PDF (même gabarit que le mobile, imprimé par le navigateur) ── */
function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

function exportFinancePdf({ title, period, rows, total }) {
  const rowsHtml = rows
    .map(
      (r, i) => `
    <tr style="background:${i % 2 === 1 ? '#f8fafc' : '#fff'}">
      <td style="padding:9px 14px;border-bottom:1px solid #e2e8f0;font-size:12px;">${escapeHtml(r.label || '—')}</td>
      <td style="padding:9px 14px;border-bottom:1px solid #e2e8f0;font-size:12px;color:#64748b;">${escapeHtml(r.sub || '—')}</td>
      <td style="padding:9px 14px;border-bottom:1px solid #e2e8f0;font-size:12px;color:#64748b;">${escapeHtml(r.date || '—')}</td>
      <td style="padding:9px 14px;border-bottom:1px solid #e2e8f0;font-size:12px;text-align:right;font-weight:600;color:#0D1B2A;">${escapeHtml(formatGnf(Number(r.amount || 0)))}</td>
    </tr>`
    )
    .join('');

  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"/><title>${escapeHtml(title)}</title>
    <style>
      * { box-sizing: border-box; margin: 0; padding: 0; }
      body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; padding: 36px; color: #0f172a; background: #fff; }
      .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 3px solid #16A34A; padding-bottom: 16px; margin-bottom: 24px; }
      .brand { font-size: 11px; color: #64748b; text-transform: uppercase; letter-spacing: 1px; }
      h1 { font-size: 24px; font-weight: 800; margin-top: 4px; color: #0D1B2A; }
      .period { font-size: 13px; color: #64748b; margin-top: 4px; }
      .total-box { background: #16A34A; color: #fff; border-radius: 10px; padding: 12px 20px; text-align: right; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      .total-label { font-size: 11px; opacity: 0.85; text-transform: uppercase; letter-spacing: 0.5px; }
      .total-val { font-size: 22px; font-weight: 800; margin-top: 4px; }
      table { width: 100%; border-collapse: collapse; margin-top: 8px; }
      thead tr { background: #0D1B2A; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      th { padding: 10px 14px; color: #fff; font-size: 11px; text-align: left; font-weight: 700; text-transform: uppercase; letter-spacing: 0.5px; }
      th:last-child { text-align: right; }
      .total-row { background: #f0fdf4 !important; }
      .total-row td { padding: 12px 14px; font-weight: 800; font-size: 13px; border-top: 2px solid #16A34A; }
      .total-row td:last-child { color: #16A34A; text-align: right; font-size: 15px; }
      .footer { margin-top: 36px; font-size: 11px; color: #94a3b8; text-align: center; border-top: 1px solid #e2e8f0; padding-top: 16px; }
    </style>
  </head><body>
    <div class="header">
      <div>
        <div class="brand">KOUMI PAY — Rapport financier</div>
        <h1>${escapeHtml(title)}</h1>
        <div class="period">Période : ${escapeHtml(period)}</div>
      </div>
      <div class="total-box">
        <div class="total-label">Total</div>
        <div class="total-val">${escapeHtml(formatGnf(Number(total || 0)))}</div>
      </div>
    </div>
    <table>
      <thead><tr><th>Désignation</th><th>Catégorie</th><th>Date</th><th style="text-align:right;">Montant</th></tr></thead>
      <tbody>
        ${rowsHtml}
        <tr class="total-row"><td colspan="3">TOTAL ${escapeHtml(title.toUpperCase())}</td><td>${escapeHtml(formatGnf(Number(total || 0)))}</td></tr>
      </tbody>
    </table>
    <div class="footer">Généré par KOUMI PAY · ${new Date().toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' })}</div>
  </body></html>`;

  // Impression dans un iframe caché : « Enregistrer au format PDF » du navigateur.
  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;';
  document.body.appendChild(iframe);
  const doc = iframe.contentDocument;
  doc.open();
  doc.write(html);
  doc.close();
  window.setTimeout(() => {
    iframe.contentWindow.focus();
    iframe.contentWindow.print();
    window.setTimeout(() => iframe.remove(), 1000);
  }, 250);
}

/* ── Graphique mensuel ── */
const CA_COLOR = '#16A34A';
const DEP_COLOR = '#6366F1';

function compactGnf(v) {
  const n = Number(v) || 0;
  if (n >= 1e9) return `${(n / 1e9).toFixed(1).replace('.0', '')} Md`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(1).replace('.0', '')} M`;
  if (n >= 1e3) return `${Math.round(n / 1e3)} K`;
  return String(n);
}

function growthPct(data, field) {
  if (data.length < 2) return null;
  const cur = data[data.length - 1][field];
  const prev = data[data.length - 2][field];
  if (prev === 0) return null;
  return ((cur - prev) / prev) * 100;
}

function MonthlyChart({ sales, expenses }) {
  const [selectedIdx, setSelectedIdx] = useState(null);

  const data = useMemo(() => {
    const now = new Date();
    const months = [];
    for (let i = 5; i >= 0; i -= 1) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      months.push({ key, label: monthLabelFromKey(key), ca: 0, dep: 0 });
    }
    const monthMap = Object.fromEntries(months.map((m) => [m.key, m]));
    (sales || [])
      .filter((s) => !s.is_cancelled && s.sale_type !== 'proforma')
      .forEach((s) => {
        const k = monthKey(s.created_at || s.issue_date);
        if (monthMap[k]) monthMap[k].ca += Number(s.total_amount || 0);
      });
    (expenses || [])
      .filter((e) => !e.is_cancelled)
      .forEach((e) => {
        const k = monthKey(e.created_at);
        if (monthMap[k]) monthMap[k].dep += Number(e.total_amount || 0);
      });
    return months;
  }, [sales, expenses]);

  const caGrowth = growthPct(data, 'ca');
  const depGrowth = growthPct(data, 'dep');
  const sel = selectedIdx !== null ? data[selectedIdx] : null;

  return (
    <section className="bg-white rounded-2xl border border-border p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-[15px] font-semibold text-navy">Chiffre d'affaires mensuel</h2>
        <div className="flex items-center gap-3 text-xs text-muted">
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-full" style={{ backgroundColor: CA_COLOR }} /> CA
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-full" style={{ backgroundColor: DEP_COLOR }} /> Dép.
          </span>
        </div>
      </div>

      <div className="grid grid-cols-2 mt-3 rounded-xl bg-neutral-bg-soft border border-border divide-x divide-border">
        <div className="p-3 text-center">
          <p className="text-xs text-muted">Croissance CA</p>
          {caGrowth !== null ? (
            <p className="text-base font-bold" style={{ color: caGrowth >= 0 ? '#16A34A' : '#DC2626' }}>
              {caGrowth >= 0 ? '+' : ''}
              {caGrowth.toFixed(1)}%
            </p>
          ) : (
            <p className="text-base text-muted">—</p>
          )}
        </div>
        <div className="p-3 text-center">
          <p className="text-xs text-muted">Croissance Dépenses</p>
          {depGrowth !== null ? (
            <p className="text-base font-bold" style={{ color: depGrowth > 0 ? '#DC2626' : '#16A34A' }}>
              {depGrowth >= 0 ? '+' : ''}
              {depGrowth.toFixed(1)}%
            </p>
          ) : (
            <p className="text-base text-muted">—</p>
          )}
        </div>
      </div>

      {sel ? (
        <div className="mt-3 rounded-xl border border-border p-3 text-sm">
          <p className="font-semibold text-navy capitalize">{sel.label}</p>
          <p className="flex items-center gap-2 mt-1">
            <span className="size-2.5 rounded-full" style={{ backgroundColor: CA_COLOR }} />
            <span className="text-muted">CA :</span>
            <span className="font-semibold" style={{ color: CA_COLOR }}>{formatGnf(sel.ca)}</span>
          </p>
          <p className="flex items-center gap-2">
            <span className="size-2.5 rounded-full" style={{ backgroundColor: DEP_COLOR }} />
            <span className="text-muted">Dép. :</span>
            <span className="font-semibold" style={{ color: DEP_COLOR }}>{formatGnf(sel.dep)}</span>
          </p>
        </div>
      ) : null}

      <div className="h-56 mt-3 -ml-2">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={data}
            barGap={3}
            onClick={(state) => {
              const idx = state?.activeTooltipIndex ?? state?.activeIndex;
              if (idx === undefined || idx === null) return;
              const n = Number(idx);
              setSelectedIdx((cur) => (cur === n ? null : n));
            }}
          >
            <CartesianGrid vertical={false} stroke="#E2E8F0" />
            <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: '#64748B' }} />
            <YAxis tickFormatter={compactGnf} tickLine={false} axisLine={false} width={48} tick={{ fontSize: 11, fill: '#64748B' }} />
            <Tooltip
              cursor={{ fill: '#EEF2FF' }}
              formatter={(value, name) => [formatGnf(value), name === 'ca' ? 'CA' : 'Dép.']}
              labelStyle={{ color: '#0D1B2A', fontWeight: 600, textTransform: 'capitalize' }}
            />
            <Bar dataKey="ca" radius={[4, 4, 0, 0]} maxBarSize={22} className="cursor-pointer">
              {data.map((m, i) => (
                <Cell key={m.key} fill={selectedIdx === i ? '#059669' : CA_COLOR} />
              ))}
            </Bar>
            <Bar dataKey="dep" radius={[4, 4, 0, 0]} maxBarSize={22} className="cursor-pointer">
              {data.map((m, i) => (
                <Cell key={m.key} fill={selectedIdx === i ? '#4F46E5' : DEP_COLOR} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      {!sel ? <p className="text-xs text-muted text-center mt-1">Cliquez sur un mois pour voir le détail</p> : null}
    </section>
  );
}

/* ── Modal détail KPI ── */
const KPI_LABELS = {
  solde: { title: 'Solde — Trésorerie', icon: '🏦', color: '#F59E0B' },
  benefice: { title: 'Bénéfice', icon: '📈', color: '#16A34A' },
  ca: { title: "Chiffre d'affaires", icon: '💰', color: '#6366F1' },
  depenses: { title: 'Dépenses', icon: '💸', color: '#DC2626' },
};

function buildRows(kpiKey, sales, expenses, from, to) {
  const inRange = (iso) => {
    if (!iso) return false;
    const d = iso.slice(0, 10);
    return (!from || d >= from) && (!to || d <= to);
  };
  const filteredSales = (sales || []).filter((s) => inRange(s.created_at) && !s.is_cancelled);
  const filteredExp = (expenses || []).filter((e) => inRange(e.created_at) && !e.is_cancelled);

  if (kpiKey === 'ca') {
    return filteredSales.map((s) => ({
      id: s.id,
      sourceType: 'sale',
      label: saleRef(s),
      sub: s.payment_status === 'paid' ? 'Payée' : s.payment_status === 'partial' ? 'Décaissé' : 'Non payée',
      date: fmtShort(s.created_at),
      amount: Number(s.total_amount || 0),
      statusColor: s.payment_status === 'paid' ? '#16A34A' : s.payment_status === 'partial' ? '#D97706' : '#DC2626',
    }));
  }
  if (kpiKey === 'benefice') {
    return filteredSales.map((s) => ({
      id: s.id,
      sourceType: 'sale',
      label: saleRef(s),
      sub: fmtShort(s.created_at),
      date: '',
      amount: Number(s.profit_amount || s.total_amount || 0),
      statusColor: '#16A34A',
    }));
  }
  if (kpiKey === 'solde') {
    const saleRows = filteredSales
      .filter((s) => Number(s.amount_paid || 0) > 0)
      .map((s) => ({
        id: s.id,
        sourceType: 'sale',
        label: saleRef(s),
        sub: 'Encaissement',
        date: fmtShort(s.created_at),
        sortKey: s.created_at || '',
        amount: Number(s.amount_paid || 0),
        statusColor: '#16A34A',
        sign: '+',
      }));
    const expRows = (expenses || [])
      .filter((e) => {
        const d = (e.created_at || '').slice(0, 10);
        return (!from || d >= from) && (!to || d <= to) && !e.is_cancelled && Number(e.amount_paid || 0) > 0;
      })
      .map((e) => ({
        id: e.id,
        sourceType: 'expense',
        label: e.supplier_name || `Dépense #${String(e.id).slice(-4)}`,
        sub: 'Décaissement',
        date: fmtShort(e.created_at),
        sortKey: e.created_at || '',
        amount: Number(e.amount_paid || 0),
        statusColor: '#DC2626',
        sign: '-',
      }));
    return [...saleRows, ...expRows].sort((a, b) => (a.sortKey > b.sortKey ? -1 : 1));
  }
  if (kpiKey === 'depenses') {
    return filteredExp.map((e) => ({
      id: e.id,
      sourceType: 'expense',
      label: e.supplier_name || e.primary_designation || e.designation || `Dépense #${String(e.id).slice(-4)}`,
      sub: e.expense_type === 'stock' ? 'Stock' : 'Divers',
      date: fmtShort(e.created_at),
      amount: Number(e.total_amount || 0),
      statusColor: e.payment_status === 'paid' ? '#16A34A' : '#DC2626',
    }));
  }
  return [];
}

function KpiDetailModal({ kpiKey, onClose, sales, expenses, globalPeriod, globalCustomFrom, globalCustomTo }) {
  const navigate = useNavigate();
  const [detailPeriod, setDetailPeriod] = useState(globalPeriod || 'month');
  const [customFrom, setCustomFrom] = useState(globalCustomFrom || null);
  const [customTo, setCustomTo] = useState(globalCustomTo || null);
  const [showCal, setShowCal] = useState(false);

  const { from, to } = getPeriodRange(detailPeriod, customFrom, customTo);
  const rows = useMemo(() => buildRows(kpiKey, sales, expenses, from, to), [kpiKey, sales, expenses, from, to]);
  const total = useMemo(() => {
    if (kpiKey === 'solde') {
      const enc = rows.filter((r) => r.sign === '+').reduce((s, r) => s + r.amount, 0);
      const dec = rows.filter((r) => r.sign === '-').reduce((s, r) => s + r.amount, 0);
      return enc - dec;
    }
    return rows.reduce((s, r) => s + r.amount, 0);
  }, [rows, kpiKey]);
  const meta = KPI_LABELS[kpiKey] || KPI_LABELS.ca;

  return (
    <AppModal visible onClose={onClose} title={`${meta.icon} ${meta.title}`} scrollable className="sm:max-w-xl">
      <p className="text-[11px] font-semibold text-muted tracking-wide">FILTRE PAR PÉRIODE</p>
      <div className="flex flex-wrap gap-2 mt-2">
        {DETAIL_PERIODS.map((p) => (
          <FilterChip
            key={p.key}
            small
            label={p.label}
            icon={p.key === 'custom' ? '📅' : null}
            color={meta.color}
            active={detailPeriod === p.key}
            onClick={() => {
              if (p.key === 'custom') {
                setShowCal(true);
              } else {
                setDetailPeriod(p.key);
                setCustomFrom(null);
                setCustomTo(null);
                setShowCal(false);
              }
            }}
          />
        ))}
      </div>

      {detailPeriod === 'custom' && customFrom && !showCal ? (
        <button
          type="button"
          onClick={() => setShowCal(true)}
          className="mt-3 text-xs font-semibold cursor-pointer"
          style={{ color: meta.color }}
        >
          📅 {fmtDate(customFrom)} → {fmtDate(customTo || customFrom)} ✎
        </button>
      ) : null}

      {showCal ? (
        <div className="mt-4 border border-border rounded-xl p-3">
          <DateRangeFields
            initialFrom={customFrom}
            initialTo={customTo}
            onApply={(f, t) => {
              setCustomFrom(f);
              setCustomTo(t);
              setDetailPeriod('custom');
              setShowCal(false);
            }}
            onCancel={() => {
              setShowCal(false);
              if (detailPeriod === 'custom' && !customFrom) setDetailPeriod('month');
            }}
          />
        </div>
      ) : (
        <>
          <p className="text-xs text-muted mt-3">📅 {from && to ? `${fmtDate(from)} → ${fmtDate(to)}` : 'Toute la période'}</p>
          <div className="mt-3 rounded-xl px-4 py-3 text-white flex items-center justify-between" style={{ backgroundColor: meta.color }}>
            <span className="text-xs font-semibold tracking-wide">{meta.title.toUpperCase()}</span>
            <span className="text-lg font-bold">{formatGnf(total)}</span>
          </div>

          <div className="mt-3">
            {rows.length === 0 ? (
              <p className="text-sm text-muted text-center py-6">Aucune donnée sur cette période.</p>
            ) : (
              <ul className="divide-y divide-border">
                {rows.map((r, i) => (
                  <li key={`${r.sourceType}-${r.id}-${i}`}>
                    <button
                      type="button"
                      className="w-full flex items-center gap-3 py-2.5 text-left hover:bg-neutral-bg-soft cursor-pointer"
                      onClick={() => {
                        if (!r.id) return;
                        onClose();
                        navigate(r.sourceType === 'sale' ? saleDetailPath(r.id) : expenseDetailPath(r.id));
                      }}
                    >
                      <span className="size-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: r.statusColor }} />
                      <span className="flex-1 min-w-0">
                        <span className="block text-sm text-navy truncate">{r.label}</span>
                        <span className="block text-xs text-muted">
                          {r.sub}
                          {r.date ? ` · ${r.date}` : ''}
                        </span>
                      </span>
                      <span className="text-sm font-semibold whitespace-nowrap" style={{ color: r.sign === '-' ? '#DC2626' : '#0D1B2A' }}>
                        {r.sign === '-' ? '-' : ''}
                        {formatGnf(r.amount)}
                      </span>
                      <span className="text-muted text-xs">›</span>
                    </button>
                  </li>
                ))}
                <li className="flex items-center justify-between py-3">
                  <span className="text-xs font-bold text-navy">TOTAL</span>
                  <span className="text-sm font-bold" style={{ color: meta.color }}>{formatGnf(total)}</span>
                </li>
              </ul>
            )}
          </div>

          <AppButton
            label="Télécharger en PDF"
            icon={<span aria-hidden>📄</span>}
            variant="danger"
            className="w-full mt-3"
            disabled={rows.length === 0}
            onPress={() =>
              exportFinancePdf({ title: meta.title, period: periodLabel(detailPeriod, customFrom, customTo), rows, total })
            }
          />
        </>
      )}
    </AppModal>
  );
}

/* ── Carte KPI ── */
function KpiCard({ icon, label, value, sub, color, onPress, loading }) {
  return (
    <button
      type="button"
      onClick={onPress}
      className="bg-white rounded-2xl border border-border border-t-4 p-4 text-left hover:shadow-md transition cursor-pointer min-w-0"
      style={{ borderTopColor: color }}
    >
      <div className="flex items-center justify-between">
        <span className="size-9 rounded-xl flex items-center justify-center text-lg" style={{ backgroundColor: `${color}18` }} aria-hidden>
          {icon}
        </span>
        <span className="text-muted">›</span>
      </div>
      <p className="text-xs text-muted mt-3">{label}</p>
      {loading ? (
        <span className="mt-2 inline-block size-5 rounded-full border-2 border-t-transparent animate-spin" style={{ borderColor: color, borderTopColor: 'transparent' }} />
      ) : (
        <p className="text-lg sm:text-xl font-bold truncate" style={{ color }} title={value}>
          {value}
        </p>
      )}
      {sub ? <p className="text-[11px] text-muted mt-0.5">{sub}</p> : null}
    </button>
  );
}

function HistoryItem({ sale, onPress }) {
  const amount = Number(sale.total_amount ?? 0);
  const profit = Number(sale.profit_amount ?? 0);
  const ref = sale.document_number || `Vente #${String(sale.id || '').slice(-4)}`;
  const clientName = sale.customer_name?.trim() || 'Client anonyme';
  const isPaid = sale.payment_status === 'paid';
  return (
    <button type="button" onClick={onPress} className="w-full flex items-center gap-3 py-3 text-left hover:bg-neutral-bg-soft cursor-pointer">
      <span
        className="size-8 rounded-full flex items-center justify-center text-sm flex-shrink-0"
        style={{ backgroundColor: isPaid ? '#DCFCE7' : '#FEF3C7' }}
        aria-hidden
      >
        {isPaid ? '✓' : '◷'}
      </span>
      <span className="flex-1 min-w-0">
        <span className="block text-sm font-medium text-navy truncate">{ref}</span>
        <span className="block text-xs text-muted truncate">
          {clientName} · {fmtShort(sale.created_at)} · {isPaid ? 'Payée' : 'En attente'}
        </span>
      </span>
      <span className="text-right">
        <span className="block text-sm font-semibold whitespace-nowrap" style={{ color: isPaid ? '#16A34A' : '#D97706' }}>
          {formatGnf(amount)}
        </span>
        {profit > 0 ? <span className="block text-[11px] text-emerald whitespace-nowrap">+ {formatGnf(profit)}</span> : null}
      </span>
      <span className="text-muted">›</span>
    </button>
  );
}

/* ── Écran ── */
function Finance({ shop }) {
  const navigate = useNavigate();
  const [period, setPeriod] = useState('month');
  const [customFrom, setCustomFrom] = useState(null);
  const [customTo, setCustomTo] = useState(null);
  const [showCalModal, setShowCalModal] = useState(false);
  const [sales, setSales] = useState([]);
  const [expenses, setExpenses] = useState([]);
  const [chartSales, setChartSales] = useState([]);
  const [chartExpenses, setChartExpenses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [modalKpi, setModalKpi] = useState(null);
  const [loadProgress, setLoadProgress] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { from, to } = getPeriodRange(period, customFrom, customTo);
      const base = { shop_id: shop.id };
      const dateParams = { ...(from ? { date_from: from } : {}), ...(to ? { date_to: to } : {}) };
      // Fenêtre 6 mois glissants pour le graphique (indépendante du filtre de période).
      const now = new Date();
      const sixMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 5, 1);
      const chartDateParams = { date_from: isoDay(sixMonthsAgo) };
      const listParams = { page_size: API_PAGE_SIZE, ordering: '-created_at', ...base };
      const safe = (promise) => promise.catch(() => []);
      const [saleResults, expResults, cSaleResults, cExpResults] = await Promise.all([
        safe(
          fetchAllPages((page) => listSales({ ...listParams, ...dateParams, page }), {
            onProgress: (loaded, total) => setLoadProgress(loaded < total ? { loaded, total } : null),
          })
        ),
        safe(fetchAllPages((page) => listExpenses({ ...listParams, ...dateParams, page }))),
        safe(fetchAllPages((page) => listSales({ ...listParams, ...chartDateParams, page }))),
        safe(fetchAllPages((page) => listExpenses({ ...listParams, ...chartDateParams, page }))),
      ]);
      setSales(saleResults);
      setExpenses(expResults);
      setChartSales(cSaleResults);
      setChartExpenses(cExpResults);
    } catch (e) {
      setError(e?.message || 'Erreur de chargement.');
    } finally {
      setLoading(false);
      setLoadProgress(null);
    }
  }, [period, customFrom, customTo, shop.id]);

  useEffect(() => {
    load();
  }, [load]);

  const computed = useMemo(() => {
    const activeSales = sales.filter((s) => !s.is_cancelled);
    const activeExp = expenses.filter((e) => !e.is_cancelled);
    const totalCA = activeSales.reduce((s, sale) => s + Number(sale.total_amount || 0), 0);
    const totalPaid = activeSales.reduce((s, sale) => s + Number(sale.amount_paid || 0), 0);
    const totalExp = activeExp.reduce((s, e) => s + Number(e.total_amount || 0), 0);
    const totalExpPaid = activeExp.reduce((s, e) => s + Number(e.amount_paid || 0), 0);
    const totalProfit = activeSales.reduce((s, sale) => s + Number(sale.profit_amount || sale.total_amount || 0), 0);
    return { solde: totalPaid - totalExpPaid, benefice: totalProfit, ca: totalCA, depenses: totalExp };
  }, [sales, expenses]);

  const recentSales = useMemo(() => sales.filter((s) => !s.is_cancelled).slice(0, 15), [sales]);

  return (
    <>
      <PageHeader title="Finance" subtitle={shop.name} />

      <div className="flex flex-wrap gap-2 mb-3">
        {PERIOD_OPTIONS.map((p) => (
          <FilterChip
            key={p.key}
            label={p.label}
            icon={p.icon}
            color="#0D1B2A"
            active={period === p.key}
            onClick={() => {
              if (p.key === 'custom') {
                setShowCalModal(true);
              } else {
                setPeriod(p.key);
                setCustomFrom(null);
                setCustomTo(null);
              }
            }}
          />
        ))}
      </div>

      {period === 'custom' && customFrom ? (
        <div className="flex items-center gap-2 mb-3 bg-success-bg text-emerald rounded-xl px-3 py-2 text-sm">
          <span aria-hidden>📅</span>
          <span className="flex-1 font-medium">
            {fmtDate(customFrom)} → {fmtDate(customTo || customFrom)}
          </span>
          <button type="button" onClick={() => setShowCalModal(true)} className="cursor-pointer" aria-label="Modifier la période">
            ✎
          </button>
          <button
            type="button"
            className="text-muted cursor-pointer"
            aria-label="Retirer la période"
            onClick={() => {
              setPeriod('month');
              setCustomFrom(null);
              setCustomTo(null);
            }}
          >
            ✕
          </button>
        </div>
      ) : null}

      {error ? <div className="mb-3 bg-danger-bg text-danger-text rounded-xl px-3 py-2 text-sm">⚠️ {error}</div> : null}

      {loadProgress && !loading ? (
        <div className="flex items-center gap-2 mb-3 text-sm text-muted">
          <span className="size-4 rounded-full border-2 border-emerald border-t-transparent animate-spin" />
          Calcul sur {loadProgress.loaded} / {loadProgress.total} ventes…
        </div>
      ) : null}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
        <KpiCard icon="🏦" label="Solde" value={formatGnf(computed.solde)} sub="Trésorerie disponible" color="#F59E0B" loading={loading} onPress={() => setModalKpi('solde')} />
        <KpiCard icon="📈" label="Bénéfice" value={formatGnf(computed.benefice)} sub="Vente - Coût achat" color="#16A34A" loading={loading} onPress={() => setModalKpi('benefice')} />
        <KpiCard icon="💰" label="Chiffre d'affaires" value={formatGnf(computed.ca)} sub="Payées + non payées" color="#6366F1" loading={loading} onPress={() => setModalKpi('ca')} />
        <KpiCard icon="💸" label="Dépenses" value={formatGnf(computed.depenses)} sub="Stock + divers" color="#DC2626" loading={loading} onPress={() => setModalKpi('depenses')} />
      </div>

      <div className="grid lg:grid-cols-2 gap-4 items-start">
        <section className="bg-white rounded-2xl border border-border p-4 sm:p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-[15px] font-semibold text-navy">🧾 Historique des ventes</h2>
            <button type="button" onClick={() => setModalKpi('ca')} className="text-sm font-semibold text-emerald cursor-pointer">
              Voir tout ›
            </button>
          </div>
          {loading ? (
            <Spinner />
          ) : recentSales.length === 0 ? (
            <p className="text-sm text-muted text-center py-8">Aucune vente sur cette période</p>
          ) : (
            <div className="divide-y divide-border mt-2">
              {recentSales.map((s, i) => (
                <HistoryItem key={s.id || i} sale={s} onPress={() => navigate(saleDetailPath(s.id))} />
              ))}
            </div>
          )}
        </section>

        <MonthlyChart sales={chartSales} expenses={chartExpenses} />
      </div>

      <p className="text-xs text-muted mt-4">ⓘ Cliquez sur un indicateur pour filtrer, consulter le détail et exporter en PDF.</p>

      <AppModal visible={showCalModal} onClose={() => setShowCalModal(false)} title="📅 Période personnalisée">
        <p className="text-xs text-muted mb-3">Choisissez un intervalle de dates</p>
        <DateRangeFields
          initialFrom={customFrom}
          initialTo={customTo}
          onApply={(f, t) => {
            setCustomFrom(f);
            setCustomTo(t);
            setPeriod('custom');
            setShowCalModal(false);
          }}
          onCancel={() => {
            setShowCalModal(false);
            if (period === 'custom' && !customFrom) setPeriod('month');
          }}
        />
      </AppModal>

      {modalKpi ? (
        <KpiDetailModal
          kpiKey={modalKpi}
          onClose={() => setModalKpi(null)}
          sales={sales}
          expenses={expenses}
          globalPeriod={period}
          globalCustomFrom={customFrom}
          globalCustomTo={customTo}
        />
      ) : null}
    </>
  );
}

export { Finance as FinanceScreen };
