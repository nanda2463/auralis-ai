import fs from 'fs/promises';
import path from 'path';
import mammoth from 'mammoth';
import { parseOffice } from 'officeparser';
import { PDFParse } from 'pdf-parse';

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
  if (!size || size > 20 * 1024 * 1024) throw new Error('Invalid document size');
  const buffer = await fs.readFile(filePath);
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
      const parser = new PDFParse({ data: new Uint8Array(buffer) });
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
