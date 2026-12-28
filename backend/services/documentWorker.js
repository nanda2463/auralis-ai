import { extractTextFromFile } from './fileExtractService.js';

process.once('message', async ({ filePath, fileType }) => {
  try {
    const text = await extractTextFromFile(filePath, fileType);
    if (text.length > 2_000_000) throw new Error('Text limit exceeded');
    process.send({ text });
  } catch {
    process.send({ failed: true });
  }
});
