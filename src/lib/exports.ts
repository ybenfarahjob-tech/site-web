import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  Document,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
  HeadingLevel,
  AlignmentType,
  ShadingType,
} from 'docx';
import type { PhoneRecord } from '../types/phone.ts';
import { maskPhoneNumber } from './phone.ts';

function formatDisplayPhone(record: PhoneRecord, masked: boolean): string {
  return masked ? maskPhoneNumber(record.phoneRaw) : record.phoneRaw;
}

function buildFileDate(): string {
  return new Date().toISOString().slice(0, 10);
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportRecordsToExcel(records: PhoneRecord[], masked: boolean): void {
  const rows = records.map((r) => ({
    'Numéro de téléphone': formatDisplayPhone(r, masked),
    'Format normalisé': masked ? maskPhoneNumber(r.phoneNormalized) : r.phoneNormalized,
    Pays: r.countryName,
    Indicatif: r.dialCode || '—',
    Genre: r.gender,
    'Source du genre': r.genderSource,
    Statut: r.status,
    Canal: r.sourceType,
    Source: r.sourceName,
    Notes: r.notes || '',
  }));

  const countryMap = new Map<string, number>();
  for (const r of records) {
    countryMap.set(r.countryName, (countryMap.get(r.countryName) || 0) + 1);
  }
  const summaryRows = Array.from(countryMap.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([country, count]) => ({ Pays: country, Nombre: count }));

  const wb = XLSX.utils.book_new();
  const wsData = XLSX.utils.json_to_sheet(rows);
  wsData['!cols'] = [
    { wch: 22 },
    { wch: 18 },
    { wch: 18 },
    { wch: 10 },
    { wch: 15 },
    { wch: 18 },
    { wch: 14 },
    { wch: 10 },
    { wch: 26 },
    { wch: 30 },
  ];
  XLSX.utils.book_append_sheet(wb, wsData, 'Numéros');

  const wsSummary = XLSX.utils.json_to_sheet(
    summaryRows.length ? summaryRows : [{ Pays: 'Aucune donnée', Nombre: 0 }]
  );
  wsSummary['!cols'] = [{ wch: 24 }, { wch: 12 }];
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Stats par pays');

  XLSX.writeFile(wb, `analyse-numeros-${buildFileDate()}.xlsx`);
}

export function exportRecordsToPdf(records: PhoneRecord[], masked: boolean): void {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  const dateLabel = new Date().toLocaleDateString('fr-FR', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(15, 23, 42);
  doc.text('Phone Number & Gender Analyzer — Rapport', 40, 46);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `Généré le ${dateLabel}  ·  ${records.length} entrée(s)  ·  Mode confidentialité : ${
      masked ? 'Numéros masqués' : 'Numéros complets'
    }`,
    40,
    66
  );

  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  doc.text(
    'Mention de confidentialité : le genre affiché est exclusivement saisi par l’utilisateur ou issu d’une source vérifiée, jamais déduit du numéro.',
    40,
    82
  );

  const tableRows = records.map((r) => [
    formatDisplayPhone(r, masked),
    `${r.countryName}${r.dialCode ? ` (${r.dialCode})` : ''}`,
    r.gender,
    r.genderSource,
    r.status,
    r.sourceType === 'Manuel' ? 'Saisie manuelle' : r.sourceName,
  ]);

  autoTable(doc, {
    startY: 100,
    head: [['Numéro de téléphone', 'Pays', 'Genre', 'Origine genre', 'Statut', 'Source']],
    body: tableRows,
    styles: {
      fontSize: 8.5,
      cellPadding: 6,
      textColor: [30, 41, 59],
      lineColor: [226, 232, 240],
      lineWidth: 0.5,
    },
    headStyles: {
      fillColor: [37, 99, 235],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    margin: { left: 40, right: 40 },
  });

  doc.save(`rapport-numeros-${buildFileDate()}.pdf`);
}

export async function exportRecordsToWord(records: PhoneRecord[], masked: boolean): Promise<void> {
  const dateLabel = new Date().toLocaleDateString('fr-FR', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });

  const headers = ['Numéro de téléphone', 'Pays', 'Genre', 'Origine genre', 'Statut', 'Source'];

  const headerRow = new TableRow({
    children: headers.map(
      (label) =>
        new TableCell({
          shading: { type: ShadingType.CLEAR, fill: '2563EB' },
          children: [
            new Paragraph({
              children: [new TextRun({ text: label, bold: true, color: 'FFFFFF', size: 18 })],
            }),
          ],
        })
    ),
  });

  const dataRows = records.map(
    (r) =>
      new TableRow({
        children: [
          formatDisplayPhone(r, masked),
          `${r.countryName}${r.dialCode ? ` (${r.dialCode})` : ''}`,
          r.gender,
          r.genderSource,
          r.status,
          r.sourceType === 'Manuel' ? 'Saisie manuelle' : r.sourceName,
        ].map(
          (val) =>
            new TableCell({
              children: [
                new Paragraph({
                  children: [new TextRun({ text: val, size: 18, color: '1E293B' })],
                }),
              ],
            })
        ),
      })
  );

  const wordDoc = new Document({
    sections: [
      {
        children: [
          new Paragraph({
            heading: HeadingLevel.HEADING_1,
            children: [
              new TextRun({
                text: 'Phone Number & Gender Analyzer — Rapport',
                bold: true,
                color: '0F172A',
              }),
            ],
          }),
          new Paragraph({
            spacing: { after: 120 },
            children: [
              new TextRun({
                text: `Généré le ${dateLabel} · ${records.length} entrée(s) · Mode : ${
                  masked ? 'Numéros masqués' : 'Numéros complets'
                }`,
                color: '475569',
                size: 20,
              }),
            ],
          }),
          new Paragraph({
            spacing: { after: 240 },
            children: [
              new TextRun({
                text: 'Confidentialité : le genre n’est jamais déduit automatiquement d’un numéro de téléphone. Il reflète uniquement une saisie utilisateur ou une source autorisée.',
                italics: true,
                color: '64748B',
                size: 18,
              }),
            ],
          }),
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: [headerRow, ...dataRows],
          }),
          new Paragraph({
            spacing: { before: 240 },
            alignment: AlignmentType.RIGHT,
            children: [
              new TextRun({
                text: 'Document exporté depuis votre espace privé.',
                color: '94A3B8',
                size: 16,
              }),
            ],
          }),
        ],
      },
    ],
  });

  const blob = await Packer.toBlob(wordDoc);
  triggerBlobDownload(blob, `rapport-numeros-${buildFileDate()}.docx`);
}
