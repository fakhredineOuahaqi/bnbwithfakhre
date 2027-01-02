import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUp,
  Bot,
  Calendar,
  Check,
  Copy,
  FileSignature,
  History,
  KeyRound,
  Maximize2,
  MessageSquarePlus,
  Mic,
  MicOff,
  Minimize2,
  RefreshCw,
  Sparkles,
  Trash2,
  TrendingUp,
  Wallet,
  X,
} from 'lucide-react';
import type {
  AiProposedAction,
  ClientContract,
  ContractDraftInput,
  NavTab,
} from '../types';
import { useApp } from '../context/AppContext';
import { tr } from '../utils/i18n';
import { CfoBriefCard } from './CfoBriefCard';
import { AiActionCard, type AiActionResultMeta } from './AiActionCards';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
  model?: string;
  isError?: boolean;
  retryPrompt?: string;
  proposedAction?: AiProposedAction | null;
  proposedActions?: AiProposedAction[];
  actionStatuses?: Record<number, 'pending' | 'executed' | 'dismissed'>;
  actionResults?: Record<number, AiActionResultMeta>;
  // Backward-compat with v1 saved threads
  actionStatus?: 'pending' | 'executed' | 'dismissed';
}

interface ChatThread {
  id: string;
  title: string;
  updatedAt: string;
  messages: ChatMessage[];
}

export interface AssistantPageProps {
  mode?: 'page' | 'drawer';
  activeTab?: NavTab;
  contracts?: ClientContract[];
  onNavigate?: (tab: NavTab, subTab?: string) => void;
  onOpenContractDraft?: (draft: ContractDraftInput) => void;
  onRefreshHub?: () => Promise<void>;
  onPreviewContract?: (shareToken: string) => void;
  onNotify?: (kind: 'ok' | 'err', text: string) => void;
  onClose?: () => void;
  onExpandToPage?: () => void;
}

const STORAGE_KEY = 'marrakechhost_ai_chats_v1';
const ACTIVE_THREAD_KEY = 'marrakechhost_ai_active_v1';
const SYNC_EVENT = 'mh-ai-threads-sync';

const TAB_LABELS_FR: Record<string, string> = {
  overview: 'Tableau de bord',
  properties: 'Logements',
  calendar: 'Calendrier',
  reservations: 'Réservations',
  contracts: 'Contrats',
  tenants: 'Voyageurs',
  clients: 'Messages',
  financials: 'Finances',
  wallet: 'Mon Argent',
  maintenance: 'Maintenance',
  assistant: 'Assistant IA',
  admin: 'Profil',
};

const TAB_LABELS_EN: Record<string, string> = {
  overview: 'Overview',
  properties: 'Properties',
  calendar: 'Calendar',
  reservations: 'Reservations',
  contracts: 'Contracts',
  tenants: 'Guests',
  clients: 'Messages',
  financials: 'Financials',
  wallet: 'My Wallet',
  maintenance: 'Maintenance',
  assistant: 'AI Assistant',
  admin: 'Profile',
};

const TAB_LABELS_AR: Record<string, string> = {
  overview: 'لوحة التحكم',
  properties: 'العقارات',
  calendar: 'التقويم',
  reservations: 'الحجوزات',
  contracts: 'العقود',
  tenants: 'الضيوف',
  clients: 'الرسائل',
  financials: 'المالية',
  wallet: 'محفظتي',
  maintenance: 'الصيانة',
  assistant: 'المساعد الذكي',
  admin: 'الملف الشخصي',
};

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

function loadActiveThreadId(fallback: string): string {
  try {
    return window.localStorage.getItem(ACTIVE_THREAD_KEY) || fallback;
  } catch {
    return fallback;
  }
}

function saveThreads(threads: ChatThread[], activeId?: string): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(threads.slice(0, 25)));
    if (activeId !== undefined) {
      window.localStorage.setItem(ACTIVE_THREAD_KEY, activeId);
    }
    window.dispatchEvent(new CustomEvent(SYNC_EVENT));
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

    if (!line.trim()) {
      i += 1;
      continue;
    }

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

