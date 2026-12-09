import { AytField, ExamType } from '../types';

export type CurriculumSourceType =
  | 'MEB Resmî'
  | 'ÖSYM Resmî'
  | 'Resmî Kılavuz'
  | 'Yardımcı Eğitim Kaynağı'
  | 'Koç Tarafından Eklenen';

export type CurriculumVerificationStatus =
  | 'verified'
  | 'auxiliary'
  | 'unverified';

export type KpssLevel = 'lisans' | 'onlisans' | 'ortaogretim';

export type CurriculumDifficulty = 'Temel' | 'Orta' | 'İleri';

export interface CurriculumMetadata {
  source_type: CurriculumSourceType;
  source_url: string;
  source_year: number;
  curriculum_version: string;
  last_verified_at: string;
  verification_status: CurriculumVerificationStatus;
  maarif_rollout_note?: string;
}

export interface CurriculumSubtopic extends CurriculumMetadata {
  id: string;
  name: string;
  learning_outcome: string;
  prerequisite_topic_ids: string[];
  estimated_minutes: number;
  difficulty_level: CurriculumDifficulty;
}

export interface CurriculumTopic extends CurriculumMetadata {
  id: string;
  name: string;
  learning_outcome: string;
  prerequisite_topic_ids: string[];
  estimated_minutes: number;
  difficulty_level: CurriculumDifficulty;
  exam_weight: number; // 1..10 sınav çıkma sıklığı/ağırlığı
  subtopics: CurriculumSubtopic[];
}

export interface CurriculumUnit {
  id: string;
  name: string;
  order: number;
  grade_level: string;
  topics: CurriculumTopic[];
}

export interface CurriculumSubjectNode extends CurriculumMetadata {
  id: string;
  exam_type: ExamType;
  exam_session: string;
  fields: Array<AytField | 'ortak'>;
  kpss_levels?: KpssLevel[];
  subject_name: string;
  question_count: number;
  exam_weight_percent: number;
  curriculum_note: string;
  units: CurriculumUnit[];
}

export interface FlatCurriculumItem {
  id: string;
  subjectId: string;
  subjectName: string;
  examType: ExamType;
  examSession: string;
  unitId: string;
  unitName: string;
  topicId: string;
  topicName: string;
  subtopicId?: string;
  subtopicName?: string;
  learningOutcome: string;
  prerequisiteTopicIds: string[];
  estimatedMinutes: number;
  difficultyLevel: CurriculumDifficulty;
  examWeight: number;
  sourceType: CurriculumSourceType;
  sourceUrl: string;
  sourceYear: number;
  curriculumVersion: string;
  lastVerifiedAt: string;
  verificationStatus: CurriculumVerificationStatus;
}

export const CURRICULUM_CATALOG_VERSION = '2026.11-TR-RESMI';
export const CURRICULUM_VERIFIED_DATE = '2026-11-22';

const MEB_MUFREDAT_META: CurriculumMetadata = {
  source_type: 'MEB Resmî',
  source_url: 'https://mufredat.meb.gov.tr',
  source_year: 2026,
  curriculum_version: 'MEB-TTKB-2026.1',
  last_verified_at: CURRICULUM_VERIFIED_DATE,
  verification_status: 'verified',
};

const LGS_2026_META: CurriculumMetadata = {
  ...MEB_MUFREDAT_META,
  source_url: 'https://mufredat.meb.gov.tr',
  curriculum_version: 'MEB-LGS-8-2026.2',
  maarif_rollout_note:
    '2026-2027 LGS için geçerli MEB 8. sınıf öğretim programı esas alınmıştır. Türkiye Yüzyılı Maarif Modeli (tymm.meb.gov.tr) kademeli uygulandığından 8. sınıf düzeyinde resmî MEB kazanımları ve ODSGM (odsgm.meb.gov.tr) örnek soruları referans alınır.',
};

const YKS_OSYM_META: CurriculumMetadata = {
  source_type: 'ÖSYM Resmî',
  source_url: 'https://www.osym.gov.tr',
  source_year: 2026,
  curriculum_version: 'OSYM-YKS-2026.2',
  last_verified_at: CURRICULUM_VERIFIED_DATE,
  verification_status: 'verified',
  maarif_rollout_note:
    'TYT (1. Oturum) ve AYT/YDT (2./3. Oturum) kapsamları alanlara göre ayrılmıştır. 2027 YKS Resmî Kılavuzu henüz yayımlanmadığından 2026 ÖSYM YKS ve MEB/TTKB kazanımları temel alınır (2027 taslak/kılavuz bekleniyor).',
};

const KPSS_OSYM_META: CurriculumMetadata = {
  source_type: 'ÖSYM Resmî',
  source_url: 'https://www.osym.gov.tr',
  source_year: 2026,
  curriculum_version: 'OSYM-KPSS-GYGK-2026.2',
  last_verified_at: CURRICULUM_VERIFIED_DATE,
  verification_status: 'verified',
  maarif_rollout_note:
    'KPSS Lisans, Ön Lisans ve Ortaöğretim düzeylerinde ortak Genel Yetenek (60) + Genel Kültür (60) çekirdeği ÖSYM resmî dağılımına göre ayrılmıştır; Alan Bilgisi/ÖABT oturumları ayrı tutulur. Alt konu kırılımı Yardımcı Eğitim Kaynağıdır.',
};

const KPSS_AUX_META: CurriculumMetadata = {
  source_type: 'Yardımcı Eğitim Kaynağı',
  source_url: 'https://www.osym.gov.tr',
  source_year: 2026,
  curriculum_version: 'KPSS-AUX-2026.2',
  last_verified_at: CURRICULUM_VERIFIED_DATE,
  verification_status: 'auxiliary',
};

function st(
  id: string,
  name: string,
  learning_outcome: string,
  estimated_minutes: number,
  difficulty_level: CurriculumDifficulty,
  meta: CurriculumMetadata,
  prerequisite_topic_ids: string[] = []
): CurriculumSubtopic {
  return {
    id,
    name,
    learning_outcome,
    prerequisite_topic_ids,
    estimated_minutes,
    difficulty_level,
    ...meta,
  };
}

function tp(
  id: string,
  name: string,
  learning_outcome: string,
  estimated_minutes: number,
  difficulty_level: CurriculumDifficulty,
  exam_weight: number,
  meta: CurriculumMetadata,
  subtopics: CurriculumSubtopic[],
  prerequisite_topic_ids: string[] = []
): CurriculumTopic {
  return {
    id,
    name,
    learning_outcome,
    prerequisite_topic_ids,
    estimated_minutes,
    difficulty_level,
    exam_weight,
    subtopics,
    ...meta,
  };
}

