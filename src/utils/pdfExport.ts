import {jsPDF} from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  DAY_KEYS,
  DAY_LABELS_ACE,
  DAY_LABELS_BAARDA,
  WeeklyTimesheet,
} from '../types/timesheet';
import {
  calculateDutyMinutes,
  calculateNetMinutes,
  calculateWeeklyTotals,
  formatDuration,
  formatIsoToUKDate,
  normalizeDurationInput,
  snapToSundayISO,
} from './time';

function safeFilePart(value: string): string {
  return (
    value
      .trim()
      .replace(/[^a-zA-Z0-9_-]+/g, '_')
      .replace(/^_+|_+$/g, '') || 'driver'
  );
}

/**
 * Draws the vector David Baarda Ltd badge in the top-right corner of Doc 5.2.a.
 */
function drawBaardaLogo(doc: jsPDF, rightX: number, topY: number) {
  const cx = rightX - 18;
  const cy = topY + 6.5;

  // Subtle stylized green top & bottom swoosh arcs matching the original letterhead logo
  doc.saveGraphicsState();
  doc.setDrawColor(102, 153, 24);
  doc.setLineWidth(1.0);
  doc.line(cx - 14.5, cy - 3.6, cx + 12.5, cy - 3.6);
  doc.setLineWidth(0.75);
  doc.line(cx - 12.5, cy + 4.1, cx + 14.5, cy + 4.1);

  // "David" tucked above left
  doc.setFont('helvetica', 'bolditalic');
  doc.setFontSize(7.4);
  doc.setTextColor(15, 23, 42);
  doc.text('David', cx - 13.8, cy - 4.4);

  // "BAARDA" main green bold italic wordmark
  doc.setFont('helvetica', 'bolditalic');
  doc.setFontSize(14.8);
  doc.setTextColor(82, 132, 18);
  doc.text('BAARDA', cx, cy + 2.3, {align: 'center'});

  // "Ltd" tucked below right
  doc.setFont('helvetica', 'bolditalic');
  doc.setFontSize(6.8);
  doc.setTextColor(15, 23, 42);
  doc.text('Ltd', cx + 10.6, cy + 6.5);
  doc.restoreGraphicsState();
}

/**
 * Draws the large soft olive-green "David BAARDA Ltd" watermark across the body grid.
 */
function drawBaardaWatermark(doc: jsPDF, pageW: number, gridTopY: number, gridHeight: number) {
  const centerX = pageW / 2;
  const centerY = gridTopY + gridHeight * 0.56;

  doc.saveGraphicsState();
  // Soft tinted green matching scanned paper copy in Photo 3 while keeping body ink 100% readable
  doc.setDrawColor(210, 228, 194);
  doc.setFillColor(216, 232, 202);
  doc.setTextColor(206, 225, 190);

  // Horizontal accent bars above and below BAARDA
  doc.rect(centerX - 78, centerY - 24.5, 152, 2.4, 'F');
  doc.rect(centerX - 74, centerY + 8.5, 152, 2.4, 'F');

  doc.setFont('helvetica', 'bolditalic');
  doc.setFontSize(25);
  doc.text('David', centerX - 76, centerY - 27.5);

  doc.setFontSize(66);
  doc.text('BAARDA', centerX, centerY + 3.5, {align: 'center'});

  doc.setFontSize(22);
  doc.text('Ltd', centerX + 61, centerY + 18.5);
  doc.restoreGraphicsState();
}

/**
 * Page 1: ACE RECRUITMENT LTD – WEEKLY TIMESHEET (exact A4 landscape match to Photo 1 & 2)
 */
