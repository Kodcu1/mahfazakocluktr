import { useState } from 'react';
import { Sparkles, Plus, Clock, Award, CheckCircle2, Trash2, HelpCircle } from 'lucide-react';
import { DailyQuestion, DailyQuestionSubmission, StudentProfile } from '../../types';
import { getStudySubjectsForProfile } from '../../config/exams';

interface CoachDailyQuestionsSectionProps {
  student: StudentProfile;
  coachName: string;
  dailyQuestions: DailyQuestion[];
  submissions: DailyQuestionSubmission[];
  onAddQuestion: (q: DailyQuestion) => void;
  onDeleteQuestion: (id: string) => void;
}

export function CoachDailyQuestionsSection({
  student,
  coachName,
  dailyQuestions,
  submissions,
  onAddQuestion,
  onDeleteQuestion,
}: CoachDailyQuestionsSectionProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [questionText, setQuestionText] = useState('');
  const [subject, setSubject] = useState('Matematik');
  const [topic, setTopic] = useState('Fonksiyonlar');
  const [difficulty, setDifficulty] = useState<'Kolay' | 'Orta' | 'Zor'>('Orta');
  const [optA, setOptA] = useState('');
  const [optB, setOptB] = useState('');
  const [optC, setOptC] = useState('');
  const [optD, setOptD] = useState('');
  const [optE, setOptE] = useState('');
  const [correctAnswer, setCorrectAnswer] = useState('A');
  const [explanation, setExplanation] = useState('');
  const [timeLimit, setTimeLimit] = useState(5);
  const [xpReward, setXpReward] = useState(150);

  const subjects = getStudySubjectsForProfile(student.exam_type);

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !questionText.trim()) return;

    const newQ: DailyQuestion = {
      id: `dq-${Date.now()}`,
      coach_id: 'coach-01',
      coach_name: coachName,
      title: title.trim(),
      question_text: questionText.trim(),
      exam_type: student.exam_type,
      subject,
      topic: topic.trim() || 'Genel',
      difficulty,
      question_type: 'Çoktan Seçmeli',
      options: [optA || 'A seçeneği', optB || 'B seçeneği', optC || 'C seçeneği', optD || 'D seçeneği', optE || 'E seçeneği'],
      correct_answer: correctAnswer,
      solution_explanation: explanation.trim() || 'Açıklama girilmedi.',
      time_limit_minutes: timeLimit,
      xp_reward: xpReward,
      start_time: new Date().toISOString().split('T')[0],
      end_time: new Date(Date.now() + 7 * 86400000).toISOString().split('T')[0],
      active: true,
      created_at: new Date().toISOString(),
    };

    onAddQuestion(newQ);
    setTitle('');
    setQuestionText('');
    setExplanation('');
    setModalOpen(false);
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-[#0F766E] rounded-3xl p-6 text-white border border-[#115E59] flex flex-col md:flex-row items-center justify-between gap-4">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 text-xs font-semibold">
            <Sparkles className="w-3.5 h-3.5 text-[#FDE68A]" /> Sürpriz Akademik Soru Sistemi
          </div>
          <h3 className="text-xl md:text-2xl font-extrabold tracking-tight">
            Günün Sürpriz Sorusu Yönetimi
          </h3>
          <p className="text-xs md:text-sm text-[#99F6E4] max-w-xl">
            Öğrencinin ana sayfasında sürpriz olarak görünecek, zaman sınırlı ve XP ödüllü günlük akademik sorular yayınlayın.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="px-5 py-3 rounded-2xl bg-white text-[#0F766E] font-extrabold text-xs hover:bg-[#F9FAFB] transition flex items-center gap-2 shrink-0"
        >
          <Plus className="w-4 h-4" /> Yeni Günün Sorusu Oluştur
        </button>
      </div>

      {/* Questions List */}
      <div className="bg-white rounded-2xl border border-[#E5E7EB] p-6 space-y-4">
        <h4 className="font-bold text-base text-[#111827] flex items-center gap-2">
          <HelpCircle className="w-5 h-5 text-[#0F766E]" /> Yayınlanan Sorular ({dailyQuestions.length})
        </h4>

        {dailyQuestions.length === 0 ? (
          <div className="text-center py-12 text-[#6B7280] text-xs">
            Henüz yayınlanmış günün sorusu bulunmuyor. Yeni bir soru oluşturarak başlayın.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {dailyQuestions.map((q) => {
              const subs = submissions.filter((s) => s.question_id === q.id);
              const solvedByStudent = subs.find((s) => s.student_id === student.id);

              return (
                <div key={q.id} className="rounded-2xl border border-[#E5E7EB] p-5 space-y-3 bg-[#F9FAFB] relative">
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="px-2.5 py-0.5 rounded-full bg-[#F0FDFA] text-[#0F766E] border border-[#99F6E4] text-[10px] font-bold">
                          {q.subject}
                        </span>
                        <span className="px-2.5 py-0.5 rounded-full bg-[#F3F4F6] text-[#111827] border border-[#E5E7EB] text-[10px] font-bold">
                          {q.difficulty}
                        </span>
                        <span className="text-xs font-bold text-[#D97706] flex items-center gap-0.5">
                          <Award className="w-3.5 h-3.5" /> +{q.xp_reward} XP
                        </span>
                      </div>
                      <h5 className="font-bold text-sm text-[#111827]">{q.title}</h5>
                    </div>
                    <button
                      type="button"
                      onClick={() => onDeleteQuestion(q.id)}
                      className="p-1.5 rounded-lg text-[#6B7280] hover:text-[#DC2626] hover:bg-[#FEF2F2] transition"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  <p className="text-xs text-[#111827] line-clamp-3 leading-relaxed">
                    {q.question_text}
                  </p>

                  <div className="pt-2 border-t border-[#E5E7EB] flex items-center justify-between text-[11px] text-[#6B7280]">
                    <span>Süre: {q.time_limit_minutes} dk</span>
                    <span className="font-medium">
                      {solvedByStudent ? '✅ Öğrenci Çözdü' : '⏳ Öğrenci Bekliyor'}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Modal for Creating Question */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-[#111827]/70 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl w-full max-w-xl border border-[#E5E7EB] shadow-2xl overflow-hidden my-auto">
            <div className="px-6 py-5 bg-[#0F766E] text-white flex items-center justify-between">
              <div>
                <h4 className="font-bold text-base">Günün Sürpriz Sorusu Oluştur</h4>
                <p className="text-xs text-[#99F6E4]">Öğrencinin ana sayfasında yayınlanacak soru</p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreate} className="p-6 space-y-4 max-h-[75vh] overflow-y-auto">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-[#111827]">Soru Başlığı</label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Örn: Günün Kritik İntegral Sorusu #03"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] text-[#111827] text-xs focus:border-[#0F766E] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-[#111827]">Ders</label>
                  <select
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#E5E7EB] text-xs bg-[#F9FAFB] text-[#111827]"
                  >
                    {subjects.map((s) => (
                      <option key={s.id} value={s.name}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-[#111827]">Zorluk</label>
                  <select
                    value={difficulty}
                    onChange={(e) => setDifficulty(e.target.value as any)}
                    className="w-full px-3 py-2 rounded-xl border border-[#E5E7EB] text-xs bg-[#F9FAFB] text-[#111827]"
                  >
                    <option value="Kolay">Kolay</option>
                    <option value="Orta">Orta</option>
                    <option value="Zor">Zor</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-[#111827]">XP Ödülü</label>
                  <input
                    type="number"
                    value={xpReward}
                    onChange={(e) => setXpReward(Number(e.target.value))}
                    className="w-full px-3.5 py-2 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] text-[#111827] text-xs font-mono"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-[#111827]">Soru Metni</label>
                <textarea
                  rows={3}
                  required
                  value={questionText}
                  onChange={(e) => setQuestionText(e.target.value)}
                  placeholder="Soru metnini buraya yazın..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] text-[#111827] text-xs resize-none focus:border-[#0F766E] focus:outline-none"
                />
              </div>

              <div className="space-y-2">
                <label className="text-xs font-semibold text-[#111827]">Seçenekler</label>
                <div className="grid grid-cols-1 gap-2">
                  <input
                    type="text"
                    required
                    value={optA}
                    onChange={(e) => setOptA(e.target.value)}
                    placeholder="A Seçeneği (Örn: A) 12)"
                    className="w-full px-3 py-2 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] text-[#111827] text-xs"
                  />
                  <input
                    type="text"
                    required
                    value={optB}
                    onChange={(e) => setOptB(e.target.value)}
                    placeholder="B Seçeneği (Örn: B) 15)"
                    className="w-full px-3 py-2 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] text-[#111827] text-xs"
                  />
                  <input
                    type="text"
                    required
                    value={optC}
                    onChange={(e) => setOptC(e.target.value)}
                    placeholder="C Seçeneği (Örn: C) 18)"
                    className="w-full px-3 py-2 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] text-[#111827] text-xs"
                  />
                  <input
                    type="text"
                    required
                    value={optD}
                    onChange={(e) => setOptD(e.target.value)}
                    placeholder="D Seçeneği (Örn: D) 20)"
                    className="w-full px-3 py-2 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] text-[#111827] text-xs"
                  />
                  <input
                    type="text"
                    required
                    value={optE}
                    onChange={(e) => setOptE(e.target.value)}
                    placeholder="E Seçeneği (Örn: E) 24)"
                    className="w-full px-3 py-2 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] text-[#111827] text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-[#111827]">Doğru Cevap</label>
                  <select
                    value={correctAnswer}
                    onChange={(e) => setCorrectAnswer(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#E5E7EB] text-xs bg-[#F9FAFB] font-bold text-[#0F766E]"
                  >
                    <option value={optA || 'A seçeneği'}>A) {optA}</option>
                    <option value={optB || 'B seçeneği'}>B) {optB}</option>
                    <option value={optC || 'C seçeneği'}>C) {optC}</option>
                    <option value={optD || 'D seçeneği'}>D) {optD}</option>
                    <option value={optE || 'E seçeneği'}>E) {optE}</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-[#111827]">Süre Sınırı (Dakika)</label>
                  <input
                    type="number"
                    value={timeLimit}
                    onChange={(e) => setTimeLimit(Number(e.target.value))}
                    className="w-full px-3.5 py-2 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] text-[#111827] text-xs font-mono"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-[#111827]">Çözüm Açıklaması</label>
                <textarea
                  rows={2}
                  value={explanation}
                  onChange={(e) => setExplanation(e.target.value)}
                  placeholder="Doğru çözümün adım adım açıklaması..."
                  className="w-full px-3.5 py-2 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] text-[#111827] text-xs resize-none"
                />
              </div>

              <div className="flex gap-2 pt-3 border-t border-[#E5E7EB]">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="flex-1 py-2.5 rounded-xl bg-[#F3F4F6] text-[#111827] text-xs font-semibold"
                >
                  İptal
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white text-xs font-bold"
                >
                  Soruyu Yayınla
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