export const OFFICIAL_CURRICULUM_CATALOG: CurriculumSubjectNode[] = [
  // ============================================================================
  // 1. LGS (8. SINIF — MEB RESMÎ KİLAVUZ / 2026)
  // ============================================================================
  {
    ...LGS_2026_META,
    id: 'lgs-turkce',
    exam_type: 'LGS',
    exam_session: 'LGS Sözel Oturum',
    fields: ['ortak'],
    subject_name: 'Türkçe',
    question_count: 20,
    exam_weight_percent: 22.2,
    curriculum_note: '8. Sınıf MEB Türkçe Öğretim Programı (20 Soru · Katsayı: 4)',
    units: [
      {
        id: 'lgs-tr-u1',
        name: '1. Okuma ve Anlama Becerileri',
        order: 1,
        grade_level: '8. Sınıf',
        topics: [
          tp(
            'lgs-tr-sozcuk-cumle',
            'Sözcükte ve Cümlede Anlam',
            'Sözcüklerin gerçek, mecaz, terim anlamlarını ve cümledeki anlam ilişkilerini ayırt eder.',
            45,
            'Temel',
            9,
            LGS_2026_META,
            [
              st('lgs-tr-st-1', 'Çok Anlamlılık ve Deyimler', 'Deyim ve atasözlerinin metne katkısını yorumlar.', 25, 'Temel', LGS_2026_META),
              st('lgs-tr-st-2', 'Neden-Sonuç, Amaç-Sonuç, Koşul', 'Cümleler arası mantıksal bağları belirler.', 25, 'Temel', LGS_2026_META),
              st('lgs-tr-st-3', 'Öznel/Nesnel ve Örtülü Anlam', 'Metindeki örtülü anlam ve çıkarımları tespit eder.', 30, 'Orta', LGS_2026_META),
            ]
          ),
          tp(
            'lgs-tr-paragraf',
            'Paragrafta Anlam, Sözel Mantık ve Görsel Okuma',
            'Metnin ana fikrini, yardımcı düşüncelerini ve grafik/tablo verilerini yorumlar.',
            60,
            'Orta',
            10,
            LGS_2026_META,
            [
              st('lgs-tr-st-4', 'Ana Düşünce ve Başlık', 'Paragrafın ana fikrini ve anlatım biçimlerini belirler.', 30, 'Orta', LGS_2026_META),
              st('lgs-tr-st-5', 'Metin Yapısı ve Akışı Bozan Cümle', 'Paragraf oluşturma ve geçiş-bağlantı ifadelerini çözer.', 30, 'Orta', LGS_2026_META),
              st('lgs-tr-st-6', 'Sözel Mantık ve Görsel/Grafik Yorumlama', 'Çoklu veri tablolarından mantıksal çıkarım yapar.', 40, 'İleri', LGS_2026_META, ['lgs-tr-sozcuk-cumle']),
            ],
            ['lgs-tr-sozcuk-cumle']
          ),
        ],
      },
      {
        id: 'lgs-tr-u2',
        name: '2. Dil Bilgisi, Yazım ve Noktalama',
        order: 2,
        grade_level: '8. Sınıf',
        topics: [
          tp(
            'lgs-tr-fiilimsiler',
            'Fiilimsiler (Eylemsiler)',
            'İsim-fiil, sıfat-fiil ve zarf-fiilin cümledeki işlevini kavrar.',
            45,
            'Orta',
            8,
            LGS_2026_META,
            [
              st('lgs-tr-st-7', 'İsim-Fiil, Sıfat-Fiil, Zarf-Fiil Ayrımı', 'Fiilimsi eklerini çekimli fiillerle karıştırmadan ayırt eder.', 30, 'Orta', LGS_2026_META),
              st('lgs-tr-st-8', 'Yan Cümlecik Kurma İşlevi', 'Fiilimsinin temel cümle ögelerine etkisini analiz eder.', 25, 'İleri', LGS_2026_META),
            ]
          ),
          tp(
            'lgs-tr-cumle-ogeleri',
            'Cümlenin Ögeleri, Çatı ve Cümle Türleri',
            'Temel ve yardımcı ögeleri, fiilde çatıyı ve cümle yapılarını belirler.',
            50,
            'İleri',
            8,
            LGS_2026_META,
            [
              st('lgs-tr-st-9', 'Özne ve Yüklem Bulma', 'Söz öbeklerini bölmeden yüklem ve özneyi tespit eder.', 30, 'Orta', LGS_2026_META),
              st('lgs-tr-st-10', 'Nesne ve Tümleçler / Fiil Çatısı', 'Etken-edilgen ve geçişli-geçişsiz yapıları ayırt eder.', 35, 'İleri', LGS_2026_META),
              st('lgs-tr-st-11', 'Yazım Kuralları, Noktalama ve Anlatım Bozukluğu', 'Büyük harfler, bağlaçlar ve noktalama işaretlerini doğru kullanır.', 30, 'Orta', LGS_2026_META),
            ],
            ['lgs-tr-fiilimsiler']
          ),
        ],
      },
    ],
  },
  {
    ...LGS_2026_META,
    id: 'lgs-matematik',
    exam_type: 'LGS',
    exam_session: 'LGS Sayısal Oturum',
    fields: ['ortak'],
    subject_name: 'Matematik',
    question_count: 20,
    exam_weight_percent: 22.2,
    curriculum_note: '8. Sınıf MEB Matematik Öğretim Programı (20 Soru · Katsayı: 4)',
    units: [
      {
        id: 'lgs-mat-u1',
        name: '1. Sayılar ve İşlemler',
        order: 1,
        grade_level: '8. Sınıf',
        topics: [
          tp(
            'lgs-mat-carpanlar',
            'Çarpanlar ve Katlar (EBOB - EKOK)',
            'Pozitif tam sayıların asal çarpanlarını bulur; EBOB ve EKOK problemlerini çözer.',
            50,
            'Orta',
            9,
            LGS_2026_META,
            [
              st('lgs-mat-st-1', 'Asal Çarpanlar ve Aralarında Asal Sayılar', 'Sayıları üslü ifadelerin çarpımı biçiminde yazar.', 30, 'Temel', LGS_2026_META),
              st('lgs-mat-st-2', 'Yeni Nesil EBOB-EKOK Problemleri', 'Bölme ve birleştirme senaryolarında doğru stratejiyi seçer.', 40, 'İleri', LGS_2026_META),
            ]
          ),
          tp(
            'lgs-mat-uslu',
            'Üslü İfadeler',
            'Tam sayı kuvvetlerini, bilimsel gösterimi ve ondalık çözümlemeyi kullanır.',
            50,
            'Orta',
            9,
            LGS_2026_META,
            [
              st('lgs-mat-st-3', 'Üslü İşlem Kuralları ve Çözümleme', 'Çarpma, bölme ve negatif üs kurallarını uygular.', 35, 'Orta', LGS_2026_META),
              st('lgs-mat-st-4', 'Çok Büyük/Küçük Sayılar ve Bilimsel Gösterim', 'Birim dönüşümlü bilimsel gösterim sorularını çözer.', 30, 'İleri', LGS_2026_META),
            ],
            ['lgs-mat-carpanlar']
          ),
          tp(
            'lgs-mat-karekok',
            'Kareköklü İfadeler ve Veri Analizi',
            'Tam kare olmayan sayıların değerini tahmin eder, a√b formunda işlem yapar; çizgi/daire grafiklerini yorumlar.',
            55,
            'İleri',
            9,
            LGS_2026_META,
            [
              st('lgs-mat-st-5', 'Karekök Tahmini ve a√b İşlemleri', 'Kareköklü ifadelerde dört işlem ve gerçek sayıları ayırt eder.', 40, 'Orta', LGS_2026_META),
              st('lgs-mat-st-6', 'Daire, Sütun ve Çizgi Grafiği Dönüşümleri', 'Orantı kurarak veri gruplarını daire grafiğine dönüştürür.', 35, 'Orta', LGS_2026_META),
              st('lgs-mat-st-7', 'Basit Olayların Olma Olasılığı', 'Eş olası durumlarda olasılık değerini hesaplar.', 30, 'Orta', LGS_2026_META),
            ],
            ['lgs-mat-uslu']
          ),
        ],
      },
      {
        id: 'lgs-mat-u2',
        name: '2. Cebir, Denklemler ve Geometri',
        order: 2,
        grade_level: '8. Sınıf',
        topics: [
          tp(
            'lgs-mat-cebir',
            'Cebirsel İfadeler ve Özdeşlikler',
            'İki kare farkı ve tam kare özdeşlikleriyle çarpanlara ayırma yapar.',
            50,
            'Orta',
            9,
            LGS_2026_META,
            [
              st('lgs-mat-st-8', 'Üç Temel Özdeşlik ve Modelleme', 'Alan modelleriyle cebirsel özdeşlikleri ilişkilendirir.', 35, 'Orta', LGS_2026_META),
              st('lgs-mat-st-9', 'Çarpanlara Ayırma Uygulamaları', 'Ortak çarpan ve özdeşlik kullanarak sadeleştirme yapar.', 35, 'İleri', LGS_2026_META),
            ],
            ['lgs-mat-karekok']
          ),
          tp(
            'lgs-mat-denklemler',
            'Doğrusal Denklemler, Eğim ve Eşitsizlikler',
            'Birinci dereceden denklemleri çözer, koordinat sisteminde eğim hesaplar, eşitsizlik kurar.',
            55,
            'İleri',
            10,
            LGS_2026_META,
            [
              st('lgs-mat-st-10', 'Koordinat Sistemi ve Doğru Grafikleri', 'Doğrusal ilişkilerin tablo, denklem ve grafiğini kurar.', 35, 'Orta', LGS_2026_META),
              st('lgs-mat-st-11', 'Eğim ve Birinci Dereceden Eşitsizlikler', 'Günlük hayat problemlerini eşitsizlik modeline çevirir.', 40, 'İleri', LGS_2026_META),
            ],
            ['lgs-mat-cebir']
          ),
          tp(
            'lgs-mat-geometri',
            'Üçgenler, Eşlik-Benzerlik, Dönüşüm ve Geometrik Cisimler',
            'Üçgen eşitsizliği, Pisagor bağıntısı, benzerlik oranı ve silindir/piramit/koni alan-hacim hesapları yapar.',
            60,
            'İleri',
            9,
            LGS_2026_META,
            [
              st('lgs-mat-st-12', 'Üçgende Kenar-Açı İlişkileri ve Pisagor', 'Dik üçgende Pisagor bağıntısını problemlere uygular.', 40, 'Orta', LGS_2026_META),
              st('lgs-mat-st-13', 'Eşlik, Benzerlik ve Öteleme/Yansıma', 'Benzer çokgenlerin çevre ve alan oranlarını kullanır.', 35, 'İleri', LGS_2026_META),
              st('lgs-mat-st-14', 'Dik Prizmalar, Silindir, Piramit ve Koni', 'Açınım, yüzey alanı ve hacim problemlerini çözer.', 40, 'İleri', LGS_2026_META),
            ],
            ['lgs-mat-denklemler']
          ),
        ],
      },
    ],
  },
  {
    ...LGS_2026_META,
    id: 'lgs-fen',
    exam_type: 'LGS',
    exam_session: 'LGS Sayısal Oturum',
    fields: ['ortak'],
    subject_name: 'Fen Bilimleri',
    question_count: 20,
    exam_weight_percent: 22.2,
    curriculum_note: '8. Sınıf MEB Fen Bilimleri Öğretim Programı (7 Ünite · 20 Soru · Katsayı: 4)',
    units: [
      {
        id: 'lgs-fen-u1',
        name: '1. Mevsimler ve DNA',
        order: 1,
        grade_level: '8. Sınıf',
        topics: [
          tp(
            'lgs-fen-mevsimler',
            'Mevsimler ve İklim',
            'Eksen eğikliğinin güneş ışınlarının geliş açısı ve mevsim oluşumu üzerindeki etkisini açıklar.',
            40,
            'Temel',
            8,
            LGS_2026_META,
            [
              st('lgs-fen-st-1', 'Eksen Eğikliği ve Gün Dönümleri', '21 Haziran, 21 Aralık, 21 Mart ve 23 Eylül durumlarını kıyaslar.', 25, 'Temel', LGS_2026_META),
              st('lgs-fen-st-2', 'İklim ve Hava Olayları / Rüzgar', 'Yüksek ve alçak basınç alanlarının rüzgâr yönünü yorumlar.', 25, 'Orta', LGS_2026_META),
            ]
          ),
          tp(
            'lgs-fen-dna',
            'DNA ve Genetik Kod',
            'DNA eşlenmesi, Mendel çaprazlamaları, mutasyon-modifikasyon ve biyoteknoloji uygulamalarını analiz eder.',
            50,
            'Orta',
            9,
            LGS_2026_META,
            [
              st('lgs-fen-st-3', 'Nükleotid, Gen, Kromozom ve Eşlenme', 'Baz eşleşme kuralını ve DNA eşlenme hatalarını ayırt eder.', 30, 'Temel', LGS_2026_META),
              st('lgs-fen-st-4', 'Kalıtım Çaprazlamaları', 'Fenotip-genotip oranlarını çaprazlama tablolarıyla hesaplar.', 35, 'Orta', LGS_2026_META),
              st('lgs-fen-st-5', 'Mutasyon, Modifikasyon, Adaptasyon', 'Deney düzeneklerinden genetik değişim türünü belirler.', 30, 'Orta', LGS_2026_META),
            ]
          ),
        ],
      },
      {
        id: 'lgs-fen-u2',
        name: '2. Basınç, Madde ve Enerji',
        order: 2,
        grade_level: '8. Sınıf',
        topics: [
          tp(
            'lgs-fen-basinc',
            'Katı, Sıvı ve Gaz Basıncı',
            'Basıncı etkileyen değişkenleri kontrollü deneylerle test eder.',
            45,
            'Orta',
            9,
            LGS_2026_META,
            [
              st('lgs-fen-st-6', 'Katı Basıncı (Kuvvet ve Yüzey Alanı)', 'Ağırlık ve temas yüzeyi değişimlerini oranlar.', 25, 'Temel', LGS_2026_META),
              st('lgs-fen-st-7', 'Sıvı Basıncı ve Pascal Prensibi', 'Derinlik, yoğunluk ve kap şekli ilişkisini yorumlar.', 35, 'İleri', LGS_2026_META),
              st('lgs-fen-st-8', 'Açık Hava Basıncı (Torricelli)', 'Yükselti ve boru kesitinin cıva seviyesine etkisini inceler.', 25, 'Orta', LGS_2026_META),
            ]
          ),
          tp(
            'lgs-fen-madde',
            'Madde ve Endüstri (Periyodik Sistem, Asitler-Bazlar)',
            'Periyodik tablo gruplarını, fiziksel/kimyasal değişimi, asit-baz tepkimelerini ve özısıyı açıklar.',
            55,
            'İleri',
            10,
            LGS_2026_META,
            [
              st('lgs-fen-st-9', 'Periyodik Sistem, Metal-Ametal-Yarı Metal', 'Grup ve periyot özelliklerini tablo üzerinde konumlandırır.', 30, 'Orta', LGS_2026_META),
              st('lgs-fen-st-10', 'Kimyasal Tepkimeler ve Kütlenin Korunumu', 'Tepkime grafiklerinden artan ve oluşan maddeleri hesaplar.', 30, 'Orta', LGS_2026_META),
              st('lgs-fen-st-11', 'Asitler, Bazlar, pH ve Madde Isı İlişkisi', 'Özısı, hal değişimi ve ısınma grafiklerini yorumlar.', 40, 'İleri', LGS_2026_META),
            ]
          ),
          tp(
            'lgs-fen-basit-elektrik',
            'Basit Makineler, Enerji Dönüşümleri ve Elektrik Yükleri',
            'Kaldıraç-makara kuvvet kazancını, fotosentez-solunumu ve elektriklenmeyi kavrar.',
            55,
            'Orta',
            8,
            LGS_2026_META,
            [
              st('lgs-fen-st-12', 'Kaldıraçlar, Makaralar ve Eğik Düzlem', 'Kuvvet kazancı ve yoldan kayıp dengesini hesaplar.', 35, 'Orta', LGS_2026_META),
              st('lgs-fen-st-13', 'Besin Zinciri, Fotosentez, Solunum ve Madde Döngüleri', 'Karbon-azot döngüleri ile deney kaplarını yorumlar.', 35, 'Orta', LGS_2026_META),
              st('lgs-fen-st-14', 'Elektrik Yükleri, Elektroskop ve Topraklama', 'Etki/dokunma ile elektriklenme yük dağılımını bulur.', 30, 'Orta', LGS_2026_META),
            ]
          ),
        ],
      },
    ],
  },
  {
    ...LGS_2026_META,
    id: 'lgs-inkilap',
    exam_type: 'LGS',
    exam_session: 'LGS Sözel Oturum',
    fields: ['ortak'],
    subject_name: 'T.C. İnkılap Tarihi ve Atatürkçülük',
    question_count: 10,
    exam_weight_percent: 11.1,
    curriculum_note: '8. Sınıf MEB T.C. İnkılap Tarihi ve Atatürkçülük Programı (10 Soru · Katsayı: 1)',
    units: [
      {
        id: 'lgs-ink-u1',
        name: '1. Millî Mücadele ve Cumhuriyet',
        order: 1,
        grade_level: '8. Sınıf',
        topics: [
          tp(
            'lgs-ink-uyanıs',
            'Bir Kahraman Doğuyor ve Millî Uyanış',
            'Trablusgarp/Balkan Savaşları, I. Dünya Savaşı, kongreler ve Misakımillî sürecini analiz eder.',
            40,
            'Temel',
            8,
            LGS_2026_META,
            [
              st('lgs-ink-st-1', 'Mustafa Kemal’in Fikir Hayatı ve Cepheler', 'Selanik-Manastır-İstanbul dönemlerini değerlendirir.', 25, 'Temel', LGS_2026_META),
              st('lgs-ink-st-2', 'Amasya Genelgesi, Erzurum ve Sivas Kongreleri', 'Millî egemenlik ve tam bağımsızlık kararlarını ayırt eder.', 30, 'Orta', LGS_2026_META),
            ]
          ),
          tp(
            'lgs-ink-kurtulus',
            'Ya İstiklal Ya Ölüm ve Atatürkçülük',
            'Cephe savaşları, Lozan Antlaşması, Atatürk İlkeleri ve İnkılaplarını yorumlar.',
            45,
            'Orta',
            9,
            LGS_2026_META,
            [
              st('lgs-ink-st-3', 'Batı Cephesi, Mudanya ve Lozan', 'İnönü, Sakarya ve Büyük Taarruz diplomatik sonuçlarını eşleştirir.', 30, 'Orta', LGS_2026_META),
              st('lgs-ink-st-4', 'Atatürk İlkeleri, İnkılaplar ve Dış Politika', 'Hukuk, eğitim ve ekonomi inkılaplarını ilkelerle bağdaştırır.', 30, 'Orta', LGS_2026_META),
            ],
            ['lgs-ink-uyanıs']
          ),
        ],
      },
    ],
  },
  {
    ...LGS_2026_META,
    id: 'lgs-din',
    exam_type: 'LGS',
    exam_session: 'LGS Sözel Oturum',
    fields: ['ortak'],
    subject_name: 'Din Kültürü ve Ahlak Bilgisi',
    question_count: 10,
    exam_weight_percent: 11.1,
    curriculum_note: '8. Sınıf MEB DKAB Programı (10 Soru · Katsayı: 1)',
    units: [
      {
        id: 'lgs-din-u1',
        name: '1. Kader, Paylaşma ve Kur’an Mesajları',
        order: 1,
        grade_level: '8. Sınıf',
        topics: [
          tp(
            'lgs-din-kader',
            'Kader İnancı, İrade ve Zekât-Sadaka',
            'Evrensel yasaları, insan iradesini ve İslam’ın paylaşma ibadetlerini ayet/hadislerle yorumlar.',
            35,
            'Temel',
            8,
            LGS_2026_META,
            [
              st('lgs-din-st-1', 'Fiziksel, Biyolojik, Toplumsal Yasalar ve Emek-Rızık', 'Ayet örneklerinden ilgili evrensel yasayı çıkarır.', 25, 'Temel', LGS_2026_META),
              st('lgs-din-st-2', 'Zekât, Sadaka-i Cariye ve Fitre Oranları', 'Zekât verilecek mallar ve nisap oranlarını bilir.', 25, 'Temel', LGS_2026_META),
            ]
          ),
          tp(
            'lgs-din-hayat',
            'Din ve Hayat, Hz. Muhammed’in Örnekliği ve Kur’an',
            'Zarurat-ı Hamse ilkelerini, örnek kıssaları ve sure mesajlarını analiz eder.',
            35,
            'Temel',
            7,
            LGS_2026_META,
            [
              st('lgs-din-st-3', 'Dinin Temel Gayesi ve Maun/Asr/Kureyş Sureleri', 'Metin sorularında ahlaki ilkeleri belirler.', 25, 'Temel', LGS_2026_META),
            ]
          ),
        ],
      },
    ],
  },
  {
    ...LGS_2026_META,
    id: 'lgs-ingilizce',
    exam_type: 'LGS',
    exam_session: 'LGS Sözel Oturum',
    fields: ['ortak'],
    subject_name: 'Yabancı Dil (İngilizce)',
    question_count: 10,
    exam_weight_percent: 11.1,
    curriculum_note: '8. Sınıf MEB İngilizce Programı (10 Ünite · 10 Soru · Katsayı: 1)',
    units: [
      {
        id: 'lgs-ing-u1',
        name: '1. İletişim, Günlük Yaşam ve Bilim Üniteleri',
        order: 1,
        grade_level: '8. Sınıf',
        topics: [
          tp(
            'lgs-ing-1-5',
            'Friendship, Teen Life, In the Kitchen, On the Phone, The Internet',
            'Davet, tercih, yemek tarifi ve telefon/internet iletişim kalıplarını okuma sorularında çözer.',
            40,
            'Temel',
            8,
            LGS_2026_META,
            [
              st('lgs-ing-st-1', 'Davet Kabul-Ret ve Kişilik Sıfatları (Unit 1-2)', 'Accepting/refusing kalıpları ile diyalog tamamlar.', 25, 'Temel', LGS_2026_META),
              st('lgs-ing-st-2', 'Süreç İfadeleri ve İletişim (Unit 3-5)', 'Cooking verbs ve phone expressions sorularını çözer.', 25, 'Orta', LGS_2026_META),
            ]
          ),
          tp(
            'lgs-ing-6-10',
            'Adventures, Tourism, Chores, Science, Natural Forces',
            'Karşılaştırma, sorumluluk, bilimsel gelişmeler ve doğal afet metinlerini yorumlar.',
            40,
            'Orta',
            8,
            LGS_2026_META,
            [
              st('lgs-ing-st-3', 'Comparative & Preference / Tourism & Adventures', 'Prefer/would rather ve seyahat metinlerini analiz eder.', 25, 'Orta', LGS_2026_META),
              st('lgs-ing-st-4', 'Chores, Science ve Natural Forces', 'Must/have to, pasif yapılar ve çevre metinlerini çözer.', 30, 'Orta', LGS_2026_META),
            ]
          ),
        ],
      },
    ],
  },

  // ============================================================================
  // 2. YKS — TYT + AYT SAYISAL / EŞİT AĞIRLIK / SÖZEL / YDT DİL (2026 ÖSYM)
  // ============================================================================
  {
    ...YKS_OSYM_META,
    id: 'yks-turkce',
    exam_type: 'YKS',
    exam_session: 'TYT (1. Oturum)',
    fields: ['sayisal', 'esit_agirlik', 'sozel', 'dil'],
    subject_name: 'Türkçe',
    question_count: 40,
    exam_weight_percent: 33.3,
    curriculum_note: 'TYT Türkçe (40 Soru: ~28 Paragraf/Anlam + ~12 Dil Bilgisi & Yazım)',
    units: [
      {
        id: 'yks-tr-anlam',
        name: '1. Anlam Bilgisi ve Paragraf',
        order: 1,
        grade_level: 'TYT Ortak',
        topics: [
          tp(
            'yks-tr-paragraf',
            'TYT Paragraf Hız ve Yorumlama Stratejileri',
            'Paragrafta ana düşünce, yapı, akış, çoklu soru ve felsefi/bilimsel metin yorumlarını süre baskısı altında çözer.',
            55,
            'Orta',
            10,
            YKS_OSYM_META,
            [
              st('yks-tr-st-1', 'Sözcükte ve Cümlede Anlam', 'Kavramlar arası anlam ilişkilerini ve cümle birleştirmeyi çözer.', 30, 'Temel', YKS_OSYM_META),
              st('yks-tr-st-2', 'Paragraf Yapısı ve Akış Bozan Cümle', 'Paragraf bölme ve yer değiştirme tekniklerini uygular.', 35, 'Orta', YKS_OSYM_META),
              st('yks-tr-st-3', 'Yardımcı Düşünce ve Çoklu Paragraf Soruları', 'Değinilmemiştir/çıkarılamaz köklerinde eleme stratejisi kullanır.', 40, 'İleri', YKS_OSYM_META),
            ]
          ),
        ],
      },
      {
        id: 'yks-tr-dilbilgisi',
        name: '2. Ses, Sözcük, Cümle, Yazım ve Noktalama',
        order: 2,
        grade_level: 'TYT Ortak',
        topics: [
          tp(
            'yks-tr-ses-yapi',
            'Ses Bilgisi ve Sözcükte Yapı / Türler',
            'Ses olaylarını, yapım-çekim eklerini ve isim-sıfat-zamir-zarf-fiil türlerini ayırt eder.',
            50,
            'Orta',
            8,
            YKS_OSYM_META,
            [
              st('yks-tr-st-4', 'Ses Olayları ve Sözcükte Yapı', 'Ünsüz yumuşaması, ünlü düşmesi ve ek işlevlerini bulur.', 30, 'Orta', YKS_OSYM_META),
              st('yks-tr-st-5', 'Sözcük Türleri ve Tamlamalar', 'Belgisiz/işaret sözcüklerinin sıfat-zamir ayrımını yapar.', 35, 'Orta', YKS_OSYM_META),
            ]
          ),
          tp(
            'yks-tr-yazim-noktalama',
            'Cümle Ögeleri, Yazım Kuralları ve Noktalama',
            'TDK güncel yazım kuralları, noktalama ve cümle türlerini karma sorularda hatasız uygular.',
            45,
            'Orta',
            9,
            YKS_OSYM_META,
            [
              st('yks-tr-st-6', 'Yazım Kuralları (Bitişik/Ayrı, Büyük Harf, Düzeltme)', 'ÖSYM sıklıkla sorduğu yazım istisnalarını ayırt eder.', 30, 'Orta', YKS_OSYM_META),
              st('yks-tr-st-7', 'Noktalama İşaretleri ve Cümlenin Ögeleri', 'Noktalı virgül, iki nokta ve ara söz ögelerini tespit eder.', 30, 'Orta', YKS_OSYM_META),
            ],
            ['yks-tr-ses-yapi']
          ),
        ],
      },
    ],
  },
  {
    ...YKS_OSYM_META,
    id: 'yks-matematik',
    exam_type: 'YKS',
    exam_session: 'TYT (40) + AYT Sayısal/EA',
    fields: ['sayisal', 'esit_agirlik', 'sozel', 'dil'],
    subject_name: 'Matematik',
    question_count: 40,
    exam_weight_percent: 35,
    curriculum_note: 'TYT Temel Matematik (40) + Sayısal/EA için AYT Matematik (40, Geometri dahil)',
    units: [
      {
        id: 'yks-mat-tyt-temel',
        name: '1. TYT Sayılar ve Temel Cebir',
        order: 1,
        grade_level: '9-10. Sınıf (TYT)',
        topics: [
          tp(
            'yks-mat-temel-kavramlar',
            'Temel Kavramlar, Sayı Basamakları, Bölme-Bölünebilme, EBOB-EKOK',
            'Sayı kümeleri, tek-çift analizleri ve bölünebilme kurallarını çözer.',
            55,
            'Temel',
            9,
            YKS_OSYM_META,
            [
              st('yks-mat-st-1', 'Tek-Çift, Pozitif-Negatif ve Asal Sayılar', 'Yorum ve değer verme sorularında kesinlik analizini kurar.', 35, 'Temel', YKS_OSYM_META),
              st('yks-mat-st-2', 'Bölme-Bölünebilme, EBOB-EKOK ve Periyodik Durumlar', 'Kalan sınıfları ve periyot problemlerini çözer.', 40, 'Orta', YKS_OSYM_META),
            ]
          ),
          tp(
            'yks-mat-denklem-mutlak',
            'Rasyonel Sayılar, Basit Eşitsizlikler, Mutlak Değer, Üslü-Köklü',
            'Cebirsel sıralama, mutlak değer denklem-eşitsizlikleri ve üslü/köklü dönüşümleri uygular.',
            60,
            'Orta',
            9,
            YKS_OSYM_META,
            [
              st('yks-mat-st-3', 'Basit Eşitsizlik ve Mutlak Değer', 'Kritik nokta ve aralık incelemesiyle çözüm kümesini bulur.', 40, 'Orta', YKS_OSYM_META),
              st('yks-mat-st-4', 'Üslü ve Köklü İfadeler + Çarpanlara Ayırma', 'Sadeleştirme ve denklem çözümlerini hızla uygular.', 40, 'Orta', YKS_OSYM_META),
            ],
            ['yks-mat-temel-kavramlar']
          ),
        ],
      },
      {
        id: 'yks-mat-tyt-problemler',
        name: '2. TYT Problemler, Kümeler ve Fonksiyonlar',
        order: 2,
        grade_level: '9-10. Sınıf (TYT)',
        topics: [
          tp(
            'yks-mat-problemler',
            'Oran-Orantı ve TYT Problemleri (Sayı, Kesir, Yüzde, Hareket, Grafik)',
            'Uzun metinli ÖSYM problem senaryolarını denkleme dökerek süreli çözer.',
            65,
            'İleri',
            10,
            YKS_OSYM_META,
            [
              st('yks-mat-st-5', 'Oran-Orantı, Sayı ve Kesir Problemleri', 'Değişken sayısını minimize ederek denklem kurar.', 45, 'Orta', YKS_OSYM_META),
              st('yks-mat-st-6', 'Yüzde, Kâr-Zarar, Karışım ve Yaş Problemleri', 'Tablo kurarak yüzde değişimlerini hatasız hesaplar.', 45, 'Orta', YKS_OSYM_META),
              st('yks-mat-st-7', 'Hız, İşçi ve Rutin Olmayan Mantık Problemleri', 'Bağıl hız ve veri yorumlama problemlerini çözer.', 45, 'İleri', YKS_OSYM_META),
            ],
            ['yks-mat-denklem-mutlak']
          ),
          tp(
            'yks-mat-fonksiyon-sayma',
            'Kümeler, Fonksiyonlar, Permütasyon-Kombinasyon-Olasılık (PKO)',
            'Fonksiyon grafikleri, birebir-örtenlik, bileşke/ters ve PKO sayma yöntemlerini kullanır.',
            65,
            'İleri',
            10,
            YKS_OSYM_META,
            [
              st('yks-mat-st-8', 'Kümeler ve Mantık', 'Venn şeması problemleri ve bileşik önerme doğruluk tablosu kurar.', 35, 'Orta', YKS_OSYM_META),
              st('yks-mat-st-9', 'Fonksiyonlar (Grafik, Bileşke, Ters)', 'ÖSYM tarzı fonksiyon grafik okuma ve parçalama çözer.', 45, 'İleri', YKS_OSYM_META),
              st('yks-mat-st-10', 'Permütasyon, Kombinasyon, Binom ve Olasılık', 'Koşullu olasılık ve tekrarlı permütasyonu ayırt eder.', 45, 'İleri', YKS_OSYM_META),
            ],
            ['yks-mat-problemler']
          ),
        ],
      },
      {
        id: 'yks-mat-ayt',
        name: '3. AYT İleri Matematik (Sayısal & EA)',
        order: 3,
        grade_level: '11-12. Sınıf (AYT)',
        topics: [
          tp(
            'yks-mat-ayt-polinom-parabol',
            'Polinomlar, II. Dereceden Denklemler, Karmaşık Sayılar, Parabol, Eşitsizlik',
            'Kök-katsayı ilişkileri, polinom bölme ve parabol ekstremum analizini yapar.',
            60,
            'İleri',
            9,
            YKS_OSYM_META,
            [
              st('yks-mat-st-11', 'Polinomlar ve Kalan Teoremi', 'Polinom derecesi, katsayılar toplamı ve çarpan ilişkisini çözer.', 40, 'İleri', YKS_OSYM_META),
              st('yks-mat-st-12', 'Parabol ve İkinci Dereceden Eşitsizlik Sistemi', 'Tepe noktası ve işaret tablosu analizlerini uygular.', 40, 'Orta', YKS_OSYM_META),
            ],
            ['yks-mat-fonksiyon-sayma']
          ),
          tp(
            'yks-mat-ayt-trigo-log-dizi',
            'Trigonometri, Logaritma ve Diziler',
            'Toplam-fark/yarım açı, trigonometrik denklemler, üstel/logaritmik denklemler ve dizileri çözer.',
            65,
            'İleri',
            10,
            YKS_OSYM_META,
            [
              st('yks-mat-st-13', 'Trigonometri I-II (Birim Çember, Toplam-Fark, Yarım Açı)', 'Geometrik şekil içi trigonometrik oranları dönüştürür.', 50, 'İleri', YKS_OSYM_META),
              st('yks-mat-st-14', 'Logaritma ve Aritmetik/Geometrik Diziler', 'Logaritma özellikleri ve dizi toplam formüllerini uygular.', 40, 'Orta', YKS_OSYM_META),
            ],
            ['yks-mat-ayt-polinom-parabol']
          ),
          tp(
            'yks-mat-ayt-lti',
            'Limit-Süreklilik, Türev ve İntegral',
            'Limit belirsizlikleri, türevin geometrik yorumu/ekstremum ve belirli integral ile alan hesaplar.',
            75,
            'İleri',
            10,
            YKS_OSYM_META,
            [
              st('yks-mat-st-15', 'Limit ve Süreklilik', 'Grafik ve parçalı fonksiyonlarda sağ-sol limit/sürekliliği inceler.', 40, 'Orta', YKS_OSYM_META),
              st('yks-mat-st-16', 'Türev Alma, Geometrik Yorum ve Maksimum-Minimum', 'Teğet eğimi, artan-azalan aralık ve ekstremum problemlerini çözer.', 55, 'İleri', YKS_OSYM_META),
              st('yks-mat-st-17', 'Belirsiz/Belirli İntegral ve Alan Hesabı', 'Değişken değiştirme ve eğriler arası alan hesaplarını yapar.', 55, 'İleri', YKS_OSYM_META),
            ],
            ['yks-mat-ayt-trigo-log-dizi']
          ),
        ],
      },
    ],
  },
  {
    ...YKS_OSYM_META,
    id: 'yks-geometri',
    exam_type: 'YKS',
    exam_session: 'TYT (~10) + AYT (~10)',
    fields: ['sayisal', 'esit_agirlik'],
    subject_name: 'Geometri',
    question_count: 20,
    exam_weight_percent: 16,
    curriculum_note: 'TYT Temel Geometri + AYT Analitik, Çember ve Dönüşüm Geometrisi',
    units: [
      {
        id: 'yks-geo-u1',
        name: '1. Üçgenler, Çokgenler ve Çember',
        order: 1,
        grade_level: 'TYT + AYT',
        topics: [
          tp(
            'yks-geo-ucgen',
            'Doğruda/Üçgende Açılar, Dik-Özel Üçgenler, Eşlik-Benzerlik, Alan',
            'Üçgende yardımcı elemanlar, Tales/benzerlik ve alan parçalama kurallarını uygular.',
            55,
            'Orta',
            10,
            YKS_OSYM_META,
            [
              st('yks-geo-st-1', 'Dik Üçgen, Öklid, Açıortay ve Kenarortay', 'Özel açılı üçgenler ve ağırlık merkezi oranlarını çözer.', 40, 'Orta', YKS_OSYM_META),
              st('yks-geo-st-2', 'Üçgende Benzerlik ve Alan Oranları', 'Kelebek/temel orantı ile alan taşıma uygular.', 45, 'İleri', YKS_OSYM_META),
            ]
          ),
          tp(
            'yks-geo-dortgen-cember',
            'Çokgenler, Özel Dörtgenler, Çember ve Daire',
            'Yamuk-paralelkenar-kare özellikleri ve çemberde açı/uzunluk/daire dilimi alanı hesaplar.',
            55,
            'Orta',
            9,
            YKS_OSYM_META,
            [
              st('yks-geo-st-3', 'Yamuk, Paralelkenar, Eşkenar Dörtgen, Dikdörtgen-Kare', 'Katlama ve döndürme sorularında eşlik kurar.', 40, 'Orta', YKS_OSYM_META),
              st('yks-geo-st-4', 'Çemberde Açı, Teğet-Kiriş ve Dairede Alan', 'Merkez-teğet dikliği ve kuvvet/benzerlik ilişkilerini çözer.', 40, 'İleri', YKS_OSYM_META),
            ],
            ['yks-geo-ucgen']
          ),
          tp(
            'yks-geo-analitik-kati',
            'Analitik Geometri, Çemberin Analitiği, Dönüşümler ve Katı Cisimler',
            'Doğru denklemleri, noktanın doğruya uzaklığı, çember denklemi ve prizma-silindir-koni-küre çözer.',
            60,
            'İleri',
            9,
            YKS_OSYM_META,
            [
              st('yks-geo-st-5', 'Nokta ve Doğrunun Analitik İncelenmesi', 'Eğim, iki doğrunun konumu ve simetri problemlerini çözer.', 40, 'Orta', YKS_OSYM_META),
              st('yks-geo-st-6', 'Katı Cisimler ve Çemberin Analitik İncelenmesi (AYT)', 'Standart/genel çember denklemi ve silindir/koni en kısa yol çözer.', 45, 'İleri', YKS_OSYM_META),
            ],
            ['yks-geo-dortgen-cember']
          ),
        ],
      },
    ],
  },
  {
    ...YKS_OSYM_META,
    id: 'yks-fizik',
    exam_type: 'YKS',
    exam_session: 'TYT (7) + AYT (14)',
    fields: ['sayisal'],
    subject_name: 'Fizik',
    question_count: 21,
    exam_weight_percent: 16,
    curriculum_note: 'TYT Fizik (9-10) + AYT Sayısal Fizik (11-12)',
    units: [
      {
        id: 'yks-fiz-tyt',
        name: '1. TYT Fizik Temel Konuları',
        order: 1,
        grade_level: '9-10. Sınıf (TYT)',
        topics: [
          tp(
            'yks-fiz-basinc-kaldirma',
            'Madde, Hareket-Kuvvet, Basınç, Kaldırma Kuvveti, Isı-Sıcaklık',
            'Özkütle, sıvı/gaz basıncı, Arşimet kaldırma kuvveti ve termal denge problemlerini çözer.',
            50,
            'Orta',
            9,
            YKS_OSYM_META,
            [
              st('yks-fiz-st-1', 'Basınç ve Kaldırma Kuvveti', 'Yüzen, askıda ve batan cisimlerde kaldırma-ağırlaşma analizi yapar.', 35, 'Orta', YKS_OSYM_META),
              st('yks-fiz-st-2', 'Isı, Sıcaklık, Genleşme ve Elektrik Devreleri', 'Hal değişimi ve seri-paralel eşdeğer direnç hesaplar.', 35, 'Orta', YKS_OSYM_META),
            ]
          ),
          tp(
            'yks-fiz-optik-dalga',
            'Optik (Aydınlanma, Aynalar, Kırılma, Mercekler) ve Dalgalar',
            'Düzlem/küresel ayna ışın çizimleri, Snell kırılma yasası ve yay/su dalgalarını yorumlar.',
            55,
            'İleri',
            9,
            YKS_OSYM_META,
            [
              st('yks-fiz-st-3', 'Aynalar, Kırılma ve Merceklerde Görüntü', 'Görüş alanı, odak kayması ve renk ayrımını çözer.', 40, 'İleri', YKS_OSYM_META),
              st('yks-fiz-st-4', 'Dalgalar (Yay, Su, Ses, Deprem)', 'Derinlik-hız, frekans-dalga boyu ilişkilerini yorumlar.', 30, 'Orta', YKS_OSYM_META),
            ]
          ),
        ],
      },
      {
        id: 'yks-fiz-ayt',
        name: '2. AYT Mekanik, Elektrik-Manyetizma ve Modern Fizik',
        order: 2,
        grade_level: '11-12. Sınıf (AYT)',
        topics: [
          tp(
            'yks-fiz-ayt-mekanik',
            'Vektörler, Atışlar, Enerji, İtme-Momentum, Tork-Denge, Çembersel & Harmonik',
            'Klasik mekanik korunum yasalarını ve dönme dinamiğini iki boyutlu sistemlere uygular.',
            65,
            'İleri',
            10,
            YKS_OSYM_META,
            [
              st('yks-fiz-st-5', 'Newton Yasaları, Atışlar ve İş-Enerji-Momentum', 'Eğik/yatay atış ve çarpışma momentum korunumunu hesaplar.', 45, 'İleri', YKS_OSYM_META),
              st('yks-fiz-st-6', 'Tork-Denge, Kütle Merkezi ve Çembersel/Harmonik Hareket', 'Açısal momentum, Kepler ve basit sarkaç periyodu çözer.', 50, 'İleri', YKS_OSYM_META),
            ],
            ['yks-fiz-basinc-kaldirma']
          ),
          tp(
            'yks-fiz-ayt-elektrik-modern',
            'Elektrik-Manyetizma, Alternatif Akım, Dalga Mekaniği ve Modern Fizik',
            'Elektriksel alan/potansiyel, indüksiyon, fotoelektrik olay ve atom modellerini analiz eder.',
            60,
            'İleri',
            10,
            YKS_OSYM_META,
            [
              st('yks-fiz-st-7', 'Elektriksel Alan-Sığa ve Manyetik İndüksiyon / AC', 'Sağ el kuralı, Lenz yasası ve transformatör verimini hesaplar.', 45, 'İleri', YKS_OSYM_META),
              st('yks-fiz-st-8', 'Kırınım-Girişim, Atom Modelleri ve Fotoelektrik / Compton', 'Eşik enerjisi, durdurma potansiyeli ve de Broglie dalga boyunu çözer.', 40, 'Orta', YKS_OSYM_META),
            ],
            ['yks-fiz-optik-dalga']
          ),
        ],
      },
    ],
  },
  {
    ...YKS_OSYM_META,
    id: 'yks-kimya',
    exam_type: 'YKS',
    exam_session: 'TYT (7) + AYT (13)',
    fields: ['sayisal'],
    subject_name: 'Kimya',
    question_count: 20,
    exam_weight_percent: 15,
    curriculum_note: 'TYT Kimya (9-10) + AYT Sayısal Kimya (11-12)',
    units: [
      {
        id: 'yks-kim-tyt',
        name: '1. TYT Kimya Temelleri',
        order: 1,
        grade_level: '9-10. Sınıf (TYT)',
        topics: [
          tp(
            'yks-kim-atom-tur',
            'Atom ve Periyodik Sistem, Türler Arası Etkileşimler, Mol ve Hesaplamalar',
            'İyonik/kovalent bağlar, zayıf etkileşimler, mol hesapları, karışımlar ve asit-bazları çözer.',
            50,
            'Temel',
            9,
            YKS_OSYM_META,
            [
              st('yks-kim-st-1', 'Periyodik Özellikler ve Kimyasal Türler', 'Lewis yapısı, polarlık ve hidrojen bağı kaynama noktası kıyaslar.', 35, 'Temel', YKS_OSYM_META),
              st('yks-kim-st-2', 'Mol Kavramı, Tepkimeler, Karışımlar ve Asit-Baz', 'Derişim (kütlece %) ve nötralleşme tepkimelerini çözer.', 40, 'Orta', YKS_OSYM_META),
            ]
          ),
        ],
      },
      {
        id: 'yks-kim-ayt',
        name: '2. AYT Fizikokimya, Elektrokimya ve Organik Kimya',
        order: 2,
        grade_level: '11-12. Sınıf (AYT)',
        topics: [
          tp(
            'yks-kim-gaz-denge',
            'Modern Atom Teorisi, Gazlar, Sıvı Çözeltiler, Enerji-Hız-Denge (Kc, Ka/Kb, Kçç)',
            'İdeal gaz yasası, koligatif özellikler, tepkime hızı ve kimyasal/sulu çözelti dengesini hesaplar.',
            60,
            'İleri',
            10,
            YKS_OSYM_META,
            [
              st('yks-kim-st-3', 'Modern Atom, Gazlar ve Koligatif Özellikler', 'Kuantum sayıları, kısmi basınç ve molarite hesaplar.', 45, 'Orta', YKS_OSYM_META),
              st('yks-kim-st-4', 'Entalpi, Hız, Denge, Asit-Baz Dengesi ve Kçç', 'Le Chatelier ilkesi, pH/tampon ve çözünürlük çarpımını çözer.', 50, 'İleri', YKS_OSYM_META),
            ],
            ['yks-kim-atom-tur']
          ),
          tp(
            'yks-kim-elektro-organik',
            'Kimya ve Elektrik (Piller/Elektroliz) ile Organik Kimya',
            'Redoks, galvanik piller, elektroliz Faraday yasaları, hidrokarbonlar ve fonksiyonel grupları inceler.',
            60,
            'İleri',
            10,
            YKS_OSYM_META,
            [
              st('yks-kim-st-5', 'Redoks, Elektrokimyasal Piller ve Elektroliz', 'Anot-katot tepkimeleri ve Nernst pil potansiyelini hesaplar.', 40, 'İleri', YKS_OSYM_META),
              st('yks-kim-st-6', 'Hidrokarbonlar ve Fonksiyonel Gruplar (Organik)', 'IUPAC adlandırma, izomerlik ve alkol-aldehit-ester tepkimelerini çözer.', 50, 'İleri', YKS_OSYM_META),
            ],
            ['yks-kim-gaz-denge']
          ),
        ],
      },
    ],
  },
  {
    ...YKS_OSYM_META,
    id: 'yks-biyoloji',
    exam_type: 'YKS',
    exam_session: 'TYT (6) + AYT (13)',
    fields: ['sayisal'],
    subject_name: 'Biyoloji',
    question_count: 19,
    exam_weight_percent: 14,
    curriculum_note: 'TYT Biyoloji (9-10) + AYT Sistemler, Genden Proteine ve Enerji (11-12)',
    units: [
      {
        id: 'yks-bio-tyt',
        name: '1. TYT Hücre, Canlılar ve Kalıtım',
        order: 1,
        grade_level: '9-10. Sınıf (TYT)',
        topics: [
          tp(
            'yks-bio-hucre-kalitim',
            'Temel Bileşikler, Hücre-Organeller, Bölünmeler, Kalıtım ve Ekoloji',
            'Enzim-ATP metabolizması, madde geçişi, mitoz-mayoz ve soyağacı kalıtım analizini yapar.',
            50,
            'Orta',
            9,
            YKS_OSYM_META,
            [
              st('yks-bio-st-1', 'Organik Bileşikler, Enzimler ve Hücre Zarı Geçişleri', 'Ozmoz-aktif taşıma ve enzim deney tüplerini yorumlar.', 35, 'Temel', YKS_OSYM_META),
              st('yks-bio-st-2', 'Mitoz-Mayoz, Kalıtım Soyağacı ve Ekosistem', 'Kan grubu, eşeye bağlı kalıtım ve besin piramidini çözer.', 40, 'Orta', YKS_OSYM_META),
            ]
          ),
        ],
      },
      {
        id: 'yks-bio-ayt',
        name: '2. AYT İnsan Fizyolojisi, Genden Proteine ve Enerji Dönüşümü',
        order: 2,
        grade_level: '11-12. Sınıf (AYT)',
        topics: [
          tp(
            'yks-bio-sistemler',
            'İnsan Fizyolojisi (Sinir, Endokrin, Dolaşım, Solunum, Sindirim, Boşaltım, Üreme)',
            'Hormon geri bildirimleri, nefron süzülmesi, kan dolaşımı ve bağışıklık mekanizmalarını açıklar.',
            60,
            'İleri',
            10,
            YKS_OSYM_META,
            [
              st('yks-bio-st-3', 'Sinir, Endokrin ve Duyu Organları', 'İmpuls iletimi ve hipofiz/tiroit/pankreas hormonlarını eşleştirir.', 40, 'Orta', YKS_OSYM_META),
              st('yks-bio-st-4', 'Dolaşım, Sindirim, Solunum ve Boşaltım Sistemleri', 'Büyük/küçük dolaşım, enzim pH grafiği ve nefron emilimini çözer.', 45, 'İleri', YKS_OSYM_META),
            ],
            ['yks-bio-hucre-kalitim']
          ),
          tp(
            'yks-bio-gen-enerji',
            'Genden Proteine, Fotosentez, Kemosentez, Hücresel Solunum ve Bitki Biyolojisi',
            'Replikasyon-transkripsiyon-translasyon basamaklarını ve enerji metabolizması grafiklerini çözer.',
            55,
            'İleri',
            10,
            YKS_OSYM_META,
            [
              st('yks-bio-st-5', 'Nükleik Asitler ve Protein Sentezi / Biyoteknoloji', 'Kodon-antikodon eşlemesi ve santral doğma akışını çözer.', 35, 'Orta', YKS_OSYM_META),
              st('yks-bio-st-6', 'Fotosentez, Hücresel Solunum ve Bitki Fizyolojisi', 'Işığa bağımlı/bağımsız evre, ETS ve stoma-hormon mekanizmasını analiz eder.', 45, 'İleri', YKS_OSYM_META),
            ],
            ['yks-bio-hucre-kalitim']
          ),
        ],
      },
    ],
  },
  {
    ...YKS_OSYM_META,
    id: 'yks-edebiyat',
    exam_type: 'YKS',
    exam_session: 'AYT Edebiyat-Sosyal-1 (24 Soru)',
    fields: ['esit_agirlik', 'sozel'],
    subject_name: 'Türk Dili ve Edebiyatı',
    question_count: 24,
    exam_weight_percent: 25,
    curriculum_note: 'Eşit Ağırlık ve Sözel AYT Türk Dili ve Edebiyatı (24 Soru)',
    units: [
      {
        id: 'yks-edb-u1',
        name: '1. Şiir Bilgisi, İslamiyet Öncesi ve Divan-Halk Edebiyatı',
        order: 1,
        grade_level: 'AYT EA/Sözel',
        topics: [
          tp(
            'yks-edb-siir-divan',
            'Şiir Bilgisi, Söz Sanatları, Halk ve Divan Edebiyatı',
            'Nazım biçimleri, beyit şerhi, mazmunlar ve sanatçı-eser eşleştirmelerini yapar.',
            55,
            'Orta',
            10,
            YKS_OSYM_META,
            [
              st('yks-edb-st-1', 'Söz Sanatları, Ölçü ve Nazım Biçimleri', 'Uyak-redif şemasını ve edebi sanatları örnek dizelerde bulur.', 35, 'Orta', YKS_OSYM_META),
              st('yks-edb-st-2', 'Halk ve Divan Edebiyatı Sanatçı-Eser Analizi', 'Fuzuli, Baki, Nedim, Şeyh Galip ve Âşık Veysel ekollerini ayırt eder.', 45, 'İleri', YKS_OSYM_META),
            ]
          ),
        ],
      },
      {
        id: 'yks-edb-u2',
        name: '2. Tanzimat’tan Cumhuriyet’e Türk Edebiyatı ve Akımlar',
        order: 2,
        grade_level: 'AYT EA/Sözel',
        topics: [
          tp(
            'yks-edb-modern',
            'Tanzimat, Servetifünun, Fecriati, Millî Edebiyat, Cumhuriyet ve Edebî Akımlar',
            'Dönemsel zihniyet dönüşümlerini, roman özetlerini ve Garip/İkinci Yeni/Toplumcu şiiri kıyaslar.',
            60,
            'İleri',
            10,
            YKS_OSYM_META,
            [
              st('yks-edb-st-3', 'Tanzimat, Servetifünun ve Millî Edebiyat Roman/Şiir', 'Dönem temsilcilerinin eser içeriklerini ve biçemlerini eşleştirir.', 45, 'Orta', YKS_OSYM_META),
              st('yks-edb-st-4', 'Cumhuriyet Dönemi Şiir, Roman, Tiyatro ve Batı Akımları', 'Realizm, sembolizm, toplumcu gerçekçilik ve İkinci Yeni akımlarını ayırır.', 45, 'İleri', YKS_OSYM_META),
            ],
            ['yks-edb-siir-divan']
          ),
        ],
      },
    ],
  },
  {
    ...YKS_OSYM_META,
    id: 'yks-tarih',
    exam_type: 'YKS',
    exam_session: 'TYT Tarih (5) + AYT Tarih-1/2',
    fields: ['esit_agirlik', 'sozel'],
    subject_name: 'Tarih',
    question_count: 15,
    exam_weight_percent: 12,
    curriculum_note: 'TYT (5) + AYT-1 (10) + Sözel için AYT-2 (11) Tarih Kazanımları',
    units: [
      {
        id: 'yks-tar-u1',
        name: '1. İlk Çağdan Osmanlı Yükselişine',
        order: 1,
        grade_level: 'TYT + AYT',
        topics: [
          tp(
            'yks-tar-turk-osmanli',
            'İlk ve Orta Çağ Türk Dünyası, Türk-İslam ve Osmanlı Kültür-Medeniyeti',
            'Devlet yönetimi, toprak sistemi (tımar/iltizam), hukuk ve yükselme dönemi siyasetini yorumlar.',
            50,
            'Orta',
            9,
            YKS_OSYM_META,
            [
              st('yks-tar-st-1', 'İslamiyet Öncesi ve İlk Türk-İslam Devletleri', 'Töre, kut anlayışı ve Büyük Selçuklu/Anadolu Selçuklu kurumlarını bilir.', 35, 'Temel', YKS_OSYM_META),
              st('yks-tar-st-2', 'Osmanlı Kuruluş-Yükselme ve Kültür Medeniyeti', 'Divan-ı Hümayun, devşirme, lonca ve klasik dönem fetihlerini analiz eder.', 40, 'Orta', YKS_OSYM_META),
            ]
          ),
        ],
      },
      {
        id: 'yks-tar-u2',
        name: '2. Yakın Çağ, Millî Mücadele ve Atatürk Dönemi',
        order: 2,
        grade_level: 'TYT + AYT',
        topics: [
          tp(
            'yks-tar-inkilap',
            'XIX-XX. Yüzyıl Osmanlı, I. Dünya Savaşı, Kurtuluş Savaşı ve Atatürk İlkeleri',
            'Tanzimat/Meşrutiyet reformlarını, kongreler-cepheler kronolojisini ve dış politikayı değerlendirir.',
            55,
            'Orta',
            10,
            YKS_OSYM_META,
            [
              st('yks-tar-st-3', 'Osmanlı Dağılma ve II. Meşrutiyet / I. Dünya Savaşı', 'Fikir akımları ve Mondros-Sevr tepkilerini kronolojik kurar.', 35, 'Orta', YKS_OSYM_META),
              st('yks-tar-st-4', 'TBMM, Cepheler, Lozan ve Atatürk İnkılapları', 'İnkılapların neden-sonuç bağını ve Cumhuriyet dış politikasını çözer.', 40, 'Orta', YKS_OSYM_META),
            ],
            ['yks-tar-turk-osmanli']
          ),
        ],
      },
    ],
  },
  {
    ...YKS_OSYM_META,
    id: 'yks-cografya',
    exam_type: 'YKS',
    exam_session: 'TYT Coğrafya (5) + AYT-1 (6) / AYT-2 (11)',
    fields: ['esit_agirlik', 'sozel'],
    subject_name: 'Coğrafya',
    question_count: 11,
    exam_weight_percent: 10,
    curriculum_note: 'TYT Coğrafya + Eşit Ağırlık/Sözel AYT Coğrafya',
    units: [
      {
        id: 'yks-cog-u1',
        name: '1. Fiziki, Beşeri Coğrafya ve Türkiye Coğrafyası',
        order: 1,
        grade_level: 'TYT + AYT',
        topics: [
          tp(
            'yks-cog-doga-iklim',
            'Doğa ve İnsan, Harita, İklim Bilgisi, İç-Dış Kuvvetler ve Nüfus',
            'İzohips haritaları, iklim grafikleri, nüfus piramitleri ve büyük iklim tiplerini yorumlar.',
            45,
            'Temel',
            9,
            YKS_OSYM_META,
            [
              st('yks-cog-st-1', 'Koordinat, Harita/İzohips ve İklim Elemanları', 'Basınç merkezleri, rüzgârlar ve yağış rejimlerini okur.', 35, 'Orta', YKS_OSYM_META),
              st('yks-cog-st-2', 'Nüfus Piramitleri, Göç ve Doğal Afetler', 'Türkiye ve dünya haritası üzerinde afet-yerleşme dağılışını eşleştirir.', 35, 'Temel', YKS_OSYM_META),
            ]
          ),
          tp(
            'yks-cog-ekonomi-kuresel',
            'Biyoçeşitlilik, Türkiye Ekonomisi (Tarım-Maden-Sanayi) ve Küresel Ortam',
            'Ekonomik faaliyetler, enerji koridorları ve uluslararası örgütlerin etkilerini analiz eder.',
            50,
            'Orta',
            8,
            YKS_OSYM_META,
            [
              st('yks-cog-st-3', 'Türkiye’de Tarım, Hayvancılık, Maden ve Enerji', 'Bölgesel kalkınma projeleri ve sanayi dağılışını haritada yorumlar.', 35, 'Orta', YKS_OSYM_META),
            ]
          ),
        ],
      },
    ],
  },
  {
    ...YKS_OSYM_META,
    id: 'yks-felsefe',
    exam_type: 'YKS',
    exam_session: 'TYT Felsefe (5) + AYT-2 Felsefe Grubu (12)',
    fields: ['esit_agirlik', 'sozel'],
    subject_name: 'Felsefe Grubu',
    question_count: 17,
    exam_weight_percent: 12,
    curriculum_note: 'Sözel AYT Felsefe, Psikoloji, Sosyoloji ve Klasik Mantık',
    units: [
      {
        id: 'yks-fel-u1',
        name: '1. Felsefe, Psikoloji, Sosyoloji ve Mantık',
        order: 1,
        grade_level: 'AYT Sözel',
        topics: [
          tp(
            'yks-fel-alanlar',
            'Bilgi-Varlık-Ahlak Felsefesi, Psikoloji ve Sosyoloji Temelleri',
            'Felsefi akımları, öğrenme/algı süreçlerini ve toplumsal kurumları metin sorularında ayırt eder.',
            45,
            'Orta',
            9,
            YKS_OSYM_META,
            [
              st('yks-fel-st-1', 'Felsefe Akımları (Antik, Ortaçağ, Modern)', 'Rasyonalizm, empirizm, varoluşçuluk görüşlerini ayırt eder.', 30, 'Orta', YKS_OSYM_META),
              st('yks-fel-st-2', 'Psikoloji ve Sosyoloji Kavramları', 'Savunma mekanizmaları, sosyalleşme ve tabakalaşmayı yorumlar.', 30, 'Orta', YKS_OSYM_META),
            ]
          ),
          tp(
            'yks-fel-mantik',
            'Klasik ve Sembolik Mantık',
            'Kavramlar arası ilişkileri, karşıolum karesini, kıyas kurallarını ve doğruluk tablosunu çözer.',
            50,
            'İleri',
            9,
            YKS_OSYM_META,
            [
              st('yks-fel-st-3', 'Klasik Mantık (İçlem-Kaplam, Önermeler, Kıyas)', 'Döndürme ve karşıolum ilişkilerini hatasız uygular.', 35, 'İleri', YKS_OSYM_META),
              st('yks-fel-st-4', 'Sembolik Mantık ve Doğruluk Tabloları', 'Tutarlılık, geçerlilik ve eşdeğerlik denetlemesi yapar.', 35, 'İleri', YKS_OSYM_META),
            ]
          ),
        ],
      },
    ],
  },
  {
    ...YKS_OSYM_META,
    id: 'yks-din',
    exam_type: 'YKS',
    exam_session: 'TYT (5) + AYT-2 (6)',
    fields: ['sozel'],
    subject_name: 'Din Kültürü',
    question_count: 11,
    exam_weight_percent: 7,
    curriculum_note: 'Sözel YKS DKAB Kazanımları (TYT + AYT-2)',
    units: [
      {
        id: 'yks-din-u1',
        name: '1. İnanç, İbadet, İslam Düşüncesi ve Dinler',
        order: 1,
        grade_level: 'TYT + AYT Sözel',
        topics: [
          tp(
            'yks-din-temel',
            'Bilgi-İnanç, Kur’an Kavramları, Tasavvuf Yorumları ve Yaşayan Dinler',
            'İtikadi/fıkhi yorumları, tasavvuf ekollerini ve dinlerin temel kaynaklarını karşılaştırır.',
            40,
            'Temel',
            7,
            YKS_OSYM_META,
            [
              st('yks-din-st-1', 'Kur’an’da Bazı Kavramlar ve İslam Düşünce Ekolleri', 'Maturidilik, Eşarilik ve fıkhi mezhep yaklaşımlarını tanır.', 25, 'Temel', YKS_OSYM_META),
              st('yks-din-st-2', 'Tasavvuf Kültürü ve Yaşayan Dünya Dinleri', 'Yesevilik, Mevlevilik ile semavi/doğu dinlerinin temel ilkelerini bilir.', 30, 'Orta', YKS_OSYM_META),
            ]
          ),
        ],
      },
    ],
  },
  {
    ...YKS_OSYM_META,
    id: 'yks-ydt',
    exam_type: 'YKS',
    exam_session: 'YDT (3. Oturum · 80 Soru)',
    fields: ['dil'],
    subject_name: 'Yabancı Dil (YDT)',
    question_count: 80,
    exam_weight_percent: 60,
    curriculum_note: '2026 ÖSYM YDT İngilizce (80 Soru: Gramer, Kelime, Cloze, Çeviri, Reading, Paragraf Tamamlama)',
    units: [
      {
        id: 'yks-ydt-u1',
        name: '1. Grammar, Vocabulary & Cloze Test',
        order: 1,
        grade_level: 'YDT Dil',
        topics: [
          tp(
            'yks-ydt-grammar',
            'Tenses, Modals, Passives, Conditionals, Clauses & Connectors',
            'Zaman uyumu, bağlaç mantığı, edatlar ve kısaltmaları karma dilbilgisi sorularında uygular.',
            55,
            'Orta',
            9,
            YKS_OSYM_META,
            [
              st('yks-ydt-st-1', 'Tense, Aspect, Modal & Passive Structures', 'Zaman zarfları ve aktif-pasif uyumuyla seçenek eler.', 35, 'Orta', YKS_OSYM_META),
              st('yks-ydt-st-2', 'Relative/Noun Clauses, Reductions & Prepositions', 'İsim-sıfat cümleciği kısaltmalarını ve edat kalıplarını çözer.', 40, 'İleri', YKS_OSYM_META),
            ]
          ),
          tp(
            'yks-ydt-reading-skills',
            'Academic Vocabulary, Reading Comprehension, Translation & Paragraph Logic',
            'Akademik kelime bağlamını, uzun okuma parçalarını, çeviri eşleştirmeyi ve akışı bozan cümleyi çözer.',
            60,
            'İleri',
            10,
            YKS_OSYM_META,
            [
              st('yks-ydt-st-3', 'Cloze Test ve Cümle Tamamlama / Çeviri', 'Bağlaç paralelliği ve özne-yüklem eşlemesiyle çeviri çözer.', 35, 'Orta', YKS_OSYM_META),
              st('yks-ydt-st-4', 'Reading Passages, Restatement & Irrelevant Sentence', 'Paragraf çıkarım ve eş anlamlı cümle sorularını süreli çözer.', 45, 'İleri', YKS_OSYM_META),
            ],
            ['yks-ydt-grammar']
          ),
        ],
      },
    ],
  },

  // ============================================================================
  // 3. KPSS (2026 ÖSYM KILAVUZU — LİSANS / ÖN LİSANS / ORTAÖĞRETİM GY-GK)
  //    NOT: ÖSYM kılavuzu resmi test ağırlıklarını (%25/%25/%22.5/%15/%12.5)
  //    yayımlar; alt konu kırılımı "Yardımcı Eğitim Kaynağı" etiketiyle ayrılır.
  // ============================================================================
  {
    ...KPSS_OSYM_META,
    id: 'kpss-turkce',
    exam_type: 'KPSS',
    exam_session: 'KPSS Genel Yetenek (30 Soru · %25 Ağırlık)',
    fields: ['ortak'],
    kpss_levels: ['lisans', 'onlisans', 'ortaogretim'],
    subject_name: 'Türkçe',
    question_count: 30,
    exam_weight_percent: 25,
    curriculum_note: 'ÖSYM Resmî GY Türkçe (30 Soru · %25). Alt konu listesi Yardımcı Eğitim Kaynağı sınıflandırmasıdır.',
    units: [
      {
        id: 'kpss-tr-u1',
        name: '1. Anlam, Sözel Mantık ve Dil Bilgisi',
        order: 1,
        grade_level: 'Lisans / Ön Lisans / Ortaöğretim',
        topics: [
          tp(
            'kpss-tr-paragraf-mantik',
            'Paragraf Anlamı ve Sözel Mantık (~22–24 Soru)',
            'Uzun paragraflarda ana fikir-çıkarım yapar ve sözel mantık tablo/sıralama bulmacalarını çözer.',
            55,
            'Orta',
            10,
            KPSS_AUX_META,
            [
              st('kpss-tr-st-1', 'Sözcük/Cümle Anlamı ve Paragrafta Çıkarım', 'Kesin yargı ve paragraf tamamlama sorularını hızla çözer.', 35, 'Orta', KPSS_AUX_META),
              st('kpss-tr-st-2', 'KPSS Sözel Mantık (Tablo & Sıralama · 4 Soru)', 'Çok değişkenli koşulları tabloya yerleştirip olasılıkları eler.', 40, 'İleri', KPSS_AUX_META),
            ]
          ),
          tp(
            'kpss-tr-dilbilgisi',
            'Dil Bilgisi, Yazım, Noktalama ve Anlatım Bozukluğu (~6–8 Soru)',
            'Ses bilgisi, sözcük yapısı, cümle ögeleri ve yazım-noktalama kurallarını uygular.',
            45,
            'Orta',
            8,
            KPSS_AUX_META,
            [
              st('kpss-tr-st-3', 'Ses-Yapı-Sözcük Türleri ve Cümle Ögeleri', 'Eklerin görevlerini ve karma dilbilgisi sorularını çözer.', 30, 'Orta', KPSS_AUX_META),
              st('kpss-tr-st-4', 'Yazım Kuralları, Noktalama ve Anlatım Bozuklukları', 'ÖSYM klasik yazım ve bağdaşıklık hatalarını bulur.', 25, 'Temel', KPSS_AUX_META),
            ]
          ),
        ],
      },
    ],
  },
  {
    ...KPSS_OSYM_META,
    id: 'kpss-matematik',
    exam_type: 'KPSS',
    exam_session: 'KPSS Genel Yetenek (30 Soru · %25 Ağırlık)',
    fields: ['ortak'],
    kpss_levels: ['lisans', 'onlisans', 'ortaogretim'],
    subject_name: 'Matematik',
    question_count: 30,
    exam_weight_percent: 25,
    curriculum_note: 'ÖSYM Resmî GY Matematik & Geometri (30 Soru · %25). Alt konular Yardımcı Eğitim Kaynağıdır.',
    units: [
      {
        id: 'kpss-mat-u1',
        name: '1. Temel Matematik, Problemler ve Sayısal Mantık',
        order: 1,
        grade_level: 'Lisans / Ön Lisans / Ortaöğretim',
        topics: [
          tp(
            'kpss-mat-sayilar',
            'Temel Kavramlar, Rasyonel-Üslü-Köklü, Mutlak Değer ve Çarpanlara Ayırma',
            'KPSS ilk 10 işlem sorusunu kısa sürede hatasız çözer.',
            50,
            'Temel',
            9,
            KPSS_AUX_META,
            [
              st('kpss-mat-st-1', 'Rasyonel, Ondalık, Üslü ve Köklü İşlemler', 'İşlem önceliği ve sadeleştirme hızını artırır.', 35, 'Temel', KPSS_AUX_META),
              st('kpss-mat-st-2', 'Eşitsizlik, Mutlak Değer ve Kümeler/Fonksiyon', 'Aralık analizi ve fonksiyon bileşke/işlem tanımlarını çözer.', 35, 'Orta', KPSS_AUX_META),
            ]
          ),
          tp(
            'kpss-mat-problemler-mantik',
            'KPSS Problemler, Sayısal Mantık ve Temel Geometri',
            'Sayı-kesir-yaş-yüzde-hız problemleri, grafik/sayısal mantık (4-6 soru) ve geometri (3-4 soru) çözer.',
            60,
            'İleri',
            10,
            KPSS_AUX_META,
            [
              st('kpss-mat-st-3', 'KPSS Problemleri (Sayı, Kesir, Yüzde, Hareket, İşçi)', 'Denklem kurma ve pratik oran yöntemlerini uygular.', 45, 'Orta', KPSS_AUX_META),
              st('kpss-mat-st-4', 'Sayısal Mantık ve Temel Geometri (Üçgen/Dörtgen/Analitik)', 'Kural tanımlamalı sayısal mantık ve geometri sorularını çözer.', 45, 'İleri', KPSS_AUX_META),
            ],
            ['kpss-mat-sayilar']
          ),
        ],
      },
    ],
  },
  {
    ...KPSS_OSYM_META,
    id: 'kpss-tarih',
    exam_type: 'KPSS',
    exam_session: 'KPSS Genel Kültür (27 Soru · %22,5 Ağırlık)',
    fields: ['ortak'],
    kpss_levels: ['lisans', 'onlisans', 'ortaogretim'],
    subject_name: 'Tarih',
    question_count: 27,
    exam_weight_percent: 22.5,
    curriculum_note: 'ÖSYM Resmî GK Tarih (27 Soru · %22,5). Alt başlıklar Yardımcı Eğitim Kaynağıdır.',
    units: [
      {
        id: 'kpss-tar-u1',
        name: '1. İslamiyet Öncesi, Türk-İslam ve Osmanlı Tarihi',
        order: 1,
        grade_level: 'Lisans / Ön Lisans / Ortaöğretim',
        topics: [
          tp(
            'kpss-tar-osmanli',
            'İslamiyet Öncesi, Türk-İslam ve Osmanlı Kültür-Medeniyet & Siyasi Tarihi (~12 Soru)',
            'Türk devlet teşkilatı, Osmanlı kültür-uygarlığı ve XVIII-XIX. yüzyıl ıslahatlarını bilir.',
            55,
            'Orta',
            9,
            KPSS_AUX_META,
            [
              st('kpss-tar-st-1', 'İslamiyet Öncesi ve İlk Türk-İslam Devletleri (3-4 Soru)', 'Devlet görevlileri, ordu ve bilim insanlarını ayırt eder.', 30, 'Temel', KPSS_AUX_META),
              st('kpss-tar-st-2', 'Osmanlı Kültür-Uygarlığı ve Dağılma/Islahatlar (8-9 Soru)', 'Merkez-taşra yönetimi, ekonomi, Tanzimat-Meşrutiyet farklarını çözer.', 45, 'Orta', KPSS_AUX_META),
            ]
          ),
          tp(
            'kpss-tar-inkilap-cagdas',
            'Millî Mücadele, Atatürk İlke-İnkılapları ve Çağdaş Türk-Dünya Tarihi (~15 Soru)',
            'Kongreler, TBMM dönemi, Atatürk dönemi iç-dış politika ve Soğuk Savaş/Yumuşama dönemlerini kavrar.',
            60,
            'Orta',
            10,
            KPSS_AUX_META,
            [
              st('kpss-tar-st-3', 'Millî Mücadele Hazırlık, Cepheler ve Atatürk İlkeleri (12 Soru)', 'Genelgeler, antlaşmalar ve inkılap kronolojisini hatasız çözer.', 45, 'Orta', KPSS_AUX_META),
              st('kpss-tar-st-4', 'Çağdaş Türk ve Dünya Tarihi (3 Soru)', 'II. Dünya Savaşı sonrası bloklar, Türk dünyası ve küresel gelişmeleri bilir.', 35, 'Orta', KPSS_AUX_META),
            ],
            ['kpss-tar-osmanli']
          ),
        ],
      },
    ],
  },
  {
    ...KPSS_OSYM_META,
    id: 'kpss-cografya',
    exam_type: 'KPSS',
    exam_session: 'KPSS Genel Kültür (18 Soru · %15 Ağırlık)',
    fields: ['ortak'],
    kpss_levels: ['lisans', 'onlisans', 'ortaogretim'],
    subject_name: 'Coğrafya',
    question_count: 18,
    exam_weight_percent: 15,
    curriculum_note: 'ÖSYM Resmî GK Türkiye Coğrafyası (18 Soru · %15). Alt konular Yardımcı Eğitim Kaynağıdır.',
    units: [
      {
        id: 'kpss-cog-u1',
        name: '1. Türkiye Fiziki, Beşeri ve Ekonomik Coğrafyası',
        order: 1,
        grade_level: 'Lisans / Ön Lisans / Ortaöğretim',
        topics: [
          tp(
            'kpss-cog-fiziki',
            'Türkiye Coğrafi Konum, Yer Şekilleri, İklim ve Nüfus (~9 Soru)',
            'Türkiye dağları-ovaları-akarsuları, yerel rüzgârlar, endemik bitki ve nüfus dağılışını haritada belirler.',
            45,
            'Orta',
            9,
            KPSS_AUX_META,
            [
              st('kpss-cog-st-1', 'Coğrafi Konum, Yer Şekilleri ve Su Varlığı', 'Karstik/volkanik/tektonik oluşumların Türkiye dağılışını bilir.', 35, 'Orta', KPSS_AUX_META),
              st('kpss-cog-st-2', 'Türkiye İklimi, Toprak-Bitki ve Nüfus-Göç', 'İklim grafiği okuma ve seyrek/yoğun nüfus nedenlerini analiz eder.', 30, 'Temel', KPSS_AUX_META),
            ]
          ),
          tp(
            'kpss-cog-ekonomi-kuresel',
            'Türkiye Tarım, Hayvancılık, Madenler, Sanayi, Ulaşım ve Turizm (~9 Soru)',
            'Ürün-il eşleştirmeleri, enerji santralleri, ticaret ve UNESCO mirasını yorumlar.',
            45,
            'Orta',
            9,
            KPSS_AUX_META,
            [
              st('kpss-cog-st-3', 'Tarım, Ormancılık, Hayvancılık ve Maden/Enerji', 'Türkiye maden çıkarım/işleme merkezlerini ve enerji projelerini bilir.', 35, 'Orta', KPSS_AUX_META),
              st('kpss-cog-st-4', 'Sanayi, Ulaşım Koridorları ve Turizm', 'Sanayi kollarının kuruluş faktörlerini ve demiryolu-liman ağını çözer.', 30, 'Temel', KPSS_AUX_META),
            ]
          ),
        ],
      },
    ],
  },
  {
    ...KPSS_OSYM_META,
    id: 'kpss-vatandaslik',
    exam_type: 'KPSS',
    exam_session: 'KPSS Genel Kültür (9 Soru · %7,5 Ağırlık)',
    fields: ['ortak'],
    kpss_levels: ['lisans', 'onlisans', 'ortaogretim'],
    subject_name: 'Vatandaşlık',
    question_count: 9,
    exam_weight_percent: 7.5,
    curriculum_note: 'ÖSYM Resmî GK Temel Hukuk, Anayasa ve İdare Hukuku (9 Soru). Alt konular Yardımcı Eğitim Kaynağıdır.',
    units: [
      {
        id: 'kpss-vat-u1',
        name: '1. Hukuk, Anayasa ve İdare Hukuku',
        order: 1,
        grade_level: 'Lisans / Ön Lisans / Ortaöğretim',
        topics: [
          tp(
            'kpss-vat-anayasa-idare',
            'Temel Hukuk, 1982 Anayasası (Yasama-Yürütme-Yargı) ve İdare Hukuku',
            'Normlar hiyerarşisi, TBMM çoğunlukları, Cumhurbaşkanlığı kararnamesi ve idari teşkilatı bilir.',
            50,
            'Orta',
            9,
            KPSS_AUX_META,
            [
              st('kpss-vat-st-1', 'Hukukun Temel Kavramları ve 1982 Anayasası', 'Temel hak/ödevler ile yasama-yürütme-yargı yetkilerini ayırt eder.', 35, 'Orta', KPSS_AUX_META),
              st('kpss-vat-st-2', 'İdare Hukuku ve 657 DMK Temel İlkeleri', 'Merkezi ve yerinden yönetim kuruluşlarını ayırt eder.', 35, 'Orta', KPSS_AUX_META),
            ]
          ),
        ],
      },
    ],
  },
  {
    ...KPSS_OSYM_META,
    id: 'kpss-guncel',
    exam_type: 'KPSS',
    exam_session: 'KPSS Genel Kültür (6 Soru · %5 Ağırlık)',
    fields: ['ortak'],
    kpss_levels: ['lisans', 'onlisans', 'ortaogretim'],
    subject_name: 'Güncel Bilgiler',
    question_count: 6,
    exam_weight_percent: 5,
    curriculum_note: 'ÖSYM Resmî GK Güncel Bilgiler (6 Soru). Alt başlıklar Yardımcı Eğitim Kaynağıdır.',
    units: [
      {
        id: 'kpss-gun-u1',
        name: '1. Türkiye-Dünya Gündemi, Kültür ve Uluslararası Kuruluşlar',
        order: 1,
        grade_level: 'Lisans / Ön Lisans / Ortaöğretim',
        topics: [
          tp(
            'kpss-gun-temalar',
            'Uluslararası Kuruluşlar, UNESCO Mirasları, Bilim-Sanat ve Güncel Gelişmeler',
            'BM/NATO/AB/OECD kuruluşları, Türkiye’nin güncel bilim-kültür ödülleri ve UNESCO listelerini takip eder.',
            30,
            'Temel',
            7,
            KPSS_AUX_META,
            [
              st('kpss-gun-st-1', 'Uluslararası Örgütler ve UNESCO Türkiye Listesi', 'Uluslararası kurumların merkez ve görevlerini özetler.', 25, 'Temel', KPSS_AUX_META),
              st('kpss-gun-st-2', 'Son 1 Yıl Türkiye-Dünya Kültür, Spor ve Bilim Gündemi', 'Resmî kültür ve bilim gelişmelerini tekrar kartlarıyla pekiştirir.', 20, 'Temel', KPSS_AUX_META),
            ]
          ),
        ],
      },
    ],
  },
];

