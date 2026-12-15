import { useEffect } from 'react';
import { FileText, ShieldCheck, X } from 'lucide-react';
import {
  DEFAULT_LEGAL_AND_SHOPIER_SETTINGS,
  hasPublicTaxInfo,
  LegalAndShopierSettings,
  LegalModalType,
} from '../config/legalAndShopierConfig';

interface LegalDocumentModalProps {
  activeModal: LegalModalType | null;
  settings?: LegalAndShopierSettings | null;
  onClose: () => void;
  onSwitchModal?: (next: LegalModalType) => void;
}

const LEGAL_TAB_LABELS: Array<{ id: LegalModalType; label: string }> = [
  { id: 'mesafeli_satis', label: 'Mesafeli Satış Sözleşmesi' },
  { id: 'iptal_iade', label: 'İptal ve İade Koşulları' },
  { id: 'kvkk', label: 'Gizlilik ve KVKK' },
];

export function LegalDocumentModal({
  activeModal,
  settings,
  onClose,
  onSwitchModal,
}: LegalDocumentModalProps) {
  const effective = settings || DEFAULT_LEGAL_AND_SHOPIER_SETTINGS;
  const showTaxRow = hasPublicTaxInfo(effective);

  useEffect(() => {
    if (!activeModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeModal, onClose]);

  if (!activeModal) return null;

  const titleByType: Record<LegalModalType, string> = {
    mesafeli_satis: 'Mesafeli Satış Sözleşmesi',
    iptal_iade: 'İptal ve İade Koşulları',
    kvkk: 'Gizlilik Politikası ve KVKK Aydınlatma Metni',
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="mahfaza-legal-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-[140] bg-black/55 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 overflow-y-auto"
    >
      <div className="relative w-full max-w-2xl bg-white rounded-3xl border border-slate-200 shadow-2xl my-auto max-h-[90dvh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 pt-5 pb-4 border-b border-slate-200 bg-white shrink-0 space-y-3">
          <div className="flex items-start justify-between gap-4">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#5B21B6]">
                {activeModal === 'kvkk' ? (
                  <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span>Mahfaza.co Resmî Bilgilendirme</span>
              </div>
              <h2
                id="mahfaza-legal-modal-title"
                className="text-lg sm:text-xl font-black text-[#0F172A] tracking-tight"
              >
                {titleByType[activeModal]}
              </h2>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Kapat"
              className="w-9 h-9 rounded-xl bg-[#F7F8FC] hover:bg-slate-100 border border-slate-200 flex items-center justify-center text-[#475569] hover:text-[#0F172A] transition shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {onSwitchModal && (
            <div className="flex flex-wrap gap-1.5">
              {LEGAL_TAB_LABELS.map((tab) => {
                const isActive = activeModal === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => onSwitchModal(tab.id)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition whitespace-nowrap ${
                      isActive
                        ? 'bg-[#0F172A] text-white'
                        : 'bg-[#F7F8FC] text-[#475569] hover:text-[#0F172A] border border-slate-200'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto flex-1 space-y-5 text-xs sm:text-sm text-[#334155] leading-relaxed">
          {/* Dynamic Provider Info Box */}
          <div className="rounded-2xl bg-[#F7F8FC] border border-slate-200 p-4 space-y-1.5 text-xs">
            <div className="font-extrabold text-[#0F172A]">Hizmet Sağlayıcı Bilgileri</div>
            <div>
              <span className="text-[#64748B]">Sağlayıcı:</span>{' '}
              <strong className="text-[#0F172A]">{effective.providerName}</strong>
            </div>
            <div>
              <span className="text-[#64748B]">Adres / Şehir:</span>{' '}
              <strong className="text-[#0F172A]">{effective.providerAddress}</strong>
            </div>
            <div>
              <span className="text-[#64748B]">E-posta:</span>{' '}
              <strong className="text-[#0F172A]">{effective.providerEmail}</strong>
            </div>
            {effective.providerPhone && (
              <div>
                <span className="text-[#64748B]">Telefon / WhatsApp:</span>{' '}
                <strong className="text-[#0F172A] tabular-nums">{effective.providerPhone}</strong>
              </div>
            )}
            {showTaxRow && (
              <div>
                <span className="text-[#64748B]">Vergi Bilgisi:</span>{' '}
                <strong className="text-[#0F172A]">
                  {[effective.taxOffice, effective.taxNumber].filter(Boolean).join(' · ')}
                </strong>
              </div>
            )}
          </div>

          {activeModal === 'mesafeli_satis' && (
            <div className="space-y-4">
              <section className="space-y-1.5">
                <h3 className="font-extrabold text-[#0F172A]">1. Taraflar ve Konu</h3>
                <p>
                  İşbu Mesafeli Satış Sözleşmesi, 6502 sayılı Tüketicinin Korunması Hakkında Kanun ve
                  Mesafeli Sözleşmeler Yönetmeliği uyarınca; <strong>{effective.providerName}</strong>{' '}
                  (&ldquo;Hizmet Sağlayıcı&rdquo;) tarafından <strong>mahfaza.co</strong> platformu
                  üzerinden sunulan çevrim içi akademik koçluk, dijital çalışma takip araçları,
                  deneme analizi ve tercih edilen dönemlik kaynak kutusu paketlerinin elektronik
                  ortamda satın alınmasına ilişkin tarafların hak ve yükümlülüklerini düzenler.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="font-extrabold text-[#0F172A]">
                  2. Hizmetin Kapsamı, Ücret ve Ödeme
                </h3>
                <p>
                  Seçilen paketin aylık veya dönemlik (1, 3, 6, 12 ay) toplam TL tutarı, hizmet
                  kapsamı ve varsa uygulanan indirim kuponu ödeme adımında kullanıcıya açıkça
                  gösterilir. Ödemeler banka Havale/EFT yoluyla veya ilgili paket için aktif edilmişse
                  güvenli kredi kartı ödeme bağlantısı (Shopier) üzerinden gerçekleştirilir.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="font-extrabold text-[#0F172A]">3. Hizmetin İfası ve Başlangıcı</h3>
                <p>
                  Ödemenin onaylanmasını takiben dijital panel erişimi ve seçilen pakette yer alan
                  çevrim içi akademik koçluk planlaması kullanıcının hesabında aktif hale getirilir.
                  Fiziksel kaynak kutusu içeren paketlerde gönderimler, kullanıcının bildirdiği
                  teslimat adresine ücretsiz kargo ile sevk edilir.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="font-extrabold text-[#0F172A]">4. Cayma Hakkı ve İstisnalar</h3>
                <p>
                  Tüketici, sözleşmenin kurulduğu tarihten itibaren 14 (on dört) gün içinde herhangi
                  bir gerekçe göstermeksizin cayma hakkına sahiptir. Ancak Mesafeli Sözleşmeler
                  Yönetmeliği&apos;nin 15. maddesinin (ğ) ve (h) bentleri uyarınca; elektronik ortamda
                  anında ifa edilen dijital hizmetler ile tüketicinin onayı ile ifasına başlanan
                  çevrim içi birebir koçluk seanslarında ifa edilen dönem/seans bakımından cayma hakkı
                  kullanılamaz.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="font-extrabold text-[#0F172A]">5. Uyuşmazlıkların Çözümü</h3>
                <p>
                  İşbu sözleşmeden doğabilecek uyuşmazlıklarda Ticaret Bakanlığınca ilan edilen
                  parasal sınırlar dâhilinde Tüketici Hakem Heyetleri ve Tüketici Mahkemeleri
                  yetkilidir.
                </p>
              </section>
            </div>
          )}

          {activeModal === 'iptal_iade' && (
            <div className="space-y-4">
              <section className="space-y-1.5">
                <h3 className="font-extrabold text-[#0F172A]">1. 14 Gün İçinde Cayma Hakkı</h3>
                <p>
                  Henüz kullanımı başlamamış dijital üyelikler ve koçluk seansı gerçekleştirilmemiş
                  siparişler için, satın alma tarihinden itibaren <strong>14 gün içinde</strong>{' '}
                  <strong>{effective.providerEmail}</strong> adresine bildirimde bulunarak koşulsuz
                  iptal ve tam ücret iadesi talep edebilirsiniz.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="font-extrabold text-[#0F172A]">
                  2. Anında Başlayan Dijital ve Çevrim İçi Koçluk İstisnaları (TKHK)
                </h3>
                <p>
                  6502 sayılı Tüketicinin Korunması Hakkında Kanun ve Mesafeli Sözleşmeler Yönetmeliği
                  Madde 15/ğ-h gereğince; kullanıcının onayı ile anında erişime açılan dijital çalışma
                  araçları, kişiye özel hazırlanan ders çalışma programları ve tamamlanmış canlı
                  birebir koçluk görüşmeleri iade kapsamı dışındadır. Çok aylık paketlerde ise henüz
                  başlamamış gelecek dönemler için orantılı iptal değerlendirmesi yapılabilir.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="font-extrabold text-[#0F172A]">
                  3. Fiziksel Kitap &amp; Koçluk Kutusu İadeleri
                </h3>
                <p>
                  Mahfaza Koçluk Kutusu kapsamında gönderilen basılı kitap ve deneme setlerinin
                  hasarsız, kullanılmamış ve yeniden satılabilir durumda olması koşuluyla teslimattan
                  itibaren 14 gün içinde iadesi mümkündür.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="font-extrabold text-[#0F172A]">4. İade Süreci ve Süresi</h3>
                <p>
                  Onaylanan iade talepleri, ödemenin yapıldığı yöntemle (Havale/EFT yapılan IBAN
                  hesabına veya Shopier/kart ödeme kanalı üzerinden) en geç{' '}
                  <strong>14 iş günü</strong> içinde gerçekleştirilir.
                </p>
              </section>
            </div>
          )}

          {activeModal === 'kvkk' && (
            <div className="space-y-4">
              <section className="space-y-1.5">
                <h3 className="font-extrabold text-[#0F172A]">1. Veri Sorumlusu</h3>
                <p>
                  6698 sayılı Kişisel Verilerin Korunması Kanunu (&ldquo;KVKK&rdquo;) uyarınca kişisel
                  verileriniz, veri sorumlusu sıfatıyla <strong>{effective.providerName}</strong>{' '}
                  tarafından aşağıda açıklanan kapsamda hukuka ve dürüstlük kurallarına uygun olarak
                  işlenmektedir.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="font-extrabold text-[#0F172A]">2. İşlenen Kişisel Veriler</h3>
                <p>
                  Platform üyeliği ve akademik koçluk süreçleri kapsamında; öğrenci ve/veya veli ad
                  soyad, e-posta adresi, telefon numarası, hedef sınav/bölüm tercihi, deneme sınavı
                  net kayıtları, çalışma süreleri, ödev kanıtları ve fiziksel kutu teslimatı için
                  paylaşılan adres bilgileri işlenir.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="font-extrabold text-[#0F172A]">3. İşleme Amaçları ve Güvenlik</h3>
                <p>
                  Verileriniz yalnızca kişiselleştirilmiş çalışma programı oluşturma, akademik koç
                  takibi, veli gelişim raporu hazırlama, sipariş/ödeme doğrulama ve iletişim
                  süreçlerinin yürütülmesi amacıyla işlenir. Veriler modern şifreli bulut altyapısında
                  rol bazlı erişim denetimi (RLS) ile korunur ve izniniz olmaksızın üçüncü kişi
                  reklam/pazarlama amaçlı paylaşılmaz.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="font-extrabold text-[#0F172A]">4. KVKK Madde 11 Haklarınız</h3>
                <p>
                  KVKK&apos;nın 11. maddesi uyarınca; kişisel verilerinizin işlenip işlenmediğini
                  öğrenme, düzeltilmesini veya silinmesini talep etme haklarınızı{' '}
                  <strong>{effective.providerEmail}</strong> adresine yazarak dilediğiniz zaman
                  kullanabilirsiniz.
                </p>
              </section>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-200 bg-[#F7F8FC] flex items-center justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2.5 min-h-[40px] rounded-xl bg-[#0F172A] hover:bg-[#1E293B] text-white text-xs font-bold transition"
          >
            Okudum, Kapat
          </button>
        </div>
      </div>
    </div>
  );
}
