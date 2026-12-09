import { useState } from 'react';
import { X, Shield, Flag, Ban, CheckCircle2, EyeOff } from 'lucide-react';
import {
  FrekansReport,
  FrekansUser,
  StudentProfile,
  UserRole,
} from '../../types';
import { UserAvatar } from '../UserAvatar';

interface FrekansPrivacyModalsProps {
  privacyOpen: boolean;
  onClosePrivacy: () => void;
  student: StudentProfile;
  socialUser: FrekansUser;
  activeRole: UserRole;
  blockedUsers: FrekansUser[];
  reports: FrekansReport[];
  onUpdateVisibility: (allowActivityShare: boolean) => void;
  onUpdateSocialPrivacy: (patch: Partial<FrekansUser>) => void;
  onUnblockUser: (userId: string) => void;
  onResolveReport: (reportId: string, status: 'İçerik Gizlendi' | 'Reddedildi') => void;
  reportDraft: {
    targetType: FrekansReport['target_type'];
    targetId: string;
    targetLabel: string;
  } | null;
  onCloseReport: () => void;
  onSubmitReport: (reason: string) => void;
}

const REPORT_REASONS = [
  'Spam veya yanıltıcı içerik',
  'Zorbalık, taciz veya kırıcı dil',
  'Yaşa uygun olmayan veya zararlı içerik',
  'Sahte akademik veri / kopya paylaşımı',
  'Diğer topluluk kuralı ihlali',
];