export function getCurriculumSubjectsForProfile(
  examType: ExamType,
  aytField: AytField = 'sayisal',
  kpssLevel: KpssLevel = 'lisans'
): CurriculumSubjectNode[] {
  return OFFICIAL_CURRICULUM_CATALOG.filter((node) => {
    if (node.exam_type !== examType) return false;
    if (examType === 'YKS') {
      return node.fields.includes('ortak') || node.fields.includes(aytField);
    }
    if (examType === 'KPSS' && node.kpss_levels && node.kpss_levels.length > 0) {
      return node.kpss_levels.includes(kpssLevel);
    }
    return true;
  }).map((node) => {
    if (
      examType === 'YKS' &&
      node.id === 'yks-matematik' &&
      aytField !== 'sayisal' &&
      aytField !== 'esit_agirlik'
    ) {
      return {
        ...node,
        exam_session: 'TYT (40 Soru)',
        curriculum_note: 'TYT Temel Matematik (Sözel/Dil alanı için yalnızca TYT kapsamı)',
        units: node.units.filter((u) => u.id !== 'yks-mat-ayt'),
      };
    }
    return node;
  });
}

export interface OfficialCurriculumExamGuidance {
  examLabel: string;
  headline: string;
  officialNotes: string[];
  officialSources: Array<{ label: string; url: string }>;
  isDraftPendingOfficialGuide: boolean;
}

