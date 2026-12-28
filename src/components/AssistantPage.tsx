import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUp,
  Bot,
  Calendar,
  Check,
  CheckCircle2,
  Copy,
  History,
  KeyRound,
  MessageSquarePlus,
  RefreshCw,
  Sparkles,
  Trash2,
  TrendingUp,
  Wallet,
  Wrench,
  X,
} from 'lucide-react';
import type { AiProposedWalletTx, ClientContract, MoneyCategory, MoneyTxType, NavTab } from '../types';
import { useApp } from '../context/AppContext';
import { CfoBriefCard } from './CfoBriefCard';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
  model?: string;
  isError?: boolean;
  retryPrompt?: string;
  proposedAction?: AiProposedWalletTx | null;
  actionStatus?: 'pending' | 'executed' | 'dismissed';
}

interface ChatThread {
  id: string;
  title: string;
  updatedAt: string;
  messages: ChatMessage[];
}

interface AssistantPageProps {
  contracts?: ClientContract[];
  onNavigate?: (tab: NavTab) => void;
}

const STORAGE_KEY = 'marrakechhost_ai_chats_v1';

function loadThreads(): ChatThread[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((t): t is ChatThread => Boolean(t && typeof t === 'object' && Array.isArray((t as ChatThread).messages)))
      .slice(0, 25);
  } catch {
    return [];
  }
}

function saveThreads(threads: ChatThread[]): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(threads.slice(0, 25)));
  } catch {
    // Ignore storage quota errors
  }
}

function renderInlineMarkdown(line: string, keyPrefix: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  const tokenRe = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*\n]+\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let idx = 0;
  while ((match = tokenRe.exec(line)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(line.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push(<strong key={`${keyPrefix}-b-${idx}`}>{token.slice(2, -2)}</strong>);
    } else if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push(
        <code key={`${keyPrefix}-c-${idx}`} className="mh-ai-code-inline">
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      nodes.push(<em key={`${keyPrefix}-i-${idx}`}>{token.slice(1, -1)}</em>);
    }
    lastIndex = match.index + token.length;
    idx += 1;
  }
  if (lastIndex < line.length) {
    nodes.push(line.slice(lastIndex));
  }
  return nodes;
}

