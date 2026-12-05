import fs from 'fs/promises';
import path from 'path';
import mammoth from 'mammoth';
import officeParser from 'officeparser';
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
  if (FILE_TYPE_MAP[ext]) return FILE_TYPE_MAP[ext];
  if (MIME_MAP[mimeType]) return MIME_MAP[mimeType];
  return null;
};

export const extractTextFromFile = async (filePath, fileType) => {
  switch (fileType) {
    case 'txt': {
      const text = await fs.readFile(filePath, 'utf8');
      return text.trim();
    }
    case 'pdf': {
      const buffer = await fs.readFile(filePath);
      const parser = new PDFParse({ data: new Uint8Array(buffer) });
      const textResult = await parser.getText();
      return (textResult.text || '').trim();
    }
    case 'docx': {
      const result = await mammoth.extractRawText({ path: filePath });
      return (result.value || '').trim();
    }
    case 'ppt': {
      const text = await officeParser.parseOfficeAsync(filePath);
      return (text || '').trim();
    }
    default:
      throw new Error(`Unsupported file type: ${fileType}`);
  }
};