function getActionsForMessage(msg: ChatMessage): AiProposedAction[] {
  if (Array.isArray(msg.proposedActions) && msg.proposedActions.length > 0) {
    return msg.proposedActions;
  }
  if (msg.proposedAction) return [msg.proposedAction];
  return [];
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
}

function getSpeechCtor(): (new () => SpeechRecognitionLike) | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

export const AssistantPage: React.FC<AssistantPageProps> = ({
  mode = 'page',
  activeTab = 'overview',
  contracts = [],
  onNavigate,
  onOpenContractDraft,
  onRefreshHub,
  onPreviewContract,
  onNotify,
  onClose,
  onExpandToPage,
}) => {
  const { state } = useApp();
  const lang = state.language;
  const isDrawer = mode === 'drawer';

  const [threads, setThreads] = useState<ChatThread[]>(() => loadThreads());
  const [activeThreadId, setActiveThreadId] = useState<string>(() => {
    const initial = loadThreads();
    const saved = loadActiveThreadId(initial[0]?.id ?? '');
    return initial.some((t) => t.id === saved) ? saved : initial[0]?.id ?? '';
  });
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [listening, setListening] = useState(false);
  const [status, setStatus] = useState<{
    checked: boolean;
    configured: boolean;
    model: string;
  }>({ checked: false, configured: true, model: 'gemini-3.5-flash-lite' });

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const speechSupported = useMemo(() => Boolean(getSpeechCtor()), []);

  useEffect(() => {
    const onSync = () => {
      const latest = loadThreads();
      setThreads(latest);
      const savedId = loadActiveThreadId(latest[0]?.id ?? '');
      if (savedId && latest.some((t) => t.id === savedId)) {
        setActiveThreadId(savedId);
      }
    };
    window.addEventListener(SYNC_EVENT, onSync);
    return () => window.removeEventListener(SYNC_EVENT, onSync);
  }, []);

  useEffect(() => {
    if (isDrawer) {
      window.setTimeout(() => textareaRef.current?.focus(), 140);
    }
  }, [isDrawer]);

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
        icon: <FileSignature size={14} />,
        title: tr(lang, 'Créer un contrat / réservation', 'Create contract / booking', 'إنشاء عقد / حجز'),
        prompt: tr(
          lang,
          'Prépare un contrat pour un séjour de 3 nuits à partir de demain sur mon logement principal',
          'Prepare a 3-night stay contract starting tomorrow for my main property',
          'جهّز عقد إقامة لثلاث ليالٍ بدءًا من الغد لعقاري الرئيسي'
        ),
      },
      {
        icon: <Calendar size={14} />,
        title: tr(lang, 'Dispos & prochains séjours', 'Availability & upcoming stays', 'التوفر والإقامات القادمة'),
        prompt: tr(
          lang,
          'Quels sont mes prochains séjours, les KYC à vérifier et les dates libres ce mois-ci ?',
          'What are my upcoming stays, pending KYC reviews, and open dates this month?',
          'ما هي إقاماتي القادمة وطلبات التحقق من الهوية المعلّقة والتواريخ المتاحة هذا الشهر؟'
        ),
      },
      {
        icon: <Wallet size={14} />,
        title: tr(lang, 'Logger dépense / virement', 'Log expense / transfer', 'تسجيل مصروف / تحويل'),
        prompt: tr(
          lang,
          "J'ai payé 180 DH café et essence avec CIH Bank Principal",
          'I spent 180 MAD on coffee and gas with CIH Bank Principal',
          'دفعت 180 درهمًا على القهوة والوقود من حساب CIH Bank Principal'
        ),
      },
      {
        icon: <TrendingUp size={14} />,
        title: tr(lang, 'Brief CFO complet', 'Full CFO brief', 'ملخص مالي شامل'),
        prompt: tr(
          lang,
          'Fais-moi un bilan complet : profit par logement, versements en attente, factures à payer et 3 actions prioritaires.',
          'Give me a full summary: profit per property, pending payouts, due bills, and 3 priority moves.',
          'أعطني ملخصًا شاملاً: الربح لكل عقار، الدفعات المعلّقة، الفواتير المستحقة، و3 إجراءات ذات أولوية.'
        ),
      },
    ],
    [lang]
  );

  const persistThreads = (next: ChatThread[], nextActiveId?: string) => {
    setThreads(next);
    saveThreads(next, nextActiveId);
  };

  const scrollToBottom = () => {
    window.setTimeout(() => {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }, 50);
  };

  const createNewThread = () => {
    setActiveThreadId('');
    setInput('');
    setHistoryOpen(false);
    try {
      window.localStorage.setItem(ACTIVE_THREAD_KEY, '');
    } catch {
      // ignore
    }
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.focus();
    }
  };

  const deleteThread = (id: string) => {
    const next = threads.filter((t) => t.id !== id);
    const nextActive = activeThreadId === id ? next[0]?.id ?? '' : activeThreadId;
    setActiveThreadId(nextActive);
    persistThreads(next, nextActive);
  };

  const toggleVoice = () => {
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }
    const Ctor = getSpeechCtor();
    if (!Ctor) return;
    try {
      const rec = new Ctor();
      rec.lang = lang === 'ar' ? 'ar-MA' : lang === 'fr' ? 'fr-FR' : 'en-US';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (e) => {
        const transcript = e.results?.[0]?.[0]?.transcript || '';
        if (transcript) {
          setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
        }
      };
      rec.onerror = () => setListening(false);
      rec.onend = () => setListening(false);
      recognitionRef.current = rec;
      setListening(true);
      rec.start();
    } catch {
      setListening(false);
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
        title: text.slice(0, 44) + (text.length > 44 ? '…' : ''),
        updatedAt: nowIso,
        messages: [userMsg],
      };
      updatedThreads = [newThread, ...threads];
      setActiveThreadId(targetId);
    }

    persistThreads(updatedThreads, targetId);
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
            currentTab: activeTab,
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
        proposedAction?: AiProposedAction | null;
        proposedActions?: AiProposedAction[];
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
            tr(
              lang,
              'Impossible de générer une réponse Gemini pour le moment.',
              'Could not get a Gemini reply right now.',
              'تعذّر الحصول على رد من Gemini حاليًا.'
            ),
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
          saveThreads(next, targetId);
          return next;
        });
        scrollToBottom();
        return;
      }

      if (json.model) {
        setStatus({ checked: true, configured: true, model: json.model });
      }
      const actionsList =
        Array.isArray(json.proposedActions) && json.proposedActions.length > 0
          ? json.proposedActions
          : json.proposedAction
            ? [json.proposedAction]
            : [];

      const aiMsg: ChatMessage = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        text: json.reply,
        model: json.model,
        timestamp: new Date().toISOString(),
        proposedActions: actionsList,
        proposedAction: actionsList[0] ?? null,
        actionStatuses: {},
        actionResults: {},
      };
      setThreads((prev) => {
        const next = prev.map((t) =>
          t.id === targetId
            ? { ...t, updatedAt: new Date().toISOString(), messages: [...t.messages, aiMsg] }
            : t
        );
        saveThreads(next, targetId);
        return next;
      });
      scrollToBottom();

      // Safe auto-navigation when user explicitly asked to open/go to a page
      const autoNav = actionsList.find((a) => a.kind === 'navigate' && a.auto);
      if (autoNav && autoNav.kind === 'navigate' && onNavigate) {
        onNavigate(autoNav.tab, autoNav.subTab);
      }
    } catch {
      const errMsg: ChatMessage = {
        id: `e-${Date.now()}`,
        role: 'assistant',
        text: tr(
          lang,
          'Erreur réseau. Vérifiez votre connexion et réessayez.',
          'Network error. Please retry.',
          'خطأ في الشبكة. تحقق من اتصالك وأعد المحاولة.'
        ),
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
        saveThreads(next, targetId);
        return next;
      });
      scrollToBottom();
    } finally {
      setSending(false);
    }
  };

  const updateActionState = (
    threadId: string,
    msgId: string,
    actionIdx: number,
    nextStatus: 'executed' | 'dismissed',
    meta?: AiActionResultMeta
  ) => {
    setThreads((prev) => {
      const next = prev.map((t) =>
        t.id === threadId
          ? {
              ...t,
              messages: t.messages.map((m) =>
                m.id === msgId
                  ? {
                      ...m,
                      actionStatus: actionIdx === 0 ? nextStatus : m.actionStatus,
                      actionStatuses: { ...(m.actionStatuses ?? {}), [actionIdx]: nextStatus },
                      actionResults: meta
                        ? { ...(m.actionResults ?? {}), [actionIdx]: meta }
                        : m.actionResults,
                    }
                  : m
              ),
            }
          : t
      );
      saveThreads(next, threadId);
      return next;
    });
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
    e.target.style.height = `${Math.min(132, e.target.scrollHeight)}px`;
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

  const currentTabLabel =
    (lang === 'ar' ? TAB_LABELS_AR : lang === 'fr' ? TAB_LABELS_FR : TAB_LABELS_EN)[activeTab] ||
    activeTab;

  const mainChatPanel = (
    <section className={`mh-ai-main ${isDrawer ? 'drawer' : ''}`}>
      {/* Header */}
      <header className={`mh-ai-topbar ${isDrawer ? 'drawer' : ''}`}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 9, minWidth: 0 }}>
          {!isDrawer && (
            <button
              type="button"
              className="icon-btn mh-ai-history-toggle"
              onClick={() => setHistoryOpen(true)}
              aria-label={tr(lang, 'Historique', 'History', 'السجل')}
            >
              <History size={16} />
            </button>
          )}
          <div className={`mh-ai-brand-icon ${isDrawer ? 'sm' : ''}`}>
            <Bot size={isDrawer ? 16 : 18} />
          </div>
          <div style={{ minWidth: 0 }}>
            <div className="mh-ai-title">
              MarrakechHost AI
              {isDrawer && <span className="mh-ai-ctx-pill">{currentTabLabel}</span>}
            </div>
            <div className="mh-ai-subtitle">
              {status.configured ? (
                <>
                  <span className="mh-ai-status-dot ok" />
                  <span>
                    {tr(
                      lang,
                      'En ligne · actions actives',
                      'Online · actions ready',
                      'متصل · الإجراءات جاهزة'
                    )}
                  </span>
                </>
              ) : (
                <>
                  <span className="mh-ai-status-dot warn" />
                  <span>
                    {tr(
                      lang,
                      'GEMINI_API_KEY requise',
                      'GEMINI_API_KEY required',
                      'مطلوب GEMINI_API_KEY'
                    )}
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
          {!isDrawer && <span className="mh-ai-model-chip mono" dir="ltr">{status.model}</span>}
          {isDrawer && (
            <button
              type="button"
              className="icon-btn"
              onClick={() => setHistoryOpen((v) => !v)}
              title={tr(lang, 'Historique', 'History', 'السجل')}
              aria-label={tr(lang, 'Historique', 'History', 'السجل')}
            >
              <History size={15} />
            </button>
          )}
          <button
            type="button"
            className={isDrawer ? 'icon-btn' : 'btn btn-secondary btn-sm'}
            onClick={createNewThread}
            title={tr(lang, 'Nouvelle discussion', 'New chat', 'محادثة جديدة')}
            aria-label={tr(lang, 'Nouvelle discussion', 'New chat', 'محادثة جديدة')}
          >
            <MessageSquarePlus size={isDrawer ? 15 : 13} />
            {!isDrawer && <span>{tr(lang, 'Nouveau', 'New', 'جديد')}</span>}
          </button>
          {isDrawer && onExpandToPage && (
            <button
              type="button"
              className="icon-btn"
              onClick={onExpandToPage}
              title={tr(lang, 'Plein écran', 'Full view', 'ملء الشاشة')}
              aria-label={tr(lang, 'Plein écran', 'Full view', 'ملء الشاشة')}
            >
              <Maximize2 size={14} />
            </button>
          )}
          {isDrawer && onClose && (
            <button
              type="button"
              className="icon-btn"
              onClick={onClose}
              title={tr(lang, 'Réduire', 'Minimize', 'تصغير')}
              aria-label={tr(lang, 'Réduire', 'Minimize', 'تصغير')}
            >
              <Minimize2 size={15} />
            </button>
          )}
        </div>
      </header>

      {/* Drawer Thread History Popover */}
      {isDrawer && historyOpen && (
        <div className="mh-ai-drawer-history">
          <div className="mh-ai-drawer-history-head">
            <span>{tr(lang, 'Conversations récentes', 'Recent chats', 'المحادثات الأخيرة')}</span>
            <button
              type="button"
              className="icon-btn"
              onClick={() => setHistoryOpen(false)}
              aria-label={tr(lang, 'Fermer', 'Close', 'إغلاق')}
            >
              <X size={14} />
            </button>
          </div>
          {threads.length === 0 ? (
            <div className="mh-ai-empty-history">
              {tr(lang, 'Aucune conversation.', 'No chats yet.', 'لا توجد محادثات بعد.')}
            </div>
          ) : (
            <div className="mh-ai-drawer-history-list">
              {threads.map((t) => (
                <div key={t.id} className={`mh-ai-thread-item ${t.id === activeThreadId ? 'active' : ''}`}>
                  <button
                    type="button"
                    className="mh-ai-thread-btn"
                    onClick={() => {
                      setActiveThreadId(t.id);
                      try {
                        window.localStorage.setItem(ACTIVE_THREAD_KEY, t.id);
                      } catch {
                        // ignore
                      }
                      setHistoryOpen(false);
                    }}
                  >
                    <span>{t.title}</span>
                  </button>
                  <button
                    type="button"
                    className="mh-ai-thread-del"
                    onClick={() => deleteThread(t.id)}
                    aria-label={tr(lang, 'Supprimer', 'Delete', 'حذف')}
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Missing Key Banner */}
      {status.checked && !status.configured && (
        <div className="mh-ai-setup-banner">
          <KeyRound size={16} style={{ flexShrink: 0, marginTop: 1 }} />
          <div>
            <strong>{tr(lang, 'Clé Gemini manquante', 'Gemini key missing', 'مفتاح Gemini مفقود')}</strong>
            <div>
              {tr(
                lang,
                'Ajoutez GEMINI_API_KEY sur Vercel (gratuit sur aistudio.google.com/apikey) puis redéployez.',
                'Add GEMINI_API_KEY on Vercel (free at aistudio.google.com/apikey) and redeploy.',
                'أضف GEMINI_API_KEY في إعدادات Vercel (مجاني عبر aistudio.google.com/apikey) ثم أعد النشر.'
              )}
            </div>
          </div>
        </div>
      )}

      {/* Messages Stream */}
      <div className={`mh-ai-stream ${isDrawer ? 'drawer' : ''}`}>
        {messages.length === 0 ? (
          <div className={`mh-ai-welcome ${isDrawer ? 'drawer' : ''}`}>
            <div className={`mh-ai-welcome-icon ${isDrawer ? 'sm' : ''}`}>
              <Sparkles size={isDrawer ? 20 : 26} />
            </div>
            <h2>
              {tr(lang, 'Votre copilote MarrakechHost', 'Your MarrakechHost Copilot', 'مساعدك الذكي MarrakechHost')}
            </h2>
            <p>
              {tr(
                lang,
                'Parlez-moi normalement : créer un contrat ou une réservation, vérifier les dispos, logger une dépense, payer une facture ou ouvrir n’importe quelle page.',
                'Just ask naturally: create a contract or booking, check availability, log an expense, pay a bill, or jump anywhere in your dashboard.',
                'تحدث معي بشكل طبيعي: إنشاء عقد أو حجز، التحقق من التوفر، تسجيل مصروف، دفع فاتورة، أو الانتقال إلى أي صفحة في لوحة التحكم.'
              )}
            </p>

            {!isDrawer && (
              <CfoBriefCard
                contracts={contracts}
                onAskGemini={(prompt) => void sendMessage(prompt)}
                onOpenWallet={onNavigate ? () => onNavigate('wallet') : undefined}
              />
            )}

            <div className={`mh-ai-starters ${isDrawer ? 'drawer' : ''}`}>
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
                    {!isDrawer && <span>{s.prompt}</span>}
                  </div>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="mh-ai-messages">
            {messages.map((msg) => {
              const actions = getActionsForMessage(msg);
              return (
                <div key={msg.id} className={`mh-ai-row ${msg.role}`}>
                  {msg.role === 'assistant' && !isDrawer && (
                    <div className={`mh-ai-msg-avatar ${msg.isError ? 'err' : ''}`}>
                      {msg.isError ? <AlertTriangle size={15} /> : <Sparkles size={15} />}
                    </div>
                  )}

                  <div className={`mh-ai-bubble ${msg.role} ${msg.isError ? 'error' : ''} ${isDrawer ? 'drawer' : ''}`}>
                    {msg.role === 'user' ? (
                      <div style={{ whiteSpace: 'pre-wrap' }}>{msg.text}</div>
                    ) : (
                      <div className="mh-ai-md">{renderMarkdown(msg.text)}</div>
                    )}

                    {msg.role === 'assistant' && actions.length > 0 && (
                      <div className="mh-ai-actions-stack">
                        {actions.map((act, idx) => {
                          const st = msg.actionStatuses?.[idx] ?? (idx === 0 ? msg.actionStatus : undefined) ?? 'pending';
                          return (
                            <AiActionCard
                              key={`${msg.id}-act-${idx}`}
                              action={act}
                              status={st}
                              resultMeta={msg.actionResults?.[idx]}
                              fr={lang === 'fr'}
                              language={lang}
                              contracts={contracts}
                              onExecuteDone={(meta) => {
                                if (activeThreadId) updateActionState(activeThreadId, msg.id, idx, 'executed', meta);
                              }}
                              onDismiss={() => {
                                if (activeThreadId) updateActionState(activeThreadId, msg.id, idx, 'dismissed');
                              }}
                              onNavigate={onNavigate}
                              onOpenContractDraft={onOpenContractDraft}
                              onRefreshHub={onRefreshHub}
                              onPreviewContract={onPreviewContract}
                              onNotify={onNotify}
                            />
                          );
                        })}
                      </div>
                    )}

                    <div className="mh-ai-bubble-foot">
                      {msg.role === 'assistant' && !msg.isError && (
                        <button
                          type="button"
                          className="mh-ai-copy-btn"
                          onClick={() => void copyReply(msg.id, msg.text)}
                        >
                          {copiedId === msg.id ? <Check size={12} /> : <Copy size={12} />}
                          <span>
                            {copiedId === msg.id
                              ? tr(lang, 'Copié', 'Copied', 'تم النسخ')
                              : tr(lang, 'Copier', 'Copy', 'نسخ')}
                          </span>
                        </button>
                      )}
                      {msg.isError && msg.retryPrompt && (
                        <button
                          type="button"
                          className="mh-ai-copy-btn retry"
                          onClick={() => void sendMessage(msg.retryPrompt!)}
                        >
                          <RefreshCw size={12} />
                          <span>{tr(lang, 'Réessayer', 'Retry', 'إعادة المحاولة')}</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}

            {sending && (
              <div className="mh-ai-row assistant">
                {!isDrawer && (
                  <div className="mh-ai-msg-avatar">
                    <Sparkles size={15} />
                  </div>
                )}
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
        className={`mh-ai-composer-wrap ${isDrawer ? 'drawer' : ''}`}
        onSubmit={(e) => {
          e.preventDefault();
          void sendMessage(input);
        }}
      >
        <div className="mh-ai-composer">
          <textarea
            ref={textareaRef}
            id={isDrawer ? 'assistant-drawer-input' : 'assistant-input'}
            rows={1}
            className="mh-ai-textarea"
            placeholder={tr(
              lang,
              'Demandez ou ordonnez une action...',
              'Ask or tell me what to do...',
              'اسأل أو اطلب تنفيذ أي إجراء...'
            )}
            value={input}
            onChange={handleTextareaChange}
            onKeyDown={handleKeyDown}
            disabled={sending}
          />
          {speechSupported && (
            <button
              type="button"
              className={`mh-ai-mic-btn ${listening ? 'listening' : ''}`}
              onClick={toggleVoice}
              title={tr(lang, 'Dictée vocale', 'Voice input', 'الإدخال الصوتي')}
              aria-label={tr(lang, 'Dictée vocale', 'Voice input', 'الإدخال الصوتي')}
              disabled={sending}
            >
              {listening ? <MicOff size={15} /> : <Mic size={15} />}
            </button>
          )}
          <button
            type="submit"
            className="mh-ai-send-btn"
            disabled={!input.trim() || sending}
            aria-label={tr(lang, 'Envoyer', 'Send', 'إرسال')}
          >
            {sending ? <RefreshCw size={15} className="spin" /> : <ArrowUp size={16} />}
          </button>
        </div>
        {!isDrawer && (
          <div className="mh-ai-composer-hint">
            {tr(
              lang,
              'Entrée pour envoyer · Maj+Entrée nouvelle ligne · Ctrl+J pour ouvrir le chatbot partout · Zéro CIN/passeport partagé.',
              'Enter to send · Shift+Enter newline · Ctrl+J toggles chatbot anywhere · Zero guest ID docs shared.',
              'اضغط Enter للإرسال · Shift+Enter لسطر جديد · Ctrl+J لفتح المساعد من أي مكان · لا تتم مشاركة وثائق هوية الضيوف.'
            )}
          </div>
        )}
      </form>
    </section>
  );

  if (isDrawer) {
    return (
      <div
        className="mh-ai-drawer"
        role="dialog"
        aria-label={tr(lang, 'Chatbot IA MarrakechHost', 'MarrakechHost AI Chatbot', 'مساعد MarrakechHost الذكي')}
      >
        <div className="mh-ai-drawer-grab" aria-hidden="true" />
        {mainChatPanel}
      </div>
    );
  }

  return (
    <div className="mh-ai-shell">
      <aside className={`mh-ai-sidebar ${historyOpen ? 'open' : ''}`}>
        <div className="mh-ai-sidebar-top">
          <button type="button" className="mh-ai-new-btn" onClick={createNewThread}>
            <MessageSquarePlus size={15} />
            <span>{tr(lang, 'Nouvelle discussion', 'New chat', 'محادثة جديدة')}</span>
          </button>
          <button
            type="button"
            className="icon-btn mh-ai-mobile-close"
            onClick={() => setHistoryOpen(false)}
            aria-label={tr(lang, 'Fermer', 'Close', 'إغلاق')}
          >
            <X size={16} />
          </button>
        </div>

        <div className="mh-ai-thread-section">
          <div className="mh-ai-section-label">{tr(lang, 'HISTORIQUE', 'HISTORY', 'السجل')}</div>
          {threads.length === 0 ? (
            <div className="mh-ai-empty-history">
              {tr(lang, 'Vos conversations apparaîtront ici.', 'Your chats will appear here.', 'ستظهر محادثاتك هنا.')}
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
                      try {
                        window.localStorage.setItem(ACTIVE_THREAD_KEY, t.id);
                      } catch {
                        // ignore
                      }
                      setHistoryOpen(false);
                    }}
                  >
                    <span>{t.title}</span>
                  </button>
                  <button
                    type="button"
                    className="mh-ai-thread-del"
                    onClick={() => deleteThread(t.id)}
                    aria-label={tr(lang, 'Supprimer', 'Delete', 'حذف')}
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
              {tr(
                lang,
                'Actions en direct (contrats, dépenses, factures, navigation) — zéro CIN/passeport envoyé.',
                'Live actions (contracts, expenses, bills, nav) — zero guest ID docs sent.',
                'إجراءات مباشرة (عقود، مصاريف، فواتير، تنقل) — لا يتم إرسال أي وثيقة هوية للضيوف.'
              )}
            </span>
          </div>
        </div>
      </aside>

      {historyOpen && <div className="mh-ai-backdrop" onClick={() => setHistoryOpen(false)} />}
      {mainChatPanel}
    </div>
  );
};