/** Zero-XSS safe Markdown renderer using pure React elements */
function renderMarkdown(raw: string): React.ReactNode {
  const lines = raw.replace(/\r\n/g, '\n').split('\n');
  const blocks: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Fenced code block
    if (line.trim().startsWith('```')) {
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i += 1;
      }
      i += 1;
      blocks.push(
        <pre key={`pre-${i}`} className="mh-ai-pre">
          <code>{codeLines.join('\n')}</code>
        </pre>
      );
      continue;
    }

    // Markdown table
    if (
      line.includes('|') &&
      i + 1 < lines.length &&
      /^\|?[\s:-]+\|[\s|:-]+\|?$/.test(lines[i + 1].trim())
    ) {
      const splitRow = (row: string) =>
        row
          .trim()
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((cell) => cell.trim());
      const headers = splitRow(line);
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length && lines[i].includes('|') && lines[i].trim()) {
        rows.push(splitRow(lines[i]));
        i += 1;
      }
      blocks.push(
        <div key={`tbl-${i}`} className="mh-ai-table-wrap">
          <table className="mh-ai-table">
            <thead>
              <tr>
                {headers.map((h, hi) => (
                  <th key={`th-${hi}`}>{renderInlineMarkdown(h, `th-${i}-${hi}`)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, ri) => (
                <tr key={`tr-${ri}`}>
                  {r.map((cell, ci) => (
                    <td key={`td-${ci}`}>{renderInlineMarkdown(cell, `td-${i}-${ri}-${ci}`)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    // Heading
    const headingMatch = /^(#{1,3})\s+(.+)$/.exec(line);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const text = headingMatch[2];
      const cls = level === 1 ? 'mh-ai-h1' : level === 2 ? 'mh-ai-h2' : 'mh-ai-h3';
      blocks.push(
        <div key={`h-${i}`} className={cls}>
          {renderInlineMarkdown(text, `h-${i}`)}
        </div>
      );
      i += 1;
      continue;
    }

    // Blockquote
    if (line.trim().startsWith('> ')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('> ')) {
        quoteLines.push(lines[i].trim().slice(2));
        i += 1;
      }
      blocks.push(
        <blockquote key={`bq-${i}`} className="mh-ai-quote">
          {quoteLines.map((ql, qi) => (
            <div key={qi}>{renderInlineMarkdown(ql, `bq-${i}-${qi}`)}</div>
          ))}
        </blockquote>
      );
      continue;
    }

    // Unordered list
    if (/^\s*[-*•]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*•]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*[-*•]\s+/, ''));
        i += 1;
      }
      blocks.push(
        <ul key={`ul-${i}`} className="mh-ai-list">
          {items.map((it, idx) => (
            <li key={idx}>{renderInlineMarkdown(it, `ul-${i}-${idx}`)}</li>
          ))}
        </ul>
      );
      continue;
    }

    // Ordered list
    if (/^\s*\d+[.)]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*\d+[.)]\s+/, ''));
        i += 1;
      }
      blocks.push(
        <ol key={`ol-${i}`} className="mh-ai-list ordered">
          {items.map((it, idx) => (
            <li key={idx}>{renderInlineMarkdown(it, `ol-${i}-${idx}`)}</li>
          ))}
        </ol>
      );
      continue;
    }

    // Blank line
    if (!line.trim()) {
      i += 1;
      continue;
    }

    // Paragraph
    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !lines[i].trim().startsWith('```') &&
      !lines[i].trim().startsWith('> ') &&
      !/^(#{1,3})\s+/.test(lines[i]) &&
      !/^\s*[-*•]\s+/.test(lines[i]) &&
      !/^\s*\d+[.)]\s+/.test(lines[i])
    ) {
      paraLines.push(lines[i]);
      i += 1;
    }
    blocks.push(
      <p key={`p-${i}`} className="mh-ai-p">
        {paraLines.map((pl, pi) => (
          <React.Fragment key={pi}>
            {pi > 0 && <br />}
            {renderInlineMarkdown(pl, `p-${i}-${pi}`)}
          </React.Fragment>
        ))}
      </p>
    );
  }

  return blocks;
}

const NL_CATEGORIES: Array<{ id: MoneyCategory; fr: string; en: string }> = [
  { id: 'dining', fr: 'Restaurants & Cafés', en: 'Dining & Cafés' },
  { id: 'groceries', fr: 'Courses', en: 'Groceries' },
  { id: 'transport', fr: 'Transport & Essence', en: 'Transport & Fuel' },
  { id: 'bills', fr: 'Factures & Télécom', en: 'Bills & Telecom' },
  { id: 'housing', fr: 'Logement & Loyer', en: 'Housing' },
  { id: 'shopping', fr: 'Shopping', en: 'Shopping' },
  { id: 'health', fr: 'Santé & Sport', en: 'Health' },
  { id: 'subscriptions', fr: 'Abonnements', en: 'Subscriptions' },
  { id: 'taxes', fr: 'Impôts & Taxes', en: 'Taxes' },
  { id: 'family', fr: 'Famille', en: 'Family' },
  { id: 'travel', fr: 'Voyages', en: 'Travel' },
  { id: 'business', fr: 'Business / Pro', en: 'Business' },
  { id: 'marrakechhost', fr: 'MarrakechHost', en: 'MarrakechHost' },
  { id: 'salary', fr: 'Salaire', en: 'Salary' },
  { id: 'freelance', fr: 'Freelance', en: 'Freelance' },
  { id: 'refund', fr: 'Remboursement', en: 'Refund' },
  { id: 'transfer', fr: 'Virement interne', en: 'Transfer' },
  { id: 'other', fr: 'Autre', en: 'Other' },
];

