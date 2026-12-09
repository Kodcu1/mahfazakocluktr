import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Edit3,
  Info,
  Lock,
  MessageCircleHeart,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { CharacterAppearanceConfig, StudentProfile } from '../../types';
import { validateHeroName } from '../../config/fantasyAcademyCatalog';
import { type CompanionSafetyCategory } from '../../config/companionSafety';
import type { HeroCompanionChatResult } from '../../services/aiAssistantService';
import { AcademyCharacterCanvas } from './AcademyCharacterCanvas';

export interface HeroChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  createdAt: string;
  safetyTriggered?: boolean;
  safetyCategory?: CompanionSafetyCategory;
  mode?: 'gemini' | 'rule_based' | 'safety_guardrail' | 'error';
}

interface HeroCompanionChatModalProps {
  open: boolean;
  onClose: () => void;
  student: StudentProfile;
  appearance: CharacterAppearanceConfig;
  heroDisplayName: string;
  onRenameHero: (nextName: string) => void;
  onGoToPackages: () => void;
  onSendMessage: (params: {
    prompt: string;
    history: Array<{ role: 'user' | 'assistant'; text: string }>;
    privacyPrivate: boolean;
  }) => Promise<HeroCompanionChatResult>;
  canUseChat: boolean;
  dailyLimit: number | null;
  usedToday: number;
  isDemoSession?: boolean;
}

const STARTER_PROMPTS: string[] = [
  'Bugün nasılsın?',
  'İçimi dökmek istiyorum',
  'Biraz eğlenelim',
  'Hayallerimden bahsedelim',
  'Bana bir hikâye anlat',
  'Ders konuşmak istiyorum',
];

function getChatStorageKey(studentId: string): string {
  const safeId = (studentId || 'guest').replace(/[^a-zA-Z0-9_-]/g, '_');
  return `mahfaza_hero_companion_chat_v1_${safeId}`;
}

function getPrivacyStorageKey(studentId: string): string {
  const safeId = (studentId || 'guest').replace(/[^a-zA-Z0-9_-]/g, '_');
  return `mahfaza_hero_companion_privacy_v1_${safeId}`;
}

