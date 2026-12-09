import fs from 'node:fs';
import mammoth from 'mammoth';
import {
  Document,
  Packer,
  Paragraph,
  TextRun,
  HeadingLevel,
  Table,
  TableRow,
  TableCell,
  ImageRun,
  WidthType,
  BorderStyle,
} from 'docx';
import { browserBlocks } from './projection.js';
import { citationForms } from './references.js';
import { resolveFigureFile } from './projects.js';

function runsToTextRuns(runs = []) {
  const out = [];
  for (const [kind, raw, display] of runs) {
    const text = String(display || '');
    if (!text) continue;
    if (kind === 'token') {
      const isBold = /^\\textbf\{/.test(raw);
      const isItalic = /^\\(?:emph|textit)\{/.test(raw);
      const isUnderline = /^\\underline\{/.test(raw);
      const isCode = /^\\texttt\{/.test(raw);
      const isCitation = /^\\(?:[A-Za-z]*cite[A-Za-z]*)/.test(raw);
      out.push(
        new TextRun({
          text,
          bold: isBold,
          italics: isItalic,
          underline: isUnderline ? {} : undefined,
          font: isCode ? 'Courier New' : undefined,
          color: isCitation ? '16665B' : undefined,
          style: isCitation ? 'ManuscriptCitation' : undefined,
        })
      );
    } else {
      out.push(new TextRun({ text }));
    }
  }
  return out.length ? out : [new TextRun('')];
}

function decodeEntities(str) {
  return String(str || '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

function parseSimpleTableFromHtml(html) {
  const rows = [];
  for (const trMatch of String(html || '').matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const cells = [];
    for (const cellMatch of trMatch[1].matchAll(/<(t[hd])[^>]*>([\s\S]*?)<\/\1>/gi)) {
      const text = decodeEntities(cellMatch[2].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
      cells.push({ header: cellMatch[1].toLowerCase() === 'th', text });
    }
    if (cells.length) rows.push(cells);
  }
  return rows;
}

export async function exportLatexToDocxBuffer(sourcePath, latexText) {
  const citations = sourcePath ? citationForms(sourcePath) : {};
  const blocks = browserBlocks(String(latexText || ''), citations);
  const children = [];

  for (const block of blocks) {
    if (block.kind === 'title') {
      children.push(
        new Paragraph({
          heading: HeadingLevel.TITLE,
          spacing: { after: 240 },
          children: runsToTextRuns(block.runs),
        })
      );
      continue;
    }

    if (block.kind === 'label') {
      children.push(
        new Paragraph({
          heading: HeadingLevel.HEADING_2,
          spacing: { before: 180, after: 80 },
          children: [new TextRun({ text: block.label || 'Abstract', bold: true })],
        })
      );
      continue;
    }

    if (block.kind === 'keyword') {
      children.push(
        new Paragraph({
          spacing: { before: 80, after: 160 },
          children: [
            new TextRun({ text: 'Keywords: ', bold: true }),
            ...runsToTextRuns(block.runs),
          ],
        })
      );
      continue;
    }

    if (['section', 'subsection', 'subsubsection', 'paragraph'].includes(block.kind)) {
      const headingMap = {
        section: HeadingLevel.HEADING_1,
        subsection: HeadingLevel.HEADING_2,
        subsubsection: HeadingLevel.HEADING_3,
        paragraph: HeadingLevel.HEADING_4,
      };
      children.push(
        new Paragraph({
          heading: headingMap[block.kind],
          spacing: { before: 240, after: 100 },
          children: runsToTextRuns(block.runs),
        })
      );
      continue;
    }

    if (block.kind === 'item') {
      children.push(
        new Paragraph({
          spacing: { after: 60 },
          indent: { left: 480, hanging: 240 },
          children: [
            new TextRun({ text: `${block.mark || '•'} `, bold: true }),
            ...runsToTextRuns(block.runs),
          ],
        })
      );
      continue;
    }

    if (block.kind === 'object') {
      if (block.objectType === 'figure') {
        const imgMatch = /\\includegraphics(?:\[[^\]]*\])?\{([^}]+)\}/.exec(block.sourceText || '');
        const capMatch = /\\caption(?:\[[^\]]*\])?\{([^}]*)\}/.exec(block.sourceText || '');
        const figName = imgMatch?.[1]?.trim() || '';
        const figFile = sourcePath && figName ? resolveFigureFile(sourcePath, figName) : '';
        if (figFile && /\.(png|jpe?g)$/i.test(figFile) && fs.existsSync(figFile)) {
          try {
            const buf = fs.readFileSync(figFile);
            children.push(
              new Paragraph({
                spacing: { before: 160, after: 80 },
                children: [
                  new ImageRun({
                    data: buf,
                    transformation: { width: 520, height: 320 },
                  }),
                ],
              })
            );
          } catch {
            children.push(new Paragraph({ children: [new TextRun(`[Abbildung: ${figName}]`)] }));
          }
        } else if (figName) {
          children.push(
            new Paragraph({
              spacing: { before: 120, after: 40 },
              children: [new TextRun({ text: `[Abbildung: ${figName}]`, italics: true })],
            })
          );
        }
        if (capMatch?.[1]) {
          children.push(
            new Paragraph({
              style: 'Caption',
              spacing: { after: 160 },
              children: [new TextRun({ text: capMatch[1].replace(/[{}]/g, ''), italics: true, size: 20 })],
            })
          );
        }
        continue;
      }

      if (block.objectType === 'table' && block.html) {
        const capMatch = /<caption>([\s\S]*?)<\/caption>/i.exec(block.html);
        if (capMatch?.[1]) {
          children.push(
            new Paragraph({
              style: 'Caption',
              spacing: { before: 140, after: 60 },
              children: [new TextRun({ text: decodeEntities(capMatch[1]), bold: true, size: 20 })],
            })
          );
        }
        const rows = parseSimpleTableFromHtml(block.html);
        if (rows.length) {
          const tableRows = rows.map(
            (r) =>
              new TableRow({
                children: r.map(
                  (cell) =>
                    new TableCell({
                      borders: {
                        top: { style: BorderStyle.SINGLE, size: 4, color: 'CCCCCC' },
                        bottom: { style: BorderStyle.SINGLE, size: 4, color: 'CCCCCC' },
                        left: { style: BorderStyle.SINGLE, size: 4, color: 'CCCCCC' },
                        right: { style: BorderStyle.SINGLE, size: 4, color: 'CCCCCC' },
                      },
                      children: [
                        new Paragraph({
                          children: [new TextRun({ text: cell.text, bold: cell.header, size: 20 })],
                        }),
                      ],
                    })
                ),
              })
          );
          children.push(
            new Table({
              width: { size: 100, type: WidthType.PERCENTAGE },
              rows: tableRows,
            })
          );
          children.push(new Paragraph({ spacing: { after: 140 }, children: [] }));
          continue;
        }
      }

      const plainObj = String(block.sourceText || block.html || '')
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (plainObj) {
        children.push(
          new Paragraph({
            spacing: { before: 80, after: 80 },
            children: [new TextRun({ text: plainObj, font: block.objectType === 'equation' ? 'Cambria Math' : undefined })],
          })
        );
      }
      continue;
    }

    if (block.kind === 'prose') {
      children.push(
        new Paragraph({
          spacing: { after: 140 },
          children: runsToTextRuns(block.runs),
        })
      );
    }
  }

  if (!children.length) {
    children.push(new Paragraph({ children: [new TextRun(String(latexText || ''))] }));
  }

  const doc = new Document({
    styles:{characterStyles:[{id:'ManuscriptCitation',name:'Manuskriptzitat',basedOn:'DefaultParagraphFont'}]},
    sections: [{ properties: {}, children }],
  });
  return Packer.toBuffer(doc);
}

function escapeLatexInline(str) {
  return String(str || '')
    .replace(/\\/g, '\\textbackslash{}')
    .replace(/([&%$#_{}])/g, '\\$1')
    .replace(/~/g, '\\textasciitilde{}')
    .replace(/\^/g, '\\textasciicircum{}');
}

function htmlNodeToLatex(htmlFragment) {
  let out = String(htmlFragment || '');
  out = out.replace(/<(?:strong|b)>([\s\S]*?)<\/(?:strong|b)>/gi, (_, inner) => `\\textbf{${htmlNodeToLatex(inner)}}`);
  out = out.replace(/<(?:em|i)>([\s\S]*?)<\/(?:em|i)>/gi, (_, inner) => `\\emph{${htmlNodeToLatex(inner)}}`);
  out = out.replace(/<u>([\s\S]*?)<\/u>/gi, (_, inner) => `\\underline{${htmlNodeToLatex(inner)}}`);
  out = out.replace(/<code>([\s\S]*?)<\/code>/gi, (_, inner) => `\\texttt{${htmlNodeToLatex(inner)}}`);
  out = out.replace(/<br\s*\/?>/gi, '\n');
  // Strip remaining tags and decode entities
  const parts = out.split(/(\\(?:textbf|emph|underline|texttt)\{[^}]*\})/g);
  return parts
    .map((part) => {
      if (/^\\(?:textbf|emph|underline|texttt)\{/.test(part)) return part;
      return escapeLatexInline(decodeEntities(part.replace(/<[^>]+>/g, '')));
    })
    .join('')
    .replace(/\s+/g, ' ')
    .trim();
}

export function htmlToLatexDocument(html, title = 'Importiertes Manuskript') {
  const blocks = [];
  let docTitle = title;
  const h1 = /<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(html);
  if (h1) {
    docTitle = decodeEntities(h1[1].replace(/<[^>]+>/g, '').trim()) || title;
  }

  const body = String(html || '');
  const tokenRe = /<(h[1-4]|p|ul|ol|table)[^>]*>([\s\S]*?)<\/\1>/gi;
  let m;
  let skippedFirstH1 = false;
  while ((m = tokenRe.exec(body)) !== null) {
    const tag = m[1].toLowerCase();
    const inner = m[2];
    if (tag === 'h1' && !skippedFirstH1 && h1 && m.index === h1.index) {
      skippedFirstH1 = true;
      continue;
    }
    if (tag === 'h1' || tag === 'h2') {
      const txt = htmlNodeToLatex(inner);
      if (txt) blocks.push(`\\section{${txt}}`);
    } else if (tag === 'h3') {
      const txt = htmlNodeToLatex(inner);
      if (txt) blocks.push(`\\subsection{${txt}}`);
    } else if (tag === 'h4') {
      const txt = htmlNodeToLatex(inner);
      if (txt) blocks.push(`\\subsubsection{${txt}}`);
    } else if (tag === 'p') {
      const txt = htmlNodeToLatex(inner);
      if (txt) blocks.push(txt);
    } else if (tag === 'ul' || tag === 'ol') {
      const env = tag === 'ol' ? 'enumerate' : 'itemize';
      const items = [...inner.matchAll(/<li[^>]*>([\s\S]*?)<\/li>/gi)]
        .map((li) => `  \\item ${htmlNodeToLatex(li[1])}`)
        .filter((line) => line.length > 8);
      if (items.length) {
        blocks.push(`\\begin{${env}}\n${items.join('\n')}\n\\end{${env}}`);
      }
    } else if (tag === 'table') {
      const rows = parseSimpleTableFromHtml(inner);
      if (rows.length) {
        const cols = Math.max(...rows.map((r) => r.length));
        const align = 'l'.repeat(cols);
        const bodyLines = rows.map((r) => r.map((c) => escapeLatexInline(c.text)).join(' & ') + ' \\\\');
        blocks.push(
          `\\begin{table}[!htbp]\n\\centering\n\\begin{tabular}{${align}}\n\\toprule\n${bodyLines.join('\n')}\n\\bottomrule\n\\end{tabular}\n\\end{table}`
        );
      }
    }
  }

  return [
    '\\documentclass[11pt,a4paper]{article}',
    '\\usepackage[utf8]{inputenc}',
    '\\usepackage[T1]{fontenc}',
    '\\usepackage{booktabs}',
    '\\usepackage{graphicx}',
    `\\title{${escapeLatexInline(docTitle)}}`,
    '\\begin{document}',
    '\\maketitle',
    '',
    blocks.join('\n\n') || 'Entwurf aus Word-Dokument importiert.',
    '',
    '\\end{document}',
    '',
  ].join('\n');
}

export async function importDocxBufferToLatex(buffer, fallbackTitle = 'Importiertes Manuskript') {
  if (!Buffer.isBuffer(buffer) || !buffer.length) {
    throw new Error('Leere .docx-Datei.');
  }
  const result = await mammoth.convertToHtml({ buffer });
  const raw = await mammoth.extractRawText({ buffer });
  const latex = htmlToLatexDocument(result.value || '', fallbackTitle);
  const wordCount = (raw.value || '').trim().split(/\s+/).filter(Boolean).length;
  return {
    latex,
    rawText: raw.value || '',
    wordCount,
    messages: (result.messages || []).map((m) => m.message),
  };
}