const AiTxConfirmCard: React.FC<{
  action: AiProposedWalletTx;
  status: 'pending' | 'executed' | 'dismissed';
  fr: boolean;
  onConfirm: (edited: AiProposedWalletTx) => Promise<void>;
  onDismiss: () => void;
}> = ({ action, status, fr, onConfirm, onDismiss }) => {
  const { state } = useApp();
  const activeAccounts = (state.moneyAccounts ?? []).filter((a) => !a.isArchived);
  const [draft, setDraft] = useState<AiProposedWalletTx>(action);
  const [saving, setSaving] = useState(false);

  if (status === 'executed') {
    return (
      <div className="mh-ai-action-card done">
        <CheckCircle2 size={15} color="#059669" />
        <span>
          {fr
            ? `Enregistré dans Mon Argent : ${draft.type === 'expense' ? '-' : draft.type === 'income' ? '+' : '⇄ '}${draft.amount} MAD (${draft.title}).`
            : `Saved to My Wallet: ${draft.type === 'expense' ? '-' : draft.type === 'income' ? '+' : '⇄ '}${draft.amount} MAD (${draft.title}).`}
        </span>
      </div>
    );
  }
  if (status === 'dismissed') {
    return (
      <div className="mh-ai-action-card dismissed">
        <span>{fr ? 'Proposition annulée.' : 'Proposal cancelled.'}</span>
      </div>
    );
  }

  const toneColor = draft.type === 'income' ? '#059669' : draft.type === 'expense' ? '#e11d48' : '#4f46e5';
  return (
    <div className="mh-ai-action-card">
      <div className="mh-ai-action-head">
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 800, color: toneColor }}>
          <Wallet size={14} />
          {draft.type === 'income'
            ? fr ? 'Revenu proposé' : 'Proposed Income'
            : draft.type === 'expense'
              ? fr ? 'Dépense proposée' : 'Proposed Expense'
              : fr ? 'Virement proposé' : 'Proposed Transfer'}
        </span>
        <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
          {fr ? 'Vérifiez puis confirmez en 1 clic' : 'Review & confirm in 1 click'}
        </span>
      </div>
      <div className="mh-ai-action-grid">
        <input
          className="input"
          value={draft.title}
          onChange={(e) => setDraft({ ...draft, title: e.target.value })}
          aria-label={fr ? 'Libellé' : 'Title'}
        />
        <input
          type="number"
          step="0.01"
          min="0.01"
          className="input num"
          value={String(draft.amount)}
          onChange={(e) => setDraft({ ...draft, amount: Number(e.target.value) || 0 })}
          aria-label={fr ? 'Montant' : 'Amount'}
        />
        <select
          className="select"
          value={draft.accountId}
          onChange={(e) => setDraft({ ...draft, accountId: e.target.value })}
        >
          {activeAccounts.map((a) => (
            <option key={a.id} value={a.id}>{a.name} ({a.currency})</option>
          ))}
        </select>
        {draft.type === 'transfer' ? (
          <select
            className="select"
            value={draft.toAccountId || ''}
            onChange={(e) => setDraft({ ...draft, toAccountId: e.target.value })}
          >
            {activeAccounts
              .filter((a) => a.id !== draft.accountId)
              .map((a) => (
                <option key={a.id} value={a.id}>→ {a.name} ({a.currency})</option>
              ))}
          </select>
        ) : (
          <select
            className="select"
            value={draft.category}
            onChange={(e) => setDraft({ ...draft, category: e.target.value as MoneyCategory })}
          >
            {NL_CATEGORIES.filter((c) => c.id !== 'transfer').map((c) => (
              <option key={c.id} value={c.id}>{fr ? c.fr : c.en}</option>
            ))}
          </select>
        )}
      </div>
      <div className="mh-ai-action-foot">
        <button type="button" className="btn btn-secondary btn-sm" onClick={onDismiss} disabled={saving}>
          <X size={13} />
          <span>{fr ? 'Annuler' : 'Cancel'}</span>
        </button>
        <button
          type="button"
          className="btn btn-primary btn-sm"
          disabled={saving || draft.amount <= 0 || !draft.accountId || (draft.type === 'transfer' && (!draft.toAccountId || draft.toAccountId === draft.accountId))}
          onClick={async () => {
            setSaving(true);
            try {
              await onConfirm(draft);
            } finally {
              setSaving(false);
            }
          }}
        >
          {saving ? <RefreshCw size={13} className="spin" /> : <CheckCircle2 size={13} />}
          <span>{fr ? 'Confirmer & enregistrer' : 'Confirm & Save'}</span>
        </button>
      </div>
    </div>
  );
};

