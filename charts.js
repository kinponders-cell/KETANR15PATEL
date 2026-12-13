(function (global) {
  'use strict';

  global.PlotLedger = global.PlotLedger || {};

  var instances = {};

  function destroyChart(canvasId) {
    if (instances[canvasId]) {
      instances[canvasId].destroy();
      delete instances[canvasId];
    }
  }

  function showFallbackMessage(canvasId, message) {
    destroyChart(canvasId);
    var canvas = document.getElementById(canvasId);
    if (!canvas || !canvas.parentElement) return;
    canvas.style.display = 'none';
    var existing = canvas.parentElement.querySelector('.chart-fallback');
    if (!existing) {
      existing = document.createElement('div');
      existing.className = 'chart-fallback';
      canvas.parentElement.appendChild(existing);
    }
    existing.textContent = message;
    existing.style.display = 'flex';
  }

  function prepareCanvas(canvasId) {
    var canvas = document.getElementById(canvasId);
    if (!canvas) return null;
    if (typeof global.Chart === 'undefined') {
      showFallbackMessage(canvasId, 'Charts require Chart.js (offline mode active — tabular reports remain available).');
      return null;
    }
    canvas.style.display = 'block';
    if (canvas.parentElement) {
      var fb = canvas.parentElement.querySelector('.chart-fallback');
      if (fb) fb.style.display = 'none';
    }
    destroyChart(canvasId);
    return canvas.getContext('2d');
  }

  function formatCompactCurrency(val, settings) {
    var sym = (settings && settings.currencySymbol) || '\u20B9';
    var locale = (settings && settings.locale) || 'en-IN';
    if (locale === 'en-IN') {
      if (val >= 10000000) return sym + (val / 10000000).toFixed(2).replace(/\.00$/, '') + ' Cr';
      if (val >= 100000) return sym + (val / 100000).toFixed(2).replace(/\.00$/, '') + ' L';
      if (val >= 1000) return sym + (val / 1000).toFixed(1).replace(/\.0$/, '') + ' K';
    }
    return sym + Number(val || 0).toLocaleString(locale);
  }

  function formatFullCurrency(val, settings) {
    var sym = (settings && settings.currencySymbol) || '\u20B9';
    var locale = (settings && settings.locale) || 'en-IN';
    return sym + Math.round(Number(val || 0)).toLocaleString(locale);
  }

  function renderPaidVsPendingChart(canvasId, assetMetricsList, settings) {
    if (!assetMetricsList || assetMetricsList.length === 0) {
      showFallbackMessage(canvasId, 'Add a plot or asset to view Paid vs Pending breakdown.');
      return;
    }
    var ctx = prepareCanvas(canvasId);
    if (!ctx) return;

    var labels = assetMetricsList.map(function (m) { return m.asset.name; });
    var bankData = assetMetricsList.map(function (m) { return m.paidBank; });
    var cashData = assetMetricsList.map(function (m) { return m.paidCash; });
    var pendingData = assetMetricsList.map(function (m) { return m.pending; });

    instances[canvasId] = new global.Chart(ctx, {
      type: 'bar',
      data: {
        labels: labels,
        datasets: [
          {
            label: 'Paid (Bank)',
            data: bankData,
            backgroundColor: '#2563eb',
            borderRadius: 4
          },
          {
            label: 'Paid (Cash)',
            data: cashData,
            backgroundColor: '#059669',
            borderRadius: 4
          },
          {
            label: 'Pending',
            data: pendingData,
            backgroundColor: '#f59e0b',
            borderRadius: 4
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: {
          x: {
            stacked: true,
            grid: { display: false }
          },
          y: {
            stacked: true,
            beginAtZero: true,
            ticks: {
              callback: function (v) { return formatCompactCurrency(v, settings); }
            }
          }
        },
        plugins: {
          legend: { position: 'bottom' },
          tooltip: {
            callbacks: {
              label: function (context) {
                return context.dataset.label + ': ' + formatFullCurrency(context.raw, settings);
              }
            }
          }
        }
      }
    });
  }

  function renderPaymentModeChart(canvasId, paidBank, paidCash, settings) {
    var total = (paidBank || 0) + (paidCash || 0);
    if (total <= 0) {
      showFallbackMessage(canvasId, 'Record payments to visualize Bank vs Cash split.');
      return;
    }
    var ctx = prepareCanvas(canvasId);
    if (!ctx) return;

    instances[canvasId] = new global.Chart(ctx, {
      type: 'doughnut',
      data: {
        labels: ['Bank Payments', 'Cash Payments'],
        datasets: [
          {
            data: [paidBank, paidCash],
            backgroundColor: ['#2563eb', '#059669'],
            borderWidth: 2,
            borderColor: '#ffffff'
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '64%',
        plugins: {
          legend: { position: 'bottom' },
          tooltip: {
            callbacks: {
              label: function (context) {
                var val = Number(context.raw || 0);
                var pct = total > 0 ? Math.round((val / total) * 1000) / 10 : 0;
                return context.label + ': ' + formatFullCurrency(val, settings) + ' (' + pct + '%)';
              }
            }
          }
        }
      }
    });
  }

  function renderMonthlyTrendChart(canvasId, monthlyTrends, settings) {
    if (!monthlyTrends || monthlyTrends.length === 0) {
      showFallbackMessage(canvasId, 'No dated payments available for monthly trend.');
      return;
    }
    var ctx = prepareCanvas(canvasId);
    if (!ctx) return;

    instances[canvasId] = new global.Chart(ctx, {
      type: 'bar',
      data: {
        labels: monthlyTrends.map(function (m) { return m.label; }),
        datasets: [
          {
            label: 'Bank',
            data: monthlyTrends.map(function (m) { return m.bank; }),
            backgroundColor: '#2563eb',
            borderRadius: 4
          },
          {
            label: 'Cash',
            data: monthlyTrends.map(function (m) { return m.cash; }),
            backgroundColor: '#059669',
            borderRadius: 4
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: {
          x: { stacked: true, grid: { display: false } },
          y: {
            stacked: true,
            beginAtZero: true,
            ticks: {
              callback: function (v) { return formatCompactCurrency(v, settings); }
            }
          }
        },
        plugins: {
          legend: { position: 'bottom' },
          tooltip: {
            callbacks: {
              label: function (context) {
                return context.dataset.label + ': ' + formatFullCurrency(context.raw, settings);
              }
            }
          }
        }
      }
    });
  }

  function renderAssetValueShareChart(canvasId, assetMetricsList, settings) {
    var valued = (assetMetricsList || []).filter(function (m) { return m.totalValue > 0; });
    if (valued.length === 0) {
      showFallbackMessage(canvasId, 'Set Total Value on plots to view portfolio allocation.');
      return;
    }
    var ctx = prepareCanvas(canvasId);
    if (!ctx) return;

    var palette = ['#0d7a5f', '#2563eb', '#d97706', '#7c3aed', '#0891b2', '#db2777', '#4f46e5', '#059669'];
    var totalVal = valued.reduce(function (acc, m) { return acc + m.totalValue; }, 0);

    instances[canvasId] = new global.Chart(ctx, {
      type: 'doughnut',
      data: {
        labels: valued.map(function (m) { return m.asset.name; }),
        datasets: [
          {
            data: valued.map(function (m) { return m.totalValue; }),
            backgroundColor: valued.map(function (_, i) { return palette[i % palette.length]; }),
            borderWidth: 2,
            borderColor: '#ffffff'
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '58%',
        plugins: {
          legend: { position: 'bottom' },
          tooltip: {
            callbacks: {
              label: function (context) {
                var val = Number(context.raw || 0);
                var pct = totalVal > 0 ? Math.round((val / totalVal) * 1000) / 10 : 0;
                return context.label + ': ' + formatFullCurrency(val, settings) + ' (' + pct + '%)';
              }
            }
          }
        }
      }
    });
  }

  global.PlotLedger.Charts = {
    renderPaidVsPendingChart: renderPaidVsPendingChart,
    renderPaymentModeChart: renderPaymentModeChart,
    renderMonthlyTrendChart: renderMonthlyTrendChart,
    renderAssetValueShareChart: renderAssetValueShareChart
  };
})(window);
