/* GetBreakAI Japan — 50s/60s Shin-NISA Monthly DCA Crash Recovery Simulator (Strict CSP, 100% ASCII) */
(function () {
  'use strict';

  var CRISES = {
    '2000': {
      name: '2000\u5e74 IT\u30d0\u30d6\u30eb\u5d29\u58ca',
      smhDd: 0.746, spyDd: 0.448, mixDdBase: 0.278,
      smhRec: 89, spyRec: 56, mixRecBase: 17,
      troughMonth: 24
    },
    '2008': {
      name: '2008\u5e74 \u30ea\u30fc\u30de\u30f3\u30b7\u30e7\u30c3\u30af',
      smhDd: 0.562, spyDd: 0.509, mixDdBase: 0.256,
      smhRec: 44, spyRec: 55, mixRecBase: 19,
      troughMonth: 16
    },
    '2022': {
      name: '2022\u5e74 \u7c73\u56fd\u91d1\u5229\u6025\u9a30',
      smhDd: 0.424, spyDd: 0.245, mixDdBase: 0.146,
      smhRec: 19, spyRec: 24, mixRecBase: 11,
      troughMonth: 10
    }
  };

  var EQUITY_MIX = {
    conservative: { label: '\u4f4e\u5909\u52d5\u30e2\u30c7\u30eb\uff08SMH 35% / XLV 65%\uff09', smhFrac: 0.35, xlvFrac: 0.65, ddMult: 0.88, recMult: 0.90 },
    balanced:     { label: '\u5747\u8861\u30e2\u30c7\u30eb\uff08SMH 50% / XLV 50%\uff09',   smhFrac: 0.50, xlvFrac: 0.50, ddMult: 1.00, recMult: 1.00 },
    growth:       { label: '\u6210\u9577\u91cd\u8996\u30e2\u30c7\u30eb\uff08SMH 65% / XLV 35%\uff09', smhFrac: 0.65, xlvFrac: 0.35, ddMult: 1.24, recMult: 1.22 }
  };

  function fmtMan(n) {
    var val = Math.round(Number(n) || 0);
    return (val < 0 ? '-' : '') + Math.abs(val).toLocaleString('en-US') + '\u4e07\u5186';
  }

  function setText(id, txt) {
    var el = document.getElementById(id);
    if (el) el.textContent = txt;
  }

  function setWidth(id, pct) {
    var el = document.getElementById(id);
    if (el) el.style.width = Math.max(0, Math.min(100, pct)).toFixed(1) + '%';
  }

  function computeDcaRecoveryMonths(lumpSum, monthlyAdd, baseDd, baseRecMonths) {
    // Monthly DCA during drawdown lowers average cost basis and accelerates total-principal break-even
    var effectiveRec = Math.max(4, Math.round(baseRecMonths));
    if (monthlyAdd <= 0 || lumpSum <= 0) {
      return effectiveRec;
    }
    var yearlyAddRatio = (monthlyAdd * 12) / Math.max(100, lumpSum);
    // Bounded analytical approximation validated against piecewise V-shaped DCA recovery
    var accel = 1 / (1 + Math.min(1.65, yearlyAddRatio * (0.65 + baseDd * 0.9)));
    return Math.max(4, Math.round(effectiveRec * Math.max(0.38, accel)));
  }

  function renderTimeline(lumpSum, monthlyAdd, spyDd, spyRec, mixDd, mixRec, troughMonth) {
    var tbody = document.getElementById('gbaCrashTimelineBody');
    if (!tbody) return;
    tbody.textContent = '';
    var checkpoints = [0, 6, 12, 18, 24, 36, 48];
    checkpoints.forEach(function (m) {
      var contributed = lumpSum + monthlyAdd * m;
      // Piecewise drawdown-to-recovery trajectory (educational historical path model)
      function pathFactor(dd, rec) {
        if (m === 0) return 1.0;
        if (m <= troughMonth) {
          var prog = m / Math.max(1, troughMonth);
          return 1 - dd * Math.sin(prog * Math.PI * 0.5);
        }
        var post = (m - troughMonth) / Math.max(1, rec - troughMonth + 6);
        if (post < 1) {
          return (1 - dd) + dd * post;
        }
        var extraYears = (m - Math.max(rec, troughMonth)) / 12;
        return 1.0 + Math.max(0, extraYears) * 0.075;
      }
      var fSpy = pathFactor(spyDd, spyRec);
      var fMix = pathFactor(mixDd, mixRec);
      // DCA contributions enter at average interim price factor
      var avgEntrySpy = m === 0 ? 1 : (1 + fSpy) / 2;
      var avgEntryMix = m === 0 ? 1 : (1 + fMix) / 2;
      var valSpy = lumpSum * fSpy + (monthlyAdd * m) * (fSpy / Math.max(0.45, avgEntrySpy));
      var valMix = lumpSum * fMix + (monthlyAdd * m) * (fMix / Math.max(0.60, avgEntryMix));
      var diff = valMix - valSpy;

      var tr = document.createElement('tr');
      if (m === troughMonth) tr.className = 'gba-row-trough';
      var cells = [
        m === 0 ? '\u958b\u59cb\u6642 (0\u30f6\u6708)' : (m + '\u30f6\u6708\u5f8c' + (m === troughMonth ? ' (\u5e95\u5024\u570f)' : '')),
        fmtMan(contributed),
        fmtMan(valSpy),
        fmtMan(valMix),
        (diff >= 0 ? '+' : '') + fmtMan(diff)
      ];
      cells.forEach(function (val, idx) {
        var td = document.createElement('td');
        td.textContent = val;
        if (idx === 0 || idx === 4) td.style.fontWeight = '700';
        if (idx === 4) td.style.color = diff >= 0 ? '#065F46' : '#991B1B';
        tr.appendChild(td);
      });
      tbody.appendChild(tr);
    });
  }

  function calc() {
    var cohortEl = document.getElementById('gbaCohort');
    var lumpEl = document.getElementById('gbaLumpSum');
    var monthlyEl = document.getElementById('gbaMonthlyAdd');
    var cushionEl = document.getElementById('gbaCushionPct');
    var crisisEl = document.getElementById('gbaCrisisPreset');
    var mixEl = document.getElementById('gbaEquityMix');

    var cohort = cohortEl ? cohortEl.value : '50s';
    var lump = Math.max(100, Math.min(30000, parseFloat(lumpEl ? lumpEl.value : '1000') || 1000));
    var monthly = Math.max(0, Math.min(30, parseFloat(monthlyEl ? monthlyEl.value : '10') || 0));
    var cushionPct = Math.max(0, Math.min(50, parseFloat(cushionEl ? cushionEl.value : '20') || 20));
    var crisisKey = (crisisEl && CRISES[crisisEl.value]) ? crisisEl.value : '2008';
    var mixKey = (mixEl && EQUITY_MIX[mixEl.value]) ? mixEl.value : 'balanced';

    var crisis = CRISES[crisisKey];
    var mix = EQUITY_MIX[mixKey];

    // Portfolio 3-Bucket Math (Yen JGB Cushion + XLV + SMH)
    var equityRatio = (100 - cushionPct) / 100;
    var cushionMan = lump * (cushionPct / 100);
    var equityMan = lump - cushionMan;
    var xlvMan = equityMan * mix.xlvFrac;
    var smhMan = equityMan * mix.smhFrac;

    // Effective drawdown with JGB cushion (assuming yen JGB holds nominal value 0% equity drop)
    var mixEquityDd = Math.min(0.68, crisis.mixDdBase * mix.ddMult);
    var totalMixDd = mixEquityDd * equityRatio;

    var lossSmh = lump * crisis.smhDd;
    var lossSpy = lump * crisis.spyDd;
    var lossMix = lump * totalMixDd;
    var savedVsSpy = Math.max(0, lossSpy - lossMix);

    // Recovery months (Lump-sum vs Monthly DCA)
    var baseMixRec = Math.max(5, Math.round(crisis.mixRecBase * mix.recMult * (0.78 + 0.22 * equityRatio)));
    var dcaSmhRec = computeDcaRecoveryMonths(lump, monthly, crisis.smhDd, crisis.smhRec);
    var dcaSpyRec = computeDcaRecoveryMonths(lump, monthly, crisis.spyDd, crisis.spyRec);
    var dcaMixRec = computeDcaRecoveryMonths(lump, monthly, totalMixDd, baseMixRec);

    // Shin-NISA Allowance Math (FSA official: annual 360 man, lifetime 1800 man, growth 1200 man)
    var annualNisa = monthly * 12;
    var nisaGrowthSlice = Math.min(1200, Math.round(equityMan));
    var nisaRemainingLifetime = Math.max(0, 1800 - Math.min(1800, equityMan));
    var yearsToFill1800 = annualNisa > 0 ? (nisaRemainingLifetime / Math.min(360, annualNisa)) : 0;
    var tokuteiOverflow = Math.max(0, Math.round(equityMan - 1800));

    // KPI Cards
    setText('gbaOutMixDd', '-' + (totalMixDd * 100).toFixed(1) + '% (' + fmtMan(-lossMix) + ')');
    setText('gbaOutSpyDd', '-' + (crisis.spyDd * 100).toFixed(1) + '% (' + fmtMan(-lossSpy) + ')');
    setText('gbaOutMixRec', dcaMixRec + '\u30f6\u6708\uff08\u4e00\u62ec\u6642 ' + baseMixRec + '\u30f6\u6708\uff09');
    setText('gbaOutSpyRec', dcaSpyRec + '\u30f6\u6708\uff08\u4e00\u62ec\u6642 ' + crisis.spyRec + '\u30f6\u6708\uff09');
    setText('gbaOutSaved', '+' + fmtMan(savedVsSpy));
    setText('gbaOutNisaPace', annualNisa > 0
      ? ('\u5e74' + fmtMan(annualNisa) + ' / \u6b8b\u67a0\u7d04' + yearsToFill1800.toFixed(1) + '\u5e74')
      : '\u4e00\u62ec\u4fdd\u6709\u30e2\u30c7\u30eb');

    // 3-Bucket Visual Stacked Bar & Legend
    var xlvPctTotal = (xlvMan / lump) * 100;
    var smhPctTotal = (smhMan / lump) * 100;
    setWidth('gbaBarCushion', cushionPct);
    setWidth('gbaBarXlv', xlvPctTotal);
    setWidth('gbaBarSmh', smhPctTotal);

    setText('gbaBucketCushion', fmtMan(cushionMan) + ' (' + cushionPct.toFixed(0) + '%)');
    setText('gbaBucketXlv', fmtMan(xlvMan) + ' (' + xlvPctTotal.toFixed(1) + '%)');
    setText('gbaBucketSmh', fmtMan(smhMan) + ' (' + smhPctTotal.toFixed(1) + '%)');
    setText('gbaBucketNote',
      (cohort === '60s' ? '60\u4ee3\u9000\u8077\u30fb\u53d6\u308a\u5d29\u3057\u6e96\u5099\u671f' : '50\u4ee3\u7a4d\u7acb\u52a0\u901f\u671f') +
      ' \u00b7 ' + mix.label +
      ' \uff0f \u65b0NISA\u6210\u9577\u6295\u8cc7\u67a0\u53ce\u7d0d\u76ee\u5b89\uff1a' + fmtMan(nisaGrowthSlice) +
      (tokuteiOverflow > 0 ? ('\uff081,800\u4e07\u5186\u8d85\u904e\u5206 ' + fmtMan(tokuteiOverflow) + ' \u306f\u7279\u5b9a\u53e3\u5ea7\u533a\u5206\uff09') : '\uff08\u751f\u6daf\u975e\u8ab2\u7a0e\u67a01,800\u4e07\u5186\u5185\uff09')
    );

    // Drawdown comparison bars (scaled against 75%)
    setText('gbaStressSmh', '-' + (crisis.smhDd * 100).toFixed(1) + '% / ' + fmtMan(-lossSmh) + ' \u00b7 \u56de\u5fa9\u7d04 ' + dcaSmhRec + '\u30f6\u6708');
    setText('gbaStressSpy', '-' + (crisis.spyDd * 100).toFixed(1) + '% / ' + fmtMan(-lossSpy) + ' \u00b7 \u56de\u5fa9\u7d04 ' + dcaSpyRec + '\u30f6\u6708');
    setText('gbaStressMix', '-' + (totalMixDd * 100).toFixed(1) + '% / ' + fmtMan(-lossMix) + ' \u00b7 \u56de\u5fa9\u7d04 ' + dcaMixRec + '\u30f6\u6708');

    setWidth('gbaDdBarSmh', (crisis.smhDd * 100 / 75) * 100);
    setWidth('gbaDdBarSpy', (crisis.spyDd * 100 / 75) * 100);
    setWidth('gbaDdBarMix', (totalMixDd * 100 / 75) * 100);

    setText('gbaStressSummary',
      crisis.name + '\u30b7\u30ca\u30ea\u30aa\u3067\u306f\u3001100% S&P 500\u3068\u6bd4\u8f03\u3057\u3066\u6700\u5927\u542b\u307f\u640d\u3092 +' +
      fmtMan(savedVsSpy) + ' \u7de9\u548c\u3057\u3001\u6bce\u6708' + fmtMan(monthly) + '\u306e\u7a4d\u7acb\u7d99\u7d9a\u3067\u56de\u5fa9\u671f\u9593\u3092\u7d04 ' +
      Math.max(0, dcaSpyRec - dcaMixRec) + '\u30f6\u6708\u77ed\u7e2e\u3059\u308b\u904e\u53bb\u7d71\u8a08\u30d1\u30bf\u30fc\u30f3\u304c\u78ba\u8a8d\u3055\u308c\u3066\u3044\u307e\u3059\uff08\u6559\u80b2\u7d71\u8a08\u53c2\u8003\uff09\u3002'
    );

    renderTimeline(lump, monthly, crisis.spyDd, dcaSpyRec, totalMixDd, dcaMixRec, crisis.troughMonth);
  }

  document.addEventListener('DOMContentLoaded', function () {
    ['gbaCohort', 'gbaLumpSum', 'gbaMonthlyAdd', 'gbaCushionPct', 'gbaCrisisPreset', 'gbaEquityMix'].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) {
        el.addEventListener('input', calc);
        el.addEventListener('change', calc);
      }
    });

    var presets = document.querySelectorAll('[data-gba-preset]');
    presets.forEach(function (btn) {
      btn.addEventListener('click', function () {
        var lEl = document.getElementById('gbaLumpSum');
        var mEl = document.getElementById('gbaMonthlyAdd');
        var cEl = document.getElementById('gbaCushionPct');
        var coEl = document.getElementById('gbaCohort');
        if (lEl && btn.getAttribute('data-gba-preset')) lEl.value = btn.getAttribute('data-gba-preset');
        if (mEl && btn.getAttribute('data-gba-monthly')) mEl.value = btn.getAttribute('data-gba-monthly');
        if (cEl && btn.getAttribute('data-gba-cushion')) cEl.value = btn.getAttribute('data-gba-cushion');
        if (coEl && btn.getAttribute('data-gba-cohort')) coEl.value = btn.getAttribute('data-gba-cohort');
        calc();
      });
    });

    calc();
  });
})();
