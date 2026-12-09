import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { ROOT } from './projects.js';

const BILLING_FILE = path.join(ROOT, '.manuscript-billing.json');

export const PRICING_PLANS = [
  {
    id: 'free',
    name: 'Free',
    priceMonthly: 0,
    priceYearly: 0,
    billingNote: 'Dauerhaft kostenlos',
    monthlyCredits: 50,
    managedAiIncluded: false,
    byokFree: true,
    highlights: [
      'Vollständiger Word-, LaTeX- & PDF-Editor',
      '50 Starter-Credits pro Monat',
      'Eigene API-Schlüssel (BYOK) & lokales Ollama immer 0 Credits',
      'Alle 12 akademischen Formatvorlagen + eigene Vorlagen',
    ],
  },
  {
    id: 'payg',
    name: 'Pay-as-you-go',
    priceMonthly: 0,
    priceYearly: 0,
    billingNote: '0 € Grundgebühr · kein Abo',
    monthlyCredits: 0,
    managedAiIncluded: true,
    byokFree: true,
    highlights: [
      'Keine monatliche Fixgebühr – nur laden, was du nutzt',
      'Direkter Zugang zu KI-Sprachmodellen (GPT, Claude, Gemini, OpenRouter)',
      'Aufgeladene Credit-Pakete verfallen nie',
      'Frei einstellbarer monatlicher Kostendeckel + BYOK immer 0 Credits',
    ],
  },
  {
    id: 'scholar',
    name: 'Scholar Pro',
    priceMonthly: 12,
    priceYearly: 9,
    billingNote: '12 €/Mo. · 9 €/Mo. bei Jahreszahlung',
    monthlyCredits: 1500,
    managedAiIncluded: true,
    byokFree: true,
    recommended: true,
    highlights: [
      'Direkter Zugang zu allen KI-Sprachmodellen inklusive',
      '1.500 Credits jeden Monat (+ Pay-as-you-go jederzeit zubuchbar)',
      'KI-Recherche mit Google-Suche & Gemini Sprachdiktat',
      'Unbegrenzte Journal-Vorlagen, Snapshots & Pre-Flight-Check',
    ],
  },
  {
    id: 'team',
    name: 'Team / Institut',
    priceMonthly: 29,
    priceYearly: 24,
    billingNote: '29 €/Platz/Mo. · 24 € jährlich',
    monthlyCredits: 5000,
    managedAiIncluded: true,
    byokFree: true,
    highlights: [
      'Direkter Zugang zu allen KI-Sprachmodellen für das gesamte Team',
      '5.000 geteilte Team-Credits pro Monat',
      'Rollen, Aufgabenplanung, Freigabe-Diff & Einreichungs-Meilensteine',
      'Zentrale Kostenübersicht & Instituts-Abrechnung',
    ],
  },
];

export const CREDIT_PACKS = [
  { id: 'pack-500', credits: 500, priceEur: 5, label: '500 Credits', unitPrice: '1,00 Ct / Credit' },
  { id: 'pack-2000', credits: 2000, priceEur: 16, label: '2.000 Credits', unitPrice: '0,80 Ct / Credit', popular: true },
  { id: 'pack-6000', credits: 6000, priceEur: 42, label: '6.000 Credits', unitPrice: '0,70 Ct / Credit' },
];

export const ACTION_COSTS = [
  { id: 'byok', action: 'Eigener API-Key (BYOK) / Lokales Ollama', modelClass: 'Alle eigenen Modelle', credits: 0, note: 'Dauerhaft kostenlos' },
  { id: 'chat_standard', action: 'KI-Chat & Absatz-Überarbeitung', modelClass: 'Gemini Flash / GPT-4o mini / Haiku', credits: 2, note: 'Pro Anfrage' },
  { id: 'chat_search', action: 'KI-Recherche mit Google-Suche & Quellen', modelClass: 'Gemini + Google Search Grounding', credits: 4, note: 'Inkl. Quellenlinks' },
  { id: 'dictation', action: 'Sprachdiktat (Audio-Transkription)', modelClass: 'Gemini 3.5 Transcribe', credits: 3, note: 'Pro Aufnahme' },
  { id: 'translate', action: 'Wissenschaftliche Übersetzung / Stilvarianten', modelClass: 'Managed Sprachmodell', credits: 3, note: 'Pro Passage' },
  { id: 'chat_pro', action: 'Tiefes Fach-Review / Pro-Modelle', modelClass: 'GPT-4o / Claude Sonnet / Gemini Pro', credits: 6, note: 'Pro Anfrage' },
];

function defaultState() {
  return {
    planId: 'free',
    billingCycle: 'monthly',
    creditsBalance: 50,
    packCreditsBalance: 0,
    monthlyCreditsUsed: 0,
    monthlyCapCredits: 1000,
    simulationNotice: 'Konfigurierbare lokale Tarif- und Kostenübersicht (kein echter Zahlungseinzug aktiv).',
    updatedAt: new Date().toISOString(),
    usageLog: [],
  };
}

