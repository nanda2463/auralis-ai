import fs from 'fs/promises';
import path from 'path';
import mammoth from 'mammoth';
import { parseOffice } from 'officeparser';
import { PDFParse } from 'pdf-parse';

export const MAX_DOCUMENT_BYTES = 50 * 1024 * 1024;

const FILE_TYPE_MAP = {
  '.pdf': 'pdf',
  '.txt': 'txt',
  '.docx': 'docx',
  '.ppt': 'ppt',
  '.pptx': 'ppt',
};

const MIME_MAP = {
  'application/pdf': 'pdf',
  'text/plain': 'txt',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'ppt',
  'application/vnd.ms-powerpoint': 'ppt',
};

export const resolveFileType = (originalName, mimeType) => {
  const ext = path.extname(originalName || '').toLowerCase();
  const type = FILE_TYPE_MAP[ext];
  if (!type) return null;
  if (!mimeType || mimeType === 'application/octet-stream') return type;
  return MIME_MAP[mimeType.toLowerCase()] === type ? type : null;
};

export const extractTextFromFile = async (filePath, fileType) => {
  const { size } = await fs.stat(filePath);
  if (!size || size > MAX_DOCUMENT_BYTES) throw new Error('Invalid document size');
  // Office parsers open the file themselves. Only read the signature here.
  const isOfficeFile = fileType === 'ppt' || fileType === 'docx';
  if (fileType === 'txt' && size > 8_000_000) throw new Error('Text limit exceeded');
  const buffer = Buffer.alloc(isOfficeFile ? 4 : size);
  const file = await fs.open(filePath, 'r');
  try {
    let offset = 0;
    while (offset < buffer.length) {
      const { bytesRead } = await file.read(buffer, offset, buffer.length - offset, offset);
      if (!bytesRead) throw new Error('Incomplete file');
      offset += bytesRead;
    }
  } finally {
    await file.close();
  }
  const signature = buffer.subarray(0, 4).toString('hex');
  const isOffice = signature === '504b0304';
  const legacySlide = fileType === 'ppt' && signature === 'd0cf11e0';
  if ((fileType === 'pdf' && !buffer.subarray(0, 1024).includes('%PDF-')) ||
      (fileType === 'docx' && !isOffice) ||
      (fileType === 'ppt' && !isOffice && !legacySlide)) {
    throw new Error('Invalid document signature');
  }
  switch (fileType) {
    case 'txt': {
      if (buffer.includes(0)) throw new Error('Binary text file');
      const text = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
      return text.trim();
    }
    case 'pdf': {
      const parser = new PDFParse({ data: new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.length) });
      try {
        const textResult = await parser.getText();
        return (textResult.text || '').trim();
      } finally {
        await parser.destroy();
      }
    }
    case 'docx': {
      const result = await mammoth.extractRawText({ path: filePath });
      return (result.value || '').trim();
    }
    case 'ppt': {
      const document = await parseOffice(filePath);
      const text = await document.to('text');
      return text.value.trim();
    }
    default:
      throw new Error(`Unsupported file type: ${fileType}`);
  }
};
