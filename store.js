(function (global) {
  'use strict';

  global.PlotLedger = global.PlotLedger || {};

  var STORAGE_KEY = 'plotledger_v2';
  var AUTH_STORAGE_KEY = 'plotledger_auth_v2';
  var DEFAULT_APPS_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbxYFW4fWKkdPpklHN2WSbscsrnqxli9DJALiVuOmqBCiWFoEe16Ndb1KEz1e6PZyD0T/exec';

  var CURRENCY_PRESETS = {
    INR: { currency: 'INR', currencySymbol: '\u20B9', locale: 'en-IN' },
    USD: { currency: 'USD', currencySymbol: '$', locale: 'en-US' },
    EUR: { currency: 'EUR', currencySymbol: '\u20AC', locale: 'en-IE' },
    GBP: { currency: 'GBP', currencySymbol: '\u00A3', locale: 'en-GB' },
    AED: { currency: 'AED', currencySymbol: 'AED ', locale: 'en-AE' }
  };

  function generateId(prefix) {
    return (prefix || 'id') + '_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
  }

  function createDefaultData() {
    return {
      assets: [],
      transactions: [],
      settings: {
        currency: 'INR',
        currencySymbol: '\u20B9',
        locale: 'en-IN',
        defaultWhatsApp: '',
        appsScriptUrl: DEFAULT_APPS_SCRIPT_URL,
        autoSync: true,
        ownerTitle: 'Plot & Asset Payment Ledger',
        lastSyncedAt: ''
      }
    };
  }

  function normalizeState(parsed) {
    var defaults = createDefaultData().settings;
    var state = {
      assets: Array.isArray(parsed && parsed.assets) ? parsed.assets : [],
      transactions: Array.isArray(parsed && parsed.transactions) ? parsed.transactions : [],
      settings: Object.assign({}, defaults, (parsed && parsed.settings) || {})
    };
    state.settings.appsScriptUrl = DEFAULT_APPS_SCRIPT_URL;
    state.assets = state.assets.map(function (a) {
      return {
        id: String(a.id || generateId('asset')),
        name: String(a.name || 'Untitled Asset').trim(),
        category: String(a.category || 'Plot').trim(),
        seller: String(a.seller || '').trim(),
        location: String(a.location || '').trim(),
        purchaseDate: String(a.purchaseDate || ''),
        totalValue: Math.max(0, Number(a.totalValue) || 0),
        notes: String(a.notes || '').trim(),
        createdAt: a.createdAt || new Date().toISOString(),
        updatedAt: a.updatedAt || new Date().toISOString()
      };
    });
    state.transactions = state.transactions.map(function (t) {
      return {
        id: String(t.id || generateId('txn')),
        date: String(t.date || new Date().toISOString().slice(0, 10)),
        assetId: String(t.assetId || ''),
        amount: Math.max(0, Number(t.amount) || 0),
        paymentType: normalizePaymentType(t.paymentType),
        reference: String(t.reference || '').trim(),
        remark: String(t.remark || '').trim(),
        createdAt: t.createdAt || new Date().toISOString(),
        updatedAt: t.updatedAt || new Date().toISOString()
      };
    });
    return state;
  }

  function loadState() {
    try {
      localStorage.removeItem('plotledger_v1');
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        var initial = createDefaultData();
        localStorage.setItem(STORAGE_KEY, JSON.stringify(initial));
        return initial;
      }
      return normalizeState(JSON.parse(raw));
    } catch (e) {
      return createDefaultData();
    }
  }

  var state = loadState();

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      console.error('Failed to save to localStorage:', e);
    }
  }

  function normalizePaymentType(val) {
    var s = String(val || '').trim().toLowerCase();
    if (s.indexOf('cash') !== -1) return 'Cash';
    return 'Bank';
  }

  function getState() {
    return state;
  }

  function getAssets() {
    return state.assets.slice();
  }

  function getAssetById(id) {
    return state.assets.find(function (a) { return a.id === id; }) || null;
  }

  function getTransactions() {
    return state.transactions.slice();
  }

  function getTransactionById(id) {
    return state.transactions.find(function (t) { return t.id === id; }) || null;
  }

  function getSettings() {
    return Object.assign({}, state.settings);
  }

  function updateSettings(partial) {
    var next = Object.assign({}, state.settings, partial);
    if (partial && partial.currency && CURRENCY_PRESETS[partial.currency]) {
      next.currencySymbol = CURRENCY_PRESETS[partial.currency].currencySymbol;
      next.locale = CURRENCY_PRESETS[partial.currency].locale;
    }
    state.settings = next;
    saveState();
    return getSettings();
  }

  function addAsset(data) {
    var now = new Date().toISOString();
    var asset = {
      id: generateId('asset'),
      name: String(data.name || '').trim(),
      category: String(data.category || 'Plot').trim(),
      seller: String(data.seller || '').trim(),
      location: String(data.location || '').trim(),
      purchaseDate: String(data.purchaseDate || ''),
      totalValue: Math.max(0, Number(data.totalValue) || 0),
      notes: String(data.notes || '').trim(),
      createdAt: now,
      updatedAt: now
    };
    state.assets.push(asset);
    saveState();
    return asset;
  }

  function updateAsset(id, data) {
    var idx = state.assets.findIndex(function (a) { return a.id === id; });
    if (idx === -1) return null;
    var prev = state.assets[idx];
    var updated = Object.assign({}, prev, {
      name: data.name !== undefined ? String(data.name).trim() : prev.name,
      category: data.category !== undefined ? String(data.category).trim() : prev.category,
      seller: data.seller !== undefined ? String(data.seller).trim() : prev.seller,
      location: data.location !== undefined ? String(data.location).trim() : prev.location,
      purchaseDate: data.purchaseDate !== undefined ? String(data.purchaseDate) : prev.purchaseDate,
      totalValue: data.totalValue !== undefined ? Math.max(0, Number(data.totalValue) || 0) : prev.totalValue,
      notes: data.notes !== undefined ? String(data.notes).trim() : prev.notes,
      updatedAt: new Date().toISOString()
    });
    state.assets[idx] = updated;
    saveState();
    return updated;
  }

  function deleteAsset(id) {
    var beforeLen = state.assets.length;
    state.assets = state.assets.filter(function (a) { return a.id !== id; });
    var removedTxns = state.transactions.filter(function (t) { return t.assetId === id; }).length;
    state.transactions = state.transactions.filter(function (t) { return t.assetId !== id; });
    saveState();
    return { deleted: state.assets.length < beforeLen, removedTransactions: removedTxns };
  }

  function addTransaction(data) {
    var now = new Date().toISOString();
    var txn = {
      id: generateId('txn'),
      date: String(data.date || new Date().toISOString().slice(0, 10)),
      assetId: String(data.assetId || ''),
      amount: Math.max(0, Number(data.amount) || 0),
      paymentType: normalizePaymentType(data.paymentType),
      reference: String(data.reference || '').trim(),
      remark: String(data.remark || '').trim(),
      createdAt: now,
      updatedAt: now
    };
    state.transactions.push(txn);
    saveState();
    return txn;
  }

  function updateTransaction(id, data) {
    var idx = state.transactions.findIndex(function (t) { return t.id === id; });
    if (idx === -1) return null;
    var prev = state.transactions[idx];
    var updated = Object.assign({}, prev, {
      date: data.date !== undefined ? String(data.date) : prev.date,
      assetId: data.assetId !== undefined ? String(data.assetId) : prev.assetId,
      amount: data.amount !== undefined ? Math.max(0, Number(data.amount) || 0) : prev.amount,
      paymentType: data.paymentType !== undefined ? normalizePaymentType(data.paymentType) : prev.paymentType,
      reference: data.reference !== undefined ? String(data.reference).trim() : prev.reference,
      remark: data.remark !== undefined ? String(data.remark).trim() : prev.remark,
      updatedAt: new Date().toISOString()
    });
    state.transactions[idx] = updated;
    saveState();
    return updated;
  }

  function deleteTransaction(id) {
    var before = state.transactions.length;
    state.transactions = state.transactions.filter(function (t) { return t.id !== id; });
    saveState();
    return state.transactions.length < before;
  }

  function getFilteredTransactions(filters) {
    var f = filters || {};
    var assetIds = Array.isArray(f.assetIds) && f.assetIds.length ? f.assetIds : null;
    var paymentType = f.paymentType && f.paymentType !== 'All' ? f.paymentType : null;
    var dateFrom = f.dateFrom || '';
    var dateTo = f.dateTo || '';
    var search = (f.search || '').trim().toLowerCase();
    var sortBy = f.sortBy || 'date-desc';

    var assetNameMap = {};
    state.assets.forEach(function (a) { assetNameMap[a.id] = a.name; });

    var list = state.transactions.filter(function (t) {
      if (assetIds && assetIds.indexOf(t.assetId) === -1) return false;
      if (paymentType && t.paymentType !== paymentType) return false;
      if (dateFrom && t.date < dateFrom) return false;
      if (dateTo && t.date > dateTo) return false;
      if (search) {
        var assetName = (assetNameMap[t.assetId] || '').toLowerCase();
        var hay = (assetName + ' ' + t.remark + ' ' + t.reference + ' ' + t.paymentType + ' ' + t.date).toLowerCase();
        if (hay.indexOf(search) === -1) return false;
      }
      return true;
    });

    list.sort(function (a, b) {
      if (sortBy === 'date-asc') return a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt);
      if (sortBy === 'amount-desc') return b.amount - a.amount;
      if (sortBy === 'amount-asc') return a.amount - b.amount;
      return b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt);
    });

    return list;
  }

  function getAssetMetrics(assetId, txnsOverride) {
    var asset = getAssetById(assetId);
    if (!asset) return null;

    var txns = (txnsOverride || state.transactions).filter(function (t) {
      return t.assetId === assetId;
    });

    var paidBank = 0;
    var paidCash = 0;
    var lastPaymentDate = '';

    txns.forEach(function (t) {
      if (t.paymentType === 'Bank') paidBank += t.amount;
      else paidCash += t.amount;
      if (!lastPaymentDate || t.date > lastPaymentDate) lastPaymentDate = t.date;
    });

    var totalPaid = paidBank + paidCash;
    var totalValue = asset.totalValue || 0;
    var rawDiff = totalValue - totalPaid;
    var pending = totalValue > 0 ? Math.max(0, rawDiff) : 0;
    var overpaid = totalValue > 0 && rawDiff < 0 ? Math.abs(rawDiff) : 0;
    var percentPaid = totalValue > 0 ? Math.min(100, Math.round((totalPaid / totalValue) * 1000) / 10) : 0;

    var status = 'Pending';
    if (totalValue <= 0) status = 'Value Needed';
    else if (totalPaid >= totalValue) status = 'Fully Paid';
    else if (totalPaid > 0) status = 'In Progress';
    else status = 'Not Started';

    return {
      asset: asset,
      totalValue: totalValue,
      totalPaid: totalPaid,
      paidBank: paidBank,
      paidCash: paidCash,
      pending: pending,
      overpaid: overpaid,
      percentPaid: percentPaid,
      paymentCount: txns.length,
      lastPaymentDate: lastPaymentDate,
      status: status
    };
  }

  function getPortfolioSummary(assetIdsOptional, txnFiltersOptional) {
    var targetAssets = Array.isArray(assetIdsOptional) && assetIdsOptional.length
      ? state.assets.filter(function (a) { return assetIdsOptional.indexOf(a.id) !== -1; })
      : state.assets.slice();

    var filteredTxns = getFilteredTransactions(Object.assign({}, txnFiltersOptional || {}, {
      assetIds: targetAssets.map(function (a) { return a.id; })
    }));

    var assetMetrics = targetAssets.map(function (a) {
      return getAssetMetrics(a.id, filteredTxns);
    });

    var totalValue = 0;
    var totalPaid = 0;
    var paidBank = 0;
    var paidCash = 0;
    var totalPending = 0;

    assetMetrics.forEach(function (m) {
      totalValue += m.totalValue;
      totalPaid += m.totalPaid;
      paidBank += m.paidBank;
      paidCash += m.paidCash;
      totalPending += m.pending;
    });

    var percentPaid = totalValue > 0 ? Math.min(100, Math.round((totalPaid / totalValue) * 1000) / 10) : 0;

    return {
      assetCount: targetAssets.length,
      transactionCount: filteredTxns.length,
      totalValue: totalValue,
      totalPaid: totalPaid,
      paidBank: paidBank,
      paidCash: paidCash,
      totalPending: totalPending,
      percentPaid: percentPaid,
      assetMetrics: assetMetrics,
      transactions: filteredTxns
    };
  }

  function getMonthlyTrends(assetIdsOptional, txnFiltersOptional) {
    var txns = getFilteredTransactions(Object.assign({}, txnFiltersOptional || {}, {
      assetIds: assetIdsOptional && assetIdsOptional.length ? assetIdsOptional : null,
      sortBy: 'date-asc'
    }));

    var map = {};
    var monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

    txns.forEach(function (t) {
      var key = (t.date || '').slice(0, 7);
      if (!/^\d{4}-\d{2}$/.test(key)) return;
      if (!map[key]) {
        var parts = key.split('-');
        var mIdx = Math.max(0, Math.min(11, parseInt(parts[1], 10) - 1));
        map[key] = {
          monthKey: key,
          label: monthNames[mIdx] + ' ' + parts[0],
          bank: 0,
          cash: 0,
          total: 0,
          count: 0
        };
      }
      if (t.paymentType === 'Bank') map[key].bank += t.amount;
      else map[key].cash += t.amount;
      map[key].total += t.amount;
      map[key].count += 1;
    });

    return Object.keys(map).sort().map(function (k) { return map[k]; });
  }

  // Robust RFC4180 CSV parser
  function parseCsvRows(csvText) {
    var rows = [];
    var row = [];
    var field = '';
    var inQuotes = false;
    var text = String(csvText || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');

    for (var i = 0; i < text.length; i++) {
      var ch = text[i];
      if (inQuotes) {
        if (ch === '"') {
          if (text[i + 1] === '"') {
            field += '"';
            i++;
          } else {
            inQuotes = false;
          }
        } else {
          field += ch;
        }
      } else {
        if (ch === '"') {
          inQuotes = true;
        } else if (ch === ',') {
          row.push(field.trim());
          field = '';
        } else if (ch === '\n') {
          row.push(field.trim());
          if (row.some(function (c) { return c !== ''; })) rows.push(row);
          row = [];
          field = '';
        } else {
          field += ch;
        }
      }
    }
    row.push(field.trim());
    if (row.some(function (c) { return c !== ''; })) rows.push(row);
    return rows;
  }

  function parseFlexibleDate(raw) {
    var s = String(raw || '').trim();
    if (!s) return new Date().toISOString().slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;

    // DD/MM/YYYY or DD-MM-YYYY
    var dmy = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/);
    if (dmy) {
      var day = dmy[1].padStart(2, '0');
      var mon = dmy[2].padStart(2, '0');
      var yr = dmy[3].length === 2 ? '20' + dmy[3] : dmy[3];
      return yr + '-' + mon + '-' + day;
    }

    var parsed = new Date(s);
    if (!isNaN(parsed.getTime())) {
      return parsed.toISOString().slice(0, 10);
    }
    return new Date().toISOString().slice(0, 10);
  }

  function parseNumericAmount(raw) {
    if (raw === null || raw === undefined) return 0;
    var cleaned = String(raw).replace(/[^0-9.\-]/g, '');
    var n = parseFloat(cleaned);
    return isNaN(n) || n <= 0 ? 0 : n;
  }

  function importOldPlotCsv(csvText) {
    var rows = parseCsvRows(csvText);
    if (rows.length < 2) {
      throw new Error('CSV must include a header row and at least one transaction row.');
    }

    var headers = rows[0].map(function (h) { return h.trim(); });
    var upperHeaders = headers.map(function (h) { return h.toUpperCase(); });

    var dateCol = upperHeaders.findIndex(function (h) { return h.indexOf('DATE') !== -1; });
    var typeCol = upperHeaders.findIndex(function (h) { return h.indexOf('TYPE') !== -1 || h.indexOf('MODE') !== -1; });
    var remarkCol = upperHeaders.findIndex(function (h) { return h.indexOf('REMARK') !== -1 || h.indexOf('NOTE') !== -1; });

    if (dateCol === -1) {
      throw new Error('Could not find a DATE column in the CSV header.');
    }

    var plotCols = [];
    for (var c = 0; c < headers.length; c++) {
      if (c === dateCol || c === typeCol || c === remarkCol) continue;
      if (!headers[c]) continue;
      if (upperHeaders[c] === 'TOTAL' || upperHeaders[c] === 'SR NO' || upperHeaders[c] === 'S.NO') continue;
      plotCols.push({ index: c, name: headers[c] });
    }

    if (plotCols.length === 0) {
      throw new Error('No plot columns found between DATE and TYPE OF PAYMENT / REMARK.');
    }

    var plotsCreated = 0;
    var transactionsImported = 0;
    var skippedRows = 0;
    var plotColToAssetId = {};

    plotCols.forEach(function (pc) {
      var existing = state.assets.find(function (a) {
        return a.name.toLowerCase() === pc.name.toLowerCase();
      });
      if (existing) {
        plotColToAssetId[pc.index] = existing.id;
      } else {
        var created = addAsset({
          name: pc.name,
          category: 'Plot',
          totalValue: 0,
          notes: 'Imported from existing PLOT sheet (set Total Value to track pending balance)'
        });
        plotColToAssetId[pc.index] = created.id;
        plotsCreated++;
      }
    });

    for (var r = 1; r < rows.length; r++) {
      var row = rows[r];
      var dateStr = parseFlexibleDate(row[dateCol]);
      var payType = typeCol !== -1 ? normalizePaymentType(row[typeCol]) : 'Bank';
      var remark = remarkCol !== -1 ? (row[remarkCol] || '') : '';
      var addedInRow = 0;

      plotCols.forEach(function (pc) {
        var amt = parseNumericAmount(row[pc.index]);
        if (amt > 0) {
          addTransaction({
            date: dateStr,
            assetId: plotColToAssetId[pc.index],
            amount: amt,
            paymentType: payType,
            reference: '',
            remark: remark
          });
          transactionsImported++;
          addedInRow++;
        }
      });

      if (addedInRow === 0) skippedRows++;
    }

    return {
      plotsCreated: plotsCreated,
      transactionsImported: transactionsImported,
      skippedRows: skippedRows
    };
  }

  function csvEscape(val) {
    var s = String(val === null || val === undefined ? '' : val);
    if (/[",\n\r]/.test(s)) {
      return '"' + s.replace(/"/g, '""') + '"';
    }
    return s;
  }

  function exportAssetsCsv() {
    var header = ['Asset_ID', 'Asset_Name', 'Category', 'Seller_Name', 'Location', 'Purchase_Date', 'Total_Value', 'Paid_Bank', 'Paid_Cash', 'Total_Paid', 'Pending_Amount', 'Status', 'Notes'];
    var lines = [header.join(',')];
    state.assets.forEach(function (a) {
      var m = getAssetMetrics(a.id);
      lines.push([
        a.id, a.name, a.category, a.seller, a.location, a.purchaseDate,
        m.totalValue, m.paidBank, m.paidCash, m.totalPaid, m.pending, m.status, a.notes
      ].map(csvEscape).join(','));
    });
    return lines.join('\n');
  }

  function exportTransactionsCsv(txnsOptional) {
    var txns = txnsOptional || getFilteredTransactions({ sortBy: 'date-asc' });
    var assetMap = {};
    state.assets.forEach(function (a) { assetMap[a.id] = a.name; });
    var header = ['Txn_ID', 'Date', 'Asset_ID', 'Asset_Name', 'Amount', 'Payment_Type', 'Reference_No', 'Remark'];
    var lines = [header.join(',')];
    txns.forEach(function (t) {
      lines.push([
        t.id, t.date, t.assetId, assetMap[t.assetId] || 'Unknown',
        t.amount, t.paymentType, t.reference, t.remark
      ].map(csvEscape).join(','));
    });
    return lines.join('\n');
  }

  function exportBackupJson() {
    return JSON.stringify(state, null, 2);
  }

  function importBackupJson(jsonText) {
    var parsed = JSON.parse(jsonText);
    if (!parsed || !Array.isArray(parsed.assets) || !Array.isArray(parsed.transactions)) {
      throw new Error('Invalid backup JSON format: missing assets or transactions arrays.');
    }
    state = normalizeState(parsed);
    saveState();
    return { assets: state.assets.length, transactions: state.transactions.length };
  }

  function resetDemoData() {
    var preservedSettings = Object.assign({}, state.settings);
    state = createDefaultData();
    state.settings = Object.assign({}, state.settings, {
      appsScriptUrl: preservedSettings.appsScriptUrl || DEFAULT_APPS_SCRIPT_URL,
      defaultWhatsApp: preservedSettings.defaultWhatsApp || '',
      autoSync: !!preservedSettings.autoSync
    });
    saveState();
    return state;
  }

  function clearAllData() {
    state.assets = [];
    state.transactions = [];
    saveState();
    return state;
  }

  function getAuthPassword() {
    try {
      return sessionStorage.getItem(AUTH_STORAGE_KEY) || localStorage.getItem(AUTH_STORAGE_KEY) || '';
    } catch (e) {
      return '';
    }
  }

  function setAuthPassword(password, remember) {
    var pwd = String(password || '');
    try {
      sessionStorage.setItem(AUTH_STORAGE_KEY, pwd);
      if (remember) {
        localStorage.setItem(AUTH_STORAGE_KEY, pwd);
      } else {
        localStorage.removeItem(AUTH_STORAGE_KEY);
      }
    } catch (e) {
      // ignore storage errors
    }
  }

  function clearAuthPassword() {
    try {
      sessionStorage.removeItem(AUTH_STORAGE_KEY);
      localStorage.removeItem(AUTH_STORAGE_KEY);
    } catch (e) {
      // ignore storage errors
    }
  }

  function pushToGoogleSheets() {
    var url = (state.settings.appsScriptUrl || '').trim();
    if (!url) {
      return Promise.reject(new Error('Google Apps Script Web App URL is not configured.'));
    }

    var payload = {
      action: 'syncAll',
      password: getAuthPassword(),
      assets: state.assets,
      transactions: state.transactions
    };

    return fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload)
    }).then(function (res) {
      if (!res.ok) throw new Error('HTTP ' + res.status + ' while pushing to Google Sheets.');
      return res.json();
    }).then(function (data) {
      if (!data || data.ok === false) {
        var err = new Error((data && data.error) || 'Apps Script rejected the sync request.');
        if (data && data.unauthorized) err.unauthorized = true;
        throw err;
      }
      state.settings.lastSyncedAt = new Date().toISOString();
      saveState();
      return data;
    });
  }

  function pullFromGoogleSheets(options) {
    var opts = options || {};
    var url = (state.settings.appsScriptUrl || '').trim();
    if (!url) {
      return Promise.reject(new Error('Google Apps Script Web App URL is not configured.'));
    }

    var payload = {
      action: 'getAll',
      password: opts.password !== undefined ? opts.password : getAuthPassword()
    };

    return fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload)
    }).then(function (res) {
      if (!res.ok) throw new Error('HTTP ' + res.status + ' while reading from Google Sheets.');
      return res.json();
    }).then(function (data) {
      if (!data || data.ok === false) {
        var err = new Error((data && data.error) || 'Apps Script returned an error.');
        if (data && data.unauthorized) err.unauthorized = true;
        throw err;
      }
      var remoteAssets = Array.isArray(data.assets) ? data.assets : [];
      var remoteTxns = Array.isArray(data.transactions) ? data.transactions : [];
      if (opts.onlyIfNonEmpty && remoteAssets.length === 0 && remoteTxns.length === 0) {
        return { assets: state.assets.length, transactions: state.transactions.length, updated: false };
      }
      var merged = normalizeState({
        assets: remoteAssets,
        transactions: remoteTxns,
        settings: state.settings
      });
      merged.settings.lastSyncedAt = new Date().toISOString();
      state = merged;
      saveState();
      return { assets: state.assets.length, transactions: state.transactions.length, updated: true };
    });
  }

  function verifyAndUnlock(password, remember) {
    var pwd = String(password || '').trim();
    if (!pwd) {
      var emptyErr = new Error('Please enter your password.');
      emptyErr.unauthorized = true;
      return Promise.reject(emptyErr);
    }
    return pullFromGoogleSheets({ password: pwd, onlyIfNonEmpty: true }).then(function (res) {
      setAuthPassword(pwd, !!remember);
      return Object.assign({ ok: true }, res);
    });
  }

  global.PlotLedger.Store = {
    CURRENCY_PRESETS: CURRENCY_PRESETS,
    getState: getState,
    getAssets: getAssets,
    getAssetById: getAssetById,
    getTransactions: getTransactions,
    getTransactionById: getTransactionById,
    getSettings: getSettings,
    updateSettings: updateSettings,
    addAsset: addAsset,
    updateAsset: updateAsset,
    deleteAsset: deleteAsset,
    addTransaction: addTransaction,
    updateTransaction: updateTransaction,
    deleteTransaction: deleteTransaction,
    getFilteredTransactions: getFilteredTransactions,
    getAssetMetrics: getAssetMetrics,
    getPortfolioSummary: getPortfolioSummary,
    getMonthlyTrends: getMonthlyTrends,
    importOldPlotCsv: importOldPlotCsv,
    exportAssetsCsv: exportAssetsCsv,
    exportTransactionsCsv: exportTransactionsCsv,
    exportBackupJson: exportBackupJson,
    importBackupJson: importBackupJson,
    resetDemoData: resetDemoData,
    clearAllData: clearAllData,
    getAuthPassword: getAuthPassword,
    setAuthPassword: setAuthPassword,
    clearAuthPassword: clearAuthPassword,
    verifyAndUnlock: verifyAndUnlock,
    pushToGoogleSheets: pushToGoogleSheets,
    pullFromGoogleSheets: pullFromGoogleSheets
  };
})(window);