export function FrekansPrivacyModals({
  privacyOpen,
  onClosePrivacy,
  student,
  socialUser,
  activeRole,
  blockedUsers,
  reports,
  onUpdateVisibility,
  onUpdateSocialPrivacy,
  onUnblockUser,
  onResolveReport,
  reportDraft,
  onCloseReport,
  onSubmitReport,
}: FrekansPrivacyModalsProps) {
  const [selectedReason, setSelectedReason] = useState(REPORT_REASONS[0]);
  const [customNote, setCustomNote] = useState('');

  return (
    <>
      {/* Privacy, Blocked List & Role-Gated Moderation Modal */}
      {privacyOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#111827]/70 backdrop-blur-sm p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl w-full max-w-lg border border-[#E5E7EB] shadow-2xl overflow-hidden my-auto">
            <div className="px-5 py-4 bg-[#111827] text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Shield className="w-4 h-4 text-[#0F766E]" />
                <h4 className="font-bold text-base">Frekans Gizlilik, Güvenlik ve Moderasyon</h4>
              </div>
              <button
                type="button"
                onClick={onClosePrivacy}
                className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs text-[#6B7280] max-h-[80vh] overflow-y-auto">
              <div className="p-3.5 rounded-xl bg-[#F0FDFA] border border-[#99F6E4] text-[#111827]">
                Frekans&apos;ta özel mesajlaşma (DM) ve grup sohbeti bulunmaz. Akademik netlerin, hedeflerin ve koç mesajların senin açık onayının dışında <strong>asla otomatik paylaşılmaz</strong>.
              </div>

              <div className="space-y-2">
                <label className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] cursor-pointer">
                  <div>
                    <div className="font-bold text-[#111827]">Gizli Hesap Modu</div>
                    <div className="text-[11px] text-[#6B7280]">
                      Onaylamadığın kişiler gönderilerini, hikâyelerini ve listelerini göremez.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={socialUser.is_private}
                    onChange={(e) => onUpdateSocialPrivacy({ is_private: e.target.checked })}
                    className="w-4 h-4 accent-[#0F766E]"
                  />
                </label>

                <label className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] cursor-pointer">
                  <div>
                    <div className="font-bold text-[#111827]">Etiketleme İzni</div>
                    <div className="text-[11px] text-[#6B7280]">
                      Diğer öğrencilerin seni gönderilerinde @kullanıcıadı ile etiketlemesine izin ver.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={socialUser.allow_tagging}
                    onChange={(e) => onUpdateSocialPrivacy({ allow_tagging: e.target.checked })}
                    className="w-4 h-4 accent-[#0F766E]"
                  />
                </label>

                <label className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] cursor-pointer">
                  <div>
                    <div className="font-bold text-[#111827]">
                      Mahfaza Akademik Etkinlik Paylaşım İzni
                    </div>
                    <div className="text-[11px] text-[#6B7280]">
                      Gönderi oluştururken kendi seçeceğin çalışma/deneme özetlerini eklemene izin verir.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={student.visibility.show_activity_on_frekans}
                    onChange={(e) => onUpdateVisibility(e.target.checked)}
                    className="w-4 h-4 accent-[#0F766E]"
                  />
                </label>
              </div>

              {/* Blocked Users List */}
              <div className="space-y-2 pt-2 border-t border-[#E5E7EB]">
                <div className="font-bold text-[#111827] flex items-center gap-1.5">
                  <Ban className="w-3.5 h-3.5 text-[#DC2626]" />
                  Engellenen Kullanıcılar ({blockedUsers.length})
                </div>
                {blockedUsers.length === 0 ? (
                  <p className="text-[11px] text-[#6B7280]">Engellenmiş kullanıcı bulunmuyor.</p>
                ) : (
                  <div className="space-y-1.5">
                    {blockedUsers.map((u) => (
                      <div
                        key={u.id}
                        className="p-2.5 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] flex items-center justify-between"
                      >
                        <div className="flex items-center gap-2 text-[#111827]">
                          <UserAvatar src={u.avatar_url} name={u.full_name} size="xs" />
                          <span>
                            <strong>{u.full_name}</strong> (@{u.username})
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => onUnblockUser(u.id)}
                          className="text-[#0F766E] font-semibold hover:underline"
                        >
                          Engeli Kaldır
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Reports History & Coach Moderation Area */}
              <div className="space-y-2 pt-2 border-t border-[#E5E7EB]">
                <div className="font-bold text-[#111827] flex items-center gap-1.5">
                  <Flag className="w-3.5 h-3.5 text-[#D97706]" />
                  Şikâyet ve Moderasyon Kayıtları ({reports.length})
                </div>
                {reports.length === 0 ? (
                  <p className="text-[11px] text-[#6B7280]">Henüz bildirilmiş içerik yok.</p>
                ) : (
                  <div className="space-y-2">
                    {reports.map((rep) => (
                      <div
                        key={rep.id}
                        className="p-3 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-[#111827] truncate">
                            {rep.target_label}
                          </span>
                          <span className="text-[11px] font-semibold text-[#B45309] shrink-0">
                            {rep.status}
                          </span>
                        </div>
                        <div className="text-[11px] text-[#6B7280]">
                          Sebep: {rep.reason} · {rep.created_at}
                        </div>

                        {activeRole === 'coach' && rep.status === 'İnceleniyor' && (
                          <div className="flex items-center gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => onResolveReport(rep.id, 'İçerik Gizlendi')}
                              className="px-2.5 py-1 rounded-lg bg-[#DC2626] hover:bg-[#B91C1C] text-white text-[11px] font-semibold flex items-center gap-1 transition"
                            >
                              <EyeOff className="w-3 h-3" /> İçeriği Gizle
                            </button>
                            <button
                              type="button"
                              onClick={() => onResolveReport(rep.id, 'Reddedildi')}
                              className="px-2.5 py-1 rounded-lg bg-white hover:bg-[#F3F4F6] border border-[#E5E7EB] text-[11px] font-semibold text-[#111827] flex items-center gap-1 transition"
                            >
                              <CheckCircle2 className="w-3 h-3" /> İhlal Yok
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                    {activeRole !== 'coach' && (
                      <p className="text-[11px] text-[#6B7280]">
                        Not: İçerik gizleme ve moderasyon kararları yalnızca yetkili koç/moderatör hesabı tarafından verilir.
                      </p>
                    )}
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={onClosePrivacy}
                className="w-full py-2.5 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white font-semibold transition"
              >
                Tamam
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Report Submission Modal */}
      {reportDraft && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#111827]/70 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl w-full max-w-md border border-[#E5E7EB] shadow-2xl overflow-hidden">
            <div className="px-5 py-4 bg-[#111827] text-white flex items-center justify-between">
              <h4 className="font-bold text-sm">İçeriği / Kullanıcıyı Şikâyet Et</h4>
              <button
                type="button"
                onClick={onCloseReport}
                className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                const fullReason = customNote.trim()
                  ? `${selectedReason} (${customNote.trim()})`
                  : selectedReason;
                onSubmitReport(fullReason);
                setCustomNote('');
              }}
              className="p-5 space-y-3.5 text-xs"
            >
              <div className="p-3 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] text-[#111827]">
                Bildirilen: <strong>{reportDraft.targetLabel}</strong>
              </div>

              <div className="space-y-1.5">
                {REPORT_REASONS.map((r) => (
                  <label
                    key={r}
                    className="flex items-center gap-2 p-2.5 rounded-xl border border-[#E5E7EB] cursor-pointer hover:bg-[#F9FAFB] transition"
                  >
                    <input
                      type="radio"
                      name="report-reason"
                      checked={selectedReason === r}
                      onChange={() => setSelectedReason(r)}
                      className="accent-[#0F766E]"
                    />
                    <span className="text-[#111827] font-medium">{r}</span>
                  </label>
                ))}
              </div>

              <textarea
                rows={2}
                value={customNote}
                onChange={(e) => setCustomNote(e.target.value)}
                placeholder="Ek açıklama (isteğe bağlı)..."
                className="w-full px-3 py-2 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] text-[#111827] focus:border-[#0F766E] focus:outline-none resize-none"
              />

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={onCloseReport}
                  className="flex-1 py-2.5 rounded-xl bg-[#F3F4F6] hover:bg-[#E5E7EB] text-[#111827] font-semibold transition"
                >
                  İptal
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white font-semibold transition"
                >
                  Şikâyeti Gönder
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
