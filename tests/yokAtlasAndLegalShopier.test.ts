import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import express from 'express';
import {
  buildCustomGoalSummary,
  computeRemainingNetToTarget,
  computeTargetProgressPercent,
  filterYokAtlasPrograms,
  parseBulkYokAtlasText,
  sanitizeYokAtlasUrl,
  STARTER_YOKATLAS_PROGRAMS,
} from '../src/config/targetDepartmentSimulatorConfig.ts';
import {
  DEFAULT_LEGAL_AND_SHOPIER_SETTINGS,
  getPackageShopierUrl,
  hasPublicTaxInfo,
  normalizeLegalAndShopierSettings,
  sanitizeShopierUrl,
} from '../src/config/legalAndShopierConfig.ts';
import { registerYokAtlasAndLegalRoutes } from '../src/server/yokAtlasAndLegalRoutes.ts';

test('YÖK Atlas starter dataset has 60+ active Turkish university programs across EA, SAY, and SÖZ with official links', () => {
  assert.ok(
    STARTER_YOKATLAS_PROGRAMS.length >= 60,
    `Expected at least 60 starter programs, got ${STARTER_YOKATLAS_PROGRAMS.length}`
  );

  const eaCount = STARTER_YOKATLAS_PROGRAMS.filter((p) => p.score_type === 'EA').length;
  const sayCount = STARTER_YOKATLAS_PROGRAMS.filter((p) => p.score_type === 'SAY').length;
  const sozCount = STARTER_YOKATLAS_PROGRAMS.filter((p) => p.score_type === 'SÖZ').length;

  assert.ok(eaCount >= 18, `Expected >= 18 EA programs, got ${eaCount}`);
  assert.ok(sayCount >= 20, `Expected >= 20 SAY programs, got ${sayCount}`);
  assert.ok(sozCount >= 15, `Expected >= 15 SÖZ programs, got ${sozCount}`);

  for (const p of STARTER_YOKATLAS_PROGRAMS) {
    assert.ok(
      p.yokatlas_url.startsWith('https://yokatlas.yok.gov.tr/lisans.php?y='),
      `Invalid official URL for ${p.university_name} ${p.department_name}`
    );
    assert.ok(p.base_rank >= 1);
    assert.ok(p.tyt_avg_net > 0 && p.ayt_avg_net > 0);
  }
});

test('filterYokAtlasPrograms searches Turkish universities/departments and filters Devlet vs Vakıf', () => {
  const hukukResults = filterYokAtlasPrograms({
    programs: STARTER_YOKATLAS_PROGRAMS,
    scoreType: 'EA',
    query: 'ankara hukuk',
    universityType: 'Devlet',
  });
  assert.ok(hukukResults.length >= 1);
  assert.ok(
    hukukResults.some(
      (p) => p.university_name === 'Ankara Üniversitesi' && p.department_name === 'Hukuk'
    )
  );
  assert.ok(hukukResults.every((p) => p.university_type === 'Devlet'));

  const vakifSay = filterYokAtlasPrograms({
    programs: STARTER_YOKATLAS_PROGRAMS,
    scoreType: 'SAY',
    universityType: 'Vakıf',
  });
  assert.ok(vakifSay.length >= 2);
  assert.ok(vakifSay.every((p) => p.university_type === 'Vakıf' && p.score_type === 'SAY'));
});

test('buildCustomGoalSummary clamps inputs and computes live remaining net diff accurately', () => {
  const yksCustom = buildCustomGoalSummary({
    tab: 'YKS_SAY',
    targetSchool: 'ODTÜ',
    targetDepartment: 'Bilgisayar Mühendisliği',
    primaryNet: 108,
    secondaryNet: 74,
  });
  assert.equal(yksCustom.displayTitle, 'ODTÜ — Bilgisayar Mühendisliği');
  assert.equal(yksCustom.totalTargetNet, 182);
  assert.equal(yksCustom.wizardExamType, 'YKS');
  assert.equal(yksCustom.wizardBoxField, 'SAY');

  const diff = computeRemainingNetToTarget(145.5, yksCustom.totalTargetNet);
  assert.equal(diff.remainingNet, 36.5);
  assert.equal(diff.reached, false);
  assert.equal(computeTargetProgressPercent(145.5, yksCustom.totalTargetNet), 80);

  const lgsCustom = buildCustomGoalSummary({
    tab: 'LGS',
    targetSchool: 'Ankara Fen Lisesi',
    targetDepartment: '%1 Dilim',
    primaryNet: 99, // clamped to 50
    secondaryNet: 38,
  });
  assert.equal(lgsCustom.primaryTargetNet, 50);
  assert.equal(lgsCustom.totalTargetNet, 88);
});

