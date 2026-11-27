import React, { useEffect, useState } from 'react';
import { Bell, CheckCircle2, HelpCircle, Pencil, Plus, Repeat, Trash2, Volume2, X } from 'lucide-react';
import type { ReminderRecurrence } from '../../shared/types.ts';
import { useApp } from '../contexts/AppContext.tsx';
import { ApiError, apiRequest } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { speakText } from '../lib/speech.ts';

interface ReminderItem {
  id: string;
  category: string;
  title: string;
  message: string;
  scheduled_for: string;
  recurrence_rule?: ReminderRecurrence;
  timezone?: string;
  voice_enabled: number;
  delivery_status: 'scheduled' | 'sent' | 'acknowledged' | 'failed';
  created_by_name?: string;
}

function toLocalDateTimeInputValue(dateInput: Date | string): string {
  const d = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  if (!Number.isFinite(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function getBrowserTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

export function RemindersHelpView({ initialTab = 'reminders' }: { initialTab?: 'reminders' | 'help' }) {
  const { user, settings } = useApp();
  const lang = user?.language ?? 'en';
  const [tab, setTab] = useState<'reminders' | 'help'>(initialTab);
  const [reminders, setReminders] = useState<ReminderItem[]>([]);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('medication');
  const [recurrenceRule, setRecurrenceRule] = useState<ReminderRecurrence>('none');
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [scheduledFor, setScheduledFor] = useState(() => toLocalDateTimeInputValue(new Date(Date.now() + 3600_000)));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    void loadReminders();
  }, []);

  async function loadReminders() {
    try {
      const res = await apiRequest<{ reminders: ReminderItem[] }>('/api/reminders');
      setReminders(res.reminders);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load reminders.');
    }
  }

  function resetForm() {
    setEditingId(null);
    setTitle('');
    setCategory('medication');
    setRecurrenceRule('none');
    setVoiceEnabled(true);
    setScheduledFor(toLocalDateTimeInputValue(new Date(Date.now() + 3600_000)));
  }

  function startEdit(r: ReminderItem) {
    setError(null);
    setEditingId(r.id);
    setCategory(r.category || 'custom');
    setTitle(r.title);
    setRecurrenceRule(r.recurrence_rule || 'none');
    setVoiceEnabled(Boolean(r.voice_enabled));
    setScheduledFor(toLocalDateTimeInputValue(r.scheduled_for));
  }

  async function saveReminder(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const parsedMs = Date.parse(scheduledFor);
    if (!title.trim() || !Number.isFinite(parsedMs)) {
      setError('Please enter a reminder note and a valid date/time.');
      return;
    }

    setSaving(true);
    const timezone = getBrowserTimeZone();
    try {
      if (editingId) {
        await apiRequest(`/api/reminders/${editingId}`, {
          method: 'PATCH',
          body: {
            category,
            title: title.trim(),
            message: title.trim(),
            scheduledFor: new Date(parsedMs).toISOString(),
            recurrenceRule,
            timezone,
            voiceEnabled,
          },
        });
      } else {
        await apiRequest('/api/reminders', {
          method: 'POST',
          body: {
            category,
            title: title.trim(),
            message: title.trim(),
            scheduledFor: new Date(parsedMs).toISOString(),
            recurrenceRule,
            timezone,
            voiceEnabled,
          },
        });
      }
      resetForm();
      await loadReminders();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to save reminder.');
    } finally {
      setSaving(false);
    }
  }

  async function deleteReminder(id: string) {
    setError(null);
    try {
      await apiRequest(`/api/reminders/${id}`, { method: 'DELETE' });
      if (editingId === id) {
        resetForm();
      }
      await loadReminders();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to delete reminder.');
    }
  }

  async function acknowledge(id: string) {
    setError(null);
    try {
      await apiRequest(`/api/reminders/${id}/acknowledge`, { method: 'POST' });
      await loadReminders();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to mark reminder done.');
    }
  }

  function recurrenceLabel(rule?: ReminderRecurrence): string {
    if (rule === 'daily') return t(lang, 'daily');
    if (rule === 'weekly') return t(lang, 'weekly');
    return t(lang, 'oneTime');
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold">
            {tab === 'reminders' ? t(lang, 'reminders') : t(lang, 'helpEmergency')}
          </h1>
          <p className="text-slate-600 dark:text-slate-400">
            {tab === 'reminders'
              ? 'Keep track of medications, water, walks, appointments, and family calls.'
              : 'Simple help whenever you feel stuck or need immediate emergency numbers.'}
          </p>
        </div>

        <div className="flex gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-2xl self-start">
          <button
            type="button"
            onClick={() => setTab('reminders')}
            className={`min-h-[44px] px-4 rounded-xl font-semibold cursor-pointer ${
              tab === 'reminders' ? 'bg-white dark:bg-slate-900 shadow-sm' : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {t(lang, 'reminders')}
          </button>
          <button
            type="button"
            onClick={() => setTab('help')}
            className={`min-h-[44px] px-4 rounded-xl font-semibold cursor-pointer ${
              tab === 'help' ? 'bg-white dark:bg-slate-900 shadow-sm' : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {t(lang, 'helpEmergency')}
          </button>
        </div>
      </div>

      {tab === 'reminders' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 space-y-3">
            {reminders.length === 0 ? (
              <div className="p-6 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                <p className="text-slate-600 dark:text-slate-400">
                  No reminders scheduled yet. Add one on the right or ask an authorized caregiver to schedule reminders.
                </p>
              </div>
            ) : (
              reminders.map((r) => (
                <div
                  key={r.id}
                  className="p-5 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hc-surface flex flex-col gap-3"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Bell className="w-5 h-5 text-[#0F5156] dark:text-teal-400 shrink-0" />
                        <h2 className="font-display text-lg font-bold">{r.title}</h2>
                        <span className="text-xs font-semibold uppercase px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                          {r.category.replace('_', ' ')}
                        </span>
                      </div>
                      <p className="text-sm text-slate-600 dark:text-slate-400 font-mono-nums">
                        {new Date(r.scheduled_for).toLocaleString()} · Status: {r.delivery_status}
                      </p>
                      <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 dark:text-slate-400">
                        <span className="inline-flex items-center gap-1">
                          <Repeat className="w-3.5 h-3.5" />
                          <span>{recurrenceLabel(r.recurrence_rule)}</span>
                        </span>
                        {r.timezone && <span>Timezone: {r.timezone}</span>}
                        <span>{r.voice_enabled ? 'Voice reminder on' : 'Silent reminder'}</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        speakText(`Reminder: ${r.title}. ${r.message}`, {
                          language: lang,
                          speed: settings?.voice_speed ?? 'normal',
                          voiceName: settings?.voice_name,
                        })
                      }
                      className="min-h-[44px] px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 font-semibold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Volume2 className="w-4 h-4" />
                      <span>{t(lang, 'speak')}</span>
                    </button>
                    {r.delivery_status !== 'acknowledged' && (
                      <button
                        type="button"
                        onClick={() => void acknowledge(r.id)}
                        className="min-h-[44px] px-4 rounded-xl bg-[#0F5156] text-white font-semibold flex items-center gap-1.5 cursor-pointer"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        <span>Mark Done</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => startEdit(r)}
                      className="min-h-[44px] px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 font-semibold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Pencil className="w-4 h-4" />
                      <span>{t(lang, 'edit')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void deleteReminder(r.id)}
                      className="min-h-[44px] px-3.5 rounded-xl border border-red-300 text-red-700 dark:text-red-400 font-semibold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                      <span>{t(lang, 'deleteLabel')}</span>
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          <form
            onSubmit={saveReminder}
            className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 hc-surface space-y-4 self-start"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-xl font-bold">
                {editingId ? 'Edit Reminder' : 'Add Reminder'}
              </h2>
              {editingId && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="min-h-[40px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 text-sm font-semibold flex items-center gap-1 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                  <span>{t(lang, 'cancel')}</span>
                </button>
              )}
            </div>

            {error && (
              <div role="alert" className="p-3 rounded-xl bg-red-50 border border-red-300 text-red-900 text-sm">
                {error}
              </div>
            )}

            <div>
              <label htmlFor="rem-cat" className="block text-sm font-semibold mb-1">
                Category
              </label>
              <select
                id="rem-cat"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full min-h-[48px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="medication">{t(lang, 'medication')}</option>
                <option value="water">Drink Water</option>
                <option value="walk">Take a Walk</option>
                <option value="appointment">Appointment</option>
                <option value="call_family">Call Family</option>
                <option value="checkin">Daily Check-in</option>
                <option value="custom">Custom</option>
              </select>
            </div>

            <div>
              <label htmlFor="rem-title" className="block text-sm font-semibold mb-1">
                Reminder Note
              </label>
              <input
                id="rem-title"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={category === 'medication' ? 'e.g. Morning blood pressure tablet' : 'e.g. Drink a glass of water'}
                className="w-full min-h-[48px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>

            <div>
              <label htmlFor="rem-time" className="block text-sm font-semibold mb-1">
                Date &amp; Time ({getBrowserTimeZone()})
              </label>
              <input
                id="rem-time"
                type="datetime-local"
                required
                value={scheduledFor}
                onChange={(e) => setScheduledFor(e.target.value)}
                className="w-full min-h-[48px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>

            <div>
              <label htmlFor="rem-recurrence" className="block text-sm font-semibold mb-1">
                Repeat Schedule
              </label>
              <select
                id="rem-recurrence"
                value={recurrenceRule}
                onChange={(e) => setRecurrenceRule(e.target.value as ReminderRecurrence)}
                className="w-full min-h-[48px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="none">{t(lang, 'oneTime')}</option>
                <option value="daily">{t(lang, 'daily')}</option>
                <option value="weekly">{t(lang, 'weekly')}</option>
              </select>
            </div>

            <label className="flex items-center gap-2.5 min-h-[44px] cursor-pointer">
              <input
                type="checkbox"
                checked={voiceEnabled}
                onChange={(e) => setVoiceEnabled(e.target.checked)}
                className="w-5 h-5 accent-[#0F5156]"
              />
              <span className="text-sm font-semibold">Enable Voice Read-Aloud Reminder</span>
            </label>

            <button
              type="submit"
              disabled={saving}
              className="w-full min-h-[50px] rounded-2xl bg-[#0F5156] hover:bg-[#0c4246] disabled:opacity-60 text-white font-semibold flex items-center justify-center gap-2 cursor-pointer"
            >
              <Plus className="w-5 h-5" />
              <span>{saving ? 'Saving...' : editingId ? 'Update Reminder' : 'Save Reminder'}</span>
            </button>
          </form>
        </div>
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 sm:p-8 hc-surface space-y-5">
          <div className="flex items-start gap-3">
            <HelpCircle className="w-7 h-7 text-[#0F5156] dark:text-teal-400 shrink-0" />
            <div>
              <h2 className="font-display text-2xl font-bold">How Buddy Elder AI Helps You</h2>
              <p className="text-slate-600 dark:text-slate-400">
                Buddy Elder AI is an educational and daily assistance companion—not a hospital, bank, or police service.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-5 rounded-2xl border border-red-300 dark:border-red-800 bg-red-50/50 dark:bg-red-950/30 space-y-2">
              <h3 className="font-display text-lg font-bold">Urgent Physical or Medical Emergency</h3>
              <p>If you feel sudden chest pain, difficulty breathing, or physical danger, call official emergency services immediately:</p>
              <p className="font-mono-nums font-bold text-lg">India: 112 / 108 · US/Canada: 911 · UK: 999</p>
            </div>
            <div className="p-5 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-2">
              <h3 className="font-display text-lg font-bold">Financial or Cyber Fraud Helpline</h3>
              <p>If money was taken or you clicked a scam link, call your bank immediately and report cyber fraud (India Cyber Helpline: 1930).</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