export function getOfficialCurriculumExamGuidance(
  examType: ExamType,
  aytField: AytField = 'sayisal',
  kpssLevel: KpssLevel = 'lisans'
): OfficialCurriculumExamGuidance {
  if (examType === 'LGS') {
    return {
      examLabel: 'LGS · 8. Sınıf (2026–2027)',
      headline: 'MEB 8. Sınıf Öğretim Programı (Sözel + Sayısal 6 Ana Ders)',
      officialNotes: [
        '8. sınıf LGS kapsamında yalnızca Türkçe, Matematik, Fen Bilimleri, T.C. İnkılap Tarihi, Din Kültürü ve Yabancı Dil (İngilizce) yer alır.',
        'Türkiye Yüzyılı Maarif Modeli kademeli geçiş sürecinde olduğundan 8. sınıf LGS için yürürlükteki MEB kazanımları ve ODSGM örnek soruları esas alınır.',
      ],
      officialSources: [
        { label: 'MEB Müfredat', url: 'https://mufredat.meb.gov.tr' },
        { label: 'TYMM Maarif', url: 'https://tymm.meb.gov.tr' },
        { label: 'MEB ODSGM', url: 'https://odsgm.meb.gov.tr' },
      ],
      isDraftPendingOfficialGuide: false,
    };
  }
  if (examType === 'KPSS') {
    const levelText =
      kpssLevel === 'lisans'
        ? 'Lisans'
        : kpssLevel === 'onlisans'
        ? 'Ön Lisans'
        : 'Ortaöğretim';
    return {
      examLabel: `KPSS ${levelText} · GY-GK`,
      headline: 'Genel Yetenek (60) + Genel Kültür (60) Ayrı Oturum Yapısı',
      officialNotes: [
        'GY-GK test ağırlıkları ÖSYM resmî KPSS kılavuzuna dayanır; alt konu ve soru dağılım tahminleri Yardımcı Eğitim Kaynağı olarak işaretlidir.',
        'KPSS Alan Bilgisi ve ÖABT konuları GY-GK çekirdek müfredatından ayrı tutulur.',
      ],
      officialSources: [
        { label: 'ÖSYM Resmî', url: 'https://www.osym.gov.tr' },
      ],
      isDraftPendingOfficialGuide: false,
    };
  }
  const fieldLabel =
    aytField === 'sayisal'
      ? 'Sayısal (MF)'
      : aytField === 'esit_agirlik'
      ? 'Eşit Ağırlık (TM)'
      : aytField === 'sozel'
      ? 'Sözel (TS)'
      : 'Yabancı Dil (YDT)';
  return {
    examLabel: `YKS · ${fieldLabel}`,
    headline: 'TYT (1. Oturum) + Alan Bazlı AYT/YDT Ayrımı',
    officialNotes: [
      `Yalnızca ${fieldLabel} alanına uygun TYT ve AYT/YDT dersleri listelenir; alan dışı AYT dersleri karıştırılmaz.`,
      '2027 YKS Resmî Kılavuzu henüz yayımlanmadığından 2026 ÖSYM YKS kapsamı baz alınmıştır (2027 taslak/resmî güncelleme bekleniyor).',
    ],
    officialSources: [
      { label: 'ÖSYM YKS', url: 'https://www.osym.gov.tr' },
      { label: 'MEB Müfredat', url: 'https://mufredat.meb.gov.tr' },
      { label: 'TYMM Maarif', url: 'https://tymm.meb.gov.tr' },
    ],
    isDraftPendingOfficialGuide: true,
  };
}

