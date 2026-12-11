import test from 'node:test';
import assert from 'node:assert/strict';
import { sequelize } from '../src/db/connection.js';
import '../src/db/schema.js';

test('all Sequelize models avoid SQL DEFAULT on BLOB, TEXT, LONGTEXT, and JSON columns for TiDB compatibility', async () => {
  const models = Object.values(sequelize.models);
  assert.equal(models.length, 26, `Expected 26 registered models, found ${models.length}`);

  const queryGenerator = sequelize.getQueryInterface().queryGenerator as unknown as {
    attributesToSQL: (attrs: Record<string, unknown>) => Record<string, string>;
  };

  const violations: string[] = [];
  for (const model of models) {
    const attrs = queryGenerator.attributesToSQL(
      model.rawAttributes as unknown as Record<string, unknown>
    );
    for (const [column, sql] of Object.entries(attrs)) {
      if (/(BLOB|TEXT|LONGTEXT|JSON)/i.test(sql) && /\bDEFAULT\b/i.test(sql)) {
        violations.push(`${model.tableName}.${column}: ${sql}`);
      }
    }
  }

  assert.deepEqual(
    violations,
    [],
    `Found TiDB-incompatible SQL DEFAULT on BLOB/TEXT/JSON columns:\n${violations.join('\n')}`
  );
});

test('StudyResourceRecord beforeValidate preserves empty default and provided extractedText without DB connection', async () => {
  const StudyResourceRecord = sequelize.models.StudyResourceRecord;
  assert.ok(StudyResourceRecord, 'StudyResourceRecord should be registered');

  const withoutText = StudyResourceRecord.build({
    userId: 1,
    originalName: 'notes.pdf',
    fileName: 'notes-123.pdf',
    mimeType: 'application/pdf',
    fileType: 'pdf',
    fileSize: 1024,
    storagePath: 'uploads/notes-123.pdf',
  });
  await withoutText.validate();
  assert.equal(withoutText.getDataValue('extractedText'), '');

  const withText = StudyResourceRecord.build({
    userId: 1,
    originalName: 'notes.pdf',
    fileName: 'notes-123.pdf',
    mimeType: 'application/pdf',
    fileType: 'pdf',
    fileSize: 1024,
    storagePath: 'uploads/notes-123.pdf',
    extractedText: 'Extracted study notes content.',
  });
  await withText.validate();
  assert.equal(withText.getDataValue('extractedText'), 'Extracted study notes content.');
});