export const AssistantPage: React.FC<AssistantPageProps> = ({ contracts = [], onNavigate }) => {
  const { state, addMoneyTransaction } = useApp();
  const fr = state.language === 'fr';

  const [threads, setThreads] = useState<ChatThread[]>(() => loadThreads());
  const [activeThreadId, setActiveThreadId] = useState<string>(() => {
    const initial = loadThreads();
    return initial[0]?.id ?? '';
  });
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [status, setStatus] = useState<{
    checked: boolean;
    configured: boolean;
    model: string;
  }>({ checked: false, configured: true, model: 'gemini-3.5-flash-lite' });

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    const checkStatus = async () => {
      try {
        const res = await fetch('/api/admin/portfolio', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({ action: 'assistant.status' }),
        });
        if (!res.ok) return;
        const data = (await res.json()) as { configured?: boolean; model?: string };
        if (!cancelled) {
          setStatus({
            checked: true,
            configured: Boolean(data.configured),
            model: data.model || 'gemini-3.5-flash-lite',
          });
        }
      } catch {
        if (!cancelled) setStatus((prev) => ({ ...prev, checked: true }));
      }
    };
    void checkStatus();
    return () => {
      cancelled = true;
    };
  }, []);

  const activeThread = useMemo(
    () => threads.find((t) => t.id === activeThreadId) ?? null,
    [threads, activeThreadId]
  );

  const messages = activeThread?.messages ?? [];

  const starterPrompts = useMemo(
    () => [
      {
        icon: <Wallet size={15} />,
        title: fr ? 'Logger une dépense par texte' : 'Log expense by text',
        prompt: fr
          ? "J'ai payé 180 DH café et essence avec CIH Bank Principal"
          : 'I spent 180 MAD on coffee and gas with CIH Bank Principal',
      },
      {
        icon: <TrendingUp size={15} />,
        title: fr ? 'Brief CFO de la semaine' : 'Weekly CFO brief',
        prompt: fr
          ? 'Fais-moi mon Brief CFO de la semaine : profit par bien, versements Airbnb en attente, factures à venir, fuites de dépenses et 3 actions concrètes.'
          : 'Give me my Weekly CFO Brief: profit per property, pending Airbnb payouts, upcoming bills, spending leaks, and 3 concrete moves.',
      },
      {
        icon: <Calendar size={15} />,
        title: fr ? 'Mes séjours & dispos' : 'Stays & availability',
        prompt: fr
          ? 'Quels sont mes prochains séjours confirmés et quels logements sont actuellement libres ?'
          : 'What are my upcoming confirmed stays and which properties are currently free?',
      },
      {
        icon: <Wrench size={15} />,
        title: fr ? 'Message WhatsApp client' : 'Guest WhatsApp draft',
        prompt: fr
          ? 'Rédige un message WhatsApp professionnel et chaleureux pour envoyer les instructions d’arrivée (check-in 15h, adresse Google Maps, Wi-Fi) à un voyageur MarrakechHost.'
          : 'Draft a warm, professional WhatsApp message with check-in instructions (3 PM, Google Maps link, Wi-Fi) for a MarrakechHost guest.',
      },
    ],
    [fr]
  );

  const persistThreads = (next: ChatThread[]) => {
    setThreads(next);
    saveThreads(next);
  };

  const scrollToBottom = () => {
    window.setTimeout(() => {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }, 40);
  };

  const createNewThread = () => {
    setActiveThreadId('');
    setInput('');
    setHistoryOpen(false);
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.focus();
    }
  };

  const deleteThread = (id: string) => {
    const next = threads.filter((t) => t.id !== id);
    persistThreads(next);
    if (activeThreadId === id) {
      setActiveThreadId(next[0]?.id ?? '');
    }
  };

  const sendMessage = async (rawText: string) => {
    const text = rawText.trim();
    if (!text || sending) return;

    const nowIso = new Date().toISOString();
    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text,
      timestamp: nowIso,
    };

    let targetId = activeThreadId;
    let baseMessages: ChatMessage[] = [];
    let updatedThreads: ChatThread[];

    if (targetId && threads.some((t) => t.id === targetId)) {
      const existing = threads.find((t) => t.id === targetId)!;
      baseMessages = existing.messages.filter((m) => !m.isError);
      updatedThreads = [
        {
          ...existing,
          updatedAt: nowIso,
          messages: [...existing.messages, userMsg],
        },
        ...threads.filter((t) => t.id !== targetId),
      ];
    } else {
      targetId = `chat-${Date.now()}`;
      const newThread: ChatThread = {
        id: targetId,
        title: text.slice(0, 48) + (text.length > 48 ? '…' : ''),
        updatedAt: nowIso,
        messages: [userMsg],
      };
      updatedThreads = [newThread, ...threads];
      setActiveThreadId(targetId);
    }

    persistThreads(updatedThreads);
    setInput('');
    setSending(true);
    setHistoryOpen(false);
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
    scrollToBottom();

    const historyPayload = baseMessages.slice(-14).map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      text: m.text,
    }));

    try {
      const res = await fetch('/api/admin/portfolio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          action: 'assistant.chat',
          data: {
            message: text,
            language: state.language,
            history: historyPayload,
          },
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        reply?: string;
        model?: string;
        message?: string;
        error?: string;
        configured?: boolean;
        proposedAction?: AiProposedWalletTx | null;
      };

      if (!res.ok || !json.reply) {
        if (json.error === 'not_configured') {
          setStatus((prev) => ({ ...prev, checked: true, configured: false }));
        }
        const errMsg: ChatMessage = {
          id: `e-${Date.now()}`,
          role: 'assistant',
          text:
            json.message ||
            (fr
              ? 'Impossible de générer une réponse Gemini pour le moment.'
              : 'Could not get a Gemini reply right now.'),
          timestamp: new Date().toISOString(),
          isError: true,
          retryPrompt: text,
        };
        setThreads((prev) => {
          const next = prev.map((t) =>
            t.id === targetId
              ? { ...t, updatedAt: new Date().toISOString(), messages: [...t.messages, errMsg] }
              : t
          );
          saveThreads(next);
          return next;
        });
        scrollToBottom();
        return;
      }

      if (json.model) {
        setStatus({ checked: true, configured: true, model: json.model });
      }
      const aiMsg: ChatMessage = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        text: json.reply,
        model: json.model,
        timestamp: new Date().toISOString(),
        proposedAction: json.proposedAction ?? null,
        actionStatus: json.proposedAction ? 'pending' : undefined,
      };
      setThreads((prev) => {
        const next = prev.map((t) =>
          t.id === targetId
            ? { ...t, updatedAt: new Date().toISOString(), messages: [...t.messages, aiMsg] }
            : t
        );
        saveThreads(next);
        return next;
      });
      scrollToBottom();
    } catch {
      const errMsg: ChatMessage = {
        id: `e-${Date.now()}`,
        role: 'assistant',
        text: fr ? 'Erreur réseau. Vérifiez votre connexion et réessayez.' : 'Network error. Please retry.',
        timestamp: new Date().toISOString(),
        isError: true,
        retryPrompt: text,
      };
      setThreads((prev) => {
        const next = prev.map((t) =>
          t.id === targetId
            ? { ...t, updatedAt: new Date().toISOString(), messages: [...t.messages, errMsg] }
            : t
        );
        saveThreads(next);
        return next;
      });
      scrollToBottom();
    } finally {
      setSending(false);
    }
  };

  const updateMsgActionStatus = (threadId: string, msgId: string, nextStatus: 'executed' | 'dismissed') => {
    setThreads((prev) => {
      const next = prev.map((t) =>
        t.id === threadId
          ? {
              ...t,
              messages: t.messages.map((m) => (m.id === msgId ? { ...m, actionStatus: nextStatus } : m)),
            }
          : t
      );
      saveThreads(next);
      return next;
    });
  };

  const handleConfirmProposedAction = async (msgId: string, edited: AiProposedWalletTx) => {
    const ok = await addMoneyTransaction({
      type: edited.type as MoneyTxType,
      accountId: edited.accountId,
      toAccountId: edited.type === 'transfer' ? edited.toAccountId || null : null,
      category: edited.type === 'transfer' ? 'transfer' : (edited.category as MoneyCategory),
      title: edited.title.trim() || edited.category,
      amount: edited.amount,
      status: edited.status || 'completed',
      date: edited.date,
      month: edited.date.slice(0, 7),
      merchant: edited.merchant || '',
      notes: edited.notes || (fr ? 'Ajouté via Gemini IA' : 'Logged via Gemini AI'),
    });
    if (ok && activeThreadId) {
      updateMsgActionStatus(activeThreadId, msgId, 'executed');
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void sendMessage(input);
    }
  };

  const handleTextareaChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setInput(e.target.value);
    e.target.style.height = 'auto';
    e.target.style.height = `${Math.min(160, e.target.scrollHeight)}px`;
  };

  const copyReply = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <div className="mh-ai-shell">
      {/* Left Conversations Sidebar */}
      <aside className={`mh-ai-sidebar ${historyOpen ? 'open' : ''}`}>
        <div className="mh-ai-sidebar-top">
          <button type="button" className="mh-ai-new-btn" onClick={createNewThread}>
            <MessageSquarePlus size={15} />
            <span>{fr ? 'Nouvelle discussion' : 'New chat'}</span>
          </button>
          <button
            type="button"
            className="icon-btn mh-ai-mobile-close"
            onClick={() => setHistoryOpen(false)}
            aria-label={fr ? 'Fermer' : 'Close'}
          >
            <X size={16} />
          </button>
        </div>

        <div className="mh-ai-thread-section">
          <div className="mh-ai-section-label">
            {fr ? 'HISTORIQUE' : 'HISTORY'}
          </div>
          {threads.length === 0 ? (
            <div className="mh-ai-empty-history">
              {fr ? 'Vos conversations apparaîtront ici.' : 'Your chats will appear here.'}
            </div>
          ) : (
            <div className="mh-ai-thread-list">
              {threads.map((t) => (
                <div
                  key={t.id}
                  className={`mh-ai-thread-item ${t.id === activeThreadId ? 'active' : ''}`}
                >
                  <button
                    type="button"
                    className="mh-ai-thread-btn"
                    onClick={() => {
                      setActiveThreadId(t.id);
                      setHistoryOpen(false);
                    }}
                  >
                    <span>{t.title}</span>
                  </button>
                  <button
                    type="button"
                    className="mh-ai-thread-del"
                    onClick={() => deleteThread(t.id)}
                    aria-label={fr ? 'Supprimer' : 'Delete'}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="mh-ai-sidebar-foot">
          <div className="mh-ai-privacy-note">
            <Sparkles size={12} color="#FF385C" />
            <span>
              {fr
                ? 'Connecté à vos données (logements, prix, contrats) — zéro CIN/passeport envoyé.'
                : 'Live portfolio context — zero guest ID docs sent.'}
            </span>
          </div>
        </div>
      </aside>

      {historyOpen && (
        <div
          className="mh-ai-backdrop"
          onClick={() => setHistoryOpen(false)}
        />
      )}

      {/* Main Chat Panel */}
      <section className="mh-ai-main">
        {/* Top Bar */}
        <header className="mh-ai-topbar">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
            <button
              type="button"
              className="icon-btn mh-ai-history-toggle"
              onClick={() => setHistoryOpen(true)}
              aria-label={fr ? 'Historique' : 'History'}
            >
              <History size={16} />
            </button>
            <div className="mh-ai-brand-icon">
              <Bot size={18} />
            </div>
            <div style={{ minWidth: 0 }}>
              <div className="mh-ai-title">MarrakechHost AI</div>
              <div className="mh-ai-subtitle">
                {status.configured ? (
                  <>
                    <span className="mh-ai-status-dot ok" />
                    <span>{fr ? 'Gemini connecté · données en direct' : 'Gemini connected · live data'}</span>
                  </>
                ) : (
                  <>
                    <span className="mh-ai-status-dot warn" />
                    <span>{fr ? 'Clé GEMINI_API_KEY requise' : 'GEMINI_API_KEY required'}</span>
                  </>
                )}
              </div>
            </div>
          </div>

          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <span className="mh-ai-model-chip mono">{status.model}</span>
            {messages.length > 0 && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={createNewThread}
              >
                <MessageSquarePlus size={13} />
                <span>{fr ? 'Nouveau' : 'New'}</span>
              </button>
            )}
          </div>
        </header>

        {/* Missing Key Banner */}
        {status.checked && !status.configured && (
          <div className="mh-ai-setup-banner">
            <KeyRound size={17} style={{ flexShrink: 0, marginTop: 1 }} />
            <div>
              <strong>
                {fr
                  ? 'Activez Gemini gratuitement (2 minutes, sans carte bancaire)'
                  : 'Activate Gemini for free (2 minutes, no card required)'}
              </strong>
              <div>
                {fr
                  ? '1. Créez une clé sur aistudio.google.com/apikey  ·  2. Ajoutez GEMINI_API_KEY dans Vercel → Settings → Environment Variables (Production) puis redéployez.'
                  : '1. Create a key at aistudio.google.com/apikey  ·  2. Add GEMINI_API_KEY in Vercel → Settings → Environment Variables (Production) and redeploy.'}
              </div>
            </div>
          </div>
        )}

        {/* Messages Stream */}
        <div className="mh-ai-stream">
          {messages.length === 0 ? (
            <div className="mh-ai-welcome">
              <div className="mh-ai-welcome-icon">
                <Sparkles size={26} />
              </div>
              <h2>
                {fr
                  ? 'Que voulez-vous optimiser aujourd’hui ?'
                  : 'How can I help manage MarrakechHost today?'}
              </h2>
              <p>
                {fr
                  ? 'Posez n’importe quelle question sur vos revenus, vos frais Airbnb, vos dates disponibles, vos dépenses ou rédigez vos messages clients en 1 seconde.'
                  : 'Ask anything about your revenue, Airbnb fees, calendar availability, expenses, or draft guest messages instantly.'}
              </p>

              <CfoBriefCard
                contracts={contracts}
                onAskGemini={(prompt) => void sendMessage(prompt)}
                onOpenWallet={onNavigate ? () => onNavigate('wallet') : undefined}
              />

              <div className="mh-ai-starters">
                {starterPrompts.map((s) => (
                  <button
                    key={s.title}
                    type="button"
                    className="mh-ai-starter-card"
                    onClick={() => void sendMessage(s.prompt)}
                  >
                    <div className="mh-ai-starter-icon">{s.icon}</div>
                    <div>
                      <strong>{s.title}</strong>
                      <span>{s.prompt}</span>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="mh-ai-messages">
              {messages.map((msg) => (
                <div key={msg.id} className={`mh-ai-row ${msg.role}`}>
                  {msg.role === 'assistant' && (
                    <div className={`mh-ai-msg-avatar ${msg.isError ? 'err' : ''}`}>
                      {msg.isError ? <AlertTriangle size={15} /> : <Sparkles size={15} />}
                    </div>
                  )}

                  <div className={`mh-ai-bubble ${msg.role} ${msg.isError ? 'error' : ''}`}>
                    {msg.role === 'user' ? (
                      <div style={{ whiteSpace: 'pre-wrap' }}>{msg.text}</div>
                    ) : (
                      <div className="mh-ai-md">{renderMarkdown(msg.text)}</div>
                    )}

                    {msg.role === 'assistant' && msg.proposedAction && (
                      <AiTxConfirmCard
                        action={msg.proposedAction}
                        status={msg.actionStatus || 'pending'}
                        fr={fr}
                        onConfirm={(edited) => handleConfirmProposedAction(msg.id, edited)}
                        onDismiss={() => {
                          if (activeThreadId) updateMsgActionStatus(activeThreadId, msg.id, 'dismissed');
                        }}
                      />
                    )}

                    <div className="mh-ai-bubble-foot">
                      {msg.role === 'assistant' && !msg.isError && (
                        <button
                          type="button"
                          className="mh-ai-copy-btn"
                          onClick={() => void copyReply(msg.id, msg.text)}
                        >
                          {copiedId === msg.id ? <Check size={12} /> : <Copy size={12} />}
                          <span>{copiedId === msg.id ? (fr ? 'Copié' : 'Copied') : fr ? 'Copier' : 'Copy'}</span>
                        </button>
                      )}
                      {msg.isError && msg.retryPrompt && (
                        <button
                          type="button"
                          className="mh-ai-copy-btn retry"
                          onClick={() => void sendMessage(msg.retryPrompt!)}
                        >
                          <RefreshCw size={12} />
                          <span>{fr ? 'Réessayer' : 'Retry'}</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}

              {sending && (
                <div className="mh-ai-row assistant">
                  <div className="mh-ai-msg-avatar">
                    <Sparkles size={15} />
                  </div>
                  <div className="mh-ai-bubble assistant typing">
                    <span className="mh-ai-typing-dot" />
                    <span className="mh-ai-typing-dot" />
                    <span className="mh-ai-typing-dot" />
                  </div>
                </div>
              )}
              <div ref={bottomRef} />
            </div>
          )}
        </div>

        {/* Composer */}
        <form
          className="mh-ai-composer-wrap"
          onSubmit={(e) => {
            e.preventDefault();
            void sendMessage(input);
          }}
        >
          <div className="mh-ai-composer">
            <textarea
              ref={textareaRef}
              id="assistant-input"
              rows={1}
              className="mh-ai-textarea"
              placeholder={
                fr
                  ? 'Écrivez votre message à MarrakechHost AI...'
                  : 'Ask MarrakechHost AI anything...'
              }
              value={input}
              onChange={handleTextareaChange}
              onKeyDown={handleKeyDown}
              disabled={sending}
            />
            <button
              type="submit"
              className="mh-ai-send-btn"
              disabled={!input.trim() || sending}
              aria-label={fr ? 'Envoyer' : 'Send'}
            >
              {sending ? <RefreshCw size={16} className="spin" /> : <ArrowUp size={17} />}
            </button>
          </div>
          <div className="mh-ai-composer-hint">
            {fr
              ? 'Entrée pour envoyer · Maj+Entrée pour nouvelle ligne · Vos photos CIN/passeport ne sont jamais partagées.'
              : 'Enter to send · Shift+Enter for new line · Guest ID docs are never shared with AI.'}
          </div>
        </form>
      </section>
    </div>
  );
};
