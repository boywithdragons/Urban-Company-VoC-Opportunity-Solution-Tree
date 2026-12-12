import React from 'react';
import { Search, SlidersHorizontal, CalendarDays, Zap } from 'lucide-react';
import { CHANNELS, METRICS } from '../lib/ost';

const PRESETS = [
  { id: '7d', label: 'Last 7 Days' },
  { id: '14d', label: 'Last 14 Days' },
  { id: '30d', label: 'Last 30 Days' },
  { id: '8w', label: 'Last 8 Weeks' },
  { id: '1y', label: 'Last 1 Year' },
  { id: 'all', label: 'All Time' },
  { id: 'custom', label: 'Custom' }
];

export default function FilterBar({ filters, setFilters, lookbackDays, total, shown, onOpenPipeline }) {
  const set = (k, v) => setFilters(f => ({ ...f, [k]: v }));
  return (
    <div className="bg-white border border-slate-200 rounded-xl shadow-card p-4 space-y-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-800">
          <SlidersHorizontal size={16} className="text-slate-500" />
          Filters & time window
          <span className="text-xs font-normal text-slate-500">({shown} of {total} opportunities in window)</span>
        </div>
        <div className="flex items-center gap-2">
          <div className="text-xs text-slate-500 hidden sm:block">Lookback:</div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold">
            <CalendarDays size={14} />
            {lookbackDays === 'all' ? 'All time' : `Last ${lookbackDays} days`}
          </div>
          <button onClick={onOpenPipeline} className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-violet-200 bg-violet-50 text-violet-700 text-xs font-semibold hover:bg-violet-100">
            <Zap size={14} /> Run live report
          </button>
        </div>
      </div>

      {/* Presets */}
      <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-thin">
        {PRESETS.map(p => (
          <button key={p.id} onClick={() => set('preset', p.id)}
            className={`px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap border transition-colors ${filters.preset === p.id ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'}`}>
            {p.label}
          </button>
        ))}
        {filters.preset === 'custom' && (
          <div className="flex items-center gap-2 ml-1">
            <input type="number" min="1" max="365" value={filters.customValue}
              onChange={e => set('customValue', e.target.value)}
              className="w-20 px-2 py-1.5 rounded-lg border border-slate-200 text-xs" />
            <select value={filters.customUnit} onChange={e => set('customUnit', e.target.value)}
              className="px-2 py-1.5 rounded-lg border border-slate-200 text-xs bg-white">
              <option value="days">Days</option>
              <option value="weeks">Weeks</option>
            </select>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <label className="block">
          <span className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500 mb-1">Target metric</span>
          <select value={filters.metric} onChange={e=>set('metric', e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white">
            <option value="All">All metrics</option>
            {METRICS.map(m => <option key={m} value={m}>{m}</option>)}
          </select>
        </label>
        <label className="block">
          <span className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500 mb-1">Source channel</span>
          <select value={filters.channel} onChange={e=>set('channel', e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white">
            <option value="All">All channels</option>
            {CHANNELS.map(c => <option key={c} value={c}>{c}</option>)}
          </select>
        </label>
        <label className="block">
          <span className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500 mb-1">Confidence</span>
          <select value={filters.confidence} onChange={e=>set('confidence', e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white">
            <option value="All">All levels</option>
            <option value="High">High</option>
            <option value="Medium">Medium</option>
            <option value="Low">Low</option>
          </select>
        </label>
        <label className="block sm:col-span-2 lg:col-span-2">
          <span className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500 mb-1">Search</span>
          <div className="relative">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input value={filters.search} onChange={e=>set('search', e.target.value)} placeholder="Search opportunities, quotes, JTBD..."
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 text-sm" />
          </div>
        </label>
      </div>
    </div>
  );
}
