import { useState, useRef, useMemo } from 'react';
import {
  Upload,
  Award,
  X,
  FileCheck2,
  AlertTriangle,
  Database,
  Eye,
  CheckCircle2,
  Trash2,
} from 'lucide-react';
import { AytField, ExamType, StudyProof } from '../../types';
import { uploadImageToSupabaseBucket } from '../../services/supabaseCapabilities';
import {
  compressImageForUpload,
  replaceExtensionForMime,
} from '../../services/imageCompression';
import { SafeDeleteResult } from '../../services/supabasePersistence';
import { getStudySubjectsForProfile } from '../../config/exams';

interface CalismaKanitlariViewProps {
  studentId: string;
  examType: ExamType;
  aytField?: AytField;
  proofs: StudyProof[];
  schemaAvailable?: boolean;
  onAddProof: (proof: StudyProof) => void;
  onDeleteProof?: (proofId: string) => Promise<SafeDeleteResult>;
}

const ALLOWED_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
const MAX_PROOF_BYTES = 10 * 1024 * 1024; // 10 MB

export function CalismaKanitlariView({
  studentId,
  examType,
  aytField,
  proofs,
  schemaAvailable = false,
  onAddProof,
  onDeleteProof,
}: CalismaKanitlariViewProps) {
  const subjects = useMemo(
    () => getStudySubjectsForProfile(examType, aytField),
    [examType, aytField]
  );
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState(subjects[0]?.name || 'Matematik');
  const [topic, setTopic] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewDataUrl, setPreviewDataUrl] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [statusBanner, setStatusBanner] = useState<{
    type: 'success' | 'warning' | 'error';
    text: string;
  } | null>(null);
  const [inspectProof, setInspectProof] = useState<StudyProof | null>(null);
  const [confirmDeleteProof, setConfirmDeleteProof] = useState<StudyProof | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleFileChange = (file: File | undefined) => {
    setFormError(null);
    if (!file) return;

    if (!ALLOWED_TYPES.includes(file.type)) {
      setFormError('Desteklenmeyen dosya türü. Yalnızca PNG, JPG veya WebP seçiniz.');
      return;
    }

    if (file.size > MAX_PROOF_BYTES) {
      setFormError('Dosya boyutu çok büyük. Maksimum 10 MB yükleyebilirsiniz.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      setSelectedFile(file);
      setPreviewDataUrl(typeof reader.result === 'string' ? reader.result : '');
    };
    reader.readAsDataURL(file);
  };

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!title.trim()) {
      setFormError('Lütfen çalışma kanıtı başlığını girin.');
      return;
    }
    if (!selectedFile || !previewDataUrl) {
      setFormError('Lütfen en az bir kanıt fotoğrafı seçin (PNG, JPG veya WebP).');
      return;
    }

    setUploading(true);
    const uploadFile = await compressImageForUpload(selectedFile);
    const normalizedName = replaceExtensionForMime(uploadFile.name, uploadFile.type);
    const safeName = normalizedName.replace(/[^a-zA-Z0-9._-]/g, '');
    const storagePath = `${studentId}/${Date.now()}_${safeName}`;
    const uploadRes = await uploadImageToSupabaseBucket('study-proofs', storagePath, uploadFile);
    setUploading(false);

    const newProof: StudyProof = {
      id: `proof-${Date.now()}`,
      student_id: studentId,
      title: title.trim(),
      subject,
      topic: topic.trim() || 'Genel Çalışma',
      date: new Date().toLocaleDateString('tr-TR', {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      }),
      status: 'İnceleniyor',
      xp_earned: 0,
      image_url: uploadRes.ok && uploadRes.publicUrl ? uploadRes.publicUrl : previewDataUrl,
      storage_persisted: Boolean(uploadRes.ok && uploadRes.publicUrl),
    };

    onAddProof(newProof);
    setTitle('');
    setTopic('');
    setSelectedFile(null);
    setPreviewDataUrl('');
    setShowUploadModal(false);

    if (uploadRes.ok && uploadRes.publicUrl) {
      setStatusBanner({
        type: 'success',
        text: 'Kanıt fotoğrafı kalıcı depolamaya yüklendi ve koç onayına gönderildi.',
      });
    } else {
      setStatusBanner({
        type: 'warning',
        text: `${uploadRes.error || 'Supabase Storage yüklemesi başarısız oldu.'} Kanıt yalnızca aktif oturumda koç inceleme listesine eklendi; kalıcı kayıt için Storage bucket ve tablo onayı gerekmektedir.`,
      });
    }
  };

  return (
    <div className="space-y-6 w-full max-w-full overflow-x-hidden">
      {!schemaAvailable && (
        <div className="bg-[#FFFBEB] border border-[#FDE68A] rounded-2xl p-4 flex items-start gap-3 text-xs text-[#D97706]">
          <Database className="w-4 h-4 shrink-0 mt-0.5" />
          <div>
            <span className="font-bold">Storage & Veritabanı Durumu:</span> Supabase projesinde{' '}
            <code className="font-mono bg-white/80 px-1 rounded">study-proofs</code> bucket’ı ve{' '}
            <code className="font-mono bg-white/80 px-1 rounded">study_proofs</code> tablosu henüz bulunmadığından yüklemeler oturum içinde koç paneline aktarılır.
          </div>
        </div>
      )}

      {statusBanner && (
        <div
          className={`p-4 rounded-2xl border text-xs sm:text-sm font-medium flex items-start justify-between gap-3 ${
            statusBanner.type === 'success'
              ? 'bg-[#F0FDFA] border-[#99F6E4] text-[#0F766E]'
              : statusBanner.type === 'warning'
              ? 'bg-[#FFFBEB] border-[#FDE68A] text-[#D97706]'
              : 'bg-[#FEF2F2] border-[#FECACA] text-[#DC2626]'
          }`}
        >
          <div className="flex items-start gap-2">
            {statusBanner.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            )}
            <span>{statusBanner.text}</span>
          </div>
          <button type="button" onClick={() => setStatusBanner(null)}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Header */}
      <div className="bg-white rounded-2xl p-5 sm:p-6 border border-[#E5E7EB] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h3 className="text-xl font-bold text-[#111827]">Çalışma Kanıtlarım ve Notlar</h3>
          <p className="text-xs text-[#6B7280] mt-1">
            Çözdüğün soru bankalarını, deneme optiklerini ve çalışma notlarını koçuna kanıt olarak yükle. XP, koç onayından sonra tanımlanır.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setFormError(null);
            setShowUploadModal(true);
          }}
          className="w-full sm:w-auto min-h-[42px] px-5 py-2.5 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white font-semibold text-xs sm:text-sm transition flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
        >
          <Upload className="w-4 h-4" />
          Kanıt Fotoğrafı Yükle
        </button>
      </div>

      {/* Proofs Grid */}
      {proofs.length === 0 ? (
        <div className="bg-white rounded-2xl border border-[#E5E7EB] p-12 text-center space-y-2">
          <FileCheck2 className="w-10 h-10 text-[#99F6E4] mx-auto" />
          <p className="text-sm font-semibold text-[#111827]">Henüz yüklenmiş çalışma kanıtı yok.</p>
          <p className="text-xs text-[#6B7280]">
            İlk çalışma fotoğrafını yükleyerek koç değerlendirmesi alabilirsin.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {proofs.map((proof) => (
            <div
              key={proof.id}
              className="bg-white rounded-2xl border border-[#E5E7EB] overflow-hidden flex flex-col justify-between hover:border-[#0F766E] transition"
            >
              <div>
                <div className="relative h-44 bg-[#F9FAFB] overflow-hidden flex items-center justify-center border-b border-[#E5E7EB]">
                  {proof.image_url ? (
                    <img
                      src={proof.image_url}
                      alt={proof.title}
                      loading="lazy"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="flex flex-col items-center gap-2 text-[#6B7280] p-4 text-center">
                      <FileCheck2 className="w-10 h-10 text-[#0F766E]/60" />
                      <span className="text-xs font-medium text-[#111827]">
                        {proof.subject} · {proof.topic}
                      </span>
                    </div>
                  )}

                  <span
                    className={`absolute top-3 right-3 px-2.5 py-1 rounded-lg text-[11px] font-bold ${
                      proof.status === 'Onaylandı'
                        ? 'bg-[#0F766E] text-white'
                        : proof.status === 'Revizyon'
                        ? 'bg-[#DC2626] text-white'
                        : 'bg-[#D97706] text-white'
                    }`}
                  >
                    {proof.status}
                  </span>

                  {proof.image_url && (
                    <button
                      type="button"
                      onClick={() => setInspectProof(proof)}
                      className="absolute bottom-3 right-3 p-2 rounded-lg bg-[#111827]/75 text-white hover:bg-[#111827] transition"
                      title="Görseli Büyüt"
                    >
                      <Eye className="w-4 h-4" />
                    </button>
                  )}
                </div>

                <div className="p-5 space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-[#0F766E]">{proof.subject}</span>
                    <span className="text-[#6B7280]">{proof.date}</span>
                  </div>

                  <h4 className="font-bold text-[#111827] text-sm sm:text-base">{proof.title}</h4>
                  <p className="text-xs text-[#6B7280]">Konu: {proof.topic}</p>

                  {proof.coach_note && (
                    <div className="text-xs bg-[#F0FDFA] border border-[#99F6E4] rounded-xl p-2.5 text-[#111827]">
                      <span className="font-bold text-[#0F766E]">Koç Notu: </span>
                      {proof.coach_note}
                    </div>
                  )}
                </div>
              </div>

              <div className="px-5 py-3.5 border-t border-[#E5E7EB] bg-[#F9FAFB] flex items-center justify-between gap-2 text-xs">
                <span className="text-[#6B7280]">
                  {proof.storage_persisted ? 'Kalıcı Depolama' : 'Oturum İçi Kayıt'}
                </span>
                <div className="flex items-center gap-2.5">
                  <span className="font-bold text-[#D97706] flex items-center gap-1 tabular-nums">
                    <Award className="w-4 h-4" />{' '}
                    {proof.status === 'Onaylandı' ? `+${proof.xp_earned} XP` : 'Onay Bekliyor'}
                  </span>
                  {onDeleteProof && (
                    <button
                      type="button"
                      disabled={deletingId === proof.id}
                      onClick={() => setConfirmDeleteProof(proof)}
                      aria-label={`${proof.title} kanıtını sil`}
                      title="Kanıtı Sil"
                      className="p-1.5 rounded-lg bg-white border border-[#E5E7EB] hover:border-[#DC2626] hover:bg-[#FEF2F2] text-[#6B7280] hover:text-[#DC2626] transition disabled:opacity-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Upload Modal */}
      {showUploadModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#111827]/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl w-full max-w-md border border-[#E5E7EB] shadow-2xl overflow-hidden my-auto">
            <div className="px-5 py-4 bg-[#F9FAFB] border-b border-[#E5E7EB] text-[#111827] flex items-center justify-between">
              <h3 className="text-base font-bold">Çalışma Kanıtı Yükle</h3>
              <button
                type="button"
                onClick={() => setShowUploadModal(false)}
                className="p-1.5 rounded-lg bg-[#F3F4F6] hover:bg-[#E5E7EB] text-[#6B7280]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleUpload} className="p-5 space-y-4">
              {formError && (
                <div className="p-3 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#DC2626] font-medium">
                  {formError}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-[#111827] mb-1">
                  Açıklama / Başlık *
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Örn: Fizik Optik Testi Çözüldü (45 Soru)"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] text-sm focus:outline-none focus:border-[#0F766E]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#111827] mb-1">Ders</label>
                  <select
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-[#E5E7EB] text-sm bg-white focus:outline-none focus:border-[#0F766E]"
                  >
                    {subjects.map((sub) => (
                      <option key={sub.id} value={sub.name}>
                        {sub.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#111827] mb-1">Konu</label>
                  <input
                    type="text"
                    value={topic}
                    onChange={(e) => setTopic(e.target.value)}
                    placeholder="Örn: Optik"
                    className="w-full px-3 py-2.5 rounded-xl border border-[#E5E7EB] text-sm focus:outline-none focus:border-[#0F766E]"
                  />
                </div>
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => handleFileChange(e.target.files?.[0])}
              />

              <div
                onClick={() => fileInputRef.current?.click()}
                className="border-2 border-dashed border-[#D1D5DB] hover:border-[#0F766E] rounded-2xl p-5 text-center cursor-pointer transition bg-[#F9FAFB]"
              >
                {previewDataUrl ? (
                  <div className="space-y-2">
                    <img
                      src={previewDataUrl}
                      alt="Kanıt Önizleme"
                      className="max-h-40 mx-auto rounded-xl object-contain"
                    />
                    <span className="text-xs font-semibold text-[#0F766E] block">
                      {selectedFile?.name} (Değiştirmek için tıklayın)
                    </span>
                  </div>
                ) : (
                  <>
                    <Upload className="w-7 h-7 text-[#6B7280] mx-auto mb-2" />
                    <span className="text-xs font-semibold text-[#111827] block">
                      Fotoğraf seçmek için tıklayın
                    </span>
                    <span className="text-[11px] text-[#6B7280] mt-1 block">
                      PNG, JPG, WebP (Maks. 10 MB)
                    </span>
                  </>
                )}
              </div>

              <div className="flex gap-3 pt-2 border-t border-[#E5E7EB]">
                <button
                  type="button"
                  onClick={() => setShowUploadModal(false)}
                  className="flex-1 min-h-[42px] py-2.5 rounded-xl bg-[#F3F4F6] text-[#111827] font-semibold text-xs"
                >
                  İptal
                </button>
                <button
                  type="submit"
                  disabled={uploading}
                  className="flex-1 min-h-[42px] py-2.5 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white font-semibold text-xs disabled:opacity-60"
                >
                  {uploading ? 'Yükleniyor...' : 'Kanıtı Gönder'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Inspect Proof Modal */}
      {inspectProof && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#111827]/75 p-4">
          <div className="bg-white rounded-2xl max-w-xl w-full overflow-hidden border border-[#E5E7EB] shadow-2xl">
            <div className="px-5 py-3.5 bg-[#F9FAFB] border-b border-[#E5E7EB] text-[#111827] flex items-center justify-between">
              <span className="font-bold text-sm truncate">{inspectProof.title}</span>
              <button
                type="button"
                onClick={() => setInspectProof(null)}
                className="p-1.5 rounded-lg bg-[#F3F4F6] hover:bg-[#E5E7EB] text-[#6B7280]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 bg-[#111827] flex items-center justify-center max-h-[75vh]">
              <img
                src={inspectProof.image_url}
                alt={inspectProof.title}
                className="max-h-[65vh] object-contain rounded-lg"
              />
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {confirmDeleteProof && onDeleteProof && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#111827]/65 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-proof-modal-title"
        >
          <div className="bg-white rounded-2xl w-full max-w-md border border-[#E5E7EB] shadow-2xl overflow-hidden">
            <div className="px-5 py-4 bg-[#FEF2F2] border-b border-[#FECACA] flex items-center justify-between">
              <div className="flex items-center gap-2 text-[#DC2626] font-bold text-sm">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span id="delete-proof-modal-title">Çalışma Kanıtını Sil</span>
              </div>
              <button
                type="button"
                disabled={Boolean(deletingId)}
                onClick={() => setConfirmDeleteProof(null)}
                className="p-1 rounded-lg hover:bg-[#FEE2E2] text-[#DC2626]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <p className="text-xs sm:text-sm text-[#111827] leading-relaxed">
                <strong>“{confirmDeleteProof.title}”</strong> çalışma kanıtı ve başka yerde referanslanmayan depolama görseli kalıcı olarak silinecektir. Bu işlem geri alınamaz.
              </p>
              <div className="flex items-center gap-3 pt-2 border-t border-[#E5E7EB]">
                <button
                  type="button"
                  disabled={Boolean(deletingId)}
                  onClick={() => setConfirmDeleteProof(null)}
                  className="flex-1 min-h-[42px] rounded-xl bg-[#F3F4F6] hover:bg-[#E5E7EB] text-[#111827] text-xs font-semibold transition"
                >
                  Vazgeç
                </button>
                <button
                  type="button"
                  disabled={Boolean(deletingId)}
                  onClick={async () => {
                    const target = confirmDeleteProof;
                    setDeletingId(target.id);
                    const res = await onDeleteProof(target.id);
                    setDeletingId(null);
                    setConfirmDeleteProof(null);
                    if (!res.ok) {
                      setStatusBanner({
                        type: 'error',
                        text: res.error || 'Çalışma kanıtı silinemedi.',
                      });
                    } else if (res.warning) {
                      setStatusBanner({ type: 'warning', text: res.warning });
                    } else {
                      setStatusBanner({
                        type: 'success',
                        text: 'Çalışma kanıtı kalıcı olarak silindi.',
                      });
                    }
                  }}
                  className="flex-1 min-h-[42px] rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white text-xs font-semibold transition disabled:opacity-60"
                >
                  {deletingId ? 'Siliniyor...' : 'Evet, Kalıcı Sil'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