function renderAcePage(doc: jsPDF, sheet: WeeklyTimesheet) {
  const pageW = doc.internal.pageSize.getWidth(); // 297mm
  const marginX = 18;
  const contentW = pageW - marginX * 2; // 261mm

  const totals = calculateWeeklyTotals(
    sheet.days,
    sheet.includeBreaksInTotalPoa,
    sheet.mileageStart,
    sheet.mileageEnd
  );

  // White paper background
  doc.setFillColor(255, 255, 255);
  doc.rect(0, 0, pageW, doc.internal.pageSize.getHeight(), 'F');

  // Top Header Row (Photo 1: bold ACE RECRUITMENT LTD on left, regular WEEKLY TIMESHEET middle)
  doc.setTextColor(0, 0, 0);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18.5);
  doc.text((sheet.agencyName || 'ACE RECRUITMENT LTD').toUpperCase(), marginX, 22.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(16.8);
  doc.text('WEEKLY TIMESHEET', 118.5, 22.5);

  // Right Agency Address Block sitting immediately above the table top border
  const addressLines = (sheet.agencyAddress || '88 Station Lane\nFeatherstone\nWF7 5BB')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  const contactLines: string[] = [...addressLines];
  if (sheet.agencyTel) contactLines.push(`tel: ${sheet.agencyTel}`);
  if (sheet.agencyFax) contactLines.push(`fax: ${sheet.agencyFax}`);
  if (sheet.agencyEmail) contactLines.push(`Email ${sheet.agencyEmail}`);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.2);
  doc.setTextColor(0, 0, 0);
  const addrX = 171.5;
  const lineStep = 4.35;
  const tableStartY = 53.2;
  let addrY = tableStartY - 1.6 - (contactLines.length - 1) * lineStep;
  for (const line of contactLines) {
    doc.text(line, addrX, addrY);
    addrY += lineStep;
  }

  // Left Metadata Lines: Employee Name & Week Commencing
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.4);
  doc.setTextColor(0, 0, 0);
  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.42);

  doc.text('Employee Name', marginX, 33.8);
  doc.line(marginX + 31.5, 34.9, marginX + 99.5, 34.9);
  doc.text(sheet.employeeName || '', marginX + 37.5, 33.6);

  doc.text('Week Commencing', marginX, 43.3);
  doc.line(marginX + 31.5, 44.4, marginX + 99.5, 44.4);
  doc.text(`Sun ${formatIsoToUKDate(snapToSundayISO(sheet.weekCommencing))}`, marginX + 37.5, 43.1);

  // 11 Exact Columns summing to contentW = 261mm
  const colWidths = [15, 15, 20.5, 15, 24.5, 14.5, 15, 35.5, 30.5, 31.5, 44];
  const colX: number[] = [];
  let runX = marginX;
  for (const w of colWidths) {
    colX.push(runX);
    runX += w;
  }

  const isStdDuration = (v: string) => /^\d{1,3}h(?: (?:0[1-9]|[1-5]\d)min)?$/.test(v.trim());
  const bodyRows = DAY_KEYS.map((key) => {
    const d = sheet.days[key];
    const net = calculateNetMinutes(d);
    const rawBreak = d.breakTaken?.trim() || '';
    const breakText = rawBreak
      ? isStdDuration(rawBreak)
        ? rawBreak
        : normalizeDurationInput(rawBreak) || rawBreak
      : '';
    const rawPoa = d.poa?.trim() || '';
    const poaText = rawPoa
      ? isStdDuration(rawPoa)
        ? rawPoa
        : normalizeDurationInput(rawPoa) || rawPoa
      : '';
    return [
      DAY_LABELS_ACE[key],
      d.startTime || '',
      breakText,
      d.finishTime || '',
      net !== null ? formatDuration(net) : '',
      d.nightOutAce || '',
      d.customerExpenses || '',
      d.customerName || '',
      d.customerSignature || '',
      d.otherComments || '',
      poaText,
    ];
  });

  // Main 7-day table (Sun -> Sat); totals boxes are drawn directly below for exact detached borders
  autoTable(doc, {
    startY: tableStartY,
    margin: {left: marginX, right: marginX},
    tableWidth: contentW,
    theme: 'grid',
    head: [
      [
        'Day',
        'Start Time',
        'Break\nTaken',
        'Finish\nTime',
        'Total Hours\nLess Break',
        'Night Out',
        'Customer\nExpences',
        'Customer name',
        'Customer Signature',
        'Other Comments',
        'POA and additional breaks\nMust Be Recroded',
      ],
    ],
    body: bodyRows,
    styles: {
      lineColor: [0, 0, 0],
      lineWidth: 0.36,
      textColor: [44, 65, 96],
      font: 'times',
      fontStyle: 'normal',
      fontSize: 13.5,
      cellPadding: {top: 1.2, right: 1.4, bottom: 1.2, left: 1.2},
      minCellHeight: 11.8,
      valign: 'bottom',
      halign: 'left',
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: [255, 255, 255],
      textColor: [0, 0, 0],
      font: 'helvetica',
      fontStyle: 'normal',
      fontSize: 8.6,
      valign: 'bottom',
      halign: 'left',
      minCellHeight: 11.8,
      cellPadding: {top: 1.2, right: 1.0, bottom: 1.4, left: 1.0},
      lineWidth: 0.36,
      lineColor: [0, 0, 0],
    },
    columnStyles: {
      0: {
        cellWidth: colWidths[0],
        font: 'helvetica',
        fontSize: 8.8,
        textColor: [0, 0, 0],
        cellPadding: {top: 1.2, right: 1.0, bottom: 1.5, left: 1.2},
      },
      1: {cellWidth: colWidths[1], fontSize: 13.5, halign: 'center'},
      2: {cellWidth: colWidths[2], fontSize: 13.5, halign: 'center', cellPadding: {top: 1.2, right: 0.8, bottom: 1.2, left: 0.9}},
      3: {cellWidth: colWidths[3], fontSize: 13.5, halign: 'center'},
      4: {cellWidth: colWidths[4], fontSize: 13.5, halign: 'center', cellPadding: {top: 1.2, right: 0.8, bottom: 1.2, left: 0.9}},
      5: {cellWidth: colWidths[5], fontSize: 12.2},
      6: {cellWidth: colWidths[6], fontSize: 10.2},
      7: {cellWidth: colWidths[7], fontSize: 13.0, cellPadding: {top: 1.2, right: 1.4, bottom: 1.2, left: 1.4}},
      8: {cellWidth: colWidths[8], fontSize: 9.8},
      9: {cellWidth: colWidths[9], fontSize: 8.8},
      10: {cellWidth: colWidths[10], fontSize: 13.5, halign: 'center', cellPadding: {top: 1.2, right: 1.4, bottom: 1.2, left: 1.8}},
    },
    didParseCell(data) {
      if (data.section === 'head' && data.column.index >= 7) {
        data.cell.styles.halign = 'center';
      }
    },
  });

  const gridBottomY =
    (doc as unknown as {lastAutoTable?: {finalY: number}}).lastAutoTable?.finalY ?? 147.6;

  // Crisp slightly thicker outer frame around the header + 7 day rows
  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.46);
  doc.rect(marginX, tableStartY, contentW, gridBottomY - tableStartY);

  // Detached Totals Row Boxes (exact visual match to Photo 1!)
  const totH = 12.2;
  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.42);

  // 1) "Total Hours" label box under Finish Time (col 3)
  doc.rect(colX[3], gridBottomY, colWidths[3], totH);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(0, 0, 0);
  doc.text('Total', colX[3] + colWidths[3] / 2, gridBottomY + 4.3, {align: 'center'});
  doc.text('Hours', colX[3] + colWidths[3] / 2, gridBottomY + 7.7, {align: 'center'});

  // 2) Net Total value box under Total Hours Less Break (col 4)
  doc.rect(colX[4], gridBottomY, colWidths[4], totH);
  if (totals.totalNetMinutes > 0) {
    doc.setFont('times', 'normal');
    doc.setFontSize(14);
    doc.setTextColor(44, 65, 96);
    doc.text(formatDuration(totals.totalNetMinutes), colX[4] + colWidths[4] / 2, gridBottomY + totH - 1.5, {
      align: 'center',
    });
  }

  // 3) "TOTAL POA and additional breaks" label box (spans right half of col 8 + col 9, exact Photo 1 width)
  const poaLabelX = colX[8] + colWidths[8] * 0.5;
  const poaLabelW = colWidths[8] * 0.5 + colWidths[9];
  doc.rect(poaLabelX, gridBottomY, poaLabelW, totH);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.0);
  doc.setTextColor(0, 0, 0);
  doc.text('TOTAL POA and additional', poaLabelX + poaLabelW / 2, gridBottomY + 4.2, {
    align: 'center',
  });
  doc.text('breaks', poaLabelX + poaLabelW / 2, gridBottomY + 7.6, {align: 'center'});

  // 4) Total POA value box under POA column (col 10)
  doc.rect(colX[10], gridBottomY, colWidths[10], totH);
  if (totals.totalPoaMinutes > 0) {
    doc.setFont('times', 'normal');
    doc.setFontSize(14);
    doc.setTextColor(44, 65, 96);
    doc.text(formatDuration(totals.totalPoaMinutes), colX[10] + colWidths[10] / 2, gridBottomY + totH - 1.5, {
      align: 'center',
    });
  }

  // Footer instructions & signature line (exact Photo 1 vertical rhythm)
  const afterTableY = gridBottomY + totH;
  doc.setTextColor(0, 0, 0);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.8);
  doc.text(
    'Important- Please ensure you return to Ace Recruitment no later than 12:00 Sunday',
    marginX,
    afterTableY + 9.2
  );

  const sigLineY = afterTableY + 20.4;
  doc.setFontSize(8.9);
  doc.text('Signature', marginX, sigLineY - 1.1);
  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.4);
  doc.line(marginX + 16, sigLineY, marginX + 94, sigLineY);

  if (sheet.signatureDataUrl && sheet.signatureDataUrl.startsWith('data:image/png;base64,')) {
    try {
      doc.addImage(sheet.signatureDataUrl, 'PNG', marginX + 18, sigLineY - 11.4, 42, 13.0);
    } catch {
      // Ignore invalid PNG data
    }
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.6);
  doc.text(
    'You are signing to confirm hours chargeable to customers and to confirm the amount of POA is recorded for Working Time Legislation',
    marginX,
    afterTableY + 29.8
  );
}