test('parseBulkYokAtlasText parses JSON and CSV while sanitizing non-YÖK Atlas URLs', () => {
  const csv = [
    'yop_kodu,university_name,university_type,city,department_name,score_type,data_year,base_score,base_rank,tyt_avg_net,ayt_avg_net,yokatlas_url',
    '109999991,Deneme Üniversitesi,Devlet,Ankara,Hukuk,EA,2025,455.20,6200,89.5,63.0,javascript:alert(1)',
  ].join('\n');

  const parsed = parseBulkYokAtlasText(csv);
  assert.equal(parsed.errors.length, 0);
  assert.equal(parsed.validPrograms.length, 1);
  assert.equal(
    parsed.validPrograms[0].yokatlas_url,
    'https://yokatlas.yok.gov.tr/lisans.php?y=109999991'
  );
  assert.equal(
    sanitizeYokAtlasUrl('https://evil.example.com/phish', '101110356'),
    'https://yokatlas.yok.gov.tr/lisans.php?y=101110356'
  );
});

test('Legal settings default to individual provider with zero fake tax/company info and strict Shopier https:// validation', () => {
  const defaults = DEFAULT_LEGAL_AND_SHOPIER_SETTINGS;
  assert.equal(defaults.providerName, 'Serkan Koçak — Mahfaza Eğitim');
  assert.equal(defaults.providerEmail, 'mahfaza.co@gmail.com');
  assert.equal(defaults.taxOffice, '');
  assert.equal(defaults.taxNumber, '');
  assert.equal(hasPublicTaxInfo(defaults), false);
  assert.equal(defaults.providerName.includes('Ltd'), false);
  assert.equal(defaults.providerName.includes('MERSİS'), false);

  // Shopier link hidden when unconfigured
  assert.equal(getPackageShopierUrl(defaults, 'coaching_box'), null);

  // Strict https:// validation rejects javascript:, http:, and malformed URLs
  assert.equal(sanitizeShopierUrl('javascript:alert(1)'), null);
  assert.equal(sanitizeShopierUrl('http://www.shopier.com/12345'), null);
  assert.equal(sanitizeShopierUrl('not-a-url'), null);
  assert.equal(
    sanitizeShopierUrl('https://www.shopier.com/ShowProductNew/products.php?id=123456'),
    'https://www.shopier.com/ShowProductNew/products.php?id=123456'
  );

  // Only exposes tax info when explicitly set
  const withTax = normalizeLegalAndShopierSettings({
    taxOffice: 'Çankaya VD',
    taxNumber: '1234567890',
    shopierLinksByPackageId: {
      coaching_box: 'https://www.shopier.com/mahfaza-box',
      student_pro: 'javascript:alert(1)',
    },
  });
  assert.equal(hasPublicTaxInfo(withTax), true);
  assert.equal(
    getPackageShopierUrl(withTax, 'coaching_box'),
    'https://www.shopier.com/mahfaza-box'
  );
  assert.equal(getPackageShopierUrl(withTax, 'student_pro'), null);
});