export const HeroCompanionChatModal: React.FC<HeroCompanionChatModalProps> = ({
  open,
  onClose,
  student,
  appearance,
  heroDisplayName,
  onRenameHero,
  onGoToPackages,
  onSendMessage,
  canUseChat,
  dailyLimit,
  usedToday,
  isDemoSession = false,
}) => {
  const [messages, setMessages] = useState<HeroChatMessage[]>(() => {
    try {
      const raw = localStorage.getItem(getChatStorageKey(student.id));
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed.slice(-30);
      }
    } catch {
      // ignore storage errors
    }
    return [];
  });

  const [privacyPrivate, setPrivacyPrivate] = useState<boolean>(() => {
    try {
      const raw = localStorage.getItem(getPrivacyStorageKey(student.id));
      if (raw === 'false') return false;
    } catch {
      // ignore
    }
    return true; // Default ON: private chat never shared with coach automatically
  });

  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [quotaReached, setQuotaReached] = useState(false);
  const [editingName, setEditingName] = useState(false);
  const [nameInput, setNameInput] = useState(heroDisplayName);
  const [nameError, setNameError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [failedRetry, setFailedRetry] = useState<{ prompt: string; message: string } | null>(null);
  const [showPrivacyDetails, setShowPrivacyDetails] = useState(false);

  const listEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setNameInput(heroDisplayName);
  }, [heroDisplayName]);

  useEffect(() => {
    setFailedRetry(null);
    setNotice(null);
    setQuotaReached(false);
    try {
      const rawChat = localStorage.getItem(getChatStorageKey(student.id));
      if (rawChat) {
        const parsed = JSON.parse(rawChat);
        setMessages(Array.isArray(parsed) ? parsed.slice(-30) : []);
      } else {
        setMessages([]);
      }
      const rawPrivacy = localStorage.getItem(getPrivacyStorageKey(student.id));
      setPrivacyPrivate(rawPrivacy === 'false' ? false : true);
    } catch {
      setMessages([]);
    }
  }, [student.id]);

  useEffect(() => {
    try {
      localStorage.setItem(getChatStorageKey(student.id), JSON.stringify(messages.slice(-30)));
    } catch {
      // ignore
    }
  }, [messages, student.id]);

  useEffect(() => {
    try {
      localStorage.setItem(getPrivacyStorageKey(student.id), String(privacyPrivate));
    } catch {
      // ignore
    }
  }, [privacyPrivate, student.id]);

  useEffect(() => {
    if (open) {
      setTimeout(() => listEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
    }
  }, [open, messages.length, sending, failedRetry]);

  const effectiveLimitReached = useMemo(() => {
    if (quotaReached) return true;
    if (dailyLimit === null) return false;
    return usedToday >= dailyLimit;
  }, [quotaReached, dailyLimit, usedToday]);

  if (!open) return null;

  const handleSaveHeroName = () => {
    const check = validateHeroName(nameInput);
    if (!check.valid) {
      setNameError(check.error || 'Geçerli bir kahraman adı giriniz.');
      return;
    }
    setNameError(null);
    onRenameHero(check.normalized);
    setEditingName(false);
  };

  const handleSend = async (promptText: string, isRetry = false) => {
    const clean = promptText.trim();
    if (!clean || sending) return;
    if (!canUseChat || effectiveLimitReached) {
      setQuotaReached(true);
      return;
    }

    const baseMessages =
      isRetry && messages.length > 0 && messages[messages.length - 1]?.role === 'user'
        ? messages.slice(0, -1)
        : messages;

    const userMsg: HeroChatMessage = {
      id: `u-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      role: 'user',
      text: clean,
      createdAt: new Date().toISOString(),
    };
    const nextMessages = [...baseMessages, userMsg];
    setMessages(nextMessages);
    if (!isRetry) setInput('');
    setNotice(null);
    setFailedRetry(null);
    setSending(true);

    try {
      const res = await onSendMessage({
        prompt: clean,
        history: baseMessages.map((m) => ({ role: m.role, text: m.text })),
        privacyPrivate,
      });

      if (res.quotaExceeded) {
        setQuotaReached(true);
        setMessages(baseMessages);
        setNotice(res.error || res.notice || 'Günlük AI sohbet hakkın doldu.');
        return;
      }

      if (res.ok === false || !res.reply) {
        setFailedRetry({
          prompt: clean,
          message:
            res.error ||
            res.notice ||
            'Canlı yapay zekâ servisi şu an yanıt veremedi. Tekrar deneyebilirsin.',
        });
        return;
      }

      const botMsg: HeroChatMessage = {
        id: `a-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        role: 'assistant',
        text: res.reply,
        createdAt: new Date().toISOString(),
        safetyTriggered: res.safetyTriggered,
        safetyCategory: res.safetyCategory,
        mode: res.mode,
      };
      setMessages([...nextMessages, botMsg]);
    } catch {
      setFailedRetry({
        prompt: clean,
        message: 'Bağlantı kesildiği için yanıt alınamadı. Lütfen tekrar dene.',
      });
    } finally {
      setSending(false);
    }
  };

  const handleClearChat = () => {
    setMessages([]);
    setNotice(null);
    setFailedRetry(null);
    try {
      localStorage.removeItem(getChatStorageKey(student.id));
    } catch {
      // ignore
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`${heroDisplayName} ile sohbet`}
    >
      <div className="w-full max-w-2xl max-h-[92vh] rounded-3xl border border-slate-700/80 bg-[#0B1222] text-white shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-800 bg-gradient-to-r from-[#0F1930] to-[#132240] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-12 h-12 rounded-2xl overflow-hidden border border-sky-400/40 bg-slate-900 shrink-0 flex items-center justify-center">
              <AcademyCharacterCanvas appearance={appearance} size="sm" showFrame={false} />
            </div>
            <div className="min-w-0">
              {editingName ? (
                <div className="flex items-center gap-1.5 flex-wrap">
                  <input
                    type="text"
                    value={nameInput}
                    onChange={(e) => setNameInput(e.target.value)}
                    maxLength={24}
                    className="rounded-lg border border-sky-400/50 bg-slate-900 px-2 py-1 text-xs font-bold text-white focus:outline-none w-40"
                    placeholder="Kahraman adı..."
                  />
                  <button
                    type="button"
                    onClick={handleSaveHeroName}
                    className="p-1.5 rounded-lg bg-emerald-500 text-slate-950 font-bold"
                    aria-label="Adı kaydet"
                  >
                    <Check className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingName(false);
                      setNameInput(heroDisplayName);
                      setNameError(null);
                    }}
                    className="p-1.5 rounded-lg bg-slate-800 text-slate-300"
                    aria-label="İptal"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-1.5 min-w-0">
                  <h3 className="font-black text-sm sm:text-base text-white truncate">
                    {heroDisplayName}
                  </h3>
                  <button
                    type="button"
                    onClick={() => setEditingName(true)}
                    title="Kahraman adını düzenle"
                    className="p-1 rounded-lg hover:bg-white/10 text-slate-300 hover:text-white transition shrink-0"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
              {nameError && <div className="text-[10px] text-rose-300 mt-0.5">{nameError}</div>}
              <div className="text-[11px] text-sky-300 flex items-center gap-1.5 truncate">
                <MessageCircleHeart className="w-3.5 h-3.5 shrink-0" />
                <span>Yapay Zekâ Çalışma &amp; Sohbet Arkadaşı · Gerçek Kişi / Terapist Değildir</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <span className="hidden sm:inline-flex px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 text-[10px] font-bold text-slate-300 tabular-nums">
              {dailyLimit === null ? 'Sınırsız Hak' : `Bugün ${usedToday}/${dailyLimit}`}
            </span>
            {messages.length > 0 && (
              <button
                type="button"
                onClick={handleClearChat}
                title="Sohbeti Temizle"
                className="p-2 rounded-xl bg-slate-900 hover:bg-rose-500/20 border border-slate-700 text-slate-300 hover:text-rose-200 transition"
                aria-label="Sohbeti Temizle"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 hover:text-white transition"
              aria-label="Kapat"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Privacy & Storage Transparency Strip */}
        <div className="px-4 sm:px-5 py-2.5 bg-slate-900/90 border-b border-slate-800 space-y-2 text-[11px]">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <label className="inline-flex items-center gap-2 cursor-pointer text-slate-200 font-semibold">
              <input
                type="checkbox"
                checked={privacyPrivate}
                onChange={(e) => setPrivacyPrivate(e.target.checked)}
                className="accent-emerald-400 w-3.5 h-3.5 rounded"
              />
              <Lock className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span>Özel sohbet — koçla paylaşılmaz</span>
            </label>
            <div className="flex items-center gap-2 text-[10px] text-slate-400">
              <span>{isDemoSession ? 'Demo oturumu · ' : ''}XP üretmez</span>
              <button
                type="button"
                onClick={() => setShowPrivacyDetails((v) => !v)}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-800 hover:bg-slate-700 text-sky-300 font-bold"
              >
                <Info className="w-3 h-3" />
                {showPrivacyDetails ? 'Bilgiyi Gizle' : 'Veri & Gizlilik'}
              </button>
            </div>
          </div>

          {showPrivacyDetails && (
            <div className="rounded-xl border border-slate-700/80 bg-slate-950/80 p-2.5 text-[11px] text-slate-300 leading-relaxed">
              Bu sohbet geçmişi (en fazla son 30 mesaj) yalnızca kendi cihazındaki tarayıcı önbelleğinde saklanır; koç ekranlarına gönderilmez, hassas paylaşımlar kalıcı kişilik hafızasına kaydedilmez ve yukarıdaki çöp kutusu simgesiyle anında silinebilir.
            </div>
          )}
        </div>

        {/* Messages Area */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3 bg-[#080E1C]">
          {messages.length === 0 ? (
            <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 sm:p-5 space-y-3">
              <div className="flex items-start gap-2.5">
                <Sparkles className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <div className="text-xs sm:text-sm text-slate-200 leading-relaxed">
                  Merhaba <strong className="text-white">{student.full_name}</strong>! Ben yapay zekâ arkadaşın{' '}
                  <strong className="text-sky-300">{heroDisplayName}</strong>. Bugün neler yaşadığını, sevdiğin şeyleri, arkadaşlarını, hayallerini ya da derslerini özgürce anlatabilirsin. Aşağıdaki konulardan birini seçebilir veya kendi mesajını yazabilirsin:
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5 pt-1">
                {STARTER_PROMPTS.map((starter) => (
                  <button
                    key={starter}
                    type="button"
                    disabled={sending || !canUseChat || effectiveLimitReached}
                    onClick={() => void handleSend(starter)}
                    className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-sky-500/20 border border-slate-700 hover:border-sky-400/50 text-[11px] font-bold text-slate-200 hover:text-sky-200 transition disabled:opacity-50"
                  >
                    {starter}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <>
              {messages.map((msg) => {
                const isUser = msg.role === 'user';
                if (!isUser && msg.safetyTriggered) {
                  return (
                    <div
                      key={msg.id}
                      className="rounded-2xl border border-amber-400/50 bg-amber-500/10 p-4 space-y-2 text-xs text-amber-100"
                    >
                      <div className="flex items-center gap-2 font-extrabold text-amber-300">
                        <ShieldAlert className="w-4 h-4 shrink-0" />
                        Güvenli Destek Yönlendirmesi
                      </div>
                      <p className="leading-relaxed whitespace-pre-line">{msg.text}</p>
                      <div className="pt-1 flex flex-wrap gap-2 text-[11px] font-bold text-amber-200">
                        <span className="px-2.5 py-1 rounded-lg bg-amber-500/20 border border-amber-400/40">
                          Acil Yardım: 112
                        </span>
                        <span className="px-2.5 py-1 rounded-lg bg-amber-500/20 border border-amber-400/40">
                          Sosyal Destek: Alo 183
                        </span>
                        <span className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 text-slate-200">
                          Güvendiğin Bir Yetişkin / Okul Rehber Öğretmeni
                        </span>
                      </div>
                    </div>
                  );
                }

                return (
                  <div
                    key={msg.id}
                    className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}
                  >
                    <div
                      className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs sm:text-sm leading-relaxed whitespace-pre-line ${
                        isUser
                          ? 'bg-sky-500 text-slate-950 font-semibold'
                          : 'bg-slate-900 border border-slate-700/80 text-slate-100'
                      }`}
                    >
                      {!isUser && (
                        <div className="text-[10px] font-extrabold text-sky-300 mb-1 flex items-center gap-1">
                          <ShieldCheck className="w-3 h-3" />
                          {heroDisplayName}
                        </div>
                      )}
                      {msg.text}
                    </div>
                  </div>
                );
              })}

              {sending && (
                <div className="flex justify-start" role="status" aria-live="polite">
                  <div className="rounded-2xl px-3.5 py-2.5 bg-slate-900 border border-sky-500/35 text-xs text-slate-200 inline-flex items-center gap-2">
                    <span className="inline-flex items-center gap-1" aria-hidden="true">
                      <span
                        className="w-1.5 h-1.5 rounded-full bg-sky-400 animate-bounce"
                        style={{ animationDelay: '0ms' }}
                      />
                      <span
                        className="w-1.5 h-1.5 rounded-full bg-sky-400 animate-bounce"
                        style={{ animationDelay: '150ms' }}
                      />
                      <span
                        className="w-1.5 h-1.5 rounded-full bg-sky-400 animate-bounce"
                        style={{ animationDelay: '300ms' }}
                      />
                    </span>
                    <span>{heroDisplayName} yanıt düşünüyor...</span>
                  </div>
                </div>
              )}

              {/* Quick chips always accessible below conversation */}
              <div className="flex flex-wrap gap-1.5 pt-2">
                {STARTER_PROMPTS.slice(0, 4).map((starter) => (
                  <button
                    key={starter}
                    type="button"
                    disabled={sending || !canUseChat || effectiveLimitReached}
                    onClick={() => void handleSend(starter)}
                    className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[10px] font-bold text-slate-300 transition disabled:opacity-50"
                  >
                    {starter}
                  </button>
                ))}
              </div>
            </>
          )}

          {failedRetry && (
            <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs text-rose-100">
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-300 shrink-0 mt-0.5" />
                <div>
                  <div className="font-bold text-rose-200">Yanıt Alınamadı</div>
                  <p className="text-[11px] text-rose-100/90 mt-0.5">{failedRetry.message}</p>
                </div>
              </div>
              <button
                type="button"
                disabled={sending}
                onClick={() => void handleSend(failedRetry.prompt, true)}
                className="px-3 py-1.5 rounded-xl bg-rose-400 hover:bg-rose-300 text-slate-950 font-extrabold text-[11px] inline-flex items-center gap-1.5 shrink-0 disabled:opacity-50"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Tekrar Dene
              </button>
            </div>
          )}

          {notice && (
            <div className="rounded-xl border border-slate-700 bg-slate-900/90 px-3 py-2 text-[11px] text-slate-300">
              {notice}
            </div>
          )}

          {(!canUseChat || effectiveLimitReached) && (
            <div className="rounded-2xl border border-amber-400/40 bg-amber-500/10 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
              <div className="text-amber-100">
                <div className="font-extrabold text-amber-300">
                  {!canUseChat
                    ? 'Bu özellik mevcut paketinde kapalı'
                    : 'Günlük sohbet kotan doldu'}
                </div>
                <p className="text-[11px] text-amber-200/80 mt-0.5">
                  Daha yüksek günlük sohbet limiti için paket seçeneklerini inceleyebilirsin.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onGoToPackages();
                }}
                className="px-3.5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-xs shrink-0"
              >
                Paketleri İncele
              </button>
            </div>
          )}

          <div ref={listEndRef} />
        </div>

        {/* Input Composer */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleSend(input);
          }}
          className="p-3 sm:p-4 border-t border-slate-800 bg-[#0F1930] flex items-center gap-2"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            disabled={sending || !canUseChat || effectiveLimitReached}
            placeholder={
              !canUseChat || effectiveLimitReached
                ? 'Sohbet için paket veya günlük hak gerekli...'
                : `${heroDisplayName} ile günlük hayatın, hobilerin veya derslerin hakkında konuş...`
            }
            className="flex-1 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2.5 text-xs sm:text-sm text-white placeholder:text-slate-400 focus:outline-none focus:border-sky-400 disabled:opacity-50"
          />
          <button
            type="submit"
            disabled={sending || !input.trim() || !canUseChat || effectiveLimitReached}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 disabled:opacity-50 text-slate-950 font-extrabold text-xs inline-flex items-center gap-1.5 transition shrink-0"
          >
            <Send className="w-3.5 h-3.5" />
            Gönder
          </button>
        </form>
      </div>
    </div>
  );
};