/**
 * Page 2: David Baarda Ltd Drivers daily log, Vehicle checks and Defect report
 * Document Number: 5.2.a | Revision Number: 7 | Date: 25/05/26 (exact A4 landscape match to Photo 3)
 */
function renderBaardaPage(doc: jsPDF, sheet: WeeklyTimesheet) {
  const pageW = doc.internal.pageSize.getWidth(); // 297mm
  const pageH = doc.internal.pageSize.getHeight(); // 210mm
  const marginX = 14;
  const contentW = pageW - marginX * 2; // 269mm

  // White paper background
  doc.setFillColor(255, 255, 255);
  doc.rect(0, 0, pageW, pageH, 'F');

  // Title matching Photo 3
  doc.setTextColor(0, 0, 0);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15.2);
  doc.text(
    'David Baarda Ltd Drivers daily log, Vehicle checks and Defect report',
    marginX + 2,
    17.5
  );

  // Top-right David Baarda Ltd logo
  drawBaardaLogo(doc, pageW - marginX - 1, 9.2);

  // Header metadata fields (2-tier layout matching Photo 3)
  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.32);

  // Tier 1: Drivers Name
  const row1Y = 25.0;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(0, 0, 0);
  doc.text('Drivers Name:', marginX + 2, row1Y);
  doc.line(marginX + 24.5, row1Y + 0.9, marginX + 104, row1Y + 0.9);
  if (sheet.employeeName) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10.0);
    doc.setTextColor(26, 40, 62);
    doc.text(sheet.employeeName.toUpperCase(), marginX + 26.5, row1Y - 0.1);
  }

  // Tier 2: Vehicle Reg | Mileage Start | Mileage End
  const row2Y = 32.0;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.4);
  doc.setTextColor(0, 0, 0);
  doc.text('Vehicle Reg:', marginX + 60, row2Y);
  doc.line(marginX + 80, row2Y + 0.9, marginX + 128, row2Y + 0.9);
  if (sheet.vehicleReg) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10.0);
    doc.setTextColor(26, 40, 62);
    doc.text(sheet.vehicleReg.toUpperCase(), marginX + 82, row2Y - 0.1);
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.4);
  doc.setTextColor(0, 0, 0);
  doc.text('Mileage Start:', marginX + 138, row2Y);
  doc.line(marginX + 160, row2Y + 0.9, marginX + 202, row2Y + 0.9);
  if (sheet.mileageStart) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10.0);
    doc.setTextColor(26, 40, 62);
    doc.text(sheet.mileageStart, marginX + 162, row2Y - 0.1);
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.4);
  doc.setTextColor(0, 0, 0);
  doc.text('Mileage End:', marginX + 210, row2Y);
  doc.line(marginX + 230, row2Y + 0.9, pageW - marginX, row2Y + 0.9);
  if (sheet.mileageEnd) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10.0);
    doc.setTextColor(26, 40, 62);
    doc.text(sheet.mileageEnd, marginX + 232, row2Y - 0.1);
  }

  // Translucent olive-green David BAARDA Ltd watermark BEHIND transparent table body cells
  const tableStartY = 37.5;
  drawBaardaWatermark(doc, pageW, tableStartY + 13, 88);

  // Body rows (Sun -> Sat)
  const dayRows = DAY_KEYS.map((key) => {
    const d = sheet.days[key];
    const duty = calculateDutyMinutes(d);
    const hasActivity = Boolean(
      d.startTime || d.finishTime || d.route || d.fridgeFront || d.fridgeRear
    );
    return [
      DAY_LABELS_BAARDA[key],
      hasActivity ? d.date : '',
      d.route || '',
      d.fridgeFront || '',
      d.fridgeRear || '',
      d.loadSecure === 'Y' ? 'Y' : '',
      d.loadSecure === 'N' ? 'N' : '',
      d.startTime || '',
      d.finishTime || '',
      d.fuelAdblue || '',
      duty !== null ? formatDuration(duty) : '',
      d.nightOutBaarda === 'Y' ? 'Y' : '',
      d.nightOutBaarda === 'N' ? 'N' : '',
      d.baardaExpenses || '',
    ];
  });

  // Notes row spanning all 14 columns (label drawn bold via didDrawCell for crisp hierarchy)
  const notesRow = [
    {
      content: '',
      colSpan: 14,
      styles: {
        minCellHeight: 14.0,
        valign: 'top' as const,
        halign: 'left' as const,
      },
    },
  ];

  // Exact 14 column widths summing strictly to 269.0mm
  const colW = [13.5, 14.5, 85.5, 11.5, 11.5, 8, 8, 15.5, 15.5, 22.5, 20.5, 8, 8, 26.5];

  autoTable(doc, {
    startY: tableStartY,
    margin: {left: marginX, right: marginX},
    tableWidth: contentW,
    theme: 'grid',
    head: [
      [
        {content: 'Day', rowSpan: 2, styles: {valign: 'middle', halign: 'center'}},
        {content: 'Date', rowSpan: 2, styles: {valign: 'middle', halign: 'center'}},
        {
          content: 'Start/finish points including reloads and rejections',
          rowSpan: 2,
          styles: {valign: 'middle', halign: 'center', fontSize: 8.1},
        },
        {
          content: 'Fridge temp\nsettings',
          colSpan: 2,
          styles: {halign: 'center', valign: 'middle', fontSize: 7.0},
        },
        {
          content: 'Load\nSecure',
          colSpan: 2,
          styles: {halign: 'center', valign: 'middle', fontSize: 7.0},
        },
        {
          content: 'Time duty\nstarted',
          rowSpan: 2,
          styles: {valign: 'middle', halign: 'center', fontSize: 7.3},
        },
        {
          content: 'Time duty\nfinished',
          rowSpan: 2,
          styles: {valign: 'middle', halign: 'center', fontSize: 7.3},
        },
        {
          content: 'Fuel\nDrawings\nand AdBlue',
          rowSpan: 2,
          styles: {valign: 'middle', halign: 'center', fontSize: 7.2},
        },
        {
          content: 'Total\ntime\nspent\non duty',
          rowSpan: 2,
          styles: {valign: 'middle', halign: 'center', fontSize: 7.1},
        },
        {
          content: 'Night\nout',
          colSpan: 2,
          styles: {halign: 'center', valign: 'middle', fontSize: 7.0},
        },
        {
          content: 'Expenses',
          rowSpan: 2,
          styles: {valign: 'middle', halign: 'center', fontSize: 7.8},
        },
      ],
      [
        {content: 'Front', styles: {halign: 'center', fontSize: 6.8}},
        {content: 'Rear', styles: {halign: 'center', fontSize: 6.8}},
        {content: 'Y', styles: {halign: 'center', fontSize: 6.9}},
        {content: 'N', styles: {halign: 'center', fontSize: 6.9}},
        {content: 'Y', styles: {halign: 'center', fontSize: 6.9}},
        {content: 'N', styles: {halign: 'center', fontSize: 6.9}},
      ],
    ],
    body: [...dayRows, notesRow],
    styles: {
      lineColor: [0, 0, 0],
      lineWidth: 0.34,
      font: 'helvetica',
      fontSize: 9.1,
      textColor: [24, 38, 60],
      cellPadding: {top: 1.5, right: 1.4, bottom: 1.5, left: 1.4},
      minCellHeight: 12.5,
      valign: 'middle',
      halign: 'center',
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: [232, 236, 238], // Exact subtle cool-gray header tint from Photo 3
      textColor: [0, 0, 0],
      fontStyle: 'bold',
      fontSize: 7.9,
      lineColor: [0, 0, 0],
      lineWidth: 0.34,
      cellPadding: {top: 1.4, right: 0.8, bottom: 1.4, left: 0.8},
    },
    columnStyles: {
      0: {cellWidth: colW[0], fontStyle: 'bold', fontSize: 8.4, textColor: [0, 0, 0], halign: 'left'},
      1: {cellWidth: colW[1], fontSize: 8.8},
      2: {cellWidth: colW[2], halign: 'left', fontSize: 8.3, cellPadding: {top: 1.4, right: 1.6, bottom: 1.4, left: 1.8}},
      3: {cellWidth: colW[3], fontSize: 8.8},
      4: {cellWidth: colW[4], fontSize: 8.8},
      5: {cellWidth: colW[5], fontStyle: 'bold', fontSize: 9.0},
      6: {cellWidth: colW[6], fontStyle: 'bold', fontSize: 9.0},
      7: {cellWidth: colW[7], fontSize: 9.0},
      8: {cellWidth: colW[8], fontSize: 9.0},
      9: {cellWidth: colW[9], fontSize: 8.0},
      10: {cellWidth: colW[10], fontStyle: 'bold', fontSize: 9.0, cellPadding: {top: 1.5, right: 0.6, bottom: 1.5, left: 0.6}},
      11: {cellWidth: colW[11], fontStyle: 'bold', fontSize: 9.0},
      12: {cellWidth: colW[12], fontStyle: 'bold', fontSize: 9.0},
      13: {cellWidth: colW[13], fontSize: 8.0},
    },
    willDrawCell(data) {
      // Keep body cells transparent so the green David BAARDA Ltd watermark shows through
      if (data.section === 'body') {
        data.cell.styles.fillColor = false as unknown as string;
      }
    },
    didDrawCell(data) {
      if (data.section === 'body' && data.row.index === 7 && data.column.index === 0) {
        const x = data.cell.x + 2.0;
        const y = data.cell.y + 4.3;
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.2);
        doc.setTextColor(0, 0, 0);
        const prefix = 'Any additional notes by staff member - ';
        doc.text(prefix, x, y);
        if (sheet.additionalNotes.trim()) {
          const prefixW = doc.getTextWidth(prefix);
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(8.2);
          doc.setTextColor(24, 38, 60);
          const wrapped = doc.splitTextToSize(
            sheet.additionalNotes.trim(),
            data.cell.width - prefixW - 4
          );
          doc.text(wrapped.slice(0, 2), x + prefixW + 0.5, y);
        }
      }
    },
  });

  const gridBottomY =
    (doc as unknown as {lastAutoTable?: {finalY: number}}).lastAutoTable?.finalY ?? 154;

  // Crisp outer frame around the main 14-column table
  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.46);
  doc.rect(marginX, tableStartY, contentW, gridBottomY - tableStartY);

  const bottomY = gridBottomY + 7.5;
  const boxH = 31.5;

  // Bottom Left: 3-Row Wash Log Box (exact borders & bold labels matching Photo 3)
  const washW = 104;
  const washCol1 = 44;
  const washRowH = boxH / 3;
  const washRows: [string, string][] = [
    ['Truck Wash', sheet.truckWashDate || ''],
    ['Trailer wash', sheet.trailerWashDate || ''],
    ['Trailer wash internally', sheet.trailerWashInternalDate || ''],
  ];

  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.4);
  doc.rect(marginX, bottomY, washW, boxH);
  doc.line(marginX + washCol1, bottomY, marginX + washCol1, bottomY + boxH);
  doc.line(marginX, bottomY + washRowH, marginX + washW, bottomY + washRowH);
  doc.line(marginX, bottomY + washRowH * 2, marginX + washW, bottomY + washRowH * 2);

  washRows.forEach(([label, val], idx) => {
    const textY = bottomY + idx * washRowH + 6.4;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.4);
    doc.setTextColor(0, 0, 0);
    doc.text(label, marginX + 2.2, textY);
    doc.text('Date:', marginX + washCol1 + 2.5, textY);
    if (val) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.8);
      doc.setTextColor(24, 38, 60);
      doc.text(val, marginX + washCol1 + 13.5, textY);
    }
  });

  // Bottom Right: Compliance Notes Box (exact wording & spacing from Photo 3)
  const notesBoxX = marginX + 114;
  const notesBoxW = contentW - 114; // 155mm
  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.4);
  doc.rect(notesBoxX, bottomY, notesBoxW, boxH);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.25);
  doc.setTextColor(0, 0, 0);
  doc.text(
    'All fuel receipts and parking receipts to be secure to this timesheet and any other',
    notesBoxX + 3.5,
    bottomY + 6.2
  );
  doc.text('expenses.', notesBoxX + 3.5, bottomY + 10.4);

  doc.text(
    'All trucks and trailers are to be washed at least once a week also the internals of the trailer',
    notesBoxX + 3.5,
    bottomY + 16.8
  );
  doc.text('to brush out and clean all the times.', notesBoxX + 3.5, bottomY + 21.0);

  doc.text('All columns and boxes are to be completed', notesBoxX + 3.5, bottomY + 27.6);

  // Document Revision Footer (exact bottom row from Photo 3)
  const footY = pageH - 8.5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(0, 0, 0);
  doc.text('Document Number: 5.2.a', marginX, footY);
  doc.text('Revision Number: 7', pageW / 2, footY, {align: 'center'});
  doc.text('Date: 25/05/26', pageW - marginX, footY, {align: 'right'});
}