export function flattenCurriculumNodes(
  subjects: CurriculumSubjectNode[]
): FlatCurriculumItem[] {
  const rows: FlatCurriculumItem[] = [];
  for (const sub of subjects) {
    for (const unit of sub.units) {
      for (const topic of unit.topics) {
        if (topic.subtopics.length === 0) {
          rows.push({
            id: topic.id,
            subjectId: sub.id,
            subjectName: sub.subject_name,
            examType: sub.exam_type,
            examSession: sub.exam_session,
            unitId: unit.id,
            unitName: unit.name,
            topicId: topic.id,
            topicName: topic.name,
            learningOutcome: topic.learning_outcome,
            prerequisiteTopicIds: topic.prerequisite_topic_ids,
            estimatedMinutes: topic.estimated_minutes,
            difficultyLevel: topic.difficulty_level,
            examWeight: topic.exam_weight,
            sourceType: topic.source_type,
            sourceUrl: topic.source_url,
            sourceYear: topic.source_year,
            curriculumVersion: topic.curriculum_version,
            lastVerifiedAt: topic.last_verified_at,
            verificationStatus: topic.verification_status,
          });
        } else {
          for (const subtopic of topic.subtopics) {
            rows.push({
              id: subtopic.id,
              subjectId: sub.id,
              subjectName: sub.subject_name,
              examType: sub.exam_type,
              examSession: sub.exam_session,
              unitId: unit.id,
              unitName: unit.name,
              topicId: topic.id,
              topicName: topic.name,
              subtopicId: subtopic.id,
              subtopicName: subtopic.name,
              learningOutcome: subtopic.learning_outcome,
              prerequisiteTopicIds:
                subtopic.prerequisite_topic_ids.length > 0
                  ? subtopic.prerequisite_topic_ids
                  : topic.prerequisite_topic_ids,
              estimatedMinutes: subtopic.estimated_minutes,
              difficultyLevel: subtopic.difficulty_level,
              examWeight: topic.exam_weight,
              sourceType: subtopic.source_type,
              sourceUrl: subtopic.source_url,
              sourceYear: subtopic.source_year,
              curriculumVersion: subtopic.curriculum_version,
              lastVerifiedAt: subtopic.last_verified_at,
              verificationStatus: subtopic.verification_status,
            });
          }
        }
      }
    }
  }
  return rows;
}

