import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { FORM_ARRAY_FIELDS, type Form } from '@assetmapping/shared-types';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';

async function main() {
  // Deliberately refuses Railway/remote databases, even if the shell has credentials.
  const url = new URL(process.env.DATABASE_URL || '');
  assert.ok(['127.0.0.1', 'localhost'].includes(url.hostname));
  assert.equal(url.pathname, '/sothea_december_test');
  const sql = postgres(url.toString(), { max: 1 });
  const database = drizzle(sql);
  const baseline = await mkdtemp(join(tmpdir(), 'sothea-december-baseline-'));
  const added = [
    'mostImpactfulConditionDescription',
    'conditionManagementDifficulty',
    'lastMedicalCareExperience',
    'healthyLivingPractices',
    'healthierEatingChangesNeeded',
    'unsafeWaterHealthProblems',
    'otherUnsafeWaterHealthProblems',
    'unsafeWaterOtherDifficulties',
    'previousVisitLearningRecall',
    'previousVisitLearningApplication',
    'previousVisitLearningBarriers',
    'futureHealthSupportRequested',
    'currentHealthConcern',
    'questionnaireVersion',
  ] as const;

  try {
    await mkdir(join(baseline, 'meta'));
    const journal = JSON.parse(await readFile('drizzle/meta/_journal.json', 'utf8'));
    const entries = journal.entries.filter((entry: { idx: number }) => entry.idx < 5);
    await writeFile(join(baseline, 'meta/_journal.json'), JSON.stringify({ ...journal, entries }));
    for (const entry of entries) {
      await writeFile(
        join(baseline, `${entry.tag}.sql`),
        await readFile(`drizzle/${entry.tag}.sql`)
      );
    }
    await migrate(database, { migrationsFolder: baseline });
    const pinId = '00000000-0000-4000-8000-000000000001';
    const oldId = '00000000-0000-4000-8000-000000000002';
    const newId = '00000000-0000-4000-8000-000000000003';
    await sql`INSERT INTO pins (id, name, lat, lng, "cityVillage")
    VALUES (${pinId}, 'A1 KS', 12, 103, 'Krang Svat')`;
    await sql`INSERT INTO forms (id, "pinId", "villageId", name, "pressingHealthNeed", "conflictHealthcareAccess", "waterHealthConsequences")
    VALUES (${oldId}, ${pinId}, '', 'Synthetic historical visit', 'Combined old need and support', 'Old answer', 'Old prose')`;
    const [before] = await sql`SELECT * FROM forms WHERE id = ${oldId}`;
    // Preserve non-null answers when upgrading a previous December test DB.
    const priorEntries = journal.entries.filter((entry: { idx: number }) => entry.idx < 7);
    await writeFile(
      join(baseline, 'meta/_journal.json'),
      JSON.stringify({ ...journal, entries: priorEntries })
    );
    for (const entry of priorEntries) {
      await writeFile(
        join(baseline, `${entry.tag}.sql`),
        await readFile(`drizzle/${entry.tag}.sql`)
      );
    }
    await migrate(database, { migrationsFolder: baseline });
    const priorId = '00000000-0000-4000-8000-000000000004';
    await sql`INSERT INTO forms (id, "pinId", "villageId", name, "mostAffectingCondition", "healthMaintenanceActivities", "healthierEatingChanges", "previousVisitLearnings", "previousVisitApplications", "previousVisitBarriers", "healthSupportPreferences", "questionnaireVersion")
      VALUES (${priorId}, ${pinId}, '', 'Synthetic previous December answers', 'Condition7', 'Living26', 'Eating35', 'Recall43', 'Application44', 'Barriers45', 'Support48', 'dec-2026')`;
    await migrate(database, { migrationsFolder: 'drizzle' });
    await migrate(database, { migrationsFolder: 'drizzle' }); // retry is harmless
    const [renamed] = await sql`SELECT * FROM forms WHERE id = ${priorId}`;
    assert.equal(renamed.mostImpactfulConditionDescription, 'Condition7');
    assert.equal(renamed.healthyLivingPractices, 'Living26');
    assert.equal(renamed.healthierEatingChangesNeeded, 'Eating35');
    assert.equal(renamed.previousVisitLearningRecall, 'Recall43');
    assert.equal(renamed.previousVisitLearningApplication, 'Application44');
    assert.equal(renamed.previousVisitLearningBarriers, 'Barriers45');
    assert.equal(renamed.futureHealthSupportRequested, 'Support48');
    assert.equal(renamed.questionnaireVersion, 'dec-2026');
    assert.equal('mostAffectingCondition' in renamed, false);
    const [after] = await sql`SELECT * FROM forms WHERE id = ${oldId}`;
    for (const key of added) {
      assert.equal(after[key], null, `${key} must remain unassigned on historical rows`);
      delete after[key];
    }
    assert.deepEqual(after, before, 'upgrade must not rewrite historical values or timestamps');

    const { FormService } = await import('../src/services/form.service');
    const input = {
      ...before,
      createdAt: new Date(before.createdAt),
      updatedAt: new Date(before.updatedAt),
      id: newId,
      pinId,
      name: 'Synthetic December visit',
      householdNumber: 'A1 KS',
      questionnaireVersion: 'dec-2026',
      ...Object.fromEntries(
        added
          .filter((key) => !['questionnaireVersion', 'unsafeWaterHealthProblems'].includes(key))
          .map((key) => [key, `Synthetic ${key}`])
      ),
      ...Object.fromEntries(FORM_ARRAY_FIELDS.map((key) => [key, []])),
      unsafeWaterHealthProblems: ['Diarrhoea', 'Others'],
    } as unknown as Form;
    const saved = await FormService.upsertForm(input, 1);
    for (const key of added) assert.deepEqual(saved[key], input[key], key);
    assert.equal(saved.version, 1);
    const oldClient = { ...saved } as Partial<Form>;
    for (const key of added) delete oldClient[key];
    oldClient.name = 'Synthetic older-client edit';
    const updated = await FormService.upsertForm(oldClient as Form, 2);
    for (const key of added)
      assert.deepEqual(updated[key], input[key], `older client erased ${key}`);
    assert.equal(updated.version, 2);
    assert.equal(updated.pressingHealthNeed, before.pressingHealthNeed);
    const reread = await FormService.getFormById(newId);
    assert.deepEqual(reread.unsafeWaterHealthProblems, ['Diarrhoea', 'Others']);
    const { db } = await import('../src/db');
    await db.$client.end();
    console.log(
      'PASS: PostgreSQL upgrade, retry, historical preservation, all December fields, API codecs and older-client update'
    );
  } finally {
    await sql.end();
    await rm(baseline, { recursive: true, force: true });
  }
}

void main().catch((error) => {
  console.error(error);
  process.exit(1);
});
