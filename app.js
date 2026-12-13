(function (global) {
  'use strict';

  global.PlotLedger = global.PlotLedger || {};

  var Store;
  var Charts;
  var PdfWa;

  var uiState = {
    activeView: 'dashboard',
    editingAssetId: null,
    editingTxnId: null,
    pendingDelete: null, // { type: 'asset'|'txn', id: string }
    assetSearch: '',
    assetCategory: 'All',
    txnFilters: {
      assetId: 'All',
      paymentType: 'All',
      dateFrom: '',
      dateTo: '',
      search: '',
      sortBy: 'date-desc'
    },
    reportAssetIds: [], // empty = all plots
    reportDateFrom: '',
    reportDateTo: '',
    waSelectedAssetIds: [],
    waDatePreset: 'all',
    waDateFrom: '',
    waDateTo: '',
    waPaymentType: 'All',
    waIncludeLedger: true,
    waPhone: '',
    waCustomNote: '',
    lastPdfBlobUrl: null
  };

  function escapeHtml(str) {
    return String(str === null || str === undefined ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatCurrency(val) {
    var settings = Store.getSettings();
    return settings.currencySymbol + Math.round(Number(val || 0)).toLocaleString(settings.locale || 'en-IN');
  }

  function formatDate(iso) {
    if (!iso) return '-';
    var parts = String(iso).split('-');
    if (parts.length !== 3) return iso;
    var months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    var mIdx = Math.max(0, Math.min(11, parseInt(parts[1], 10) - 1));
    return parts[2] + ' ' + months[mIdx] + ' ' + parts[0];
  }

  function showToast(message, type) {
    var container = document.getElementById('toastContainer');
    if (!container) return;
    var el = document.createElement('div');
    el.className = 'toast' + (type ? ' ' + type : '');
    el.innerHTML = '<span>' + escapeHtml(message) + '</span>' +
      '<button type="button" class="modal-close" style="color:#fff;width:22px;height:22px;font-size:16px;" aria-label="Close">&times;</button>';
    el.querySelector('button').addEventListener('click', function () {
      if (el.parentNode) el.parentNode.removeChild(el);
    });
    container.appendChild(el);
    setTimeout(function () {
      if (el.parentNode) el.parentNode.removeChild(el);
    }, 4500);
  }

  function triggerDownload(content, filename, mimeType) {
    var blob = new Blob([content], { type: mimeType || 'text/plain;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 3000);
  }

  function openModal(id) {
    var el = document.getElementById(id);
    if (el) el.classList.add('open');
  }

  function closeModal(id) {
    var el = document.getElementById(id);
    if (el) el.classList.remove('open');
    if (id === 'pdfPreviewModal' && uiState.lastPdfBlobUrl) {
      URL.revokeObjectURL(uiState.lastPdfBlobUrl);
      uiState.lastPdfBlobUrl = null;
      var frame = document.getElementById('pdfPreviewFrame');
      if (frame) frame.src = 'about:blank';
    }
  }

  function setActiveView(viewName) {
    uiState.activeView = viewName;
    document.querySelectorAll('.nav-item[data-view]').forEach(function (btn) {
      btn.classList.toggle('active', btn.getAttribute('data-view') === viewName);
    });
    document.querySelectorAll('.view-panel').forEach(function (panel) {
      panel.classList.toggle('active', panel.id === 'view-' + viewName);
    });

    var titles = {
      dashboard: ['Portfolio Dashboard', 'Track total plot value, paid amounts, Bank/Cash split & pending balances'],
      assets: ['Plots & Assets', 'Create plots or properties, set Total Value, and track seller details'],
      transactions: ['Payment Ledger', 'Record Bank/Cash payments, add remarks, and edit or delete entries'],
      reports: ['Reports & Analytics', 'Interactive visual reports across single or multiple selected plots'],
      whatsapp: ['WhatsApp & PDF Center', 'Select one or multiple plots and send PDF statements via WhatsApp'],
      sheets: ['Google Sheets Format & Sync', 'Recommended 3-tab Sheet structure, old CSV migration & live sync']
    };
    var t = titles[viewName] || titles.dashboard;
    document.getElementById('topbarTitle').textContent = t[0];
    document.getElementById('topbarSubtitle').textContent = t[1];

    // Close mobile sidebar
    document.getElementById('sidebar').classList.remove('open');
    document.getElementById('sidebarBackdrop').classList.remove('open');

    renderCurrentView();
  }

  function updateSyncStatusBadge() {
    var settings = Store.getSettings();
    var dot = document.getElementById('sidebarSyncDot');
    var label = document.getElementById('sidebarSyncLabel');
    if (!dot || !label) return;
    if (settings.appsScriptUrl) {
      dot.className = 'sync-dot online';
      label.textContent = settings.autoSync ? 'Google Sheets Auto-Sync' : 'Google Sheets Connected';
    } else {
      dot.className = 'sync-dot local';
      label.textContent = 'Local Browser Storage';
    }
  }

  function showLockScreen(errorMessage) {
    var shell = document.getElementById('appShell');
    var lockScreen = document.getElementById('lockScreen');
    var errEl = document.getElementById('lockErrorMsg');
    var pwdInput = document.getElementById('lockPasswordInput');
    if (shell) shell.classList.add('locked');
    if (lockScreen) lockScreen.style.display = 'flex';
    if (pwdInput) {
      pwdInput.value = '';
      pwdInput.type = 'password';
    }
    var toggleBtn = document.getElementById('btnToggleLockPwd');
    if (toggleBtn) toggleBtn.textContent = 'Show';
    if (errEl) {
      if (errorMessage) {
        errEl.textContent = errorMessage;
        errEl.style.display = 'block';
      } else {
        errEl.textContent = '';
        errEl.style.display = 'none';
      }
    }
    if (pwdInput) pwdInput.focus();
  }

  function unlockAppUI() {
    var shell = document.getElementById('appShell');
    var lockScreen = document.getElementById('lockScreen');
    if (lockScreen) lockScreen.style.display = 'none';
    if (shell) shell.classList.remove('locked');
    setActiveView(uiState.activeView || 'dashboard');
  }

  function maybeAutoSync() {
    var settings = Store.getSettings();
    if (settings.appsScriptUrl && settings.autoSync) {
      Store.pushToGoogleSheets().then(function () {
        updateSyncStatusBadge();
      }).catch(function (err) {
        if (err && err.unauthorized) {
          Store.clearAuthPassword();
          showLockScreen('Session expired or password changed. Please unlock again.');
          return;
        }
        showToast('Auto-sync failed: ' + err.message, 'warning');
      });
    }
  }

  function getStatusBadge(status) {
    if (status === 'Fully Paid') return '<span class="badge badge-paid">Fully Paid</span>';
    if (status === 'Value Needed') return '<span class="badge badge-danger">Set Total Value</span>';
    if (status === 'In Progress') return '<span class="badge badge-pending">Pending Balance</span>';
    return '<span class="badge badge-neutral">Not Started</span>';
  }

  function renderCurrentView() {
    updateSyncStatusBadge();
    if (uiState.activeView === 'dashboard') renderDashboard();
    else if (uiState.activeView === 'assets') renderAssetsView();
    else if (uiState.activeView === 'transactions') renderTransactionsView();
    else if (uiState.activeView === 'reports') renderReportsView();
    else if (uiState.activeView === 'whatsapp') renderWhatsAppView();
    else if (uiState.activeView === 'sheets') renderSheetsView();
  }

  // ==================== DASHBOARD ====================
  function renderDashboard() {
    var settings = Store.getSettings();
    var summary = Store.getPortfolioSummary();
    var trends = Store.getMonthlyTrends();

    document.getElementById('dashTotalValue').textContent = formatCurrency(summary.totalValue);
    document.getElementById('dashAssetCount').textContent = summary.assetCount + ' Plot(s) / Asset(s)';
    document.getElementById('dashTotalPaid').textContent = formatCurrency(summary.totalPaid);
    document.getElementById('dashPercentPaid').textContent = summary.percentPaid + '% of Total Value';
    document.getElementById('dashTotalPending').textContent = formatCurrency(summary.totalPending);
    document.getElementById('dashTxnCount').textContent = summary.transactionCount + ' Payment(s)';
    document.getElementById('dashBankCash').textContent = formatCurrency(summary.paidBank) + ' / ' + formatCurrency(summary.paidCash);

    var totalPaidMode = summary.paidBank + summary.paidCash;
    var bankPct = totalPaidMode > 0 ? Math.round((summary.paidBank / totalPaidMode) * 100) : 0;
    document.getElementById('dashBankCashSplit').textContent = totalPaidMode > 0 ? (bankPct + '% Bank • ' + (100 - bankPct) + '% Cash') : 'No payments yet';

    // Plot cards
    var grid = document.getElementById('dashPlotsGrid');
    if (summary.assetMetrics.length === 0) {
      grid.innerHTML = '<div class="card empty-state" style="grid-column:1/-1;"><strong>No Plots or Assets Yet</strong>Click "+ Add Plot / Asset" above to create your first plot and set its Total Value.</div>';
    } else {
      grid.innerHTML = summary.assetMetrics.map(function (m) {
        var totalVal = m.totalValue;
        var bankW = totalVal > 0 ? Math.min(100, (m.paidBank / totalVal) * 100) : 0;
        var cashW = totalVal > 0 ? Math.min(100 - bankW, (m.paidCash / totalVal) * 100) : 0;
        var pendingText = totalVal > 0 ? formatCurrency(m.pending) : 'Set Value';
        return (
          '<div class="plot-card">' +
            '<div class="plot-card-head">' +
              '<div>' +
                '<h4 class="plot-card-title">' + escapeHtml(m.asset.name) + '</h4>' +
                '<div class="plot-card-sub">' + escapeHtml(m.asset.category) + (m.asset.seller ? ' • Seller: ' + escapeHtml(m.asset.seller) : '') + '</div>' +
              '</div>' +
              getStatusBadge(m.status) +
            '</div>' +
            '<div class="plot-stats-row">' +
              '<div class="plot-stat-item"><span>Total Value</span><strong class="num">' + (totalVal > 0 ? formatCurrency(totalVal) : 'Not Set') + '</strong></div>' +
              '<div class="plot-stat-item"><span>Paid (' + m.paymentCount + ')</span><strong class="num" style="color:var(--primary);">' + formatCurrency(m.totalPaid) + '</strong></div>' +
              '<div class="plot-stat-item"><span>Pending</span><strong class="num" style="color:var(--pending);">' + pendingText + '</strong></div>' +
            '</div>' +
            '<div class="progress-wrap">' +
              '<div class="progress-labels"><span>Completion</span><span class="num">' + (totalVal > 0 ? m.percentPaid + '%' : '—') + '</span></div>' +
              '<div class="progress-track">' +
                '<div class="progress-fill-bank" style="width:' + bankW + '%"></div>' +
                '<div class="progress-fill-cash" style="width:' + cashW + '%"></div>' +
              '</div>' +
            '</div>' +
            '<div class="plot-mode-splits">' +
              '<span class="badge badge-bank num">Bank: ' + formatCurrency(m.paidBank) + '</span>' +
              '<span class="badge badge-cash num">Cash: ' + formatCurrency(m.paidCash) + '</span>' +
            '</div>' +
            '<div class="plot-card-actions">' +
              '<button type="button" class="btn btn-primary btn-sm" data-action="pay-asset" data-id="' + escapeHtml(m.asset.id) + '">+ Pay</button>' +
              '<button type="button" class="btn btn-secondary btn-sm" data-action="edit-asset" data-id="' + escapeHtml(m.asset.id) + '">Edit</button>' +
              '<button type="button" class="btn btn-whatsapp btn-sm" data-action="wa-asset" data-id="' + escapeHtml(m.asset.id) + '">WhatsApp PDF</button>' +
            '</div>' +
          '</div>'
        );
      }).join('');
    }

    // Charts
    Charts.renderPaidVsPendingChart('dashPaidPendingChart', summary.assetMetrics, settings);
    Charts.renderPaymentModeChart('dashModeChart', summary.paidBank, summary.paidCash, settings);
    Charts.renderMonthlyTrendChart('dashTrendChart', trends, settings);

    // Recent Transactions
    var recent = Store.getFilteredTransactions({ sortBy: 'date-desc' }).slice(0, 6);
    var assetMap = {};
    Store.getAssets().forEach(function (a) { assetMap[a.id] = a.name; });
    var tbody = document.getElementById('dashRecentTxnsBody');
    if (recent.length === 0) {
      tbody.innerHTML = '<tr><td colspan="6" class="empty-state">No payments recorded yet. Click "+ Record Payment" to add your first entry.</td></tr>';
    } else {
      tbody.innerHTML = recent.map(function (t) {
        var modeBadge = t.paymentType === 'Bank'
          ? '<span class="badge badge-bank">Bank</span>'
          : '<span class="badge badge-cash">Cash</span>';
        return (
          '<tr>' +
            '<td>' + escapeHtml(formatDate(t.date)) + '</td>' +
            '<td><strong>' + escapeHtml(assetMap[t.assetId] || 'Unknown') + '</strong></td>' +
            '<td>' + modeBadge + (t.reference ? ' <small style="color:var(--text-muted);">' + escapeHtml(t.reference) + '</small>' : '') + '</td>' +
            '<td>' + escapeHtml(t.remark || '—') + '</td>' +
            '<td class="num"><strong>' + formatCurrency(t.amount) + '</strong></td>' +
            '<td class="num"><div class="row-actions">' +
              '<button type="button" class="btn btn-secondary btn-sm" data-action="edit-txn" data-id="' + escapeHtml(t.id) + '">Edit</button>' +
              '<button type="button" class="btn btn-danger-soft btn-sm" data-action="del-txn" data-id="' + escapeHtml(t.id) + '">Delete</button>' +
            '</div></td>' +
          '</tr>'
        );
      }).join('');
    }
  }

  // ==================== PLOTS & ASSETS ====================
  function renderAssetsView() {
    var assets = Store.getAssets();
    var needsValue = assets.filter(function (a) { return a.totalValue <= 0; });
    var banner = document.getElementById('assetsValueAlert');
    if (needsValue.length > 0) {
      banner.style.display = 'flex';
      document.getElementById('assetsValueAlertText').textContent =
        needsValue.length + ' plot(s) have Total Value set to 0 (' + needsValue.map(function (a) { return a.name; }).join(', ') + '). Set Total Value to calculate pending balance.';
    } else {
      banner.style.display = 'none';
    }

    var search = uiState.assetSearch.trim().toLowerCase();
    var cat = uiState.assetCategory;

    var filtered = assets.filter(function (a) {
      if (cat !== 'All' && a.category !== cat) return false;
      if (search) {
        var hay = (a.name + ' ' + a.seller + ' ' + a.location + ' ' + a.notes).toLowerCase();
        if (hay.indexOf(search) === -1) return false;
      }
      return true;
    });

    var grid = document.getElementById('assetsManageGrid');
    if (filtered.length === 0) {
      grid.innerHTML = '<div class="card empty-state" style="grid-column:1/-1;"><strong>No matching plots or assets</strong>Try clearing your search or add a new plot/asset.</div>';
      return;
    }

    grid.innerHTML = filtered.map(function (a) {
      var m = Store.getAssetMetrics(a.id);
      var bankW = m.totalValue > 0 ? Math.min(100, (m.paidBank / m.totalValue) * 100) : 0;
      var cashW = m.totalValue > 0 ? Math.min(100 - bankW, (m.paidCash / m.totalValue) * 100) : 0;
      return (
        '<div class="plot-card">' +
          '<div class="plot-card-head">' +
            '<div>' +
              '<h4 class="plot-card-title">' + escapeHtml(a.name) + '</h4>' +
              '<div class="plot-card-sub">' + escapeHtml(a.category) + (a.location ? ' • ' + escapeHtml(a.location) : '') + '</div>' +
            '</div>' +
            getStatusBadge(m.status) +
          '</div>' +
          '<div style="font-size:12.5px;color:var(--text-secondary);">' +
            '<div><strong>Seller:</strong> ' + escapeHtml(a.seller || 'Not specified') + '</div>' +
            '<div><strong>Purchase Date:</strong> ' + (a.purchaseDate ? escapeHtml(formatDate(a.purchaseDate)) : 'Not specified') + '</div>' +
            (a.notes ? '<div style="margin-top:4px;color:var(--text-muted);">' + escapeHtml(a.notes) + '</div>' : '') +
          '</div>' +
          '<div class="plot-stats-row">' +
            '<div class="plot-stat-item"><span>Total Value</span><strong class="num">' + (m.totalValue > 0 ? formatCurrency(m.totalValue) : 'Not Set') + '</strong></div>' +
            '<div class="plot-stat-item"><span>Total Paid</span><strong class="num" style="color:var(--primary);">' + formatCurrency(m.totalPaid) + '</strong></div>' +
            '<div class="plot-stat-item"><span>Pending</span><strong class="num" style="color:var(--pending);">' + (m.totalValue > 0 ? formatCurrency(m.pending) : '—') + '</strong></div>' +
          '</div>' +
          '<div class="progress-wrap">' +
            '<div class="progress-labels"><span>' + m.paymentCount + ' payment(s)</span><span class="num">' + (m.totalValue > 0 ? m.percentPaid + '%' : 'Set Value') + '</span></div>' +
            '<div class="progress-track">' +
              '<div class="progress-fill-bank" style="width:' + bankW + '%"></div>' +
              '<div class="progress-fill-cash" style="width:' + cashW + '%"></div>' +
            '</div>' +
          '</div>' +
          '<div class="plot-mode-splits">' +
            '<span class="badge badge-bank num">Bank: ' + formatCurrency(m.paidBank) + '</span>' +
            '<span class="badge badge-cash num">Cash: ' + formatCurrency(m.paidCash) + '</span>' +
          '</div>' +
          '<div class="plot-card-actions">' +
            '<button type="button" class="btn btn-primary btn-sm" data-action="pay-asset" data-id="' + escapeHtml(a.id) + '">+ Payment</button>' +
            '<button type="button" class="btn btn-secondary btn-sm" data-action="edit-asset" data-id="' + escapeHtml(a.id) + '">Edit</button>' +
            '<button type="button" class="btn btn-whatsapp btn-sm" data-action="wa-asset" data-id="' + escapeHtml(a.id) + '">PDF / WA</button>' +
            '<button type="button" class="btn btn-danger-soft btn-sm" data-action="del-asset" data-id="' + escapeHtml(a.id) + '">Delete</button>' +
          '</div>' +
        '</div>'
      );
    }).join('');
  }

  // ==================== TRANSACTIONS ====================
  function populateTxnFilterAssetSelect() {
    var sel = document.getElementById('txnFilterAsset');
    if (!sel) return;
    var current = uiState.txnFilters.assetId;
    var opts = '<option value="All">All Plots / Assets</option>' +
      Store.getAssets().map(function (a) {
        return '<option value="' + escapeHtml(a.id) + '"' + (current === a.id ? ' selected' : '') + '>' + escapeHtml(a.name) + '</option>';
      }).join('');
    sel.innerHTML = opts;
  }

  function renderTransactionsView() {
    populateTxnFilterAssetSelect();

    var filters = {
      assetIds: uiState.txnFilters.assetId !== 'All' ? [uiState.txnFilters.assetId] : null,
      paymentType: uiState.txnFilters.paymentType,
      dateFrom: uiState.txnFilters.dateFrom,
      dateTo: uiState.txnFilters.dateTo,
      search: uiState.txnFilters.search,
      sortBy: uiState.txnFilters.sortBy
    };

    var txns = Store.getFilteredTransactions(filters);
    var assetMap = {};
    Store.getAssets().forEach(function (a) { assetMap[a.id] = a.name; });

    var totalAmt = 0;
    var bankAmt = 0;
    var cashAmt = 0;
    txns.forEach(function (t) {
      totalAmt += t.amount;
      if (t.paymentType === 'Bank') bankAmt += t.amount;
      else cashAmt += t.amount;
    });

    document.getElementById('txnSummaryCount').textContent = txns.length + ' payment(s)';
    document.getElementById('txnSummaryTotal').textContent = formatCurrency(totalAmt);
    document.getElementById('txnSummaryBank').textContent = formatCurrency(bankAmt);
    document.getElementById('txnSummaryCash').textContent = formatCurrency(cashAmt);

    var tbody = document.getElementById('txnsTableBody');
    if (txns.length === 0) {
      tbody.innerHTML = '<tr><td colspan="7" class="empty-state">No transactions match the current filters.</td></tr>';
      return;
    }

    tbody.innerHTML = txns.map(function (t) {
      var modeBadge = t.paymentType === 'Bank'
        ? '<span class="badge badge-bank">Bank</span>'
        : '<span class="badge badge-cash">Cash</span>';
      return (
        '<tr>' +
          '<td>' + escapeHtml(formatDate(t.date)) + '</td>' +
          '<td><strong>' + escapeHtml(assetMap[t.assetId] || 'Unknown') + '</strong></td>' +
          '<td>' + modeBadge + '</td>' +
          '<td>' + escapeHtml(t.reference || '—') + '</td>' +
          '<td>' + escapeHtml(t.remark || '—') + '</td>' +
          '<td class="num"><strong>' + formatCurrency(t.amount) + '</strong></td>' +
          '<td class="num"><div class="row-actions">' +
            '<button type="button" class="btn btn-secondary btn-sm" data-action="edit-txn" data-id="' + escapeHtml(t.id) + '">Edit</button>' +
            '<button type="button" class="btn btn-danger-soft btn-sm" data-action="del-txn" data-id="' + escapeHtml(t.id) + '">Delete</button>' +
          '</div></td>' +
        '</tr>'
      );
    }).join('');
  }

  // ==================== REPORTS & ANALYTICS ====================
  function renderReportsView() {
    var settings = Store.getSettings();
    var allAssets = Store.getAssets();

    // Render plot filter chips
    var chipWrap = document.getElementById('reportPlotChips');
    var allActive = uiState.reportAssetIds.length === 0;
    var chipsHtml = '<button type="button" class="filter-chip' + (allActive ? ' active' : '') + '" data-report-plot="ALL">All Plots (' + allAssets.length + ')</button>';
    allAssets.forEach(function (a) {
      var isActive = uiState.reportAssetIds.indexOf(a.id) !== -1;
      chipsHtml += '<button type="button" class="filter-chip' + (isActive ? ' active' : '') + '" data-report-plot="' + escapeHtml(a.id) + '">' + escapeHtml(a.name) + '</button>';
    });
    chipWrap.innerHTML = chipsHtml;

    var selectedIds = uiState.reportAssetIds.length ? uiState.reportAssetIds : null;
    var txnFilters = {
      dateFrom: uiState.reportDateFrom,
      dateTo: uiState.reportDateTo
    };

    var summary = Store.getPortfolioSummary(selectedIds, txnFilters);
    var trends = Store.getMonthlyTrends(selectedIds, txnFilters);

    // Smart Insights
    var highestPending = null;
    var nearestComplete = null;
    summary.assetMetrics.forEach(function (m) {
      if (m.pending > 0 && (!highestPending || m.pending > highestPending.pending)) {
        highestPending = m;
      }
      if (m.totalValue > 0 && m.pending > 0 && (!nearestComplete || m.percentPaid > nearestComplete.percentPaid)) {
        nearestComplete = m;
      }
    });

    document.getElementById('insightHighestPendingName').textContent = highestPending ? highestPending.asset.name : 'All Settled';
    document.getElementById('insightHighestPendingVal').textContent = highestPending ? formatCurrency(highestPending.pending) + ' pending' : 'No pending dues';

    document.getElementById('insightNearestName').textContent = nearestComplete ? nearestComplete.asset.name : (summary.assetCount ? 'Completed' : '—');
    document.getElementById('insightNearestVal').textContent = nearestComplete ? nearestComplete.percentPaid + '% paid' : '—';

    var totalPaidMode = summary.paidBank + summary.paidCash;
    var bankShare = totalPaidMode > 0 ? Math.round((summary.paidBank / totalPaidMode) * 100) : 0;
    document.getElementById('insightBankRatio').textContent = totalPaidMode > 0 ? (bankShare + '% Bank / ' + (100 - bankShare) + '% Cash') : 'No payments';
    document.getElementById('insightBankRatioSub').textContent = formatCurrency(summary.paidBank) + ' Bank';

    var avgTxn = summary.transactionCount > 0 ? summary.totalPaid / summary.transactionCount : 0;
    document.getElementById('insightAvgPayment').textContent = formatCurrency(avgTxn);
    document.getElementById('insightAvgSub').textContent = summary.transactionCount + ' payment(s) in range';

    // Charts
    Charts.renderPaidVsPendingChart('repPaidPendingChart', summary.assetMetrics, settings);
    Charts.renderMonthlyTrendChart('repTrendChart', trends, settings);
    Charts.renderPaymentModeChart('repModeChart', summary.paidBank, summary.paidCash, settings);
    Charts.renderAssetValueShareChart('repShareChart', summary.assetMetrics, settings);

    // Plot-wise financial summary table
    var sumBody = document.getElementById('repSummaryTableBody');
    var sumFoot = document.getElementById('repSummaryTableFoot');
    if (summary.assetMetrics.length === 0) {
      sumBody.innerHTML = '<tr><td colspan="8" class="empty-state">No plots selected.</td></tr>';
      sumFoot.innerHTML = '';
    } else {
      sumBody.innerHTML = summary.assetMetrics.map(function (m) {
        return (
          '<tr>' +
            '<td><strong>' + escapeHtml(m.asset.name) + '</strong><br><small style="color:var(--text-muted);">' + escapeHtml(m.asset.seller || '—') + '</small></td>' +
            '<td class="num">' + (m.totalValue > 0 ? formatCurrency(m.totalValue) : '<span class="badge badge-danger">Not Set</span>') + '</td>' +
            '<td class="num">' + formatCurrency(m.paidBank) + '</td>' +
            '<td class="num">' + formatCurrency(m.paidCash) + '</td>' +
            '<td class="num" style="color:var(--primary);font-weight:700;">' + formatCurrency(m.totalPaid) + '</td>' +
            '<td class="num" style="color:var(--pending);font-weight:700;">' + (m.totalValue > 0 ? formatCurrency(m.pending) : '—') + '</td>' +
            '<td class="num">' + (m.totalValue > 0 ? m.percentPaid + '%' : '—') + '</td>' +
            '<td>' + getStatusBadge(m.status) + '</td>' +
          '</tr>'
        );
      }).join('');

      sumFoot.innerHTML = (
        '<tr>' +
          '<td>GRAND TOTAL (' + summary.assetCount + ' Plot/s)</td>' +
          '<td class="num">' + formatCurrency(summary.totalValue) + '</td>' +
          '<td class="num">' + formatCurrency(summary.paidBank) + '</td>' +
          '<td class="num">' + formatCurrency(summary.paidCash) + '</td>' +
          '<td class="num">' + formatCurrency(summary.totalPaid) + '</td>' +
          '<td class="num">' + formatCurrency(summary.totalPending) + '</td>' +
          '<td class="num">' + summary.percentPaid + '%</td>' +
          '<td></td>' +
        '</tr>'
      );
    }

    // Monthly breakdown table
    var monBody = document.getElementById('repMonthlyTableBody');
    if (trends.length === 0) {
      monBody.innerHTML = '<tr><td colspan="5" class="empty-state">No payments found in the selected range.</td></tr>';
    } else {
      monBody.innerHTML = trends.map(function (tr) {
        return (
          '<tr>' +
            '<td><strong>' + escapeHtml(tr.label) + '</strong></td>' +
            '<td class="num">' + tr.count + '</td>' +
            '<td class="num">' + formatCurrency(tr.bank) + '</td>' +
            '<td class="num">' + formatCurrency(tr.cash) + '</td>' +
            '<td class="num"><strong>' + formatCurrency(tr.total) + '</strong></td>' +
          '</tr>'
        );
      }).join('');
    }
  }

  // ==================== WHATSAPP & PDF CENTER ====================
  function ensureWaSelectionDefaults() {
    var allIds = Store.getAssets().map(function (a) { return a.id; });
    // Keep only existing ids
    uiState.waSelectedAssetIds = uiState.waSelectedAssetIds.filter(function (id) {
      return allIds.indexOf(id) !== -1;
    });
    if (uiState.waSelectedAssetIds.length === 0 && allIds.length > 0) {
      uiState.waSelectedAssetIds = allIds.slice();
    }
  }

  function applyWaDatePreset(preset) {
    uiState.waDatePreset = preset;
    var today = new Date();
    var toStr = today.toISOString().slice(0, 10);
    if (preset === 'all') {
      uiState.waDateFrom = '';
      uiState.waDateTo = '';
    } else if (preset === 'month') {
      uiState.waDateFrom = toStr.slice(0, 8) + '01';
      uiState.waDateTo = toStr;
    } else if (preset === '3months') {
      var d3 = new Date(today.getFullYear(), today.getMonth() - 2, 1);
      uiState.waDateFrom = d3.toISOString().slice(0, 10);
      uiState.waDateTo = toStr;
    }
    document.getElementById('waDateFrom').value = uiState.waDateFrom;
    document.getElementById('waDateTo').value = uiState.waDateTo;
  }

  function getWaOptions() {
    return {
      assetIds: uiState.waSelectedAssetIds.slice(),
      dateFrom: uiState.waDateFrom,
      dateTo: uiState.waDateTo,
      paymentType: uiState.waPaymentType,
      includeLedger: uiState.waIncludeLedger,
      customNote: uiState.waCustomNote
    };
  }

  function renderWhatsAppView() {
    var assets = Store.getAssets();
    ensureWaSelectionDefaults();

    var phoneInput = document.getElementById('waPhoneInput');
    if (phoneInput && !phoneInput.value && Store.getSettings().defaultWhatsApp) {
      phoneInput.value = Store.getSettings().defaultWhatsApp;
      uiState.waPhone = phoneInput.value;
    }

    var picker = document.getElementById('waPlotPickerGrid');
    if (assets.length === 0) {
      picker.innerHTML = '<div class="empty-state" style="grid-column:1/-1;">Add at least one plot or asset first.</div>';
    } else {
      picker.innerHTML = assets.map(function (a) {
        var m = Store.getAssetMetrics(a.id);
        var selected = uiState.waSelectedAssetIds.indexOf(a.id) !== -1;
        return (
          '<button type="button" class="plot-pick-card' + (selected ? ' selected' : '') + '" data-wa-pick="' + escapeHtml(a.id) + '">' +
            '<span class="pick-check">' + (selected ? '&#10003;' : '') + '</span>' +
            '<span class="pick-info">' +
              '<strong>' + escapeHtml(a.name) + '</strong>' +
              '<span>Paid: ' + formatCurrency(m.totalPaid) + ' • Pending: ' + (m.totalValue > 0 ? formatCurrency(m.pending) : 'Not Set') + '</span>' +
            '</span>' +
          '</button>'
        );
      }).join('');
    }

    updateWaSummaryPreview();
  }

  function updateWaSummaryPreview() {
    var previewBox = document.getElementById('waMessagePreview');
    var countEl = document.getElementById('waSelCount');
    var valEl = document.getElementById('waSelValue');
    var paidEl = document.getElementById('waSelPaid');
    var pendEl = document.getElementById('waSelPending');

    if (uiState.waSelectedAssetIds.length === 0) {
      countEl.textContent = '0 plots';
      valEl.textContent = formatCurrency(0);
      paidEl.textContent = formatCurrency(0);
      pendEl.textContent = formatCurrency(0);
      previewBox.textContent = 'Select at least one plot above to preview the statement and WhatsApp message.';
      return;
    }

    var opts = getWaOptions();
    var summary = Store.getPortfolioSummary(opts.assetIds, {
      paymentType: opts.paymentType,
      dateFrom: opts.dateFrom,
      dateTo: opts.dateTo
    });

    countEl.textContent = summary.assetCount + ' plot(s) • ' + summary.transactionCount + ' txn(s)';
    valEl.textContent = formatCurrency(summary.totalValue);
    paidEl.textContent = formatCurrency(summary.totalPaid);
    pendEl.textContent = formatCurrency(summary.totalPending);

    var filterParts = [];
    if (opts.paymentType && opts.paymentType !== 'All') filterParts.push('Mode: ' + opts.paymentType);
    if (opts.dateFrom || opts.dateTo) filterParts.push('Period: ' + (opts.dateFrom || 'Start') + ' to ' + (opts.dateTo || 'Today'));

    previewBox.textContent = PdfWa.formatWhatsAppMessage({
      summary: summary,
      customNote: opts.customNote,
      filterDesc: filterParts.join(' | ')
    });
  }

  // ==================== GOOGLE SHEETS & SETTINGS ====================
  function renderSheetsView() {
    var settings = Store.getSettings();
    document.getElementById('cfgAppsScriptUrl').value = settings.appsScriptUrl || '';
    document.getElementById('cfgOwnerTitle').value = settings.ownerTitle || 'Plot & Asset Payment Ledger';
    document.getElementById('cfgCurrency').value = settings.currency || 'INR';
    document.getElementById('cfgDefaultWa').value = settings.defaultWhatsApp || '';
    document.getElementById('cfgAutoSync').checked = !!settings.autoSync;

    var syncMeta = document.getElementById('cfgLastSynced');
    syncMeta.textContent = settings.lastSyncedAt
      ? 'Last synced: ' + new Date(settings.lastSyncedAt).toLocaleString()
      : 'Not synced with Google Sheets yet (data is safely saved in your browser).';
  }

  // ==================== MODALS: ASSET & TRANSACTION ====================
  function openAssetModal(assetId) {
    uiState.editingAssetId = assetId || null;
    var title = document.getElementById('assetModalTitle');
    var form = document.getElementById('assetForm');
    form.reset();

    if (assetId) {
      var a = Store.getAssetById(assetId);
      if (!a) return;
      title.textContent = 'Edit Plot / Asset';
      document.getElementById('assetNameInput').value = a.name;
      document.getElementById('assetCategoryInput').value = a.category || 'Plot';
      document.getElementById('assetValueInput').value = a.totalValue || '';
      document.getElementById('assetSellerInput').value = a.seller || '';
      document.getElementById('assetLocationInput').value = a.location || '';
      document.getElementById('assetDateInput').value = a.purchaseDate || '';
      document.getElementById('assetNotesInput').value = a.notes || '';
    } else {
      title.textContent = 'Add New Plot / Asset';
      document.getElementById('assetCategoryInput').value = 'Plot';
      document.getElementById('assetDateInput').value = new Date().toISOString().slice(0, 10);
    }
    openModal('assetModal');
  }

  function updatePaymentTypeToggle(type) {
    var hidden = document.getElementById('txnModeInput');
    hidden.value = type;
    var bankBtn = document.getElementById('btnModeBank');
    var cashBtn = document.getElementById('btnModeCash');
    bankBtn.className = 'seg-btn' + (type === 'Bank' ? ' active-bank' : '');
    cashBtn.className = 'seg-btn' + (type === 'Cash' ? ' active-cash' : '');
    var refLabel = document.getElementById('txnRefLabel');
    refLabel.textContent = type === 'Bank' ? 'Bank / UTR / Cheque Reference' : 'Receipt / Voucher No. (Optional)';
  }

  function updateTxnPendingHelper() {
    var assetId = document.getElementById('txnAssetInput').value;
    var helper = document.getElementById('txnPendingHelper');
    var m = Store.getAssetMetrics(assetId);
    if (!m) {
      helper.style.display = 'none';
      return;
    }
    helper.style.display = 'flex';
    var infoSpan = document.getElementById('txnPendingInfo');
    var fillBtn = document.getElementById('btnFillPending');
    if (m.totalValue > 0) {
      infoSpan.innerHTML = 'Total: <strong>' + formatCurrency(m.totalValue) + '</strong> &bull; Paid: <strong>' + formatCurrency(m.totalPaid) + '</strong> &bull; Pending: <strong style="color:var(--pending);">' + formatCurrency(m.pending) + '</strong>';
      fillBtn.style.display = m.pending > 0 ? 'inline-flex' : 'none';
      fillBtn.setAttribute('data-pending-amount', String(m.pending));
    } else {
      infoSpan.innerHTML = 'Paid so far: <strong>' + formatCurrency(m.totalPaid) + '</strong> &bull; <span style="color:var(--pending);">Total Value not set yet</span>';
      fillBtn.style.display = 'none';
    }
  }

  function openTxnModal(txnId, preselectedAssetId) {
    var assets = Store.getAssets();
    if (assets.length === 0) {
      showToast('Please add a Plot or Asset first before recording a payment.', 'warning');
      openAssetModal(null);
      return;
    }

    uiState.editingTxnId = txnId || null;
    var title = document.getElementById('txnModalTitle');
    var form = document.getElementById('txnForm');
    form.reset();

    var assetSel = document.getElementById('txnAssetInput');
    assetSel.innerHTML = assets.map(function (a) {
      return '<option value="' + escapeHtml(a.id) + '">' + escapeHtml(a.name) + '</option>';
    }).join('');

    if (txnId) {
      var t = Store.getTransactionById(txnId);
      if (!t) return;
      title.textContent = 'Edit Payment Entry';
      assetSel.value = t.assetId;
      document.getElementById('txnDateInput').value = t.date;
      document.getElementById('txnAmountInput').value = t.amount;
      updatePaymentTypeToggle(t.paymentType || 'Bank');
      document.getElementById('txnRefInput').value = t.reference || '';
      document.getElementById('txnRemarkInput').value = t.remark || '';
    } else {
      title.textContent = 'Record Plot Payment';
      if (preselectedAssetId) assetSel.value = preselectedAssetId;
      document.getElementById('txnDateInput').value = new Date().toISOString().slice(0, 10);
      updatePaymentTypeToggle('Bank');
    }

    updateTxnPendingHelper();
    openModal('txnModal');
  }

  function requestDelete(type, id) {
    uiState.pendingDelete = { type: type, id: id };
    var msgEl = document.getElementById('confirmDeleteMessage');
    if (type === 'asset') {
      var a = Store.getAssetById(id);
      var m = Store.getAssetMetrics(id);
      msgEl.textContent = 'Delete "' + (a ? a.name : 'this plot') + '"? This will also permanently remove ' + (m ? m.paymentCount : 0) + ' linked payment transaction(s).';
    } else {
      var t = Store.getTransactionById(id);
      var asset = t ? Store.getAssetById(t.assetId) : null;
      msgEl.textContent = 'Delete payment of ' + (t ? formatCurrency(t.amount) : '') + ' for ' + (asset ? asset.name : 'this plot') + ' dated ' + (t ? formatDate(t.date) : '') + '?';
    }
    openModal('confirmDeleteModal');
  }

  function previewPdfOptions(options) {
    try {
      var result = PdfWa.buildStatementPdf(options);
      if (result.offlineFallback) {
        showToast('jsPDF library is unavailable offline — opening print dialog instead.', 'warning');
        global.print();
        return;
      }
      if (uiState.lastPdfBlobUrl) URL.revokeObjectURL(uiState.lastPdfBlobUrl);
      uiState.lastPdfBlobUrl = URL.createObjectURL(result.blob);
      document.getElementById('pdfPreviewTitle').textContent = result.filename;
      document.getElementById('pdfPreviewFrame').src = uiState.lastPdfBlobUrl;
      document.getElementById('btnPreviewDownload').onclick = function () {
        PdfWa.downloadPdf(options);
      };
      document.getElementById('btnPreviewSendWa').onclick = function () {
        PdfWa.shareViaWhatsApp(options, uiState.waPhone).then(handleWaShareResult);
      };
      openModal('pdfPreviewModal');
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  function handleWaShareResult(res) {
    if (!res) return;
    if (res.mode === 'native-share') {
      showToast('PDF shared directly via system share sheet!');
    } else if (res.mode === 'desktop-fallback') {
      showToast('PDF "' + res.filename + '" downloaded & WhatsApp opened! Attach/drop the downloaded PDF into the chat.');
    } else if (res.mode === 'offline-text-only') {
      showToast('WhatsApp opened with text summary (PDF library unavailable offline).', 'warning');
    }
  }

  // ==================== EVENT WIRING ====================
  function bindEvents() {
    // Lock Screen & Lock Button
    document.getElementById('btnToggleLockPwd').addEventListener('click', function () {
      var input = document.getElementById('lockPasswordInput');
      var isHidden = input.type === 'password';
      input.type = isHidden ? 'text' : 'password';
      this.textContent = isHidden ? 'Hide' : 'Show';
    });

    document.getElementById('lockForm').addEventListener('submit', function (e) {
      e.preventDefault();
      var pwd = document.getElementById('lockPasswordInput').value;
      var remember = document.getElementById('lockRememberCheck').checked;
      var submitBtn = document.getElementById('btnUnlockSubmit');
      var errEl = document.getElementById('lockErrorMsg');

      errEl.style.display = 'none';
      submitBtn.disabled = true;
      submitBtn.textContent = 'Verifying...';

      Store.verifyAndUnlock(pwd, remember).then(function () {
        submitBtn.disabled = false;
        submitBtn.textContent = 'Unlock Ledger';
        unlockAppUI();
        showToast('Ledger unlocked.');
      }).catch(function (err) {
        submitBtn.disabled = false;
        submitBtn.textContent = 'Unlock Ledger';
        errEl.textContent = (err && err.unauthorized)
          ? 'Incorrect password. Please try again.'
          : 'Could not verify password (' + (err ? err.message : 'Network error') + '). Check your internet connection.';
        errEl.style.display = 'block';
      });
    });

    document.getElementById('btnTopLock').addEventListener('click', function () {
      Store.clearAuthPassword();
      showLockScreen('');
      showToast('Ledger locked.');
    });

    // Sidebar navigation
    document.querySelectorAll('.nav-item[data-view]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        setActiveView(btn.getAttribute('data-view'));
      });
    });

    // Mobile drawer
    document.getElementById('mobileMenuBtn').addEventListener('click', function () {
      document.getElementById('sidebar').classList.add('open');
      document.getElementById('sidebarBackdrop').classList.add('open');
    });
    document.getElementById('sidebarBackdrop').addEventListener('click', function () {
      document.getElementById('sidebar').classList.remove('open');
      document.getElementById('sidebarBackdrop').classList.remove('open');
    });

    // Topbar & Quick Actions
    document.getElementById('btnTopAddTxn').addEventListener('click', function () { openTxnModal(null, null); });
    document.getElementById('btnTopAddAsset').addEventListener('click', function () { openAssetModal(null); });
    document.getElementById('btnDashAddPlot').addEventListener('click', function () { openAssetModal(null); });
    document.getElementById('btnDashRecordPay').addEventListener('click', function () { openTxnModal(null, null); });
    document.getElementById('btnDashOpenWa').addEventListener('click', function () { setActiveView('whatsapp'); });
    document.getElementById('btnDashViewAllTxns').addEventListener('click', function () { setActiveView('transactions'); });

    document.getElementById('btnAssetsAddNew').addEventListener('click', function () { openAssetModal(null); });
    document.getElementById('btnTxnsAddNew').addEventListener('click', function () { openTxnModal(null, null); });

    // Modal close buttons
    document.querySelectorAll('[data-close-modal]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        closeModal(btn.getAttribute('data-close-modal'));
      });
    });
    document.querySelectorAll('.modal-overlay').forEach(function (overlay) {
      overlay.addEventListener('click', function (e) {
        if (e.target === overlay) closeModal(overlay.id);
      });
    });

    // Delegated card & table actions
    document.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-action]');
      if (!btn) return;
      var action = btn.getAttribute('data-action');
      var id = btn.getAttribute('data-id');

      if (action === 'pay-asset') openTxnModal(null, id);
      else if (action === 'edit-asset') openAssetModal(id);
      else if (action === 'del-asset') requestDelete('asset', id);
      else if (action === 'wa-asset') {
        uiState.waSelectedAssetIds = [id];
        setActiveView('whatsapp');
      } else if (action === 'edit-txn') openTxnModal(id, null);
      else if (action === 'del-txn') requestDelete('txn', id);
    });

    // Asset Form Submit
    document.getElementById('assetForm').addEventListener('submit', function (e) {
      e.preventDefault();
      var name = document.getElementById('assetNameInput').value.trim();
      if (!name) {
        showToast('Please enter a Plot or Asset name.', 'error');
        return;
      }
      var payload = {
        name: name,
        category: document.getElementById('assetCategoryInput').value,
        totalValue: Number(document.getElementById('assetValueInput').value) || 0,
        seller: document.getElementById('assetSellerInput').value.trim(),
        location: document.getElementById('assetLocationInput').value.trim(),
        purchaseDate: document.getElementById('assetDateInput').value,
        notes: document.getElementById('assetNotesInput').value.trim()
      };

      if (uiState.editingAssetId) {
        Store.updateAsset(uiState.editingAssetId, payload);
        showToast('Updated "' + payload.name + '".');
      } else {
        Store.addAsset(payload);
        showToast('Added "' + payload.name + '".');
      }
      closeModal('assetModal');
      renderCurrentView();
      maybeAutoSync();
    });

    // Transaction Form Interactions & Submit
    document.getElementById('btnModeBank').addEventListener('click', function () { updatePaymentTypeToggle('Bank'); });
    document.getElementById('btnModeCash').addEventListener('click', function () { updatePaymentTypeToggle('Cash'); });
    document.getElementById('txnAssetInput').addEventListener('change', updateTxnPendingHelper);
    document.getElementById('btnFillPending').addEventListener('click', function () {
      var amt = this.getAttribute('data-pending-amount');
      if (amt) document.getElementById('txnAmountInput').value = amt;
    });

    document.getElementById('txnForm').addEventListener('submit', function (e) {
      e.preventDefault();
      var assetId = document.getElementById('txnAssetInput').value;
      var date = document.getElementById('txnDateInput').value;
      var amount = Number(document.getElementById('txnAmountInput').value);
      var paymentType = document.getElementById('txnModeInput').value;
      var reference = document.getElementById('txnRefInput').value.trim();
      var remark = document.getElementById('txnRemarkInput').value.trim();

      if (!assetId || !date || !amount || amount <= 0) {
        showToast('Please select a plot, valid date, and amount greater than 0.', 'error');
        return;
      }

      var payload = {
        assetId: assetId,
        date: date,
        amount: amount,
        paymentType: paymentType,
        reference: reference,
        remark: remark
      };

      if (uiState.editingTxnId) {
        Store.updateTransaction(uiState.editingTxnId, payload);
        showToast('Payment entry updated.');
      } else {
        Store.addTransaction(payload);
        showToast('Payment of ' + formatCurrency(amount) + ' (' + paymentType + ') recorded.');
      }
      closeModal('txnModal');
      renderCurrentView();
      maybeAutoSync();
    });

    // Confirm Delete
    document.getElementById('btnConfirmDelete').addEventListener('click', function () {
      if (!uiState.pendingDelete) return;
      if (uiState.pendingDelete.type === 'asset') {
        var res = Store.deleteAsset(uiState.pendingDelete.id);
        showToast('Plot deleted (' + res.removedTransactions + ' linked payment(s) removed).');
      } else {
        Store.deleteTransaction(uiState.pendingDelete.id);
        showToast('Payment transaction deleted.');
      }
      uiState.pendingDelete = null;
      closeModal('confirmDeleteModal');
      renderCurrentView();
      maybeAutoSync();
    });

    // Assets search & filter
    document.getElementById('assetSearchInput').addEventListener('input', function () {
      uiState.assetSearch = this.value;
      renderAssetsView();
    });
    document.getElementById('assetCategoryFilter').addEventListener('change', function () {
      uiState.assetCategory = this.value;
      renderAssetsView();
    });

    // Transactions filters
    document.getElementById('txnSearchInput').addEventListener('input', function () {
      uiState.txnFilters.search = this.value;
      renderTransactionsView();
    });
    document.getElementById('txnFilterAsset').addEventListener('change', function () {
      uiState.txnFilters.assetId = this.value;
      renderTransactionsView();
    });
    document.getElementById('txnFilterMode').addEventListener('change', function () {
      uiState.txnFilters.paymentType = this.value;
      renderTransactionsView();
    });
    document.getElementById('txnFilterFrom').addEventListener('change', function () {
      uiState.txnFilters.dateFrom = this.value;
      renderTransactionsView();
    });
    document.getElementById('txnFilterTo').addEventListener('change', function () {
      uiState.txnFilters.dateTo = this.value;
      renderTransactionsView();
    });
    document.getElementById('txnSortBy').addEventListener('change', function () {
      uiState.txnFilters.sortBy = this.value;
      renderTransactionsView();
    });
    document.getElementById('btnTxnResetFilters').addEventListener('click', function () {
      uiState.txnFilters = { assetId: 'All', paymentType: 'All', dateFrom: '', dateTo: '', search: '', sortBy: 'date-desc' };
      document.getElementById('txnSearchInput').value = '';
      document.getElementById('txnFilterMode').value = 'All';
      document.getElementById('txnFilterFrom').value = '';
      document.getElementById('txnFilterTo').value = '';
      document.getElementById('txnSortBy').value = 'date-desc';
      renderTransactionsView();
    });

    // Reports view interactions
    document.getElementById('reportPlotChips').addEventListener('click', function (e) {
      var chip = e.target.closest('[data-report-plot]');
      if (!chip) return;
      var val = chip.getAttribute('data-report-plot');
      if (val === 'ALL') {
        uiState.reportAssetIds = [];
      } else {
        var idx = uiState.reportAssetIds.indexOf(val);
        if (idx === -1) uiState.reportAssetIds.push(val);
        else uiState.reportAssetIds.splice(idx, 1);
      }
      renderReportsView();
    });
    document.getElementById('reportDateFrom').addEventListener('change', function () {
      uiState.reportDateFrom = this.value;
      renderReportsView();
    });
    document.getElementById('reportDateTo').addEventListener('change', function () {
      uiState.reportDateTo = this.value;
      renderReportsView();
    });
    document.getElementById('btnRepDownloadPdf').addEventListener('click', function () {
      var ids = uiState.reportAssetIds.length ? uiState.reportAssetIds : Store.getAssets().map(function (a) { return a.id; });
      if (!ids.length) { showToast('No plots available to export.', 'warning'); return; }
      var res = PdfWa.downloadPdf({ assetIds: ids, dateFrom: uiState.reportDateFrom, dateTo: uiState.reportDateTo, includeLedger: true });
      showToast('Downloaded ' + res.filename);
    });
    document.getElementById('btnRepSendWa').addEventListener('click', function () {
      var ids = uiState.reportAssetIds.length ? uiState.reportAssetIds : Store.getAssets().map(function (a) { return a.id; });
      if (!ids.length) { showToast('No plots available.', 'warning'); return; }
      uiState.waSelectedAssetIds = ids.slice();
      uiState.waDateFrom = uiState.reportDateFrom;
      uiState.waDateTo = uiState.reportDateTo;
      setActiveView('whatsapp');
    });
    document.getElementById('btnRepExportTxnsCsv').addEventListener('click', function () {
      var txns = Store.getFilteredTransactions({
        assetIds: uiState.reportAssetIds.length ? uiState.reportAssetIds : null,
        dateFrom: uiState.reportDateFrom,
        dateTo: uiState.reportDateTo,
        sortBy: 'date-asc'
      });
      triggerDownload(Store.exportTransactionsCsv(txns), 'PlotLedger_Transactions_' + new Date().toISOString().slice(0, 10) + '.csv', 'text/csv;charset=utf-8');
      showToast('Transactions CSV exported.');
    });
    document.getElementById('btnRepExportAssetsCsv').addEventListener('click', function () {
      triggerDownload(Store.exportAssetsCsv(), 'PlotLedger_Assets_' + new Date().toISOString().slice(0, 10) + '.csv', 'text/csv;charset=utf-8');
      showToast('Assets summary CSV exported.');
    });

    // WhatsApp & PDF Center
    document.getElementById('waPlotPickerGrid').addEventListener('click', function (e) {
      var card = e.target.closest('[data-wa-pick]');
      if (!card) return;
      var id = card.getAttribute('data-wa-pick');
      var idx = uiState.waSelectedAssetIds.indexOf(id);
      if (idx === -1) uiState.waSelectedAssetIds.push(id);
      else uiState.waSelectedAssetIds.splice(idx, 1);
      renderWhatsAppView();
    });
    document.getElementById('btnWaSelectAll').addEventListener('click', function () {
      uiState.waSelectedAssetIds = Store.getAssets().map(function (a) { return a.id; });
      renderWhatsAppView();
    });
    document.getElementById('btnWaSelectPending').addEventListener('click', function () {
      uiState.waSelectedAssetIds = Store.getAssets().filter(function (a) {
        var m = Store.getAssetMetrics(a.id);
        return m && (m.pending > 0 || m.totalValue <= 0);
      }).map(function (a) { return a.id; });
      renderWhatsAppView();
    });
    document.getElementById('btnWaClearSel').addEventListener('click', function () {
      uiState.waSelectedAssetIds = [];
      renderWhatsAppView();
    });
    document.getElementById('waDatePreset').addEventListener('change', function () {
      applyWaDatePreset(this.value);
      updateWaSummaryPreview();
    });
    document.getElementById('waDateFrom').addEventListener('change', function () {
      uiState.waDateFrom = this.value;
      document.getElementById('waDatePreset').value = 'custom';
      updateWaSummaryPreview();
    });
    document.getElementById('waDateTo').addEventListener('change', function () {
      uiState.waDateTo = this.value;
      document.getElementById('waDatePreset').value = 'custom';
      updateWaSummaryPreview();
    });
    document.getElementById('waModeFilter').addEventListener('change', function () {
      uiState.waPaymentType = this.value;
      updateWaSummaryPreview();
    });
    document.getElementById('waIncludeLedger').addEventListener('change', function () {
      uiState.waIncludeLedger = this.checked;
    });
    document.getElementById('waPhoneInput').addEventListener('input', function () {
      uiState.waPhone = this.value;
    });
    document.getElementById('waCustomNote').addEventListener('input', function () {
      uiState.waCustomNote = this.value;
      updateWaSummaryPreview();
    });

    document.getElementById('btnWaSendPdf').addEventListener('click', function () {
      if (!uiState.waSelectedAssetIds.length) {
        showToast('Please select at least one plot or asset.', 'warning');
        return;
      }
      try {
        PdfWa.shareViaWhatsApp(getWaOptions(), uiState.waPhone).then(handleWaShareResult);
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
    document.getElementById('btnWaPreviewPdf').addEventListener('click', function () {
      if (!uiState.waSelectedAssetIds.length) {
        showToast('Please select at least one plot or asset.', 'warning');
        return;
      }
      previewPdfOptions(getWaOptions());
    });
    document.getElementById('btnWaDownloadPdf').addEventListener('click', function () {
      if (!uiState.waSelectedAssetIds.length) {
        showToast('Please select at least one plot or asset.', 'warning');
        return;
      }
      try {
        var res = PdfWa.downloadPdf(getWaOptions());
        showToast('Downloaded ' + res.filename);
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    // Google Sheets & Settings View
    document.getElementById('settingsForm').addEventListener('submit', function (e) {
      e.preventDefault();
      Store.updateSettings({
        appsScriptUrl: document.getElementById('cfgAppsScriptUrl').value.trim(),
        ownerTitle: document.getElementById('cfgOwnerTitle').value.trim() || 'Plot & Asset Payment Ledger',
        currency: document.getElementById('cfgCurrency').value,
        defaultWhatsApp: document.getElementById('cfgDefaultWa').value.trim(),
        autoSync: document.getElementById('cfgAutoSync').checked
      });
      showToast('Settings saved.');
      renderCurrentView();
    });

    document.getElementById('btnPushToSheets').addEventListener('click', function () {
      Store.updateSettings({ appsScriptUrl: document.getElementById('cfgAppsScriptUrl').value.trim() });
      showToast('Pushing data to Google Sheets...');
      Store.pushToGoogleSheets().then(function () {
        showToast('Successfully synced local data to Google Sheets!');
        renderSheetsView();
        updateSyncStatusBadge();
      }).catch(function (err) {
        showToast('Push failed: ' + err.message, 'error');
      });
    });

    document.getElementById('btnPullFromSheets').addEventListener('click', function () {
      Store.updateSettings({ appsScriptUrl: document.getElementById('cfgAppsScriptUrl').value.trim() });
      showToast('Fetching data from Google Sheets...');
      Store.pullFromGoogleSheets().then(function (res) {
        showToast('Pulled ' + res.assets + ' plot(s) and ' + res.transactions + ' payment(s) from Google Sheets.');
        renderCurrentView();
      }).catch(function (err) {
        showToast('Pull failed: ' + err.message, 'error');
      });
    });

    // Old PLOT CSV Import Modal
    document.getElementById('btnOpenCsvImport').addEventListener('click', function () {
      document.getElementById('csvImportTextarea').value = '';
      document.getElementById('csvFileInput').value = '';
      openModal('csvImportModal');
    });
    document.getElementById('csvFileInput').addEventListener('change', function (e) {
      var file = e.target.files && e.target.files[0];
      if (!file) return;
      var reader = new FileReader();
      reader.onload = function (ev) {
        document.getElementById('csvImportTextarea').value = ev.target.result || '';
      };
      reader.readAsText(file);
    });
    document.getElementById('btnRunCsvImport').addEventListener('click', function () {
      var txt = document.getElementById('csvImportTextarea').value.trim();
      if (!txt) {
        showToast('Please paste CSV content or choose a .csv file.', 'warning');
        return;
      }
      try {
        var res = Store.importOldPlotCsv(txt);
        closeModal('csvImportModal');
        showToast('Imported ' + res.transactionsImported + ' payment(s) and created ' + res.plotsCreated + ' new plot(s).');
        setActiveView('assets');
        maybeAutoSync();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    // Backup JSON Export/Import & Reset
    document.getElementById('btnBackupExport').addEventListener('click', function () {
      triggerDownload(Store.exportBackupJson(), 'PlotLedger_Backup_' + new Date().toISOString().slice(0, 10) + '.json', 'application/json');
      showToast('Full JSON backup downloaded.');
    });
    document.getElementById('backupJsonInput').addEventListener('change', function (e) {
      var file = e.target.files && e.target.files[0];
      if (!file) return;
      var reader = new FileReader();
      reader.onload = function (ev) {
        try {
          var res = Store.importBackupJson(ev.target.result);
          showToast('Restored ' + res.assets + ' plot(s) and ' + res.transactions + ' transaction(s).');
          renderCurrentView();
        } catch (err) {
          showToast(err.message, 'error');
        }
      };
      reader.readAsText(file);
      e.target.value = '';
    });
    document.getElementById('btnResetDemo').addEventListener('click', function () {
      if (!global.confirm('Reset to sample PLOT NO 30 & PLOT NO 50 demo data? Current data will be replaced.')) return;
      Store.resetDemoData();
      showToast('Demo data restored.');
      renderCurrentView();
    });
    document.getElementById('btnClearAllData').addEventListener('click', function () {
      if (!global.confirm('Clear ALL plots and transactions so you can start completely fresh?')) return;
      Store.clearAllData();
      uiState.waSelectedAssetIds = [];
      uiState.reportAssetIds = [];
      showToast('All plots and transactions cleared.');
      renderCurrentView();
    });

    // Copy formula buttons
    document.querySelectorAll('[data-copy-target]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var targetId = btn.getAttribute('data-copy-target');
        var el = document.getElementById(targetId);
        if (!el) return;
        var text = el.textContent;
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(function () {
            showToast('Formula copied to clipboard!');
          });
        } else {
          showToast('Select and copy the formula text manually.', 'warning');
        }
      });
    });
  }

  function init() {
    Store = global.PlotLedger.Store;
    Charts = global.PlotLedger.Charts;
    PdfWa = global.PlotLedger.PdfWhatsApp;

    bindEvents();

    var savedPwd = Store.getAuthPassword();
    if (!savedPwd) {
      showLockScreen('');
      return;
    }

    Store.pullFromGoogleSheets({ password: savedPwd, onlyIfNonEmpty: true }).then(function () {
      unlockAppUI();
    }).catch(function (err) {
      if (err && err.unauthorized) {
        Store.clearAuthPassword();
        showLockScreen('Password was updated. Please enter your new password.');
      } else {
        unlockAppUI();
        showToast('Offline mode: showing saved local data. Changes will sync when online.', 'warning');
      }
    });
  }

  document.addEventListener('DOMContentLoaded', init);

  global.PlotLedger.App = {
    setActiveView: setActiveView,
    renderCurrentView: renderCurrentView
  };
})(window);
