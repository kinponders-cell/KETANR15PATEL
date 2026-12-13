(function (global) {
  'use strict';

  global.PlotLedger = global.PlotLedger || {};

  // jsPDF's built-in Helvetica font cannot render Unicode ₹; always use ASCII "Rs. " inside PDFs.
  function formatPdfCurrency(amount, settings) {
    var locale = (settings && settings.locale) || 'en-IN';
    var currency = (settings && settings.currency) || 'INR';
    var prefix = 'Rs. ';
    if (currency === 'USD') prefix = '$';
    else if (currency === 'EUR') prefix = 'EUR ';
    else if (currency === 'GBP') prefix = 'GBP ';
    else if (currency === 'AED') prefix = 'AED ';
    return prefix + Math.round(Number(amount || 0)).toLocaleString(locale);
  }

  function formatUiCurrency(amount, settings) {
    var sym = (settings && settings.currencySymbol) || '\u20B9';
    var locale = (settings && settings.locale) || 'en-IN';
    return sym + Math.round(Number(amount || 0)).toLocaleString(locale);
  }

  function formatDisplayDate(iso) {
    if (!iso) return '-';
    var parts = String(iso).split('-');
    if (parts.length !== 3) return iso;
    var months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    var mIdx = Math.max(0, Math.min(11, parseInt(parts[1], 10) - 1));
    return parts[2] + ' ' + months[mIdx] + ' ' + parts[0];
  }

  function formatWhatsAppMessage(params) {
    var Store = global.PlotLedger.Store;
    var settings = Store.getSettings();
    var summary = params.summary;
    var customNote = (params.customNote || '').trim();
    var filterDesc = params.filterDesc || '';

    var lines = [];
    lines.push('*PLOT & ASSET PAYMENT STATEMENT*');
    lines.push('Generated: ' + new Date().toLocaleDateString(settings.locale || 'en-IN'));
    if (filterDesc) {
      lines.push('Filter: ' + filterDesc);
    }
    lines.push('');
    lines.push('*Selected Plots (' + summary.assetCount + '):*');

    summary.assetMetrics.forEach(function (m, idx) {
      var valText = m.totalValue > 0 ? formatUiCurrency(m.totalValue, settings) : 'Value Not Set';
      var pendText = m.totalValue > 0 ? formatUiCurrency(m.pending, settings) : '-';
      lines.push(
        (idx + 1) + '. *' + m.asset.name + '*\n' +
        '   Total Value: ' + valText + ' | Paid: ' + formatUiCurrency(m.totalPaid, settings) + ' | Pending: ' + pendText
      );
    });

    lines.push('');
    lines.push('*Summary Totals:*');
    lines.push('• Total Value: ' + formatUiCurrency(summary.totalValue, settings));
    lines.push('• Paid via Bank: ' + formatUiCurrency(summary.paidBank, settings));
    lines.push('• Paid via Cash: ' + formatUiCurrency(summary.paidCash, settings));
    lines.push('• Total Paid: ' + formatUiCurrency(summary.totalPaid, settings) + ' (' + summary.percentPaid + '%)');
    lines.push('• *Pending Balance: ' + formatUiCurrency(summary.totalPending, settings) + '*');
    lines.push('• Transactions Included: ' + summary.transactionCount);

    if (customNote) {
      lines.push('');
      lines.push('Note: ' + customNote);
    }

    lines.push('');
    lines.push('Please find the detailed PDF statement attached.');

    return lines.join('\n');
  }

  function buildStatementPdf(options) {
    var Store = global.PlotLedger.Store;
    var settings = Store.getSettings();
    var opts = options || {};
    var assetIds = Array.isArray(opts.assetIds) ? opts.assetIds : [];

    if (!assetIds.length) {
      throw new Error('Please select at least one plot or asset.');
    }

    var txnFilters = {
      paymentType: opts.paymentType || 'All',
      dateFrom: opts.dateFrom || '',
      dateTo: opts.dateTo || '',
      sortBy: 'date-asc'
    };

    var summary = Store.getPortfolioSummary(assetIds, txnFilters);
    var filterParts = [];
    if (txnFilters.paymentType && txnFilters.paymentType !== 'All') {
      filterParts.push('Mode: ' + txnFilters.paymentType);
    }
    if (txnFilters.dateFrom || txnFilters.dateTo) {
      filterParts.push('Period: ' + (txnFilters.dateFrom || 'Start') + ' to ' + (txnFilters.dateTo || 'Today'));
    }
    var filterDesc = filterParts.join(' | ');

    var summaryText = formatWhatsAppMessage({
      summary: summary,
      customNote: opts.customNote,
      filterDesc: filterDesc
    });

    if (!global.jspdf || !global.jspdf.jsPDF) {
      return {
        offlineFallback: true,
        doc: null,
        blob: null,
        filename: 'Plot_Statement.pdf',
        summaryText: summaryText,
        summary: summary
      };
    }

    var jsPDF = global.jspdf.jsPDF;
    var doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    var pageW = doc.internal.pageSize.getWidth();
    var pageH = doc.internal.pageSize.getHeight();
    var margin = 14;

    // Header Banner
    doc.setFillColor(15, 31, 28);
    doc.rect(0, 0, pageW, 34, 'F');

    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(17);
    doc.text(settings.ownerTitle || 'Plot & Asset Payment Ledger', margin, 14);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(200, 224, 216);
    var plotNames = summary.assetMetrics.map(function (m) { return m.asset.name; }).join(', ');
    var headerSub = 'Statement for: ' + (plotNames.length > 78 ? plotNames.slice(0, 75) + '...' : plotNames);
    doc.text(headerSub, margin, 22);
    doc.text('Generated: ' + new Date().toLocaleDateString('en-GB') + (filterDesc ? '  |  ' + filterDesc : ''), margin, 28);

    // 4-Column Executive KPI Strip
    var kpiY = 40;
    var kpiGap = 4;
    var kpiW = (pageW - margin * 2 - kpiGap * 3) / 4;
    var kpis = [
      { label: 'TOTAL VALUE', value: formatPdfCurrency(summary.totalValue, settings), sub: summary.assetCount + ' Plot(s)', color: [16, 32, 28] },
      { label: 'TOTAL PAID', value: formatPdfCurrency(summary.totalPaid, settings), sub: summary.percentPaid + '% Completed', color: [13, 122, 95] },
      { label: 'BANK / CASH SPLIT', value: formatPdfCurrency(summary.paidBank, settings), sub: 'Cash: ' + formatPdfCurrency(summary.paidCash, settings), color: [37, 99, 235] },
      { label: 'PENDING BALANCE', value: formatPdfCurrency(summary.totalPending, settings), sub: summary.transactionCount + ' Payment(s)', color: [217, 119, 6] }
    ];

    kpis.forEach(function (k, idx) {
      var x = margin + idx * (kpiW + kpiGap);
      doc.setFillColor(246, 249, 248);
      doc.setDrawColor(220, 228, 224);
      doc.roundedRect(x, kpiY, kpiW, 21, 2, 2, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(100, 118, 112);
      doc.text(k.label, x + 3.5, kpiY + 5.5);

      doc.setFontSize(10.5);
      doc.setTextColor(k.color[0], k.color[1], k.color[2]);
      doc.text(k.value, x + 3.5, kpiY + 12.5);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(110, 125, 120);
      doc.text(k.sub, x + 3.5, kpiY + 18);
    });

    var currentY = 68;

    // Section 1: Plot-wise Summary Table
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(16, 32, 28);
    doc.text('Plot / Asset Summary', margin, currentY);

    var summaryRows = summary.assetMetrics.map(function (m) {
      return [
        m.asset.name,
        m.asset.seller || '-',
        m.totalValue > 0 ? formatPdfCurrency(m.totalValue, settings) : 'Not Set',
        formatPdfCurrency(m.paidBank, settings),
        formatPdfCurrency(m.paidCash, settings),
        formatPdfCurrency(m.totalPaid, settings),
        m.totalValue > 0 ? formatPdfCurrency(m.pending, settings) : '-',
        m.totalValue > 0 ? m.percentPaid + '%' : '-'
      ];
    });

    var summaryFoot = [[
      'GRAND TOTAL',
      '',
      formatPdfCurrency(summary.totalValue, settings),
      formatPdfCurrency(summary.paidBank, settings),
      formatPdfCurrency(summary.paidCash, settings),
      formatPdfCurrency(summary.totalPaid, settings),
      formatPdfCurrency(summary.totalPending, settings),
      summary.percentPaid + '%'
    ]];

    doc.autoTable({
      startY: currentY + 3,
      margin: { left: margin, right: margin },
      head: [['Plot / Asset', 'Seller', 'Total Value', 'Bank Paid', 'Cash Paid', 'Total Paid', 'Pending', '%']],
      body: summaryRows,
      foot: summaryFoot,
      theme: 'grid',
      styles: { fontSize: 8.5, cellPadding: 2.6, textColor: [20, 35, 30] },
      headStyles: { fillColor: [13, 122, 95], textColor: [255, 255, 255], fontStyle: 'bold' },
      footStyles: { fillColor: [236, 245, 241], textColor: [15, 31, 28], fontStyle: 'bold' },
      columnStyles: {
        2: { halign: 'right' },
        3: { halign: 'right' },
        4: { halign: 'right' },
        5: { halign: 'right' },
        6: { halign: 'right' },
        7: { halign: 'right' }
      }
    });

    currentY = doc.lastAutoTable.finalY + 9;

    // Optional Custom Note
    if (opts.customNote && opts.customNote.trim()) {
      if (currentY > pageH - 35) {
        doc.addPage();
        currentY = 20;
      }
      doc.setFillColor(254, 249, 235);
      doc.setDrawColor(245, 196, 81);
      var noteLines = doc.splitTextToSize('Note: ' + opts.customNote.trim(), pageW - margin * 2 - 8);
      var boxH = Math.max(12, noteLines.length * 4.8 + 6);
      doc.roundedRect(margin, currentY, pageW - margin * 2, boxH, 2, 2, 'FD');
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(120, 70, 10);
      doc.text(noteLines, margin + 4, currentY + 6);
      currentY += boxH + 8;
    }

    // Section 2: Detailed Payment Ledger
    if (opts.includeLedger !== false) {
      if (currentY > pageH - 40) {
        doc.addPage();
        currentY = 20;
      }
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.setTextColor(16, 32, 28);
      doc.text('Payment Transaction Ledger (' + summary.transactions.length + ')', margin, currentY);

      var assetMap = {};
      summary.assetMetrics.forEach(function (m) { assetMap[m.asset.id] = m.asset.name; });

      var txnRows = summary.transactions.map(function (t) {
        return [
          formatDisplayDate(t.date),
          assetMap[t.assetId] || 'Unknown',
          t.paymentType,
          t.reference || '-',
          t.remark || '-',
          formatPdfCurrency(t.amount, settings)
        ];
      });

      if (txnRows.length === 0) {
        txnRows = [['-', 'No payments match the selected filters', '-', '-', '-', '-']];
      }

      doc.autoTable({
        startY: currentY + 3,
        margin: { left: margin, right: margin },
        head: [['Date', 'Plot / Asset', 'Mode', 'Reference', 'Remark', 'Amount']],
        body: txnRows,
        foot: summary.transactions.length > 0 ? [['TOTAL PAID', '', '', '', summary.transactions.length + ' entries', formatPdfCurrency(summary.totalPaid, settings)]] : undefined,
        theme: 'striped',
        styles: { fontSize: 8.5, cellPadding: 2.5, textColor: [25, 40, 35], overflow: 'linebreak' },
        headStyles: { fillColor: [15, 31, 28], textColor: [255, 255, 255], fontStyle: 'bold' },
        footStyles: { fillColor: [236, 245, 241], textColor: [15, 31, 28], fontStyle: 'bold' },
        columnStyles: {
          0: { cellWidth: 24 },
          1: { cellWidth: 32 },
          2: { cellWidth: 16 },
          3: { cellWidth: 26 },
          5: { halign: 'right', cellWidth: 30 }
        }
      });
    }

    // Footer Page Numbers
    var totalPages = doc.internal.getNumberOfPages();
    for (var p = 1; p <= totalPages; p++) {
      doc.setPage(p);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(130, 145, 140);
      doc.text('PlotLedger Statement', margin, pageH - 8);
      doc.text('Page ' + p + ' of ' + totalPages, pageW - margin, pageH - 8, { align: 'right' });
    }

    var safeStem = summary.assetCount === 1
      ? summary.assetMetrics[0].asset.name.replace(/[^a-z0-9]+/gi, '_')
      : 'Multi_Plot_' + summary.assetCount;
    var filename = 'Statement_' + safeStem + '_' + new Date().toISOString().slice(0, 10) + '.pdf';
    var blob = doc.output('blob');

    return {
      offlineFallback: false,
      doc: doc,
      blob: blob,
      filename: filename,
      summaryText: summaryText,
      summary: summary
    };
  }

  function downloadPdf(options) {
    var result = buildStatementPdf(options);
    if (result.offlineFallback) {
      global.print();
      return { mode: 'print-fallback', filename: result.filename };
    }
    result.doc.save(result.filename);
    return { mode: 'downloaded', filename: result.filename };
  }

  function triggerBlobDownload(blob, filename) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  }

  function normalizePhone(phone) {
    return String(phone || '').replace(/[^\d]/g, '');
  }

  function shareViaWhatsApp(options, phoneNumber) {
    var result = buildStatementPdf(options);
    var cleanPhone = normalizePhone(phoneNumber);

    if (result.offlineFallback) {
      var fallbackUrl = cleanPhone
        ? 'https://wa.me/' + cleanPhone + '?text=' + encodeURIComponent(result.summaryText)
        : 'https://wa.me/?text=' + encodeURIComponent(result.summaryText);
      global.open(fallbackUrl, '_blank');
      return Promise.resolve({ mode: 'offline-text-only', filename: result.filename });
    }

    var pdfFile = null;
    try {
      pdfFile = new File([result.blob], result.filename, { type: 'application/pdf' });
    } catch (e) {
      pdfFile = null;
    }

    if (pdfFile && global.navigator && typeof global.navigator.canShare === 'function' && global.navigator.canShare({ files: [pdfFile] })) {
      return global.navigator.share({
        title: 'Plot Payment Statement',
        text: result.summaryText,
        files: [pdfFile]
      }).then(function () {
        return { mode: 'native-share', filename: result.filename };
      }).catch(function (err) {
        if (err && err.name === 'AbortError') {
          return { mode: 'cancelled', filename: result.filename };
        }
        triggerBlobDownload(result.blob, result.filename);
        var waUrl = cleanPhone
          ? 'https://wa.me/' + cleanPhone + '?text=' + encodeURIComponent(result.summaryText)
          : 'https://wa.me/?text=' + encodeURIComponent(result.summaryText);
        global.open(waUrl, '_blank');
        return { mode: 'desktop-fallback', filename: result.filename };
      });
    }

    // Desktop browsers: download the PDF and open WhatsApp Web / App with the pre-filled statement summary
    triggerBlobDownload(result.blob, result.filename);
    var url = cleanPhone
      ? 'https://wa.me/' + cleanPhone + '?text=' + encodeURIComponent(result.summaryText)
      : 'https://wa.me/?text=' + encodeURIComponent(result.summaryText);
    global.open(url, '_blank');

    return Promise.resolve({ mode: 'desktop-fallback', filename: result.filename });
  }

  global.PlotLedger.PdfWhatsApp = {
    formatPdfCurrency: formatPdfCurrency,
    formatUiCurrency: formatUiCurrency,
    formatWhatsAppMessage: formatWhatsAppMessage,
    buildStatementPdf: buildStatementPdf,
    downloadPdf: downloadPdf,
    shareViaWhatsApp: shareViaWhatsApp
  };
})(window);
