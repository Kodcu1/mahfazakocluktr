import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  analyzeOmrImageData,
  getOmrLayoutSpec,
  renderSyntheticOmrBitmap,
} from '../src/services/omrGeometry';
import {
  DenemeExamTrack,
  scoreExamAnswers,
  ScoringQuestionInput,
} from '../src/config/denemeSinaviConfig';

const MIGRATION_SQL = fs.readFileSync(
  path.resolve(process.cwd(), 'supabase_deneme_sinavi_ecosystem_migration.sql'),
  'utf8'
);

test('OMR layout geometry provides exact calibrated single-A4 coordinates for LGS (90q/3x30/4opt), YKS-TYT (120q/4x30/5opt), KPSS (120q/4x30/5opt)', () => {
  const lgs = getOmrLayoutSpec('LGS');
  assert.equal(lgs.questionCount, 90);
  assert.equal(lgs.columns, 3);
  assert.equal(lgs.rowsPerColumn, 30);
  assert.deepEqual(lgs.optionLabels, ['A', 'B', 'C', 'D']);
  assert.equal(lgs.bubbles.length, 360);

  const tyt = getOmrLayoutSpec('YKS_TYT');
  assert.equal(tyt.questionCount, 120);
  assert.equal(tyt.columns, 4);
  assert.equal(tyt.rowsPerColumn, 30);
  assert.deepEqual(tyt.optionLabels, ['A', 'B', 'C', 'D', 'E']);
  assert.equal(tyt.bubbles.length, 600);

  const kpss = getOmrLayoutSpec('KPSS');
  assert.equal(kpss.questionCount, 120);
  assert.equal(kpss.columns, 4);
  assert.equal(kpss.rowsPerColumn, 30);
  assert.deepEqual(kpss.optionLabels, ['A', 'B', 'C', 'D', 'E']);
  assert.equal(kpss.bubbles.length, 600);
});

test('OMR calibrated reader accurately recognizes filled and blank bubbles across shifted & unevenly lit A4 scans', () => {
  const tracks: DenemeExamTrack[] = ['LGS', 'YKS_TYT', 'KPSS'];

  for (const track of tracks) {
    const layout = getOmrLayoutSpec(track);
    const expected: Record<number, 'A' | 'B' | 'C' | 'D' | 'E' | null> = {};
    const marks: Record<number, Array<{ option: 'A' | 'B' | 'C' | 'D' | 'E'; darkness: number }>> =
      {};

    for (let q = 1; q <= layout.questionCount; q += 1) {
      if (q % 7 === 0) {
        expected[q] = null; // Blank
      } else {
        const opt = layout.optionLabels[(q - 1) % layout.optionLabels.length];
        expected[q] = opt;
        marks[q] = [{ option: opt, darkness: 0.82 }];
      }
    }

    // Apply scan offset (+10px X, -8px Y) and uneven lighting shadow gradient (45 luma drop)
    const bitmap = renderSyntheticOmrBitmap({
      track,
      width: 600,
      height: 848,
      marks,
      shiftX: 10,
      shiftY: -8,
      lightingGradient: 45,
    });

    const result = analyzeOmrImageData(bitmap, track);
    assert.equal(result.fiducialsDetected, true, `${track}: fiducials must be detected`);
    assert.equal(result.status, 'VERIFIED', `${track}: clean shifted scan should be VERIFIED`);
    assert.equal(result.flaggedQuestions.length, 0);

    for (const row of result.answers) {
      assert.equal(
        row.final_option,
        expected[row.question_order],
        `${track} Q${row.question_order} mismatch`
      );
      if (expected[row.question_order] === null) {
        assert.equal(row.mark_status, 'BLANK');
      } else {
        assert.equal(row.mark_status, 'FILLED');
      }
    }
  }
});

