import type { Express, Request, Response } from 'express';
import {
  filterYokAtlasPrograms,
  parseBulkYokAtlasText,
  STARTER_YOKATLAS_PROGRAMS,
  validateYokAtlasProgramInput,
  YokAtlasProgram,
  YokAtlasScoreType,
  YokAtlasUniversityType,
} from '../config/targetDepartmentSimulatorConfig.ts';
import {
  DEFAULT_LEGAL_AND_SHOPIER_SETTINGS,
  LegalAndShopierSettings,
  normalizeLegalAndShopierSettings,
  sanitizeShopierUrl,
} from '../config/legalAndShopierConfig.ts';

export type VerifiedAuthUser =
  | { ok: true; userId: string; email: string; confirmed: boolean; token: string }
  | { ok: false; error: string };

export interface YokAtlasAndLegalRouteDeps {
  verifySupabaseBearerUser: (req: Request) => Promise<VerifiedAuthUser>;
  getSupabasePublicConfig: () => { url: string; anonKey: string };
  persistSystemAnnouncementJson: (
    title: string,
    payload: unknown,
    auth: { userId: string; email: string; token: string }
  ) => Promise<boolean>;
}

const SUPER_ADMIN_EMAIL = 'mahfaza.co@gmail.com';
const YOKATLAS_CFG_TITLE = '__MAHFAZA_CFG__:yokatlas_programs';
const LEGAL_SHOPIER_CFG_TITLE = '__MAHFAZA_CFG__:legal_and_shopier_settings';

interface SupabaseLegalSettingsRow {
  provider_name?: string | null;
  provider_email?: string | null;
  provider_phone?: string | null;
  provider_city?: string | null;
  provider_address?: string | null;
  tax_office?: string | null;
  tax_number?: string | null;
  shopier_links_by_package_id?: Record<string, string> | null;
  shopier_post_payment_note?: string | null;
  updated_at?: string | null;
  updated_by?: string | null;
}

function mapSupabaseLegalRow(row: SupabaseLegalSettingsRow): LegalAndShopierSettings {
  return normalizeLegalAndShopierSettings({
    providerName: row.provider_name ?? undefined,
    providerEmail: row.provider_email ?? undefined,
    providerPhone: row.provider_phone ?? undefined,
    providerCity: row.provider_city ?? undefined,
    providerAddress: row.provider_address ?? undefined,
    taxOffice: row.tax_office ?? undefined,
    taxNumber: row.tax_number ?? undefined,
    shopierLinksByPackageId:
      row.shopier_links_by_package_id && typeof row.shopier_links_by_package_id === 'object'
        ? row.shopier_links_by_package_id
        : undefined,
    shopierPostPaymentNote: row.shopier_post_payment_note ?? undefined,
    updatedAt: row.updated_at ?? undefined,
    updatedBy: row.updated_by ?? undefined,
  });
}