export function exportAcePdf(sheet: WeeklyTimesheet): void {
  const doc = new jsPDF({orientation: 'landscape', unit: 'mm', format: 'a4'});
  renderAcePage(doc, sheet);
  const name = safeFilePart(sheet.employeeName);
  doc.save(`Ace_Timesheet_${sheet.weekCommencing}_${name}.pdf`);
}

export function exportBaardaPdf(sheet: WeeklyTimesheet): void {
  const doc = new jsPDF({orientation: 'landscape', unit: 'mm', format: 'a4'});
  renderBaardaPage(doc, sheet);
  const name = safeFilePart(sheet.employeeName);
  doc.save(`Baarda_DailyLog_${sheet.weekCommencing}_${name}.pdf`);
}

export function exportCombinedPdf(sheet: WeeklyTimesheet): void {
  const doc = new jsPDF({orientation: 'landscape', unit: 'mm', format: 'a4'});
  renderAcePage(doc, sheet);
  doc.addPage('a4', 'landscape');
  renderBaardaPage(doc, sheet);
  const name = safeFilePart(sheet.employeeName);
  doc.save(`Weekly_Report_${sheet.weekCommencing}_${name}.pdf`);
}

export function buildPdfFile(
  sheet: WeeklyTimesheet,
  mode: 'ace' | 'baarda' | 'both' = 'both'
): {file: File; fileName: string; blob: Blob} {
  const doc = new jsPDF({orientation: 'landscape', unit: 'mm', format: 'a4'});
  const name = safeFilePart(sheet.employeeName);
  let fileName = `Weekly_Report_${sheet.weekCommencing}_${name}.pdf`;

  if (mode === 'ace') {
    renderAcePage(doc, sheet);
    fileName = `Ace_Timesheet_${sheet.weekCommencing}_${name}.pdf`;
  } else if (mode === 'baarda') {
    renderBaardaPage(doc, sheet);
    fileName = `Baarda_DailyLog_${sheet.weekCommencing}_${name}.pdf`;
  } else {
    renderAcePage(doc, sheet);
    doc.addPage('a4', 'landscape');
    renderBaardaPage(doc, sheet);
  }

  const blob = doc.output('blob');
  const file = new File([blob], fileName, {type: 'application/pdf'});
  return {file, fileName, blob};
}

