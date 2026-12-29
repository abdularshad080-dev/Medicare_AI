import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../../api/client.js';
import Card from '../../components/ui/Card.jsx';
import Button from '../../components/ui/Button.jsx';
import Badge from '../../components/ui/Badge.jsx';
import { Icon } from '../../components/ui/Icons.jsx';

const QUICK_PROMPTS = [
  'What is due today?',
  'List active medications',
  'How was adherence this week?',
  'Are there any recorded allergies?',
  'Show recent clinical notes',
];

export default function AssistantTab({ patient }) {
  const [conversations, setConversations] = useState([]);
  const [activeId, setActiveId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [metaByMsgId, setMetaByMsgId] = useState({});
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const endRef = useRef(null);

  const loadConversations = useCallback(async () => {
    const res = await api(`/patients/${patient.id}/conversations`);
    setConversations(res.conversations);
  }, [patient.id]);

  useEffect(() => {
    loadConversations().catch((e) => setError(e.message));
  }, [loadConversations]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  async function openConversation(id) {
    setError('');
    try {
      const res = await api(`/conversations/${id}`);
      setActiveId(id);
      setMessages(res.conversation.messages);
    } catch (e) {
      setError(e.message);
    }
  }

  async function sendQuestion(text) {
    const q = (text ?? input).trim();
    if (!q || busy) return;
    setError('');
    setInput('');
    setBusy(true);
    try {
      const res = await api(`/patients/${patient.id}/conversations`, {
        method: 'POST',
        body: { question: q, ...(activeId ? { conversationId: activeId } : {}) },
      });
      setActiveId(res.conversationId);
      setMessages((prev) => [...prev, res.userMessage, res.message]);
      setMetaByMsgId((prev) => ({
        ...prev,
        [res.message.id]: { refused: res.refused, sources: res.sources, modelName: res.modelName },
      }));
      await loadConversations();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="stack">
      <div className="banner banner-info">
        <div className="banner-body">
          <Icon.Shield size={17} />
          <div className="small">
            <strong>Read-only safety guardrail:</strong> This assistant answers strictly from {patient.fullName}’s recorded schedules, doses, allergies, and notes. It refuses requests to diagnose, prescribe, or change doses.
          </div>
        </div>
      </div>

      {error && <div className="banner banner-danger" role="alert">{error}</div>}

      <div className="chat-layout">
        <Card title="History" actions={
          <Button variant="secondary" size="sm" onClick={() => { setActiveId(null); setMessages([]); }}>
            <Icon.Plus size={14} /> New
          </Button>
        }>
          <div className="chat-history">
            {conversations.length === 0 ? (
              <p className="tiny muted">No conversations yet.</p>
            ) : (
              conversations.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className={`chat-item ${activeId === c.id ? 'active' : ''}`}
                  onClick={() => openConversation(c.id)}
                >
                  {c.title || 'Care question'}
                </button>
              ))
            )}
          </div>
        </Card>

        <Card noPad className="chat-window">
          <div className="chat-messages">
            {messages.length === 0 && (
              <div className="empty-state" style={{ margin: 'auto' }}>
                <div className="empty-icon"><Icon.Sparkles size={24} /></div>
                <h3 className="empty-title">Ask about {patient.fullName}’s care</h3>
                <p className="empty-desc">Try checking today’s due doses, weekly adherence, allergies, or active medicines.</p>
              </div>
            )}
            {messages.map((m) => {
              const meta = metaByMsgId[m.id];
              return (
                <div
                  key={m.id}
                  className={`bubble ${m.role === 'USER' ? 'bubble-user' : 'bubble-assistant'} ${meta?.refused ? 'bubble-refusal' : ''}`}
                >
                  {meta?.refused && (
                    <div className="row-inline mb-2">
                      <Badge tone="amber"><Icon.Shield size={12} /> Safety refusal</Badge>
                    </div>
                  )}
                  {m.content}
                  {m.role === 'ASSISTANT' && meta?.sources?.length > 0 && (
                    <div className="row-inline mt-2">
                      {meta.sources.map((s) => <span key={s} className="tiny muted" style={{ background: 'rgba(0,0,0,0.04)', padding: '2px 7px', borderRadius: 999 }}>{s}</span>)}
                    </div>
                  )}
                </div>
              );
            })}
            <div ref={endRef} />
          </div>

          <div className="chat-chips">
            {QUICK_PROMPTS.map((q) => (
              <button key={q} type="button" className="chip-btn" disabled={busy} onClick={() => sendQuestion(q)}>{q}</button>
            ))}
          </div>

          <form
            className="chat-composer"
            onSubmit={(e) => {
              e.preventDefault();
              sendQuestion();
            }}
          >
            <input
              aria-label="Ask the care assistant"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={`Ask about ${patient.fullName}'s schedule or records…`}
            />
            <Button type="submit" disabled={busy || !input.trim()}>
              <Icon.Send size={15} /> {busy ? '…' : 'Send'}
            </Button>
          </form>
        </Card>
      </div>
    </div>
  );
}
