// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 keiimai

(function () {
  'use strict';

  var T = BLSTimer;
  var L = BLSLabels;
  var Store = BLSStore;
  var Feedback = BLSFeedback;
  var timer = T.createTimer(Store.loadMode());

  // 項目は、この順に進む。前の項目には戻らない
  var ITEMS = ['pulse', 'compression', 'aed', 'resume'];
  var VIEWS = ITEMS.concat('result');
  // 上の枠で先にとばせる項目（圧迫再開は、除細動で始まる）
  var SKIP_TO = ['compression', 'aed'];
  var TREND_COUNT = 3; // 計測中に並べる、テンポの移動平均の数
  var TREND_STEP = 5;  // 並べる移動平均の間（圧迫の回数）
  // 計測画面の「結果」に並べる行
  var ROWS = ['pulse', 'compression', 'cycles', 'breath', 'aed', 'resume'];

  // 画面やボタンが変わった直後は、続けて押しても次の操作として受け付けない
  var GUARD_MOVE_MS = 500;    // 別の項目に移った直後、計測を始めた直後
  var GUARD_ARRIVE_MS = 700;  // AED 到着の直後（続けて押して除細動にならないように）
  var GUARD_MINUTE_MS = 1500; // 1 分が終わった直後
  var GUARD_REST_MS = 1000;   // 1 分が終わっても押し続けている間は、これだけあくまで待つ
  var REST_WINDOW_MS = 15000; // 上の「押し続けている」を見る長さ

  var PULSE_SCALE_MS = 15000;  // 脈拍・呼吸の目盛りの右端
  var AED_SCALE_MS = 60000;    // AED の目盛りの右端
  var RESUME_SCALE_MS = 15000; // 除細動後の圧迫再開の目盛りの右端

  var pulseMin = T.PULSE_MIN_MS / 1000;
  var pulseMax = T.PULSE_MAX_MS / 1000;
  var shockLimit = T.SHOCK_LIMIT_MS / 1000;
  var breathLimit = T.BREATH_LIMIT_MS / 1000;
  var resumeLimit = T.RESUME_LIMIT_MS / 1000;

  function byId(id) {
    return document.getElementById(id);
  }

  var el = {
    app: byId('app'),
    reset: byId('button-reset'),
    stage: byId('stage'),
    title: byId('stage-title'),
    meter: byId('meter'),
    value: byId('value'),
    unit: byId('unit'),
    message: byId('message'),
    note: byId('note'),
    bar: byId('bar'),
    mark: byId('bar-mark'),
    rows: byId('rows'),
    mode302: byId('mode-302'),
    modeContinuous: byId('mode-continuous'),
    sideRow: byId('side'),
    vent: byId('button-vent'),
    side: byId('button-side'),
    resultButtons: byId('result-buttons'),
    showResult: byId('button-show-result'),
    handoff: byId('button-handoff'),
    pad: byId('pad'),
    main: byId('button-main'),
    mainText: byId('main-text'),
    mainHint: byId('main-hint'),
    ask: byId('ask'),
    yes: byId('button-yes'),
    no: byId('button-no')
  };

  var tiles = {};
  var rows = {};
  ITEMS.forEach(function (name) {
    var tile = byId('tile-' + name);
    tiles[name] = { box: tile, value: tile.querySelector('.tile-value'), state: tile.querySelector('.tile-state') };
  });
  ROWS.forEach(function (name) {
    var row = byId('row-' + name);
    rows[name] = { box: row, value: row.querySelector('.row-value'), state: row.querySelector('.row-state') };
  });

  // 端末の時計（Date.now）を使う。performance.now はスマホのスリープ中に止まることがあるため。
  // 時計合わせで時刻が戻っても、経過時間が減らないようにする
  var lastNow = 0;
  function now() {
    lastNow = Math.max(lastNow, Date.now());
    return lastNow;
  }

  var view = 'pulse';
  var padGuard = 0;
  var aedGuard = 0;
  var minuteSeen = false; // 1 分が終わったことを、もう知らせたか

  function saveState() {
    Store.saveState({ savedAt: now(), view: view, state: timer.exportState() });
  }

  function restoreState() {
    var saved = Store.loadState();
    if (!saved) {
      // 保存がない（結果ページの［リセット］で消した）ときは、最初から
      timer.reset();
      view = 'pulse';
      aedGuard = 0;
    } else if (timer.importState(saved.state)) {
      // 端末の時計が戻っていても、経過時間が減らないようにする
      lastNow = Math.max(lastNow, Number(saved.savedAt) || 0);
      view = VIEWS.indexOf(saved.view) >= 0 ? saved.view : 'pulse';
    }
    minuteSeen = timer.snapshot(now()).compression.phase === 'done';
  }

  // 同じ値なら書き換えない（毎フレーム呼ぶため）
  function setText(node, text) {
    if (node.textContent !== text) {
      node.textContent = text;
    }
  }

  function setClass(node, className) {
    if (node.className !== className) {
      node.className = className;
    }
  }

  function setHidden(node, hidden) {
    if (node.hidden !== hidden) {
      node.hidden = hidden;
    }
  }

  function seconds(ms) {
    return T.formatSeconds(ms) + L.seconds;
  }

  // 計測中の色。良好のうちは緑、悪い時間が近づいたら黄、良好でないと決まったら赤
  function limitTone(ms, warnMs, bad) {
    if (bad) {
      return 'poor';
    }
    return T.isNear(ms, warnMs) ? 'warn' : 'good';
  }

  // テンポの色。5 回目までは色を付けない。そのあとは一番新しい 5 回で、100〜120 なら緑、外れていれば赤
  function rateTone(judge) {
    return judge === null ? '' : (judge === 'good' ? 'good' : 'poor');
  }

  // 計測中の項目の色（上の枠と中央の面で使う）
  function liveTone(name, x) {
    if (name === 'pulse') {
      // 5 秒に届くまでは色を付けない。5 秒から緑、8 秒から黄、10 秒を超えたら赤
      return x.judge === 'short' ? '' : limitTone(x.ms, T.PULSE_WARN_MS, x.judge === 'long');
    }
    if (name === 'compression') {
      return rateTone(x.recentJudge);
    }
    if (name === 'aed') {
      return limitTone(x.ms, T.SHOCK_WARN_MS, x.judge === 'late');
    }
    return limitTone(x.ms, T.PAUSE_WARN_MS, x.judge === 'long');
  }

  function doneTone(judge) {
    if (judge === null) {
      return '';
    }
    return judge === 'good' ? 'good' : 'poor';
  }

  // 1 つの項目のまとめ（上の枠と結果の一覧で使う）
  function brief(name, snap) {
    var x = snap[name];
    if (x.phase === 'idle') {
      return { value: L.none, state: '', tone: '', judge: '' };
    }
    if (name === 'compression') {
      var count = x.count + L.times;
      if (x.phase === 'running') {
        return { value: count, state: L.left(x.secondsLeft), tone: liveTone(name, x), judge: '' };
      }
      return {
        value: count,
        state: x.rate === null ? '' : L.rate(x.rate),
        tone: doneTone(x.judge),
        judge: x.judge === null ? '' : L.judge[x.judge]
      };
    }
    if (x.phase === 'running') {
      return { value: seconds(x.ms), state: L.measuring, tone: liveTone(name, x), judge: '' };
    }
    return { value: seconds(x.ms), state: L.judge[x.judge], tone: doneTone(x.judge), judge: L.judge[x.judge] };
  }

  // 上の枠で移れるか。先の項目にだけ、今の項目を計っていないときに移れる（前の項目には戻らない）
  function canSkipTo(name, snap) {
    return SKIP_TO.indexOf(name) >= 0 && VIEWS.indexOf(name) > VIEWS.indexOf(view) &&
      snap[name].phase === 'idle' && view !== 'result' && snap[view].phase !== 'running';
  }

  function renderTiles(snap) {
    ITEMS.forEach(function (name) {
      var b = brief(name, snap);
      var tile = tiles[name];
      setText(tile.value, b.value);
      setText(tile.state, b.state);
      setClass(tile.box, 'tile' + (b.tone ? ' tone-' + b.tone : ''));
      var current = String(view === name);
      if (tile.box.getAttribute('aria-current') !== current) {
        tile.box.setAttribute('aria-current', current);
      }
      var disabled = !canSkipTo(name, snap);
      if (tile.box.disabled !== disabled) {
        tile.box.disabled = disabled;
      }
    });
  }

  function setRow(name, value, state, tone) {
    var row = rows[name];
    setText(row.value, value);
    setText(row.state, state);
    setClass(row.box, tone ? 'tone-' + tone : '');
  }

  // 計測画面の「結果」。終わっていない項目は「未実施」
  function renderRows(snap) {
    ['pulse', 'aed'].forEach(function (name) {
      var x = snap[name];
      var done = x.phase === 'done';
      setRow(name, done ? seconds(x.ms) : L.none, done ? L.judge[x.judge] : L.notDone, done ? doneTone(x.judge) : '');
    });

    // 連続胸骨圧迫では、30回ごとと換気の行を出さない
    var is302 = snap.mode === '30:2';
    setHidden(rows.cycles.box, !is302);
    setHidden(rows.breath.box, !is302);

    var c = snap.compression;
    if (c.phase !== 'done') {
      ['compression', 'cycles', 'breath'].forEach(function (name) {
        setRow(name, L.none, L.notDone, '');
      });
    } else {
      var d = c.detail;
      var judge = c.judge === null ? '' : L.judge[c.judge];
      setRow('compression', c.count + L.times, [c.rate === null ? '' : L.rate(c.rate), judge].filter(Boolean).join(' '), doneTone(c.judge));
      // AED の到着で、1 分より前に終わった
      setText(byId('note-compression'), L.result.compression.note(T.RATE_MIN, T.RATE_MAX) +
        (c.endedBy === 'aed' ? L.cycleSep + L.result.compression.aedNote(seconds(c.elapsed)) : ''));
      setRow('cycles', d.cycles.map(function (x) { return x.count; }).join(L.cycleSep),
        d.cycleJudge === null ? '' : L.judge[d.cycleJudge], d.cycleJudge === null ? '' : (d.cycleJudge === 'good' ? 'good' : 'poor'));
      var b = d.breath;
      if (b.count === 0) {
        setRow('breath', L.none, L.noPause, '');
      } else {
        setRow('breath', L.longest(T.formatSeconds(b.longest)),
          b.judge === null ? b.count + L.times : L.breathState(b.count, b.longCount, L.judge[b.judge]),
          b.judge === null ? '' : doneTone(b.judge));
      }
    }

    var r = snap.resume;
    var resumed = r.phase === 'done';
    setRow('resume', resumed ? seconds(r.ms) : L.none, resumed ? L.judge[r.judge] : L.notDone, resumed ? doneTone(r.judge) : '');
  }

  function setBar(className, share) {
    setClass(el.bar, 'bar ' + className);
    setHidden(el.mark, share === null);
    if (share !== null) {
      var percent = (Math.min(1, share) * 100).toFixed(1) + '%';
      if (className === 'bar-minute') {
        el.mark.style.left = '0';
        el.mark.style.width = percent;
      } else {
        el.mark.style.left = percent;
        el.mark.style.width = '';
      }
    }
  }

  function stagePulse(x) {
    setText(el.value, T.formatSeconds(x.ms || 0));
    setText(el.unit, L.seconds);
    setText(el.message, x.phase === 'idle' ? L.pulse.idle(pulseMin, pulseMax) : L.pulse[x.phase][x.judge](pulseMin, pulseMax));
    setText(el.note, '');
    setBar('bar-pulse', x.ms === null ? null : x.ms / PULSE_SCALE_MS);
    if (x.phase === 'running') {
      return liveTone('pulse', x);
    }
    return x.phase === 'done' ? doneTone(x.judge) : '';
  }

  function stageCompression(x, snap) {
    setText(el.value, String(x.count));
    setText(el.unit, L.times);
    var message = L.compression[x.phase];
    if (x.phase === 'running') {
      message = L.left(x.secondsLeft);
    } else if (x.endedBy === 'aed') {
      message = L.compression.doneAed;
    }
    setText(el.message, message);
    setBar('bar-minute', x.elapsed / T.COUNT_MS);

    if (x.phase === 'running') {
      // 換気中（30:2）。7 秒までは緑、7 秒から黄、10 秒に届いたら赤
      if (x.pause && x.pause.kind === 'breath') {
        setText(el.note, L.compression.ventilating(T.formatSeconds(x.pause.ms), x.pause.judge === 'long' ? L.judge.long : ''));
        return limitTone(x.pause.ms, T.PAUSE_WARN_MS, x.pause.judge === 'long');
      }
      // 最後の圧迫から 1.5 秒以上あいている。30:2 では換気と同じ色。連続胸骨圧迫では判定しないので色を付けない
      if (x.pause) {
        setText(el.note, L.compression.pause(T.formatSeconds(x.pause.ms), x.pause.judge === 'long' ? L.judge.long : ''));
        return x.mode === '30:2' ? limitTone(x.pause.ms, T.PAUSE_WARN_MS, x.pause.judge === 'long') : '';
      }
      // テンポは直近 5 回の移動平均。5 回目から、今の値と、5 回前・10 回前の値を古い順に並べて推移を見せる。
      // 色は今の値で決める（100〜120 なら緑、外れていれば赤）
      if (x.recentRate === null) {
        setText(el.note, L.compression.rateIdle(T.RATE_MIN, T.RATE_MAX));
        return '';
      }
      var trend = trendRates(x.detail.tempo);
      setText(el.note, L.compression.trend(trend, x.recentJudge === 'good' ? '' : L.judge[x.recentJudge]));
      return rateTone(x.recentJudge);
    }

    if (x.phase === 'done') {
      setText(el.note, x.rate === null ? '' : L.compression.rateNow(x.rate, x.judge === null ? '' : L.judge[x.judge]));
      return doneTone(x.judge);
    }
    setText(el.note, L.compression.rateIdle(T.RATE_MIN, T.RATE_MAX));
    return '';
  }

  // 移動平均の一覧から、今の値と、TREND_STEP 回ずつさかのぼった値を、古い順に TREND_COUNT 個まで取り出す
  function trendRates(tempo) {
    var list = [];
    for (var i = tempo.length - 1; i >= 0 && list.length < TREND_COUNT; i -= TREND_STEP) {
      list.unshift(tempo[i].rate);
    }
    return list;
  }

  // 除細動から圧迫の再開まで。7 秒までは緑、7 秒から黄、10 秒に届いたら赤
  function stageResume(x) {
    setText(el.value, T.formatSeconds(x.ms || 0));
    setText(el.unit, L.seconds);
    var text;
    if (x.phase === 'idle') {
      text = L.resume.idle;
    } else if (x.phase === 'running') {
      text = L.resume.running[x.judge === 'long' ? 'long' : 'good'](resumeLimit);
    } else {
      text = L.resume.done[x.judge](resumeLimit);
    }
    setText(el.message, text);
    setText(el.note, x.phase === 'idle' ? L.result.resume.note(resumeLimit) : '');
    setBar('bar-resume', x.ms === null ? null : x.ms / RESUME_SCALE_MS);
    if (x.phase === 'running') {
      return liveTone('resume', x);
    }
    return x.phase === 'done' ? doneTone(x.judge) : '';
  }

  function stageAed(x) {
    setText(el.value, T.formatSeconds(x.ms || 0));
    setText(el.unit, L.seconds);
    var text;
    if (x.phase === 'idle') {
      text = L.aed.idle(shockLimit);
    } else if (x.phase === 'running') {
      text = x.judge === 'late' ? L.aed.late(shockLimit) : L.left(x.secondsLeft);
    } else {
      text = L.aed.done[x.judge](shockLimit);
    }
    setText(el.message, text);
    setText(el.note, '');
    setBar('bar-aed', x.ms === null ? null : x.ms / AED_SCALE_MS);
    if (x.phase === 'running') {
      // 35 秒までは緑、35 秒から黄、45 秒を超えたら赤
      return liveTone('aed', x);
    }
    return x.phase === 'done' ? doneTone(x.judge) : '';
  }

  // 大きなボタンに出す言葉と色、押したときにすること
  function mainAction(snap) {
    var B = L.button;
    if (view === 'pulse') {
      return {
        idle: { text: B.startPulse, tone: 'start', run: startPulse },
        running: { text: B.endPulse, tone: 'stop', run: endPulse },
        done: { text: B.toCompression, tone: 'start', run: function () { move('compression'); } }
      }[snap.pulse.phase];
    }
    // どの画面も先へ進むだけで、前の項目には戻らない
    var toResult = { text: B.toResult, tone: 'start', run: function () { move('result'); } };
    var x = snap.compression;
    if (view === 'compression') {
      // 換気中（30:2）。次の 1 回で胸骨圧迫再開（換気開始の直後は受け付けない）
      if (x.pause && x.pause.kind === 'breath') {
        return { text: B.resume, hint: B.resumeHint, tone: 'compress', run: compress };
      }
      if (x.phase !== 'done') {
        return { text: B.compress, hint: B.compressHint, tone: 'compress', run: compress, rapid: true };
      }
      return { text: B.toAed, tone: 'start', run: function () { move('aed'); } };
    }
    if (view === 'aed') {
      if (snap.aed.phase === 'idle') {
        return { text: B.arriveAed, tone: 'start', run: pressAed };
      }
      if (snap.aed.phase === 'running') {
        return { text: B.shock, tone: 'shock', run: pressAed };
      }
      return snap.resume.phase === 'done' ? toResult : { text: B.toResume, tone: 'start', run: function () { move('resume'); } };
    }
    if (view === 'resume') {
      if (snap.resume.phase === 'running') {
        return { text: B.resume, hint: B.resumeHint, tone: 'compress', run: resumeCompressions };
      }
      // 待機のままこの画面にいることはない（除細動で始まる）
      return toResult;
    }
    return { text: B.next, tone: 'start', run: openAsk };
  }

  // 胸骨圧迫の画面に、換気開始（30:2）と AED到着のボタンを出す。
  // AED到着を押すと、胸骨圧迫は終わり、AED の画面に移る（胸骨圧迫の画面には戻らない）
  function renderSide(snap) {
    var x = snap.compression;
    var showVent = view === 'compression' && snap.mode === '30:2' && x.phase === 'running';
    var show = view === 'compression' && snap.aed.phase === 'idle';
    setHidden(el.sideRow, !(show || showVent));
    setHidden(el.vent, !showVent);
    setHidden(el.side, !show);
    if (showVent) {
      var p = x.pause && x.pause.kind === 'breath' ? x.pause : null;
      setText(el.vent, p ? L.button.ventilating + '　' + seconds(p.ms) : L.button.ventilate);
      // ボタンは判定の色にしない（判定は中央の面で示す）。換気中は押した状態として塗る
      setClass(el.vent, 'num' + (p ? ' is-on' : ''));
    }
    if (show) {
      setText(el.side, L.button.arriveAed);
    }
  }

  // 30:2 と連続胸骨圧迫の切り替え。圧迫を数え始めたら、リセットするまで変えられない
  function renderModes(snap) {
    var locked = snap.compression.phase !== 'idle';
    [[el.mode302, '30:2'], [el.modeContinuous, 'continuous']].forEach(function (pair) {
      var pressed = String(snap.mode === pair[1]);
      if (pair[0].getAttribute('aria-pressed') !== pressed) {
        pair[0].setAttribute('aria-pressed', pressed);
      }
      if (pair[0].disabled !== locked) {
        pair[0].disabled = locked;
      }
    });
  }

  function render() {
    var t = now();
    var snap = timer.snapshot(t);
    noticeMinute(t, snap);

    renderTiles(snap);

    var isResult = view === 'result';
    setText(el.title, L.title[view]);
    setHidden(el.meter, isResult);
    setHidden(el.rows, !isResult);
    var tone = '';
    if (isResult) {
      renderRows(snap);
    } else {
      tone = { pulse: stagePulse, compression: stageCompression, aed: stageAed, resume: stageResume }[view](snap[view], snap);
    }
    setClass(el.stage, 'stage view-' + view + (tone ? ' tone-' + tone : ''));
    setClass(el.app, 'app view-' + view);

    renderModes(snap);
    renderSide(snap);
    // 結果の画面では、詳しい結果のページを開くボタンと、タブレットなどに渡すボタンを出す
    setHidden(el.resultButtons, !(isResult && snap.finishedAt !== null));

    var action = mainAction(snap);
    setText(el.mainText, action.text);
    setText(el.mainHint, action.hint || '');
    setClass(el.main, 'tone-' + action.tone);
  }

  // 1 分が終わったことを知らせる。続けて押していても次へ進まないようにする
  function noticeMinute(t, snap) {
    if (minuteSeen || snap.compression.phase !== 'done') {
      return;
    }
    minuteSeen = true;
    Feedback.minute();
    if (view === 'compression') {
      padGuard = Math.max(padGuard, t + GUARD_MINUTE_MS);
    }
    afterAction(true);
  }

  function move(name) {
    view = name;
    padGuard = now() + GUARD_MOVE_MS;
  }

  function startPulse(t) {
    timer.startPulse(t);
    padGuard = t + GUARD_MOVE_MS;
  }

  function endPulse(t) {
    timer.endPulse(t);
    move('compression');
  }

  function compress(t) {
    if (!timer.compress(t)) {
      return;
    }
    if (timer.snapshot(t).compression.count === 1) {
      minuteSeen = false;
    }
    Feedback.compress();
    // 押したことが見えるように、少しの間だけ色を濃くする
    el.pad.classList.add('is-hit');
    setTimeout(function () {
      el.pad.classList.remove('is-hit');
    }, 70);
  }

  function pressAed(t) {
    if (t < aedGuard) {
      return;
    }
    if (timer.arriveAed(t)) {
      // AED が届いたら、胸骨圧迫は終わり、AED の画面に移る
      view = 'aed';
      minuteSeen = true;
      aedGuard = t + GUARD_ARRIVE_MS;
      padGuard = Math.max(padGuard, aedGuard);
      Feedback.press();
    } else if (timer.shock(t)) {
      // 除細動したら、圧迫再開の画面に移り、再開までを計る
      Feedback.press();
      view = 'resume';
      padGuard = t + GUARD_MOVE_MS;
    }
  }

  // 換気開始（30:2）。大きなボタンが「胸骨圧迫再開」に変わる。直後に押した分は受け付けない
  function pressVent() {
    var t = now();
    if (timer.ventilate(t)) {
      Feedback.press();
      padGuard = Math.max(padGuard, t + GUARD_MOVE_MS);
    }
    afterAction();
  }

  // 除細動のあと、圧迫を再開した。これで最後の項目が終わり、結果の画面に移る
  function resumeCompressions(t) {
    if (timer.resume(t)) {
      Feedback.press();
      move('result');
    }
  }

  function pressMain() {
    var t = now();
    var snap = timer.snapshot(t);
    var action = mainAction(snap);
    // 圧迫は、数え始めたあとは待たせない
    var rapid = action.rapid && snap.compression.phase === 'running';
    if (!rapid && t < padGuard) {
      var overrun = (snap.compression.phase === 'done' &&
        t - timer.exportState().compression.taps[0] < T.COUNT_MS + REST_WINDOW_MS &&
        (view === 'compression' || view === 'result')) ||
        // AED の画面に移ったあとも、圧迫のつもりで押し続けている（除細動にしない）
        (view === 'aed' && snap.aed.phase === 'running');
      if (overrun) {
        padGuard = Math.max(padGuard, t + GUARD_REST_MS);
      }
      return;
    }
    if (action.run !== compress && action.run !== pressAed && action.run !== resumeCompressions) {
      Feedback.press();
    }
    action.run(t);
    afterAction();
  }

  function openAsk() {
    el.ask.hidden = false;
    el.no.focus();
  }

  function closeAsk() {
    el.ask.hidden = true;
    el.reset.focus();
  }

  function resetAll() {
    timer.reset();
    view = 'pulse';
    minuteSeen = false;
    aedGuard = 0;
    padGuard = now() + GUARD_MOVE_MS;
    afterAction();
  }

  function afterAction(fromRender) {
    saveState();
    syncWakeLock();
    if (!fromRender) {
      render();
    }
  }

  // 計測中は画面が消えないようにする（Screen Wake Lock API。未対応の端末では何もしない）。
  // 毎フレームではなく、ボタン操作とタブ復帰のときだけ取得・解放する
  var wakeLock = null;
  var wakeLockPending = false;

  function isRunning() {
    return timer.snapshot(now()).running;
  }

  function syncWakeLock() {
    if (!('wakeLock' in navigator)) {
      return;
    }
    if (isRunning()) {
      if (wakeLock || wakeLockPending || document.visibilityState !== 'visible') {
        return;
      }
      wakeLockPending = true;
      navigator.wakeLock.request('screen').then(function (lock) {
        // 取得を待つ間に計測が終わっていたら、すぐ解放する
        if (!isRunning()) {
          lock.release();
          return;
        }
        wakeLock = lock;
        lock.addEventListener('release', function () {
          wakeLock = null;
        });
      }).catch(function () {
        // 断られたときは、次のボタン操作でやり直す
      }).then(function () {
        wakeLockPending = false;
      });
    } else if (wakeLock) {
      wakeLock.release();
      wakeLock = null;
    }
  }

  // 押した瞬間の時刻を記録するため、指が触れたとき（pointerdown）に受け付ける。
  // キーボードや読み上げ機能からの操作は click（detail が 0）で受け付ける
  function onPress(node, handler) {
    node.addEventListener('pointerdown', function (e) {
      if (e.button === 0) {
        handler();
      }
    });
    node.addEventListener('click', function (e) {
      if (e.detail === 0 && e.target.closest('button')) {
        handler();
      }
    });
  }

  onPress(el.pad, pressMain);

  onPress(el.side, function () {
    pressAed(now());
    afterAction();
  });

  onPress(el.vent, pressVent);

  [[el.mode302, '30:2'], [el.modeContinuous, 'continuous']].forEach(function (pair) {
    pair[0].addEventListener('click', function () {
      if (timer.setMode(pair[1])) {
        Store.saveMode(pair[1]);
        afterAction();
      }
    });
  });

  // 上の枠は、先の項目にとばすときだけ使う（前の項目には戻らない）
  ITEMS.forEach(function (name) {
    onPress(tiles[name].box, function () {
      if (canSkipTo(name, timer.snapshot(now()))) {
        move(name);
        afterAction();
      }
    });
  });

  // 結果ページのリンク。結果は # より後ろに入れる（サーバーには送られない）
  function resultUrl() {
    var code = BLSResultCode.encodeResult(timer.snapshot(now()));
    return BLSWithLang('result.html') + '#' + code;
  }

  el.showResult.addEventListener('click', function () {
    location.href = resultUrl();
  });

  el.handoff.addEventListener('click', function () {
    BLSHandoff.open(resultUrl(), el.handoff);
  });

  // リセットは、すべてを消して最初から。項目ごとに途中からやり直すことはしない
  el.reset.addEventListener('click', function () {
    if (timer.snapshot(now()).empty) {
      resetAll();
    } else {
      openAsk();
    }
  });

  el.yes.addEventListener('click', function () {
    closeAsk();
    resetAll();
  });

  el.no.addEventListener('click', closeAsk);

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && !el.ask.hidden) {
      closeAsk();
    }
  });

  // 長く押したときのメニューを出さない
  el.pad.addEventListener('contextmenu', function (e) {
    e.preventDefault();
  });

  // タブを離れると wake lock は自動で外れるので、戻ったときに取り直す
  document.addEventListener('visibilitychange', syncWakeLock);

  // 「戻る」で、ブラウザが覚えていた前の画面に戻ったときも、保存してある最新の状態を出す
  window.addEventListener('pageshow', function (e) {
    if (e.persisted) {
      restoreState();
      syncWakeLock();
    }
  });

  var rowNotes = {
    pulse: L.result.pulse.note(pulseMin, pulseMax),
    compression: L.result.compression.note(T.RATE_MIN, T.RATE_MAX),
    cycles: L.result.cycles.note(T.CYCLE_COUNT),
    breath: L.result.breath.note(breathLimit),
    aed: L.result.aed.note(shockLimit),
    resume: L.result.resume.note(resumeLimit)
  };
  ROWS.forEach(function (name) {
    setText(byId('name-' + name), L.result[name].name);
    setText(byId('note-' + name), rowNotes[name]);
  });
  ITEMS.forEach(function (name) {
    setText(byId('label-' + name), L.tile[name]);
  });

  function loop() {
    render();
    requestAnimationFrame(loop);
  }

  restoreState();
  syncWakeLock();
  loop();
})();
