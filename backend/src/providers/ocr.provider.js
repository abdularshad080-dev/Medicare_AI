import { env } from '../config/env.js';

// Best-effort plain-text extraction from simple uncompressed PDF text operators.
function extractBasicPdfText(buffer) {
  const raw = buffer.toString('latin1');
  const matches = [];
  const tjRegex = /\(([^()\\]*(?:\\.[^()\\]*)*)\)\s*Tj/g;
  let m;
  while ((m = tjRegex.exec(raw)) !== null) {
    matches.push(m[1].replace(/\\([()\\])/g, '$1'));
  }
  const text = matches.join(' ').replace(/\s+/g, ' ').trim();
  return text.length >= 10 ? text : '';
}

async function runOpenAiVisionOcr(buffer, mimeType) {
  const base64 = buffer.toString('base64');
  const response = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${env.OPENAI_API_KEY}`,
    },
    body: JSON.stringify({
      model: env.OPENAI_MODEL,
      temperature: 0,
      messages: [
        {
          role: 'system',
          content: 'You are an OCR transcriber. Transcribe all visible prescription text verbatim, preserving medicine names, strengths, dosages, frequencies, doctor name, and date. Mark illegible words as [unclear]. Do not add advice or invent missing values.',
        },
        {
          role: 'user',
          content: [
            { type: 'text', text: 'Transcribe this prescription document accurately.' },
            { type: 'image_url', image_url: { url: `data:${mimeType};base64,${base64}` } },
          ],
        },
      ],
    }),
  });
  if (!response.ok) {
    throw new Error(`OCR provider error (${response.status})`);
  }
  const data = await response.json();
  return data.choices?.[0]?.message?.content?.trim() || '';
}

export async function extractTextFromFile(buffer, mimeType) {
  if (mimeType === 'text/plain') {
    return {
      ocrText: buffer.toString('utf8').trim(),
      modelName: 'plain-text-reader',
    };
  }

  if (env.OPENAI_API_KEY && (mimeType === 'image/png' || mimeType === 'image/jpeg')) {
    const ocrText = await runOpenAiVisionOcr(buffer, mimeType);
    return { ocrText, modelName: `openai-vision:${env.OPENAI_MODEL}` };
  }

  if (mimeType === 'application/pdf') {
    const extracted = extractBasicPdfText(buffer);
    if (extracted) {
      return { ocrText: extracted, modelName: 'pdf-text-extractor' };
    }
  }

  // Honest offline/demo fallback when no OCR API key is configured for binary images/scans.
  return {
    ocrText:
      '[Manual review needed — no external OCR provider configured for scanned image/PDF]\n' +
      'Please compare the uploaded original side-by-side and add or edit the medication lines below before confirming.',
    modelName: 'local-ocr-fallback',
  };
}