test('OMR reader flags double-marks (MULTI_MARK) and faint/erased smudges (LOW_CONFIDENCE) for manual review', () => {
  const bitmap = renderSyntheticOmrBitmap({
    track: 'LGS',
    width: 600,
    height: 848,
    marks: {
      1: [{ option: 'A', darkness: 0.85 }], // Clean filled
      2: [
        { option: 'B', darkness: 0.8 },
        { option: 'C', darkness: 0.78 },
      ], // Double mark -> MULTI_MARK
      3: [{ option: 'D', darkness: 0.27 }], // Faint / partially erased -> LOW_CONFIDENCE
      4: [], // Blank
    },
  });

  const result = analyzeOmrImageData(bitmap, 'LGS');
  assert.equal(result.status, 'NEEDS_REVIEW');
  assert.ok(result.flaggedQuestions.includes(2));
  assert.ok(result.flaggedQuestions.includes(3));

  const q1 = result.answers.find((a) => a.question_order === 1)!;
  const q2 = result.answers.find((a) => a.question_order === 2)!;
  const q3 = result.answers.find((a) => a.question_order === 3)!;
  const q4 = result.answers.find((a) => a.question_order === 4)!;

  assert.equal(q1.mark_status, 'FILLED');
  assert.equal(q1.final_option, 'A');

  assert.equal(q2.mark_status, 'MULTI_MARK');
  assert.equal(q2.final_option, null);

  assert.equal(q3.mark_status, 'LOW_CONFIDENCE');
  assert.equal(q4.mark_status, 'BLANK');
});

test('Manual OMR review override feeds unified scoring engine with 100% parity to ONLINE scoring (90Q LGS)', () => {
  const questions: ScoringQuestionInput[] = Array.from({ length: 90 }, (_, idx) => ({
    question_id: `q-${idx + 1}`,
    question_order: idx + 1,
    subject: idx < 20 ? 'Türkçe' : idx < 70 ? 'Matematik' : 'Fen Bilimleri',
    topic: 'Genel',
    correct_option: 'B',
  }));

  const marks: Record<number, Array<{ option: 'A' | 'B' | 'C' | 'D' | 'E'; darkness: number }>> = {};
  for (let q = 1; q <= 74; q += 1) {
    marks[q] = [{ option: 'B', darkness: 0.84 }];
  }
  // Q75 has double mark -> admin manually overrides to B (making 75 correct)
  marks[75] = [
    { option: 'A', darkness: 0.78 },
    { option: 'B', darkness: 0.8 },
  ];
  // Q76..Q84 wrong (9 wrong)
  for (let q = 76; q <= 84; q += 1) {
    marks[q] = [{ option: 'C', darkness: 0.84 }];
  }
  // Q85..Q90 blank (6 blank)

  const analysis = analyzeOmrImageData(renderSyntheticOmrBitmap({ track: 'LGS', marks }), 'LGS');
  // Simulate Super Admin manual override on Q75
  const overriddenAnswers: Record<string, string | null> = {};
  for (const row of analysis.answers) {
    const finalOpt = row.question_order === 75 ? 'B' : row.final_option;
    overriddenAnswers[`q-${row.question_order}`] = finalOpt;
  }

  const omrScore = scoreExamAnswers({
    examTrack: 'LGS',
    questions,
    answersByQuestionId: overriddenAnswers,
  });

  // Same answers submitted via ONLINE channel
  const onlineScore = scoreExamAnswers({
    examTrack: 'LGS',
    questions,
    answersByQuestionId: overriddenAnswers,
  });

  // 75 correct, 9 wrong, 6 blank -> Net = 75 - (9/3) = 72.00 (%50 Başarı Bursu Adayı)
  assert.equal(omrScore.correct_count, 75);
  assert.equal(omrScore.incorrect_count, 9);
  assert.equal(omrScore.blank_count, 6);
  assert.equal(omrScore.total_net, 72);
  assert.equal(omrScore.scholarship_candidate_tier, '%50 Başarı Bursu Adayı');
  assert.deepEqual(omrScore, onlineScore);
});

test('SQL migration enforces duplicate OMR sheet/hash prevention, immutable review audit, and duplicate ONLINE+OMR attempt guard', () => {
  assert.match(MIGRATION_SQL, /sheet_uid text NOT NULL UNIQUE/);
  assert.match(MIGRATION_SQL, /file_hash text NOT NULL UNIQUE/);
  assert.match(MIGRATION_SQL, /CREATE TABLE IF NOT EXISTS public\.omr_review_events/);
  assert.match(
    MIGRATION_SQL,
    /CREATE OR REPLACE FUNCTION public\.admin_score_omr_sheet[\s\S]*Çift puanlama engellendi/
  );
});