export function filterCurriculumCatalog(params: {
  examType: ExamType;
  aytField?: AytField;
  kpssLevel?: KpssLevel;
  searchQuery?: string;
  subjectName?: string;
  difficultyFilter?: CurriculumDifficulty | 'Tümü';
  sourceFilter?: CurriculumSourceType | 'Tümü';
}): CurriculumSubjectNode[] {
  const base = getCurriculumSubjectsForProfile(
    params.examType,
    params.aytField || 'sayisal',
    params.kpssLevel || 'lisans'
  );
  const q = (params.searchQuery || '').trim().toLocaleLowerCase('tr-TR');
  const subjectFilter = (params.subjectName || '').trim().toLocaleLowerCase('tr-TR');
  const diffFilter = params.difficultyFilter && params.difficultyFilter !== 'Tümü' ? params.difficultyFilter : null;
  const srcFilter = params.sourceFilter && params.sourceFilter !== 'Tümü' ? params.sourceFilter : null;

  return base
    .filter((sub) => !subjectFilter || sub.subject_name.toLocaleLowerCase('tr-TR') === subjectFilter)
    .map((sub) => {
      const filteredUnits = sub.units
        .map((unit) => {
          const filteredTopics = unit.topics
            .map((topic) => {
              const matchingSubtopics = topic.subtopics.filter((s) => {
                if (diffFilter && s.difficulty_level !== diffFilter) return false;
                if (srcFilter && s.source_type !== srcFilter) return false;
                if (!q) return true;
                return (
                  s.name.toLocaleLowerCase('tr-TR').includes(q) ||
                  s.learning_outcome.toLocaleLowerCase('tr-TR').includes(q) ||
                  topic.name.toLocaleLowerCase('tr-TR').includes(q) ||
                  unit.name.toLocaleLowerCase('tr-TR').includes(q) ||
                  sub.subject_name.toLocaleLowerCase('tr-TR').includes(q)
                );
              });

              const topicMatchesQuery =
                !q ||
                topic.name.toLocaleLowerCase('tr-TR').includes(q) ||
                topic.learning_outcome.toLocaleLowerCase('tr-TR').includes(q) ||
                unit.name.toLocaleLowerCase('tr-TR').includes(q) ||
                sub.subject_name.toLocaleLowerCase('tr-TR').includes(q);
              const topicMatchesMeta =
                (!diffFilter || topic.difficulty_level === diffFilter) &&
                (!srcFilter || topic.source_type === srcFilter);

              if (matchingSubtopics.length > 0) {
                return { ...topic, subtopics: matchingSubtopics };
              }
              if (topicMatchesQuery && topicMatchesMeta) {
                return topic;
              }
              return null;
            })
            .filter((t): t is CurriculumTopic => t !== null);

          return filteredTopics.length > 0 ? { ...unit, topics: filteredTopics } : null;
        })
        .filter((u): u is CurriculumUnit => u !== null);

      return filteredUnits.length > 0 ? { ...sub, units: filteredUnits } : null;
    })
    .filter((s): s is CurriculumSubjectNode => s !== null);
}