export function registerYokAtlasAndLegalRoutes(
  app: Express,
  deps: YokAtlasAndLegalRouteDeps
) {
  let memoryProgramsByYop = new Map<string, YokAtlasProgram>(
    STARTER_YOKATLAS_PROGRAMS.map((p) => [p.yop_kodu, { ...p }])
  );
  let memoryLegalSettings: LegalAndShopierSettings = normalizeLegalAndShopierSettings(
    DEFAULT_LEGAL_AND_SHOPIER_SETTINGS
  );
  let hydratedFromSupabase = false;

  const restHeaders = (anonKey: string, token?: string): Record<string, string> => ({
    apikey: anonKey,
    Authorization: `Bearer ${token || anonKey}`,
    'Content-Type': 'application/json',
  });

  const hydrateOnceFromSupabase = async (): Promise<void> => {
    if (hydratedFromSupabase) return;
    hydratedFromSupabase = true;
    const { url, anonKey } = deps.getSupabasePublicConfig();
    if (!url || !anonKey) return;

    // 1. Try dedicated public.yokatlas_programs table
    try {
      const resp = await fetch(
        `${url}/rest/v1/yokatlas_programs?select=*&active=eq.true&order=base_rank.asc&limit=2000`,
        { headers: restHeaders(anonKey) }
      );
      if (resp.ok) {
        const rows = (await resp.json()) as Array<Record<string, unknown>>;
        if (Array.isArray(rows) && rows.length > 0) {
          const nextMap = new Map<string, YokAtlasProgram>();
          for (const row of rows) {
            const check = validateYokAtlasProgramInput(row);
            if (check.ok) nextMap.set(check.program.yop_kodu, check.program);
          }
          if (nextMap.size > 0) {
            memoryProgramsByYop = nextMap;
          }
        }
      }
    } catch {
      // Fallback gracefully when table is not yet migrated
    }

    // 2. Try dedicated public.mahfaza_legal_payment_settings table
    let loadedLegalFromTable = false;
    try {
      const resp = await fetch(
        `${url}/rest/v1/mahfaza_legal_payment_settings?select=*&id=eq.1&limit=1`,
        { headers: restHeaders(anonKey) }
      );
      if (resp.ok) {
        const rows = (await resp.json()) as SupabaseLegalSettingsRow[];
        if (Array.isArray(rows) && rows[0]) {
          memoryLegalSettings = mapSupabaseLegalRow(rows[0]);
          loadedLegalFromTable = true;
        }
      }
    } catch {
      // Fallback gracefully when table is not yet migrated
    }

    // 3. Hydrate fallback snapshots from system_announcements if dedicated tables not populated yet
    try {
      const titlesFilter = encodeURIComponent(
        `(${YOKATLAS_CFG_TITLE},${LEGAL_SHOPIER_CFG_TITLE})`
      );
      const resp = await fetch(
        `${url}/rest/v1/system_announcements?select=title,body,created_at&title=in.${titlesFilter}&order=created_at.desc&limit=10`,
        { headers: restHeaders(anonKey) }
      );
      if (resp.ok) {
        const rows = (await resp.json()) as Array<{ title?: string; body?: string }>;
        if (Array.isArray(rows)) {
          const legalRow = rows.find((r) => r.title === LEGAL_SHOPIER_CFG_TITLE && r.body);
          if (!loadedLegalFromTable && legalRow?.body) {
            try {
              const parsed = JSON.parse(legalRow.body) as Partial<LegalAndShopierSettings>;
              memoryLegalSettings = normalizeLegalAndShopierSettings(parsed);
            } catch {
              // ignore malformed snapshot
            }
          }
          const yokRow = rows.find((r) => r.title === YOKATLAS_CFG_TITLE && r.body);
          if (yokRow?.body) {
            try {
              const parsed = JSON.parse(yokRow.body) as unknown[];
              if (Array.isArray(parsed) && parsed.length > 0) {
                for (const item of parsed) {
                  if (item && typeof item === 'object') {
                    const check = validateYokAtlasProgramInput(item as Record<string, unknown>);
                    if (check.ok) {
                      memoryProgramsByYop.set(check.program.yop_kodu, check.program);
                    }
                  }
                }
              }
            } catch {
              // ignore malformed snapshot
            }
          }
        }
      }
    } catch {
      // ignore fallback hydration error
    }
  };

  const requireSuperAdmin = async (
    req: Request,
    res: Response
  ): Promise<{ userId: string; email: string; token: string } | null> => {
    const auth = await deps.verifySupabaseBearerUser(req);
    if (!auth.ok) {
      res.status(401).json({ ok: false, error: auth.error });
      return null;
    }
    if (auth.email.trim().toLowerCase() !== SUPER_ADMIN_EMAIL || !auth.confirmed) {
      res.status(403).json({
        ok: false,
        error: 'Bu işlem yalnızca doğrulanmış Süper Yönetici hesabı tarafından yapılabilir.',
      });
      return null;
    }
    return { userId: auth.userId, email: auth.email, token: auth.token };
  };

  // --------------------------------------------------------------------------
  // 1. PUBLIC: GET /api/public/yokatlas-programs
  // --------------------------------------------------------------------------
  app.get('/api/public/yokatlas-programs', async (req: Request, res: Response) => {
    await hydrateOnceFromSupabase();

    const allPrograms = Array.from(memoryProgramsByYop.values());
    const rawScore = typeof req.query.scoreType === 'string' ? req.query.scoreType.trim().toUpperCase() : '';
    const scoreType: YokAtlasScoreType | 'ALL' =
      rawScore === 'EA'
        ? 'EA'
        : rawScore === 'SAY'
        ? 'SAY'
        : rawScore === 'SÖZ' || rawScore === 'SOZ'
        ? 'SÖZ'
        : rawScore === 'DİL' || rawScore === 'DIL'
        ? 'DİL'
        : 'ALL';

    const rawUniType = typeof req.query.universityType === 'string' ? req.query.universityType.trim() : '';
    const universityType: 'ALL' | YokAtlasUniversityType =
      rawUniType === 'Devlet' ? 'Devlet' : rawUniType === 'Vakıf' ? 'Vakıf' : 'ALL';

    const query = typeof req.query.q === 'string' ? req.query.q : '';
    const filtered = filterYokAtlasPrograms({
      programs: allPrograms,
      scoreType,
      query,
      universityType,
    });

    return res.json({
      ok: true,
      programs: filtered,
      totalCount: allPrograms.filter((p) => p.active).length,
    });
  });

  // --------------------------------------------------------------------------
  // 2. PUBLIC: GET /api/public/legal-shopier-settings
  // --------------------------------------------------------------------------
  app.get('/api/public/legal-shopier-settings', async (_req: Request, res: Response) => {
    await hydrateOnceFromSupabase();
    return res.json({
      ok: true,
      settings: memoryLegalSettings,
    });
  });

  // --------------------------------------------------------------------------
  // 3. SUPER ADMIN: POST /api/admin/yokatlas-programs/bulk
  // --------------------------------------------------------------------------
  app.post('/api/admin/yokatlas-programs/bulk', async (req: Request, res: Response) => {
    const admin = await requireSuperAdmin(req, res);
    if (!admin) return;
    await hydrateOnceFromSupabase();

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as {
      rawText?: unknown;
      programs?: unknown;
      mode?: unknown;
    };
    const mode = body.mode === 'replace' ? 'replace' : 'merge';

    let validPrograms: YokAtlasProgram[] = [];
    let errors: string[] = [];

    if (typeof body.rawText === 'string' && body.rawText.trim()) {
      const parsed = parseBulkYokAtlasText(body.rawText);
      validPrograms = parsed.validPrograms;
      errors = parsed.errors;
    } else if (Array.isArray(body.programs)) {
      body.programs.forEach((item, idx) => {
        if (!item || typeof item !== 'object') {
          errors.push(`Satır ${idx + 1}: Geçersiz kayıt formatı.`);
          return;
        }
        const check = validateYokAtlasProgramInput(item as Record<string, unknown>);
        if (check.ok) validPrograms.push(check.program);
        else errors.push(`Satır ${idx + 1}: ${check.error}`);
      });
    } else {
      return res.status(400).json({
        ok: false,
        error: 'Toplu yükleme için JSON/CSV metni (rawText) veya program listesi (programs) gönderin.',
      });
    }

    if (validPrograms.length === 0) {
      return res.status(400).json({
        ok: false,
        error: errors[0] || 'Geçerli YÖK Atlas programı bulunamadı.',
        errors: errors.slice(0, 15),
      });
    }

    if (validPrograms.length > 2000) {
      return res.status(400).json({
        ok: false,
        error: 'Tek seferde en fazla 2.000 program yüklenebilir.',
      });
    }

    if (mode === 'replace') {
      memoryProgramsByYop = new Map<string, YokAtlasProgram>();
    }

    let insertedCount = 0;
    let updatedCount = 0;
    for (const prog of validPrograms) {
      if (memoryProgramsByYop.has(prog.yop_kodu)) {
        updatedCount += 1;
      } else {
        insertedCount += 1;
      }
      memoryProgramsByYop.set(prog.yop_kodu, prog);
    }

    // Attempt Supabase upsert into public.yokatlas_programs (non-fatal if migration not yet run)
    const { url, anonKey } = deps.getSupabasePublicConfig();
    let persistedToTable = false;
    if (url && anonKey) {
      try {
        const rowsForDb = validPrograms.map((p) => ({
          yop_kodu: p.yop_kodu,
          university_name: p.university_name,
          university_type: p.university_type,
          city: p.city,
          department_name: p.department_name,
          score_type: p.score_type,
          data_year: p.data_year,
          base_score: p.base_score,
          base_rank: p.base_rank,
          tyt_avg_net: p.tyt_avg_net,
          ayt_avg_net: p.ayt_avg_net,
          total_avg_net: p.total_avg_net,
          yokatlas_url: p.yokatlas_url,
          active: p.active,
        }));
        const upsertResp = await fetch(
          `${url}/rest/v1/yokatlas_programs?on_conflict=yop_kodu`,
          {
            method: 'POST',
            headers: {
              ...restHeaders(anonKey, admin.token),
              Prefer: 'resolution=merge-duplicates,return=minimal',
            },
            body: JSON.stringify(rowsForDb),
          }
        );
        persistedToTable = upsertResp.ok;
      } catch {
        persistedToTable = false;
      }
    }

    const allPrograms = Array.from(memoryProgramsByYop.values()).sort(
      (a, b) => a.base_rank - b.base_rank
    );

    // Always persist compact snapshot in system_announcements as resilient fallback
    await deps.persistSystemAnnouncementJson(
      YOKATLAS_CFG_TITLE,
      allPrograms.slice(0, 600),
      admin
    );

    return res.json({
      ok: true,
      insertedCount,
      updatedCount,
      skippedCount: errors.length,
      errors: errors.slice(0, 10),
      totalCount: allPrograms.filter((p) => p.active).length,
      persistedToTable,
      programs: allPrograms.filter((p) => p.active),
    });
  });

  // --------------------------------------------------------------------------
  // 4. SUPER ADMIN: PUT /api/admin/legal-shopier-settings
  // --------------------------------------------------------------------------
  app.put('/api/admin/legal-shopier-settings', async (req: Request, res: Response) => {
    const admin = await requireSuperAdmin(req, res);
    if (!admin) return;
    await hydrateOnceFromSupabase();

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as {
      settings?: Partial<LegalAndShopierSettings>;
    } & Partial<LegalAndShopierSettings>;
    const incoming = (body.settings && typeof body.settings === 'object'
      ? body.settings
      : body) as Partial<LegalAndShopierSettings>;

    // Strictly validate every non-empty Shopier link BEFORE saving
    if (incoming.shopierLinksByPackageId && typeof incoming.shopierLinksByPackageId === 'object') {
      for (const [pkgId, rawUrl] of Object.entries(incoming.shopierLinksByPackageId)) {
        if (typeof rawUrl === 'string' && rawUrl.trim().length > 0) {
          const valid = sanitizeShopierUrl(rawUrl);
          if (!valid) {
            return res.status(400).json({
              ok: false,
              error: `Geçersiz Shopier ödeme linki (${pkgId}): yalnızca güvenli https:// bağlantıları kabul edilir.`,
            });
          }
        }
      }
    }

    const nextSettings = normalizeLegalAndShopierSettings({
      ...memoryLegalSettings,
      ...incoming,
      updatedAt: new Date().toISOString(),
      updatedBy: admin.email,
    });

    memoryLegalSettings = nextSettings;

    // Attempt Supabase upsert into public.mahfaza_legal_payment_settings
    const { url, anonKey } = deps.getSupabasePublicConfig();
    let persistedToTable = false;
    if (url && anonKey) {
      try {
        const dbPayload = {
          id: 1,
          provider_name: nextSettings.providerName,
          provider_email: nextSettings.providerEmail,
          provider_phone: nextSettings.providerPhone,
          provider_city: nextSettings.providerCity,
          provider_address: nextSettings.providerAddress,
          tax_office: nextSettings.taxOffice,
          tax_number: nextSettings.taxNumber,
          shopier_links_by_package_id: nextSettings.shopierLinksByPackageId,
          shopier_post_payment_note: nextSettings.shopierPostPaymentNote,
          updated_by: admin.email,
          updated_at: nextSettings.updatedAt,
        };
        const upsertResp = await fetch(
          `${url}/rest/v1/mahfaza_legal_payment_settings?on_conflict=id`,
          {
            method: 'POST',
            headers: {
              ...restHeaders(anonKey, admin.token),
              Prefer: 'resolution=merge-duplicates,return=minimal',
            },
            body: JSON.stringify(dbPayload),
          }
        );
        persistedToTable = upsertResp.ok;
      } catch {
        persistedToTable = false;
      }
    }

    await deps.persistSystemAnnouncementJson(LEGAL_SHOPIER_CFG_TITLE, nextSettings, admin);

    return res.json({
      ok: true,
      settings: nextSettings,
      persistedToTable,
    });
  });
}
