import { useState, useRef, useEffect } from 'react';
import {
  Save,
  Camera,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  Upload,
  Clock,
  GraduationCap,
  Key,
  Copy,
  Check,
  RefreshCw,
  Share2,
} from 'lucide-react';
import { CoachProfile } from '../../types';
import { UserAvatar } from '../UserAvatar';
import { ImageCropModal } from '../ImageCropModal';
import {
  syncCoachProfileMetadata,
  uploadImageToSupabaseBucket,
} from '../../services/supabaseCapabilities';
import {
  compressImageForUpload,
  getExtensionForMime,
} from '../../services/imageCompression';
import {
  loadCoachInviteCode,
  renewCoachInvitationCode,
} from '../../services/supabasePersistence';

interface CoachProfileSectionProps {
  coachProfile: CoachProfile;
  isDemoSession: boolean;
  onUpdateCoachProfile: (updated: Partial<CoachProfile>) => void;
}

const ALLOWED_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
const MAX_AVATAR_BYTES = 5 * 1024 * 1024;

export function CoachProfileSection({
  coachProfile,
  isDemoSession,
  onUpdateCoachProfile,
}: CoachProfileSectionProps) {
  const [fullName, setFullName] = useState(coachProfile.full_name);
  const [title, setTitle] = useState(coachProfile.title);
  const [specialtiesText, setSpecialtiesText] = useState(coachProfile.specialties.join(', '));
  const [bio, setBio] = useState(coachProfile.bio);
  const [education, setEducation] = useState(coachProfile.education || '');
  const [workingHours, setWorkingHours] = useState(coachProfile.working_hours || '');

  const [inviteCode, setInviteCode] = useState<string | null>(null);
  const [loadingInvite, setLoadingInvite] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const [saving, setSaving] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [cropFile, setCropFile] = useState<File | null>(null);
  const [cropOpen, setCropOpen] = useState(false);
  const [statusBanner, setStatusBanner] = useState<{
    type: 'success' | 'warning' | 'error';
    text: string;
  } | null>(null);

  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (coachProfile.id && !isDemoSession) {
      loadCoachInviteCode(coachProfile.id).then(async (code) => {
        if (code) {
          setInviteCode(code);
        } else {
          setLoadingInvite(true);
          const res = await renewCoachInvitationCode(coachProfile.id);
          setLoadingInvite(false);
          if (res.ok && res.code) {
            setInviteCode(res.code);
          } else {
            setStatusBanner({
              type: 'error',
              text: res.error || 'İlk davet kodu otomatik oluşturulamadı.',
            });
          }
        }
      });
    } else if (isDemoSession) {
      setInviteCode('MHF-DEMO-KOC');
    }
  }, [coachProfile.id, isDemoSession]);

  const handleRenewInviteCode = async () => {
    if (isDemoSession) {
      setInviteCode(`MHF-DEMO-${Math.random().toString(36).slice(2, 6).toUpperCase()}`);
      setStatusBanner({ type: 'success', text: 'Demo koç davet kodu yenilendi.' });
      return;
    }
    setLoadingInvite(true);
    const res = await renewCoachInvitationCode(coachProfile.id);
    setLoadingInvite(false);
    if (res.ok && res.code) {
      setInviteCode(res.code);
      setStatusBanner({ type: 'success', text: 'Yeni koç davet kodu başarıyla üretildi.' });
    } else {
      setStatusBanner({ type: 'error', text: res.error || 'Davet kodu üretilemedi.' });
    }
  };

  const inviteLink = inviteCode ? `${window.location.origin}/?invite=${inviteCode}` : '';

  const handleCopyLink = () => {
    if (!inviteLink) return;
    navigator.clipboard.writeText(inviteLink);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 3000);
  };


  const handleSelectPhoto = (file: File | undefined) => {
    if (!file) return;
    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
      setStatusBanner({
        type: 'error',
        text: 'Yalnızca PNG, JPG veya WebP formatındaki profil fotoğrafları yüklenebilir.',
      });
      return;
    }
    if (file.size > MAX_AVATAR_BYTES) {
      setStatusBanner({
        type: 'error',
        text: 'Profil fotoğrafı en fazla 5 MB olabilir.',
      });
      return;
    }
    setStatusBanner(null);
    setCropFile(file);
    setCropOpen(true);
  };

  const handleConfirmCrop = async (croppedFile: File, previewDataUrl: string) => {
    setCropOpen(false);
    setCropFile(null);
    setUploadingPhoto(true);

    try {
      const uploadFile = await compressImageForUpload(croppedFile);
      const ext = getExtensionForMime(uploadFile.type);
      const uploadRes = await uploadImageToSupabaseBucket(
        'avatars',
        `${coachProfile.id}/coach_${Date.now()}.${ext}`,
        uploadFile
      );

      if (uploadRes.ok && uploadRes.publicUrl) {
        onUpdateCoachProfile({ avatar_url: uploadRes.publicUrl });
        await syncCoachProfileMetadata({ avatar_url: uploadRes.publicUrl }, isDemoSession);
        setStatusBanner({
          type: 'success',
          text: 'Koç profil fotoğrafı kalıcı olarak yüklendi ve güncellendi.',
        });
      } else {
        onUpdateCoachProfile({ avatar_url: previewDataUrl });
        setStatusBanner({
          type: 'warning',
          text: `${uploadRes.error || 'Storage yüklemesi yapılamadı.'} Oturum içi önizleme güncellendi.`,
        });
      }
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim()) {
      setStatusBanner({ type: 'error', text: 'Ad Soyad alanı boş bırakılamaz.' });
      return;
    }
    setSaving(true);
    setStatusBanner(null);

    const parsedSpecialties = specialtiesText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const patch: Partial<CoachProfile> = {
      full_name: fullName.trim(),
      title: title.trim() || 'Akademik Koç',
      specialties: parsedSpecialties,
      bio: bio.trim(),
      education: education.trim() || undefined,
      working_hours: workingHours.trim() || undefined,
    };

    onUpdateCoachProfile(patch);
    const syncRes = await syncCoachProfileMetadata(patch, isDemoSession);
    setSaving(false);

    if (syncRes.ok && syncRes.persistedToAuth) {
      setStatusBanner({
        type: 'success',
        text: 'Koç profiliniz mevcut Supabase Auth hesabına kaydedildi.',
      });
    } else {
      setStatusBanner({
        type: syncRes.ok ? 'warning' : 'error',
        text: syncRes.message || 'Koç profili aktif oturumda güncellendi.',
      });
    }
  };

  return (
    <div className="max-w-4xl space-y-6">
      {statusBanner && (
        <div
          className={`p-4 rounded-2xl border text-xs sm:text-sm font-medium flex items-start gap-2.5 ${
            statusBanner.type === 'success'
              ? 'bg-[#F0FDFA] border-[#99F6E4] text-[#0F766E]'
              : statusBanner.type === 'warning'
              ? 'bg-[#FFFBEB] border-[#FDE68A] text-[#D97706]'
              : 'bg-[#FEF2F2] border-[#FECACA] text-[#DC2626]'
          }`}
        >
          {statusBanner.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          )}
          <span>{statusBanner.text}</span>
        </div>
      )}

      {/* Coach Identity Card */}
      <div className="bg-white rounded-2xl border border-[#E5E7EB] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          <UserAvatar
            src={coachProfile.avatar_url}
            name={coachProfile.full_name}
            size="xl"
            ringClassName="border-2 border-[#99F6E4]"
          />
          <div className="min-w-0">
            <div className="text-xs font-semibold text-[#0F766E]">Akademik Koç Hesabı</div>
            <h4 className="text-xl font-bold text-[#111827] truncate">{coachProfile.full_name}</h4>
            <p className="text-xs text-[#6B7280] truncate">{coachProfile.title}</p>
            <p className="text-[11px] text-[#6B7280] mt-0.5 truncate">{coachProfile.email}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <input
            ref={fileRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="hidden"
            onChange={(e) => {
              handleSelectPhoto(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            disabled={uploadingPhoto}
            onClick={() => fileRef.current?.click()}
            className="px-3.5 py-2 rounded-xl bg-[#F9FAFB] hover:bg-[#F3F4F6] border border-[#E5E7EB] text-[#111827] text-xs font-semibold flex items-center gap-1.5"
          >
            {uploadingPhoto ? (
              <Upload className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Camera className="w-3.5 h-3.5 text-[#0F766E]" />
            )}
            Fotoğraf Değiştir
          </button>

          {coachProfile.avatar_url && (
            <button
              type="button"
              onClick={() => onUpdateCoachProfile({ avatar_url: '' })}
              className="px-3 py-2 rounded-xl bg-[#FEF2F2] hover:bg-[#FEF2F2] border border-[#FECACA] text-[#DC2626] text-xs font-semibold flex items-center gap-1"
            >
              <Trash2 className="w-3.5 h-3.5" /> Kaldır
            </button>
          )}
        </div>
      </div>

      {/* Student Invite & Matching Center Card */}
      <div className="bg-white rounded-2xl border border-[#E5E7EB] p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#E5E7EB] pb-3">
          <div>
            <div className="text-xs font-semibold text-[#0F766E] flex items-center gap-1.5">
              <Key className="w-4 h-4" /> Öğrenci Davet & Eşleşme Merkezi
            </div>
            <h4 className="text-base font-bold text-[#111827] mt-0.5">
              Öğrencilerinizle Güvenli Eşleşme Kodunuz
            </h4>
          </div>
          <button
            type="button"
            disabled={loadingInvite}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              handleRenewInviteCode();
            }}
            className="px-3 py-2 rounded-xl bg-[#F9FAFB] hover:bg-[#F3F4F6] border border-[#E5E7EB] text-[#111827] text-xs font-semibold inline-flex items-center gap-1.5 transition"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-[#0F766E] ${loadingInvite ? 'animate-spin' : ''}`} />
            {inviteCode ? 'Yeni Kod Üret' : 'Davet Kodu Oluştur'}
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-center">
          <div className="md:col-span-2 space-y-2">
            <label className="block text-xs font-semibold text-[#6B7280]">
              Öğrenci Kayıt ve Eşleşme Bağlantısı
            </label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                readOnly
                value={inviteCode ? inviteLink : 'Davet kodu henüz üretilmedi'}
                className="w-full px-3.5 py-2 rounded-xl bg-[#F9FAFB] border border-[#E5E7EB] text-xs font-mono text-[#111827] select-all"
              />
              <button
                type="button"
                disabled={!inviteCode}
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  handleCopyLink();
                }}
                className="px-4 py-2 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 transition disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {copiedLink ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedLink ? 'Kopyalandı' : 'Kopyala'}
              </button>
            </div>
            <p className="text-[11px] text-[#6B7280]">
              Bu bağlantıyı öğrencinize gönderdiğinizde, kayıt veya profil sayfasından otomatik olarak koçunuz olarak eşleşirler.
            </p>
          </div>

          <div className="bg-[#F0FDFA] border border-[#99F6E4] rounded-xl p-3.5 text-center space-y-1">
            <div className="text-[11px] font-semibold text-[#0F766E]">Aktif Davet Kodu</div>
            <div className="text-xl font-mono font-bold text-[#111827] tracking-wider">
              {inviteCode || '—'}
            </div>
            <div className="text-[10px] text-[#6B7280]">
              Güvenli RPC / Kapasite Korumalı
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#E5E7EB]">
          <button
            type="button"
            disabled={!inviteCode}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              if (inviteCode) {
                const shareText = `Mahfaza.co akademik koçluk eşleşme davet bağlantım: ${inviteLink}`;
                window.open(
                  `https://wa.me/?text=${encodeURIComponent(shareText)}`,
                  '_blank',
                  'noopener,noreferrer'
                );
              }
            }}
            className="px-3.5 py-2 rounded-xl bg-[#25D366]/10 hover:bg-[#25D366]/20 border border-[#25D366]/30 text-[#075E54] text-xs font-semibold inline-flex items-center gap-1.5 transition disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Share2 className="w-3.5 h-3.5" /> WhatsApp ile Paylaş
          </button>
        </div>
      </div>

      {/* Coach Form */}

      <form
        onSubmit={handleSave}
        className="bg-white rounded-2xl border border-[#E5E7EB] p-5 sm:p-6 space-y-5"
      >
        <h4 className="font-bold text-base text-[#111827] border-b border-[#E5E7EB] pb-3">
          Koç Profili ve Çalışma Düzeni
        </h4>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-[#111827] mb-1">Ad Soyad *</label>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] text-[#111827] text-sm focus:border-[#0F766E] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#111827] mb-1">Unvan</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Örn: Kıdemli YKS Matematik Koçu"
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] text-[#111827] text-sm focus:border-[#0F766E] focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-[#111827] mb-1">
              Uzmanlık Alanları (virgülle ayırın)
            </label>
            <input
              type="text"
              value={specialtiesText}
              onChange={(e) => setSpecialtiesText(e.target.value)}
              placeholder="Örn: YKS Sayısal Strateji, Deneme Analizi, Zaman Yönetimi"
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] text-[#111827] text-sm focus:border-[#0F766E] focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-[#111827] mb-1">Biyografi</label>
            <textarea
              rows={3}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] text-[#111827] text-sm resize-none focus:border-[#0F766E] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#111827] mb-1 flex items-center gap-1">
              <GraduationCap className="w-3.5 h-3.5 text-[#0F766E]" /> Eğitim Bilgileri
            </label>
            <input
              type="text"
              value={education}
              onChange={(e) => setEducation(e.target.value)}
              placeholder="Örn: ODTÜ Matematik Öğretmenliği"
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] text-[#111827] text-sm focus:border-[#0F766E] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#111827] mb-1 flex items-center gap-1">
              <Clock className="w-3.5 h-3.5 text-[#0F766E]" /> Çalışma Saatleri
            </label>
            <input
              type="text"
              value={workingHours}
              onChange={(e) => setWorkingHours(e.target.value)}
              placeholder="Örn: Hafta içi 09:00 – 19:00"
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] text-[#111827] text-sm focus:border-[#0F766E] focus:outline-none"
            />
          </div>
        </div>

        <div className="pt-4 border-t border-[#E5E7EB] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs text-[#6B7280]">
            Hesap Rolü: <strong className="text-[#111827]">coach</strong> · Kimlik sistemi mevcut Supabase Auth üzerinden çalışır.
          </div>
          <button
            type="submit"
            disabled={saving}
            className="px-6 py-2.5 rounded-xl bg-[#0F766E] hover:bg-[#115E59] text-white font-semibold text-sm flex items-center justify-center gap-2 disabled:opacity-60"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Kaydediliyor...' : 'Koç Profilini Kaydet'}
          </button>
        </div>
      </form>

      <ImageCropModal
        isOpen={cropOpen}
        file={cropFile}
        aspect="avatar"
        onClose={() => {
          setCropOpen(false);
          setCropFile(null);
        }}
        onConfirmCrop={handleConfirmCrop}
      />
    </div>
  );
}