function loadState() {
  try {
    if (fs.existsSync(BILLING_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(BILLING_FILE, 'utf8'));
      return { ...defaultState(), ...parsed, usageLog: Array.isArray(parsed.usageLog) ? parsed.usageLog.slice(0, 80) : [] };
    }
  } catch {
    // ignore corrupt state
  }
  return defaultState();
}

function saveState(state) {
  state.updatedAt = new Date().toISOString();
  try {
    fs.writeFileSync(BILLING_FILE, JSON.stringify(state, null, 2), 'utf8');
  } catch {
    // ignore write failures in read-only env
  }
  return state;
}

export function getBillingState() {
  const state = loadState();
  const plan = PRICING_PLANS.find((p) => p.id === state.planId) || PRICING_PLANS[0];
  const totalCredits = Math.max(0, Number(state.creditsBalance || 0)) + Math.max(0, Number(state.packCreditsBalance || 0));
  return {
    ...state,
    plan,
    totalCredits,
    plans: PRICING_PLANS,
    creditPacks: CREDIT_PACKS,
    actionCosts: ACTION_COSTS,
  };
}

export function setBillingPlan(planId, billingCycle = 'monthly') {
  const plan = PRICING_PLANS.find((p) => p.id === String(planId || '').trim().toLowerCase());
  if (!plan) throw new Error('Unbekannter Tarif.');
  const state = loadState();
  state.planId = plan.id;
  state.billingCycle = billingCycle === 'yearly' ? 'yearly' : 'monthly';
  if (plan.monthlyCredits > 0 && state.creditsBalance < plan.monthlyCredits) {
    state.creditsBalance = plan.monthlyCredits;
  } else if (plan.id === 'payg' && state.packCreditsBalance === 0 && state.creditsBalance === 50) {
    // Keep existing balance intact when switching to pure pay-as-you-go
  }
  saveState(state);
  return getBillingState();
}

export function addCreditPack(packId) {
  const pack = CREDIT_PACKS.find((p) => p.id === String(packId || '').trim());
  if (!pack) throw new Error('Unbekanntes Credit-Paket.');
  const state = loadState();
  state.packCreditsBalance = Math.max(0, Number(state.packCreditsBalance || 0)) + pack.credits;
  // Purchasing a pack unlocks Pay-as-you-go managed AI if user was on Free
  if (state.planId === 'free') {
    state.planId = 'payg';
  }
  state.usageLog.unshift({
    id: crypto.randomUUID(),
    at: new Date().toISOString(),
    action: `Aufladung: ${pack.label}`,
    provider: 'Pay-as-you-go',
    model: `${pack.priceEur} € (kein Verfall)`,
    mode: 'topup',
    credits: pack.credits,
    tokens: 0,
  });
  state.usageLog = state.usageLog.slice(0, 80);
  saveState(state);
  return getBillingState();
}

export function setMonthlyBudgetCap(capCredits) {
  const n = Math.max(0, Math.min(100000, Math.round(Number(capCredits) || 0)));
  const state = loadState();
  state.monthlyCapCredits = n;
  saveState(state);
  return getBillingState();
}

export function estimateActionCredits(actionType = 'chat_standard', model = '') {
  const m = String(model || '').toLowerCase();
  if (actionType === 'chat_search') return 4;
  if (actionType === 'dictation') return 3;
  if (actionType === 'translate') return 3;
  if (/gpt-4o(?!-mini)|claude-3|claude-4|sonnet|opus|gemini-4-neon|gemini-4-carbon|pro/i.test(m)) return 6;
  return 2;
}

export function recordAiUsage({
  action = 'KI-Anfrage',
  actionType = 'chat_standard',
  provider = 'gemini',
  model = '',
  byok = false,
  tokens = 0,
}) {
  const state = loadState();
  const credits = byok ? 0 : estimateActionCredits(actionType, model);
  if (!byok && credits > 0) {
    let remaining = credits;
    const fromMonthly = Math.min(Math.max(0, Number(state.creditsBalance || 0)), remaining);
    state.creditsBalance = Math.max(0, Number(state.creditsBalance || 0) - fromMonthly);
    remaining -= fromMonthly;
    if (remaining > 0) {
      state.packCreditsBalance = Math.max(0, Number(state.packCreditsBalance || 0) - remaining);
    }
    state.monthlyCreditsUsed = Math.max(0, Number(state.monthlyCreditsUsed || 0)) + credits;
  }
  state.usageLog.unshift({
    id: crypto.randomUUID(),
    at: new Date().toISOString(),
    action: String(action || 'KI-Anfrage').slice(0, 90),
    provider: String(provider || 'ki').slice(0, 40),
    model: String(model || '').slice(0, 60),
    mode: byok ? 'byok' : 'credits',
    credits,
    tokens: Math.max(0, Math.round(Number(tokens) || 0)),
  });
  state.usageLog = state.usageLog.slice(0, 80);
  saveState(state);
  return { credits, mode: byok ? 'byok' : 'credits', totalCredits: state.creditsBalance + state.packCreditsBalance };
}