export function getCurriculumVerificationSummary(subjects: CurriculumSubjectNode[]): {
  totalTopics: number;
  totalSubtopics: number;
  verifiedCount: number;
  auxiliaryCount: number;
  unverifiedCount: number;
  curriculumVersion: string;
} {
  let totalTopics = 0;
  let totalSubtopics = 0;
  let verifiedCount = 0;
  let auxiliaryCount = 0;
  let unverifiedCount = 0;

  for (const sub of subjects) {
    for (const unit of sub.units) {
      for (const topic of unit.topics) {
        totalTopics += 1;
        if (topic.verification_status === 'verified') verifiedCount += 1;
        else if (topic.verification_status === 'auxiliary') auxiliaryCount += 1;
        else unverifiedCount += 1;
        totalSubtopics += topic.subtopics.length;
      }
    }
  }

  return {
    totalTopics,
    totalSubtopics,
    verifiedCount,
    auxiliaryCount,
    unverifiedCount,
    curriculumVersion: CURRICULUM_CATALOG_VERSION,
  };
}

export function exportCurriculumCatalogJson(subjects: CurriculumSubjectNode[] = OFFICIAL_CURRICULUM_CATALOG): string {
  return JSON.stringify(
    {
      catalog_version: CURRICULUM_CATALOG_VERSION,
      exported_at: new Date().toISOString(),
      subjects,
    },
    null,
    2
  );
}

export function importCurriculumCatalogJson(rawJson: string): {
  ok: boolean;
  version?: string;
  subjects?: CurriculumSubjectNode[];
  error?: string;
} {
  try {
    const parsed = JSON.parse(rawJson) as {
      catalog_version?: string;
      subjects?: CurriculumSubjectNode[];
    };
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.subjects) || parsed.subjects.length === 0) {
      return {
        ok: false,
        error: 'Geçersiz müfredat JSON yapısı: "subjects" dizisi bulunamadı veya boş.',
      };
    }
    for (const s of parsed.subjects) {
      if (!s.id || !s.exam_type || !s.subject_name || !Array.isArray(s.units) || !s.source_type) {
        return {
          ok: false,
          error: `Müfredat kaydı eksik alan içeriyor (${s.subject_name || 'Bilinmeyen Ders'}).`,
        };
      }
    }
    return {
      ok: true,
      version: parsed.catalog_version || 'imported-custom',
      subjects: parsed.subjects,
    };
  } catch (err: unknown) {
    return {
      ok: false,
      error: `Müfredat JSON ayrıştırılamadı: ${err instanceof Error ? err.message : 'Bilinmeyen hata'}`,
    };
  }
}
