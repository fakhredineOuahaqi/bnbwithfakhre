import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  Copy,
  ExternalLink,
  MessageCircle,
  Send,
  Sparkles,
} from 'lucide-react';
import type { NavTab, ReminderTone } from '../types';
import { useApp } from '../context/AppContext';
import { getTranslations } from '../utils/i18n';
import {
  answerPortfolioQuestion,
  buildWhatsAppReminder,
  buildWhatsAppUrl,
  type AssistantReply,
} from '../utils/metrics';
import { formatMoney } from '../utils/currency';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  reply?: AssistantReply;
}

interface AssistantPageProps {
  onNavigate: (tab: NavTab) => void;
}

export const AssistantPage: React.FC<AssistantPageProps> = ({ onNavigate }) => {
  const { state } = useApp();
  const t = getTranslations(state.language);
  const lang = state.language;
  const cur = state.currency;

  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text:
        lang === 'fr'
          ? 'Bonjour ! Je suis votre assistant locatif MarrakechHost. Posez-moi une question sur vos loyers en retard, vos biens vacants, votre revenu net (NOI) ou vos interventions de maintenance.'
          : 'Hello! I am your MarrakechHost portfolio assistant. Ask me about overdue rents, vacant units, your net operating income (NOI), or open maintenance tickets.',
    },
  ]);
  const [input, setInput] = useState('');
  const [tone, setTone] = useState<ReminderTone>('friendly');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const unpaidPayments = useMemo(() => {
    return state.payments
      .filter((p) => p.month === state.selectedMonth && p.status !== 'paid')
      .map((payment) => {
        const property = state.properties.find((p) => p.id === payment.propertyId);
        const tenant = state.tenants.find((x) => x.id === payment.tenantId);
        return { payment, property, tenant };
      })
      .filter((item) => item.property && item.tenant);
  }, [state.payments, state.selectedMonth, state.properties, state.tenants]);

  const askQuestion = (questionText: string) => {
    const trimmed = questionText.trim();
    if (!trimmed) return;
    const reply = answerPortfolioQuestion(trimmed, state);
    setMessages((prev) => [
      ...prev,
      { id: `u-${Date.now()}`, role: 'user', text: trimmed },
      { id: `a-${Date.now() + 1}`, role: 'assistant', text: reply.answer, reply },
    ]);
    setInput('');
    setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 40);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    askQuestion(input);
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>{t.assistant.title}</h1>
          <p>{t.assistant.subtitle}</p>
        </div>
      </div>

      <div className="assistant-grid">
        {/* Conversational Q&A */}
        <section className="card chat-box">
          <div className="modal-header" style={{ padding: '14px 20px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
              <div className="kpi-icon accent">
                <Sparkles size={16} />
              </div>
              <div>
                <div style={{ fontWeight: 700, fontSize: 14.5 }}>MarrakechHost Copilot</div>
                <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                  {lang === 'fr'
                    ? 'Connecté en direct à vos données locatives'
                    : 'Connected live to your portfolio ledger'}
                </div>
              </div>
            </div>
          </div>

          <div className="chat-messages">
            {messages.map((msg) => (
              <div key={msg.id} className={`chat-bubble ${msg.role}`}>
                <div>{msg.text}</div>

                {msg.reply?.highlights && msg.reply.highlights.length > 0 && (
                  <div className="chat-highlights">
                    {msg.reply.highlights.map((h) => (
                      <div key={h.label} className="chat-chip">
                        <span style={{ color: 'var(--text-muted)', marginRight: 6 }}>
                          {h.label}:
                        </span>
                        <strong
                          className="num"
                          style={{
                            color:
                              h.tone === 'danger'
                                ? 'var(--danger)'
                                : h.tone === 'warning'
                                  ? 'var(--warning)'
                                  : 'var(--accent)',
                          }}
                        >
                          {h.value}
                        </strong>
                      </div>
                    ))}
                  </div>
                )}

                {msg.reply?.actionTab && msg.reply.actionLabel && (
                  <div style={{ marginTop: 10 }}>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => onNavigate(msg.reply!.actionTab!)}
                    >
                      <span>{msg.reply.actionLabel}</span>
                      <ArrowRight size={13} />
                    </button>
                  </div>
                )}
              </div>
            ))}
            <div ref={bottomRef} />
          </div>

          <div className="chat-suggestions">
            {t.assistant.suggestions.map((s) => (
              <button
                key={s}
                type="button"
                className="suggestion-pill"
                onClick={() => askQuestion(s)}
              >
                {s}
              </button>
            ))}
          </div>

          <form className="chat-input-bar" onSubmit={handleSubmit}>
            <input
              id="assistant-input"
              type="text"
              className="input"
              placeholder={t.assistant.placeholder}
              value={input}
              onChange={(e) => setInput(e.target.value)}
            />
            <button type="submit" className="btn btn-primary" disabled={!input.trim()}>
              <Send size={15} />
              <span>{t.assistant.send}</span>
            </button>
          </form>
        </section>

        {/* 1-Click WhatsApp Payment Reminders Studio */}
        <section className="card card-pad" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10, flexWrap: 'wrap' }}>
            <div>
              <h2 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <MessageCircle size={17} color="#15803d" />
                <span>{t.assistant.remindersTitle}</span>
              </h2>
              <p className="card-subtitle">{t.assistant.remindersSubtitle}</p>
            </div>
          </div>

          <div className="segmented" style={{ alignSelf: 'flex-start' }}>
            <button
              type="button"
              className={tone === 'friendly' ? 'active' : ''}
              onClick={() => setTone('friendly')}
            >
              {t.assistant.toneFriendly}
            </button>
            <button
              type="button"
              className={tone === 'professional' ? 'active' : ''}
              onClick={() => setTone('professional')}
            >
              {t.assistant.toneProfessional}
            </button>
            <button
              type="button"
              className={tone === 'firm' ? 'active' : ''}
              onClick={() => setTone('firm')}
            >
              {t.assistant.toneFirm}
            </button>
          </div>

          {unpaidPayments.length === 0 ? (
            <div style={{ padding: '24px 12px', textAlign: 'center', color: 'var(--text-muted)' }}>
              {t.assistant.noReminders}
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {unpaidPayments.map(({ payment, property, tenant }) => {
                if (!property || !tenant) return null;
                const due = Math.max(
                  0,
                  payment.expectedBaseMad + payment.expectedSyndicMad - payment.paidAmountMad
                );
                const draft = buildWhatsAppReminder({
                  language: lang,
                  currency: cur,
                  tone,
                  tenant,
                  property,
                  payment,
                  landlordName: state.landlord.name,
                });

                return (
                  <div
                    key={payment.id}
                    style={{
                      background: 'var(--bg-subtle)',
                      border: '1px solid var(--border-subtle)',
                      borderRadius: 12,
                      padding: 14,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 10,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                      <div>
                        <div style={{ fontWeight: 700, fontSize: 13.5 }}>
                          {tenant.fullName}
                        </div>
                        <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                          {property.name} · {tenant.phone}
                        </div>
                      </div>
                      <span
                        className={`badge ${
                          payment.status === 'overdue'
                            ? 'badge-danger'
                            : payment.status === 'partial'
                              ? 'badge-warning'
                              : 'badge-info'
                        }`}
                      >
                        {formatMoney(due, cur, lang)}
                      </span>
                    </div>

                    <div
                      style={{
                        background: 'var(--bg-surface)',
                        border: '1px solid var(--border-subtle)',
                        borderRadius: 8,
                        padding: '10px 12px',
                        fontSize: 12.5,
                        color: 'var(--text-secondary)',
                        whiteSpace: 'pre-line',
                        lineHeight: 1.5,
                      }}
                    >
                      {draft}
                    </div>

                    <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => handleCopy(payment.id, draft)}
                      >
                        {copiedId === payment.id ? <Check size={13} /> : <Copy size={13} />}
                        <span>
                          {copiedId === payment.id
                            ? t.common.copied
                            : t.assistant.copyMessage}
                        </span>
                      </button>
                      <a
                        href={buildWhatsAppUrl(tenant.phone, draft)}
                        target="_blank"
                        rel="noreferrer"
                        className="btn btn-whatsapp btn-sm"
                      >
                        <ExternalLink size={13} />
                        <span>{t.assistant.openWhatsApp}</span>
                      </a>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
