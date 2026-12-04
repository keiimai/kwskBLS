// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 keiimai

// 画面の言葉。日本語と英語を持ち、アドレスに ?lang=en を付けたときだけ英語にする
(function (root) {
  'use strict';

  var LABELS = {};

  LABELS.ja = {
    // ページの題名と、HTML に書いてある言葉（data-label で入れ替える）
    pageTitle: '川崎ECCトレーニングサイト BLS計測器 ver1.0',
    appName: 'BLS計測器',
    share: '共有',
    shareApp: 'アプリを共有',
    qrLabel: 'このアプリを開く QR コード',
    reset: 'リセット',
    close: '閉じる',
    resetQuestion: '計測結果を消去してリセットしますか？',
    resetYes: '消去してリセット',
    resetNo: 'やめる',
    items: '項目',
    modeGroup: '胸骨圧迫のやり方',
    mode302: '30:2',
    modeContinuous: '連続',
    modeContinuousLabel: '連続胸骨圧迫',
    modeName: { '30:2': '30:2', continuous: '連続胸骨圧迫' },

    soundOn: '圧迫音\nあり',  // ボタンの中で 2 行にする
    soundOff: '圧迫音\nなし',
    soundLabel: '圧迫のクリック音',

    seconds: '秒',
    times: '回',
    none: '–',
    measuring: '計測中',
    notDone: '未実施',

    // 上の 4 つの枠
    tile: { pulse: '脈拍・呼吸', compression: '胸骨圧迫', aed: 'AED', resume: '圧迫再開' },

    // 中央の見出し
    title: { pulse: '脈拍・呼吸の確認', compression: '胸骨圧迫', aed: 'AED到着〜除細動', resume: '除細動後の胸骨圧迫再開', result: '結果' },

    judge: { short: '短い', long: '長い', slow: '遅い', fast: '速い', late: '超過', good: '良好', few: '少ない', many: '多い', off: '30回でない' },

    left: function (s) { return '残り' + s + '秒'; },
    rate: function (r) { return r + '/分'; },

    pulse: {
      idle: function (min, max) { return min + '秒以上' + max + '秒以内'; },
      running: {
        short: function (min) { return 'まだ' + min + '秒未満'; },
        good: function (min, max) { return min + '〜' + max + '秒'; },
        long: function (min, max) { return max + '秒を超えた'; }
      },
      done: {
        short: function (min) { return '短い（' + min + '秒未満）'; },
        good: function () { return '良好'; },
        long: function (min, max) { return '長い（' + max + '秒超）'; }
      }
    },

    compression: {
      idle: '1回目の圧迫で計測開始',
      done: '1分間の回数',
      rateIdle: function (min, max) { return '圧迫のテンポ ' + min + '〜' + max + '/分'; },
      rateNow: function (r, judge) { return '圧迫のテンポ ' + r + '/分' + (judge ? '（' + judge + '）' : ''); },
      pause: function (s, judge) { return '中断 ' + s + '秒' + (judge ? '（' + judge + '）' : ''); },
      ventilating: function (s, judge) { return '換気中 ' + s + '秒' + (judge ? '（' + judge + '）' : ''); },
      // 5 回ごとのテンポの推移。古い順に並べる
      trend: function (rates, judge) { return 'テンポ ' + rates.join(' → ') + '/分' + (judge ? '（' + judge + '）' : ''); },
      doneAed: 'AED到着までの回数'
    },

    resume: {
      idle: '除細動のあとに計測',
      running: {
        good: function (limit) { return limit + '秒未満で再開'; },
        long: function (limit) { return limit + '秒に達した'; }
      },
      done: {
        good: function (limit) { return '良好（' + limit + '秒未満）'; },
        long: function (limit) { return '長い（' + limit + '秒以上）'; }
      }
    },

    aed: {
      idle: function (limit) { return '到着から' + limit + '秒以内'; },
      late: function (limit) { return limit + '秒を超えた'; },
      done: {
        good: function (limit) { return '良好（' + limit + '秒以内）'; },
        late: function (limit) { return '超過（' + limit + '秒超）'; }
      }
    },

    // 結果の一覧（計測画面の「結果」と、結果ページ）
    result: {
      pulse: { name: '脈拍・呼吸の確認', note: function (min, max) { return min + '秒以上' + max + '秒以内'; } },
      compression: { name: '胸骨圧迫（1分間）', note: function (min, max) { return 'テンポ ' + min + '〜' + max + '/分'; }, aedNote: function (s) { return s + 'でAED到着'; } },
      cycles: { name: '30回ごと', note: function (n) { return n + '回ずつ'; } },
      breath: { name: '換気による中断', note: function (limit) { return limit + '秒未満で再開'; } },
      aed: { name: 'AED到着〜除細動', note: function (limit) { return limit + '秒以内'; } },
      resume: { name: '除細動から圧迫再開', note: function (limit) { return limit + '秒未満で再開'; } }
    },
    cycleSep: '・',
    longest: function (s) { return '最長 ' + s + '秒'; },
    breathState: function (count, longCount, judge) {
      return longCount > 0 ? count + '回中 ' + longCount + '回 ' + judge : count + '回 ' + judge;
    },
    noPause: 'なし',

    // 大きなボタン（押すと起こること）
    button: {
      startPulse: '脈拍・呼吸確認開始',
      endPulse: '脈拍なし・呼吸なし',
      compress: '圧迫',
      compressHint: '1回ごとに押す',
      ventilate: '換気開始',
      ventilating: '換気中',
      arriveAed: 'AED到着',
      shock: '除細動実行',
      toCompression: '胸骨圧迫へ',
      toAed: 'AEDへ',
      toResume: '圧迫再開へ',
      toResult: '結果を見る',
      next: '次の人へ',
      resume: '胸骨圧迫再開',
      resumeHint: '再開したら押す'
    },

    // 結果の受け渡し（CCF計測器と同じ作り）
    showResultButton: '詳しい結果',
    handoffButton: '結果を渡す',
    handoffNote: 'iPad などのカメラで読み取ると、\n大きな画面で結果が開きます。',
    handoffCheck: '開いた結果の終了時刻と回数が、\n上と同じか確かめてください。',
    handoffHint: 'カメラで読めない PC には、リンクを送ります。',
    handoffQrLabel: '結果ページを開く図',
    handoffUrlLabel: '結果ページのリンク',
    sendLink: 'リンクを送る',
    copyLink: 'リンクをコピー',
    shareTitle: 'BLS 計測結果',
    copied: 'リンクをコピーしました。\nメールや LINE などに貼り付けて送ってください。',
    copyPrompt: '上のリンクを選んで、コピーしてください。',
    handoffFinished: function (clock) { return clock + ' 終了'; },
    handoffCount: function (count) { return '胸骨圧迫 ' + count + '回'; },
    handoffShock: function (s) { return '除細動 ' + s + '秒'; },

    // 結果ページ（result.html）
    resultPageTitle: '川崎ECCトレーニングサイト BLS計測結果 ver1.0',
    siteName: '川崎ECCトレーニングサイト BLS計測器',
    resultTitle: 'BLS 計測結果',
    backToTimer: '計測画面へ',
    list: '一覧',
    clearList: '一覧を消去',
    toPhoneLayout: 'スマホ版へ',
    toTabletLayout: 'タブレット版へ',
    resultMeta: function (number, finished, mode) {
      return (number === null ? '' : '結果 ' + number + ' ・ ') + mode + ' ・ ' + finished + ' 終了';
    },
    resultNumber: function (number) { return '結果 ' + number; },
    timeline: '1分間の経過',
    keyCompress: '圧迫',
    keyPause: '中断',
    keyLong: function (limit) { return limit + '秒以上の中断'; },
    tempoTitle: 'テンポの推移（直近5回の移動平均）',
    tempoSummary: function (min, max, out, all) { return 'テンポの移動平均の推移。' + min + '〜' + max + '/分、範囲外は ' + all + ' 回のうち ' + out + ' 回'; },
    tempoKey: function (min, max) { return min + '〜' + max + '/分'; },
    tempoLabel: function (from, to, rate, judge) { return from + '〜' + to + ' ' + rate + '/分 ' + judge; },
    tempoOut: '範囲外',
    tempoEmpty: '5回続けた圧迫がありません。',
    log: '記録',
    cycleLabel: function (n) { return '圧迫 ' + n; },
    pauseLabel: function (n) { return '中断 ' + n; },
    breathLabel: function (n) { return '換気 ' + n; },
    startedAt: function (clock) { return clock + 'から'; },
    cutTag: '1分で終了',
    aedCutTag: 'AED到着で終了',
    listTitle: '結果の一覧',
    listMeta: function (count) { return 'この端末で開いた結果 ・ ' + count + ' 件'; },
    listHint: 'それぞれの結果を押すと、その結果の詳しいページが開きます。',
    listEmpty: 'まだ結果がありません。\nスマホの「結果を渡す」の図を、この端末のカメラで読み取ってください。',
    clearQuestion: '結果の一覧を消去しますか？',
    clearYes: '消去する',
    clearNo: 'やめる',
    invalid: '結果を読み込めませんでした。\nQR コードを読み取り直すか、リンクを送り直してください。'
  };

  LABELS.en = {
    pageTitle: 'Kawasaki ECC Training Site BLS Timer ver1.0',
    appName: 'BLS Timer',
    share: 'Share',
    shareApp: 'Share app',
    qrLabel: 'QR code that opens this app',
    reset: 'Reset',
    close: 'Close',
    resetQuestion: 'Clear the results and reset?',
    resetYes: 'Clear and reset',
    resetNo: 'Cancel',
    items: 'Items',
    modeGroup: 'Compression mode',
    mode302: '30:2',
    modeContinuous: 'Cont.',
    modeContinuousLabel: 'Continuous compressions',
    modeName: { '30:2': '30:2', continuous: 'Continuous' },

    soundOn: 'Click\non',
    soundOff: 'Click\noff',
    soundLabel: 'Click sound for compressions',

    seconds: 's',
    times: '',
    none: '–',
    measuring: 'Timing',
    notDone: 'Not done',

    tile: { pulse: 'Pulse check', compression: 'Compressions', aed: 'AED', resume: 'Resume' },

    title: { pulse: 'Pulse and breathing check', compression: 'Chest compressions', aed: 'AED arrival to shock', resume: 'Resuming after the shock', result: 'Results' },

    judge: { short: 'Too short', long: 'Too long', slow: 'Too slow', fast: 'Too fast', late: 'Over', good: 'Good', few: 'Too few', many: 'Too many', off: 'Not 30' },

    left: function (s) { return s + ' s left'; },
    rate: function (r) { return r + '/min'; },

    pulse: {
      idle: function (min, max) { return 'At least ' + min + ', no more than ' + max + ' s'; },
      running: {
        short: function (min) { return 'Under ' + min + ' s'; },
        good: function (min, max) { return min + '–' + max + ' s'; },
        long: function (min, max) { return 'Over ' + max + ' s'; }
      },
      done: {
        short: function (min) { return 'Too short (under ' + min + ' s)'; },
        good: function () { return 'Good'; },
        long: function (min, max) { return 'Too long (over ' + max + ' s)'; }
      }
    },

    compression: {
      idle: 'Starts at the first compression',
      done: 'Compressions in 1 minute',
      rateIdle: function (min, max) { return 'Compression rate ' + min + '–' + max + '/min'; },
      rateNow: function (r, judge) { return 'Compression rate ' + r + '/min' + (judge ? ' (' + judge + ')' : ''); },
      pause: function (s, judge) { return 'Pause ' + s + ' s' + (judge ? ' (' + judge + ')' : ''); },
      ventilating: function (s, judge) { return 'Breaths ' + s + ' s' + (judge ? ' (' + judge + ')' : ''); },
      trend: function (rates, judge) { return 'Rate ' + rates.join(' → ') + '/min' + (judge ? ' (' + judge + ')' : ''); },
      doneAed: 'Compressions until AED arrival'
    },

    resume: {
      idle: 'Starts at the shock',
      running: {
        good: function (limit) { return 'Resume in under ' + limit + ' s'; },
        long: function (limit) { return 'Reached ' + limit + ' s'; }
      },
      done: {
        good: function (limit) { return 'Good (under ' + limit + ' s)'; },
        long: function (limit) { return 'Too long (' + limit + ' s or more)'; }
      }
    },

    aed: {
      idle: function (limit) { return 'Within ' + limit + ' s of arrival'; },
      late: function (limit) { return 'Over ' + limit + ' s'; },
      done: {
        good: function (limit) { return 'Good (within ' + limit + ' s)'; },
        late: function (limit) { return 'Over ' + limit + ' s'; }
      }
    },

    result: {
      pulse: { name: 'Pulse and breathing', note: function (min, max) { return min + '–' + max + ' s'; } },
      compression: { name: 'Compressions (1 min)', note: function (min, max) { return 'Rate ' + min + '–' + max + '/min'; }, aedNote: function (s) { return 'AED arrived at ' + s; } },
      cycles: { name: 'Each cycle', note: function (n) { return n + ' per cycle'; } },
      breath: { name: 'Pauses for breaths', note: function (limit) { return 'Resume in under ' + limit + ' s'; } },
      aed: { name: 'AED arrival to shock', note: function (limit) { return 'Within ' + limit + ' s'; } },
      resume: { name: 'Shock to compressions', note: function (limit) { return 'Resume in under ' + limit + ' s'; } }
    },
    cycleSep: ' · ',
    longest: function (s) { return 'Longest ' + s + 's'; },
    breathState: function (count, longCount, judge) {
      return longCount > 0 ? longCount + ' of ' + count + ' ' + judge.toLowerCase() : count + ' · ' + judge;
    },
    noPause: 'None',

    button: {
      startPulse: 'Start pulse check',
      endPulse: 'No pulse, no breathing',
      compress: 'Compression',
      compressHint: 'Tap for each one',
      ventilate: 'Start breaths',
      ventilating: 'Breaths',
      arriveAed: 'AED arrived',
      shock: 'Deliver shock',
      toCompression: 'To compressions',
      toAed: 'To AED',
      toResume: 'To resume',
      toResult: 'See results',
      next: 'Next person',
      resume: 'Resume compressions',
      resumeHint: 'Tap when compressions resume'
    },

    showResultButton: 'Details',
    handoffButton: 'Hand off results',
    handoffNote: 'Scan with an iPad or another camera\nto open the results on a large screen.',
    handoffCheck: 'Check that the end time and count\nmatch the ones above.',
    handoffHint: 'For a PC without a camera, send the link.',
    handoffQrLabel: 'QR code that opens the results page',
    handoffUrlLabel: 'Link to the results page',
    sendLink: 'Send link',
    copyLink: 'Copy link',
    shareTitle: 'BLS results',
    copied: 'The link was copied.\nPaste it into an email or a message to send it.',
    copyPrompt: 'Select the link above and copy it.',
    handoffFinished: function (clock) { return 'Ended ' + clock; },
    handoffCount: function (count) { return count + ' compressions'; },
    handoffShock: function (s) { return 'Shock ' + s + ' s'; },

    resultPageTitle: 'Kawasaki ECC Training Site BLS Results ver1.0',
    siteName: 'Kawasaki ECC Training Site BLS Timer',
    resultTitle: 'BLS results',
    backToTimer: 'Back to timer',
    list: 'List',
    clearList: 'Clear list',
    toPhoneLayout: 'Phone view',
    toTabletLayout: 'Tablet view',
    resultMeta: function (number, finished, mode) {
      return (number === null ? '' : 'Result ' + number + ' · ') + mode + ' · ended ' + finished;
    },
    resultNumber: function (number) { return 'Result ' + number; },
    timeline: 'The minute',
    keyCompress: 'Compressions',
    keyPause: 'Pause',
    keyLong: function (limit) { return 'Pause of ' + limit + ' s or more'; },
    tempoTitle: 'Rate trend (moving average of 5)',
    tempoSummary: function (min, max, out, all) { return 'Moving average of the rate, ' + min + '–' + max + '/min, out of range ' + out + ' of ' + all; },
    tempoKey: function (min, max) { return min + '–' + max + '/min'; },
    tempoLabel: function (from, to, rate, judge) { return from + '–' + to + ' ' + rate + '/min ' + judge; },
    tempoOut: 'Out of range',
    tempoEmpty: 'No run of 5 compressions.',
    log: 'Log',
    cycleLabel: function (n) { return 'Cycle ' + n; },
    pauseLabel: function (n) { return 'Pause ' + n; },
    breathLabel: function (n) { return 'Breaths ' + n; },
    startedAt: function (clock) { return 'from ' + clock; },
    cutTag: 'cut at 1 min',
    aedCutTag: 'cut at AED arrival',
    listTitle: 'Results',
    listMeta: function (count) { return 'Opened on this device · ' + count; },
    listHint: 'Tap a result to open its details.',
    listEmpty: 'No results yet.\nScan the “Hand off results” code on the phone with this device’s camera.',
    clearQuestion: 'Clear the list of results?',
    clearYes: 'Clear',
    clearNo: 'Cancel',
    invalid: 'The result could not be loaded.\nScan the QR code again or send the link again.'
  };

  var lang = new URLSearchParams(root.location.search).get('lang') === 'en' ? 'en' : 'ja';
  var L = LABELS[lang];
  root.BLSLang = lang;
  root.BLSLabels = L;
  root.BLSLabelSets = LABELS; // テストで、日本語と英語の項目がそろっているか確かめる

  // このサイトのページを、同じ言語で開くアドレス（# より後ろなどは付けない）
  root.BLSWithLang = function (path) {
    var url = new URL(path, root.location.href);
    return url.origin + url.pathname + (lang === 'en' ? '?lang=en' : '');
  };

  // このアプリを同じ言語で開くアドレス
  root.BLSAppUrl = function () {
    return root.BLSWithLang('./');
  };

  // 英語のときだけ、HTML に書いてある言葉を入れ替える。日本語のときは HTML のまま使う
  if (lang !== 'en') {
    return;
  }
  document.documentElement.lang = lang;
  Array.prototype.forEach.call(document.querySelectorAll('[data-label]'), function (el) {
    el.textContent = L[el.getAttribute('data-label')];
  });
  Array.prototype.forEach.call(document.querySelectorAll('[data-label-aria]'), function (el) {
    el.setAttribute('aria-label', L[el.getAttribute('data-label-aria')]);
  });
  Array.prototype.forEach.call(document.querySelectorAll('a.back-link'), function (a) {
    a.href = root.BLSWithLang(a.getAttribute('href'));
  });
})(this);