test('Express routes enforce Super Admin RBAC, reject unsafe Shopier URLs, and persist bulk YÖK Atlas & legal updates', async () => {
  const app = express();
  app.use(express.json());

  registerYokAtlasAndLegalRoutes(app, {
    verifySupabaseBearerUser: async (req) => {
      const auth = req.headers.authorization || '';
      if (auth === 'Bearer admin-token') {
        return {
          ok: true,
          userId: 'admin-1',
          email: 'mahfaza.co@gmail.com',
          confirmed: true,
          token: 'admin-token',
        };
      }
      if (auth === 'Bearer student-token') {
        return {
          ok: true,
          userId: 'student-1',
          email: 'ogrenci@mahfaza.co',
          confirmed: true,
          token: 'student-token',
        };
      }
      return { ok: false, error: 'Oturum gerekli.' };
    },
    getSupabasePublicConfig: () => ({ url: '', anonKey: '' }),
    persistSystemAnnouncementJson: async () => true,
  });

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    // 1. Public GET programs
    const pubProgsResp = await fetch(`${baseUrl}/api/public/yokatlas-programs?scoreType=EA&q=hukuk`);
    assert.equal(pubProgsResp.status, 200);
    const pubProgsJson = (await pubProgsResp.json()) as { ok: boolean; programs: Array<{ department_name: string }> };
    assert.equal(pubProgsJson.ok, true);
    assert.ok(pubProgsJson.programs.length >= 5);

    // 2. Non-admin gets 403 on bulk upload and legal settings
    const studentBulk = await fetch(`${baseUrl}/api/admin/yokatlas-programs/bulk`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer student-token' },
      body: JSON.stringify({ programs: [] }),
    });
    assert.equal(studentBulk.status, 403);

    const studentLegal = await fetch(`${baseUrl}/api/admin/legal-shopier-settings`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer student-token' },
      body: JSON.stringify({ providerName: 'Fake Corp' }),
    });
    assert.equal(studentLegal.status, 403);

    // 3. Admin rejected when saving unsafe non-HTTPS Shopier link
    const badShopier = await fetch(`${baseUrl}/api/admin/legal-shopier-settings`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer admin-token' },
      body: JSON.stringify({
        settings: {
          shopierLinksByPackageId: {
            coaching_box: 'javascript:alert(1)',
          },
        },
      }),
    });
    assert.equal(badShopier.status, 400);

    // 4. Admin updates legal settings & valid Shopier link -> visible publicly
    const goodLegal = await fetch(`${baseUrl}/api/admin/legal-shopier-settings`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer admin-token' },
      body: JSON.stringify({
        settings: {
          providerName: 'Serkan Koçak — Mahfaza Eğitim',
          providerPhone: '0553 987 9931',
          shopierLinksByPackageId: {
            coaching_box: 'https://www.shopier.com/mahfaza-kocluk-kutusu',
          },
        },
      }),
    });
    assert.equal(goodLegal.status, 200);

    const pubLegalResp = await fetch(`${baseUrl}/api/public/legal-shopier-settings`);
    const pubLegalJson = (await pubLegalResp.json()) as {
      ok: boolean;
      settings: { shopierLinksByPackageId: Record<string, string> };
    };
    assert.equal(
      pubLegalJson.settings.shopierLinksByPackageId.coaching_box,
      'https://www.shopier.com/mahfaza-kocluk-kutusu'
    );

    // 5. Admin bulk imports a new 2025 YÖK Atlas program -> visible publicly
    const bulkResp = await fetch(`${baseUrl}/api/admin/yokatlas-programs/bulk`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer admin-token' },
      body: JSON.stringify({
        mode: 'merge',
        programs: [
          {
            yop_kodu: '108810999',
            university_name: 'Selçuk Üniversitesi',
            university_type: 'Devlet',
            city: 'Konya',
            department_name: 'Hukuk',
            score_type: 'EA',
            data_year: 2025,
            base_score: 433.1,
            base_rank: 15900,
            tyt_avg_net: 84.0,
            ayt_avg_net: 58.5,
          },
        ],
      }),
    });
    assert.equal(bulkResp.status, 200);
    const bulkJson = (await bulkResp.json()) as { ok: boolean; insertedCount: number };
    assert.equal(bulkJson.ok, true);
    assert.equal(bulkJson.insertedCount, 1);

    const verifyNew = await fetch(`${baseUrl}/api/public/yokatlas-programs?q=selcuk`);
    const verifyNewJson = (await verifyNew.json()) as {
      programs: Array<{ yop_kodu: string; data_year: number }>;
    };
    assert.equal(verifyNewJson.programs.length, 1);
    assert.equal(verifyNewJson.programs[0].yop_kodu, '108810999');
    assert.equal(verifyNewJson.programs[0].data_year, 2025);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
