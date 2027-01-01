import { backgroundExtension } from '../services/backgroundImage.js';
import assert from 'node:assert/strict';
import { mkdtemp, rm, truncate, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { strToU8, zipSync } from 'fflate';
import { readDocument } from '../services/documentReader.js';
import { resolveFileType, extractTextFromFile } from '../services/fileExtractService.js';

const officeRelationships = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const packageRelationships = 'http://schemas.openxmlformats.org/package/2006/relationships';

function officeFixture(part: string, contentType: string, files: Record<string, string>) {
  const entries = {
    '[Content_Types].xml': `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/${part}" ContentType="${contentType}"/></Types>`,
    '_rels/.rels': `<Relationships xmlns="${packageRelationships}"><Relationship Id="rId1" Type="${officeRelationships}/officeDocument" Target="${part}"/></Relationships>`,
    ...files,
  };
  return zipSync(Object.fromEntries(Object.entries(entries).map(([name, xml]) => [name, strToU8(xml)])));
}

function pdfFixture(padding = 0) {
  const stream = 'BT /F1 12 Tf 20 120 Td (Study PDF text) Tj ET';
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
  ];
  let pdf = '%PDF-1.4\n' + ' '.repeat(padding);
  const offsets = objects.map((object, index) => {
    const offset = pdf.length.toString().padStart(10, '0');
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return `${offset} 00000 n \n`;
  });
  return `${pdf}xref\n0 6\n0000000000 65535 f \n${offsets.join('')}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${pdf.length}\n%%EOF\n`;
}

test('Study Studio still extracts text from PDF, DOCX, and PPTX documents', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'auralis-documents-'));
  t.after(async () => { await rm(directory, { recursive: true, force: true }); });

  const word = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  const presentation = 'http://schemas.openxmlformats.org/presentationml/2006/main';
  const drawing = 'http://schemas.openxmlformats.org/drawingml/2006/main';
  const fixtures = [
    { name: 'sample.pdf', type: 'pdf', data: pdfFixture(), expected: 'Study PDF text' },
    {
      name: 'sample.docx', type: 'docx', expected: 'Study document text',
      data: officeFixture('word/document.xml', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml', {
        'word/document.xml': `<w:document xmlns:w="${word}"><w:body><w:p><w:r><w:t>Study document text</w:t></w:r></w:p></w:body></w:document>`,
      }),
    },
    {
      name: 'sample.pptx', type: 'ppt', expected: 'Study slide text',
      data: officeFixture('ppt/presentation.xml', 'application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml', {
        'ppt/presentation.xml': `<p:presentation xmlns:p="${presentation}" xmlns:r="${officeRelationships}"><p:sldIdLst><p:sldId id="256" r:id="rId1"/></p:sldIdLst></p:presentation>`,
        'ppt/_rels/presentation.xml.rels': `<Relationships xmlns="${packageRelationships}"><Relationship Id="rId1" Type="${officeRelationships}/slide" Target="slides/slide1.xml"/></Relationships>`,
        'ppt/slides/slide1.xml': `<p:sld xmlns:p="${presentation}" xmlns:a="${drawing}"><p:cSld><p:spTree><p:sp><p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:t>Study slide text</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld></p:sld>`,
      }),
    },
  ];

  for (const fixture of fixtures) {
    const file = join(directory, fixture.name);
    await writeFile(file, fixture.data);
    const text = await readDocument(file, fixture.type);
    assert.ok(text.includes(fixture.expected), `${fixture.name} should preserve its document text`);
  }
});

test('Study uploads reject unsupported, mislabeled, empty, oversized and broken documents', async t => {
  assert.equal(resolveFileType('notes.pdf', 'text/plain'), null);
  assert.equal(resolveFileType('notes.exe', 'application/pdf'), null);
  const dir = await mkdtemp(join(tmpdir(), 'study-invalid-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const path = join(dir, 'notes.pdf');
  await writeFile(path, '');
  await assert.rejects(extractTextFromFile(path, 'pdf'), /size/);
  await truncate(path, 50 * 1024 * 1024 + 1);
  await assert.rejects(extractTextFromFile(path, 'pdf'), /size/);
  await writeFile(path, 'plain text');
  await assert.rejects(extractTextFromFile(path, 'pdf'), /signature/);
  await writeFile(path, '%PDF-1.4 broken');
  await assert.rejects(readDocument(path, 'pdf'), /processing failed/);
});

test('Background uploads derive extensions from matching image headers', () => {
  const png = Buffer.from('89504e470d0a1a0a', 'hex');
  assert.equal(backgroundExtension(png, 'image/png'), '.png');
  assert.equal(backgroundExtension(png, 'image/jpeg'), null);
  assert.equal(backgroundExtension(Buffer.from('plain text'), 'image/png'), null);
});

test('Study Studio reads a 50 MiB PDF through the isolated parser', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'study-large-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const path = join(dir, 'large.pdf');
  // startxref grows from three digits to eight.
  const pdf = pdfFixture(50 * 1024 * 1024 - pdfFixture().length - 5);
  assert.equal(pdf.length, 50 * 1024 * 1024);
  await writeFile(path, pdf);
  assert.match(await readDocument(path, 'pdf'), /Study PDF text/);
});