export function buildWeekShareMeta(sheet: WeeklyTimesheet): {
  subject: string;
  body: string;
} {
  const ukDate = formatIsoToUKDate(sheet.weekCommencing);
  const driver = sheet.employeeName.trim() || 'Driver';
  const reg = sheet.vehicleReg.trim() ? ` · ${sheet.vehicleReg.trim()}` : '';
  const totals = calculateWeeklyTotals(
    sheet.days,
    true,
    sheet.mileageStart,
    sheet.mileageEnd
  );
  const subject = `Timesheet & Daily Log – W/C ${ukDate} – ${driver}`;
  const lines = [
    `Weekly Timesheet & Daily Vehicle Log`,
    `Week Commencing: ${ukDate}`,
    `Driver: ${driver}${reg}`,
    `Days worked: ${totals.workedDays} | Net Hours: ${formatDuration(totals.totalNetMinutes, '0min')} | Duty: ${formatDuration(totals.totalDutyMinutes, '0min')} | POA & Breaks: ${formatDuration(totals.totalPoaMinutes, '0min')}`,
    totals.nightOutsAce > 0 ? `Night outs: ${totals.nightOutsAce}` : '',
    totals.mileageDelta !== null ? `Mileage: ${totals.mileageDelta.toLocaleString()} mi` : '',
    '',
    'PDF report attached.',
  ].filter(Boolean);
  return {subject, body: lines.join('\n')};
}

function triggerBlobDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/**
 * 1-tap native Share sheet (iPhone/Android/macOS Safari/Chrome) with the PDF attached.
 * Falls back to downloading the named PDF when Web Share file attachments are unsupported.
 */
export async function shareTimesheetPdf(
  sheet: WeeklyTimesheet,
  mode: 'ace' | 'baarda' | 'both' = 'both'
): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const {file, fileName, blob} = buildPdfFile(sheet, mode);
  const {subject, body} = buildWeekShareMeta(sheet);

  const nav = navigator as Navigator & {
    canShare?: (data?: ShareData) => boolean;
  };
  if (typeof nav.share === 'function') {
    const shareData: ShareData = {title: subject, text: body, files: [file]};
    if (!nav.canShare || nav.canShare({files: [file]})) {
      try {
        await nav.share(shareData);
        return 'shared';
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') return 'cancelled';
      }
    }
  }

  triggerBlobDownload(blob, fileName);
  return 'downloaded';
}

/**
 * Opens WhatsApp with prefilled week summary and downloads the named PDF so the user can attach it
 * (or invokes native Share sheet with the PDF directly on mobile when available).
 */
export function sendTimesheetWhatsApp(
  sheet: WeeklyTimesheet,
  mode: 'ace' | 'baarda' | 'both' = 'both'
): void {
  const {fileName, blob} = buildPdfFile(sheet, mode);
  triggerBlobDownload(blob, fileName);
  const {body} = buildWeekShareMeta(sheet);
  const url = `https://wa.me/?text=${encodeURIComponent(`${body}\n(${fileName})`)}`;
  const a = document.createElement('a');
  a.href = url;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

/**
 * Downloads the named PDF and opens the default Email client pre-addressed to the agency payroll email.
 */
export function sendTimesheetEmail(
  sheet: WeeklyTimesheet,
  mode: 'ace' | 'baarda' | 'both' = 'both'
): void {
  const {fileName, blob} = buildPdfFile(sheet, mode);
  triggerBlobDownload(blob, fileName);
  const {subject, body} = buildWeekShareMeta(sheet);
  const to = encodeURIComponent(sheet.agencyEmail?.trim() || '');
  const mailto = `mailto:${to}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(
    `${body}\n\nFile: ${fileName}`
  )}`;
  const a = document.createElement('a');
  a.href = mailto;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}
