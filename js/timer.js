// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 keiimai

// 計測と判定。画面には触らない。時刻はすべて呼び出す側から渡す（ミリ秒）
(function (root) {
  'use strict';

  var PULSE_MIN_MS = 5000;      // 脈拍・呼吸の確認：これより短いと「短い」
  var PULSE_MAX_MS = 10000;     // 脈拍・呼吸の確認：これより長いと「長い」
  var COUNT_MS = 60000;         // 胸骨圧迫の回数を数える時間
  var RATE_MIN = 100;           // 胸骨圧迫のテンポ（毎分）：これより少ないと「遅い」
  var RATE_MAX = 120;           // 胸骨圧迫のテンポ（毎分）：これより多いと「速い」
  var WINDOW_COUNT = 5;         // テンポの推移は、直近のこの回数の圧迫の移動平均で出す
  var PAUSE_MS = 1500;          // 圧迫の間隔がこれ以上なら、中断とみてテンポから除く
  var BREATH_LIMIT_MS = 10000;  // 換気（換気開始から胸骨圧迫再開まで）：この長さに届くと「長い」（10 秒未満で再開する）
  var RESUME_LIMIT_MS = 10000;  // 除細動から圧迫の再開まで：この長さに届くと「長い」（10 秒未満で再開する）
  var CYCLE_COUNT = 30;         // 30:2 の 1 サイクルの圧迫の回数
  var SHOCK_LIMIT_MS = 45000;   // AED 到着から除細動まで：これより長いと「超過」
  var BOUNCE_MS = 150;          // これより短い間隔で続けて押したら、1 回の圧迫とみなす

  // 計測中に黄にする所。ここを過ぎると、悪い時間（基準の秒数）が近いとして黄にする
  var PULSE_WARN_MS = 8000;     // 脈拍・呼吸：10 秒の 2 秒前
  var SHOCK_WARN_MS = 35000;    // AED：45 秒の 10 秒前
  var PAUSE_WARN_MS = 7000;     // 換気・中断・圧迫再開：10 秒の 3 秒前

  // 胸骨圧迫のやり方。30:2 は換気開始と胸骨圧迫再開を押す。連続胸骨圧迫は圧迫だけを押す
  var MODES = ['30:2', 'continuous'];
  var DEFAULT_MODE = 'continuous'; // 初めて開いたときのやり方

  var MAX_TAPS = COUNT_MS / BOUNCE_MS + 1;

  // 画面と同じ 0.1 秒単位（端数は切り捨て）
  function tenths(ms) {
    return Math.floor(ms / 100);
  }

  // 黄にする所を過ぎたか（画面と同じ 0.1 秒単位）
  function isNear(ms, warnMs) {
    return tenths(ms) >= tenths(warnMs);
  }

  // 秒の表示。10099 → '10.0'
  function formatSeconds(ms) {
    return (tenths(ms) / 10).toFixed(1);
  }

  // 残り時間の表示。0.1 秒でも残っていれば 1 秒とする
  function secondsLeft(ms) {
    return Math.max(0, Math.ceil(ms / 1000));
  }

  function judgePulse(ms) {
    if (tenths(ms) < tenths(PULSE_MIN_MS)) {
      return 'short';
    }
    return tenths(ms) > tenths(PULSE_MAX_MS) ? 'long' : 'good';
  }

  function judgeShock(ms) {
    return tenths(ms) > tenths(SHOCK_LIMIT_MS) ? 'late' : 'good';
  }

  function judgeRate(rate) {
    if (rate === null) {
      return null;
    }
    if (rate < RATE_MIN) {
      return 'slow';
    }
    return rate > RATE_MAX ? 'fast' : 'good';
  }

  // 換気（換気開始から胸骨圧迫再開まで）。9.9 秒までが良好、10.0 秒からが「長い」
  function judgeBreath(ms) {
    return tenths(ms) < tenths(BREATH_LIMIT_MS) ? 'good' : 'long';
  }

  // 除細動から圧迫の再開まで。9.9 秒までが良好、10.0 秒からが「長い」
  function judgeResume(ms) {
    return tenths(ms) < tenths(RESUME_LIMIT_MS) ? 'good' : 'long';
  }

  // 30 回ずつか
  function judgeCycle(count) {
    if (count === CYCLE_COUNT) {
      return 'good';
    }
    return count < CYCLE_COUNT ? 'few' : 'many';
  }

  // 圧迫 a と、次の圧迫 b の間（b がなければ、その後ずっと）に始めた換気
  function breathIn(breaths, a, b) {
    for (var i = 0; i < breaths.length; i++) {
      if (breaths[i].start >= a && breaths[i].start < b) {
        return breaths[i];
      }
    }
    return null;
  }

  // 圧迫と圧迫の間隔として、テンポに入れるか。中断（1.5 秒以上）と、換気をはさんだ間隔は入れない
  function isBeat(breaths, a, b) {
    return b - a < PAUSE_MS && !breathIn(breaths, a, b);
  }

  // 圧迫のテンポ（毎分）。圧迫と圧迫の間隔の平均から求め、中断と換気は除く。
  // 間隔が 2 つたまるまでは null
  function compressionRate(taps, breaths) {
    breaths = breaths || [];
    var count = 0;
    var sum = 0;
    for (var i = 1; i < taps.length; i++) {
      if (isBeat(breaths, taps[i - 1], taps[i])) {
        count++;
        sum += taps[i] - taps[i - 1];
      }
    }
    return count < 2 ? null : Math.round(60000 * count / sum);
  }

  // 中断か換気で区切った、圧迫の続いたまとまり。{ start, end, count, beats }
  //   beats：まとまりの中の、圧迫と圧迫の間隔（ミリ秒）。count - 1 個
  function splitRuns(taps, breaths) {
    breaths = breaths || [];
    var runs = [];
    taps.forEach(function (t, i) {
      if (i > 0 && isBeat(breaths, taps[i - 1], t)) {
        var run = runs[runs.length - 1];
        run.beats.push(t - run.end);
        run.end = t;
        run.count++;
      } else {
        runs.push({ start: t, end: t, count: 1, beats: [] });
      }
    });
    return runs;
  }

  // 1 つのまとまりの、テンポの移動平均。5 回目の圧迫から、その圧迫までの直近 5 回（4 つの間隔）で求める。
  // { start, end, rate, judge, run }：start は 5 回の 1 回目、end は 5 回目（この時刻のテンポ）
  function movingRates(run, index) {
    var taps = [run.start];
    run.beats.forEach(function (ms) {
      taps.push(taps[taps.length - 1] + ms);
    });
    var list = [];
    for (var i = WINDOW_COUNT - 1; i < taps.length; i++) {
      var from = taps[i - (WINDOW_COUNT - 1)];
      var rate = Math.round(60000 * (WINDOW_COUNT - 1) / (taps[i] - from));
      list.push({ start: from, end: taps[i], rate: rate, judge: judgeRate(rate), run: index });
    }
    return list;
  }

  // まとまりの間のすき間。最後のまとまりのあとは、1.5 秒以上あいたか、換気を始めていればすき間とする
  function gapsBetween(runs, breaths, at) {
    var gaps = [];
    runs.forEach(function (run, i) {
      var next = runs[i + 1];
      if (next) {
        gaps.push({ start: run.end, end: next.start, open: false });
      } else if (at - run.end >= PAUSE_MS || breathIn(breaths, run.end, Infinity)) {
        // 最後の圧迫のあと、まだ再開していない（終了後は、1 分が終わった所か AED の到着で切れている）
        gaps.push({ start: run.end, end: at, open: true });
      }
    });
    return gaps;
  }

  // まとまりと中断の一覧。時刻は 1 回目の圧迫からのミリ秒。
  //   c.mode：'30:2' か 'continuous'
  //   c.runs：splitRuns の結果を、1 回目の圧迫を 0 とした時刻にしたもの
  //   c.breaths：換気 { start, end }（end は胸骨圧迫再開。まだなら null）
  //   at：今の時刻（終了後は、1 分が終わった時刻か AED が到着した時刻）。done：終了したか
  // 中断の種類：breath（換気。30:2 だけ）、gap（それ以外の 1.5 秒以上のすき間）。
  // 30:2 では、換気開始を押さずに止まった gap も、10 秒に届いたら「長い」とする（届かなければ判定しない）。
  // 30:2 のサイクルは換気で区切る。連続胸骨圧迫は、すき間で区切る。
  // tempo：テンポの移動平均（movingRates）を、すべてのまとまりについて並べたもの
  // まとまりと中断は、結果ページでもこの関数で作り直す
  function describeCompression(c, at, done) {
    var is302 = c.mode === '30:2';
    var breaths = is302 ? c.breaths : [];
    var runs = c.runs;

    var pauses = gapsBetween(runs, breaths, at).map(function (g) {
      var breath = breathIn(breaths, g.start, g.open ? Infinity : g.end);
      if (breath) {
        var open = breath.end === null;
        var ms = Math.max(0, (open ? at : breath.end) - breath.start);
        // 再開していない換気は、10 秒に届いたときだけ「長い」と決まる
        var judge = open && judgeBreath(ms) === 'good' ? null : judgeBreath(ms);
        return { start: breath.start, ms: ms, kind: 'breath', open: open, judge: judge };
      }
      var gapMs = g.end - g.start;
      var long = is302 && judgeBreath(gapMs) === 'long';
      return { start: g.start, ms: gapMs, kind: 'gap', open: g.open, judge: long ? 'long' : null };
    });

    function splits(p) {
      return !(is302 && p.kind === 'gap');
    }

    var cycles = [];
    var current = null;
    runs.forEach(function (run, i) {
      if (!current) {
        current = { start: run.start, count: 0, intervals: 0, span: 0 };
      }
      current.count += run.count;
      current.intervals += run.count - 1;
      current.span += run.end - run.start;
      var after = pauses[i];
      if (after && splits(after)) {
        cycles.push(closeCycle(current, after));
        current = null;
      } else if (i === runs.length - 1) {
        cycles.push(closeCycle(current, null));
      }
    });

    function closeCycle(x, after) {
      var status;
      if (!after) {
        status = done ? 'cut' : 'ongoing'; // 1 分の終わりか AED の到着で切れた・まだ押している
      } else {
        status = { breath: 'done', gap: 'gap' }[after.kind];
      }
      var rate = x.intervals < 2 ? null : Math.round(60000 * x.intervals / x.span);
      return {
        start: x.start,
        count: x.count,
        status: status,
        countJudge: is302 && status === 'done' ? judgeCycle(x.count) : null,
        rate: rate,
        rateJudge: judgeRate(rate),
        after: after
      };
    }

    var intervals = 0;
    var span = 0;
    var count = 0;
    runs.forEach(function (run) {
      intervals += run.count - 1;
      span += run.end - run.start;
      count += run.count;
    });
    var rate = intervals < 2 ? null : Math.round(60000 * intervals / span);

    var tempo = [];
    runs.forEach(function (run, i) {
      tempo = tempo.concat(movingRates(run, i));
    });

    return {
      mode: c.mode,
      count: count,
      rate: rate,
      judge: judgeRate(rate),
      cycles: cycles,
      cycleJudge: summarizeCycles(cycles),
      pauses: pauses,
      breath: summarizeBreaths(pauses),
      tempo: tempo
    };
  }

  // 数え終えたサイクルが、どれも 30 回なら良好
  function summarizeCycles(cycles) {
    var judged = cycles.filter(function (c) { return c.countJudge !== null; });
    if (judged.length === 0) {
      return null;
    }
    return judged.every(function (c) { return c.countJudge === 'good'; }) ? 'good' : 'off';
  }

  // 換気の、回数・最長・10 秒に届いた回数
  function summarizeBreaths(pauses) {
    var list = pauses.filter(function (p) { return p.kind === 'breath'; });
    var longest = null;
    var longCount = 0;
    list.forEach(function (p) {
      longest = longest === null ? p.ms : Math.max(longest, p.ms);
      if (p.judge === 'long') {
        longCount++;
      }
    });
    var judged = list.some(function (p) { return p.judge !== null; });
    return {
      count: list.length,
      longest: longest,
      longCount: longCount,
      judge: longCount > 0 ? 'long' : (judged ? 'good' : null)
    };
  }

  function emptyState(mode) {
    return {
      mode: MODES.indexOf(mode) >= 0 ? mode : DEFAULT_MODE,
      pulse: { start: null, end: null },
      compression: { taps: [], breaths: [] },
      aed: { start: null, end: null, resume: null }
    };
  }

  // 項目は 脈拍・呼吸 → 胸骨圧迫 → AED → 圧迫再開 の順に進み、前の項目には戻らない。
  // どれも 待機（idle）→ 計測中（running）→ 終了（done）。
  // 胸骨圧迫は、1 分が終わるか AED が到着すると終わる。除細動のあとは、圧迫を再開するまでを計る
  function createTimer(mode) {
    var s = emptyState(mode);

    function spanPhase(x) {
      if (x.start === null) {
        return 'idle';
      }
      return x.end === null ? 'running' : 'done';
    }

    // 胸骨圧迫の終わりの時刻。1 分が終わった時刻か、それより前に AED が到着した時刻
    function compressionEnd() {
      var taps = s.compression.taps;
      if (taps.length === 0) {
        return null;
      }
      var minute = taps[0] + COUNT_MS;
      var arrived = s.aed.start;
      return arrived !== null && arrived < minute ? Math.max(arrived, taps[taps.length - 1]) : minute;
    }

    function compressionPhase(now) {
      if (s.compression.taps.length === 0) {
        return 'idle';
      }
      return s.aed.start === null && now < compressionEnd() ? 'running' : 'done';
    }

    function openBreath() {
      var breaths = s.compression.breaths;
      var last = breaths[breaths.length - 1];
      return last && last.end === null ? last : null;
    }

    function begin(x, now) {
      if (x.start !== null) {
        return false;
      }
      x.start = now;
      return true;
    }

    function finish(x, now) {
      if (x.start === null || x.end !== null) {
        return false;
      }
      x.end = now;
      return true;
    }

    // 30:2 と連続胸骨圧迫の切り替え。圧迫を数え始めたあとは変えない
    function setMode(mode) {
      if (MODES.indexOf(mode) < 0 || s.compression.taps.length > 0) {
        return false;
      }
      s.mode = mode;
      return true;
    }

    // 除細動のあと、圧迫を再開した時刻を残す。残したときは true
    function resume(now) {
      var aed = s.aed;
      if (aed.end === null || aed.resume !== null) {
        return false;
      }
      aed.resume = Math.max(now, aed.end);
      return true;
    }

    // 換気開始（30:2 だけ）。1 分の途中で、換気中でなければ受け付ける
    function ventilate(now) {
      var taps = s.compression.taps;
      if (s.mode !== '30:2' || compressionPhase(now) !== 'running' || openBreath() || now < taps[taps.length - 1]) {
        return false;
      }
      s.compression.breaths.push({ start: now, end: null });
      return true;
    }

    // 圧迫を 1 回数える。1 回目で 1 分が始まる。数えなかったときは false。
    // 換気中なら、この 1 回で胸骨圧迫再開とする。AED が到着したあとは数えない
    function compress(now) {
      var taps = s.compression.taps;
      if (s.aed.start !== null || compressionPhase(now) === 'done') {
        return false;
      }
      if (taps.length > 0 && now - taps[taps.length - 1] < BOUNCE_MS) {
        return false;
      }
      taps.push(now);
      var breath = openBreath();
      if (breath) {
        breath.end = Math.max(now, breath.start);
      }
      return true;
    }

    function spanSnapshot(x, now, judge) {
      var phase = spanPhase(x);
      var ms = phase === 'idle' ? null : (phase === 'done' ? x.end : now) - x.start;
      return { phase: phase, ms: ms, judge: ms === null ? null : judge(ms) };
    }

    function compressionSnapshot(now) {
      var taps = s.compression.taps;
      var breaths = s.compression.breaths;
      var phase = compressionPhase(now);
      var elapsed = phase === 'idle' ? 0 : Math.max(0, Math.min(now, compressionEnd()) - taps[0]);
      var x = {
        mode: s.mode,
        phase: phase,
        count: taps.length,
        elapsed: elapsed,
        secondsLeft: secondsLeft(COUNT_MS - elapsed),
        // 終わったわけ。'minute'（1 分が終わった）か 'aed'（AED が到着した）
        endedBy: phase === 'done' ? (elapsed < COUNT_MS ? 'aed' : 'minute') : null,
        rate: null,
        judge: null,
        // 計測中の、最後にそろった 5 回のテンポ
        recentRate: null,
        recentJudge: null,
        runs: null,
        breaths: null,
        detail: null,
        pause: null
      };
      if (phase === 'idle') {
        return x;
      }
      var t0 = taps[0];
      var runs = splitRuns(taps, breaths).map(function (run) {
        return { start: run.start - t0, end: run.end - t0, count: run.count, beats: run.beats };
      });
      var rel = breaths.map(function (b) {
        return { start: b.start - t0, end: b.end === null ? null : b.end - t0 };
      });
      x.runs = runs;
      x.breaths = rel;
      x.detail = describeCompression({ mode: s.mode, runs: runs, breaths: rel }, elapsed, phase === 'done');
      x.rate = x.detail.rate;
      x.judge = x.detail.judge;
      var tempo = x.detail.tempo;
      if (phase === 'running' && tempo.length > 0) {
        x.recentRate = tempo[tempo.length - 1].rate;
        x.recentJudge = tempo[tempo.length - 1].judge;
      }
      // 計測中で、換気中か、最後の圧迫から 1.5 秒以上あいている
      var last = x.detail.pauses[x.detail.pauses.length - 1];
      if (phase === 'running' && last && last.open) {
        x.pause = last;
      }
      return x;
    }

    function snapshot(now) {
      var compression = compressionSnapshot(now);
      var snap = {
        mode: s.mode,
        pulse: spanSnapshot(s.pulse, now, judgePulse),
        compression: compression,
        aed: spanSnapshot(s.aed, now, judgeShock)
      };
      var aed = snap.aed;
      aed.secondsLeft = aed.ms === null ? null : secondsLeft(SHOCK_LIMIT_MS - aed.ms);
      // 除細動から圧迫の再開まで。待っている間は、10 秒に届いたときだけ「長い」とする
      if (aed.phase !== 'done') {
        snap.resume = { phase: 'idle', ms: null, judge: null };
      } else if (s.aed.resume === null) {
        var waiting = Math.max(0, now - s.aed.end);
        snap.resume = { phase: 'running', ms: waiting, judge: judgeResume(waiting) === 'long' ? 'long' : null };
      } else {
        var resumed = s.aed.resume - s.aed.end;
        snap.resume = { phase: 'done', ms: resumed, judge: judgeResume(resumed) };
      }
      var phases = [snap.pulse.phase, compression.phase, aed.phase, snap.resume.phase];
      snap.empty = phases.every(function (p) { return p === 'idle'; });
      snap.running = phases.indexOf('running') >= 0;
      // 最後の項目（圧迫再開）まで終わった。途中の項目は、とばしていてもよい
      snap.allDone = snap.resume.phase === 'done';
      snap.finishedAt = finishedAt(compression.phase === 'done');
      return snap;
    }

    // 終わったものの中で、一番あとの時刻（結果ページの「終了」）。何も終わっていなければ null
    function finishedAt(compressionDone) {
      var list = [s.pulse.end, s.aed.end, s.aed.resume];
      if (compressionDone) {
        list.push(compressionEnd());
      }
      list = list.filter(function (t) { return t !== null; });
      return list.length === 0 ? null : Math.max.apply(null, list);
    }

    function exportState() {
      return JSON.parse(JSON.stringify(s));
    }

    // exportState で保存した状態に戻す。形が合わなければ何もせず false を返す
    function importState(saved) {
      if (!isValidState(saved)) {
        return false;
      }
      s = JSON.parse(JSON.stringify(saved));
      // 前の形で保存したもの（やり方を選べる前は、換気を押す 30:2 だった）
      if (s.mode === undefined) {
        s.mode = '30:2';
      }
      if (s.compression.breaths === undefined) {
        s.compression.breaths = [];
      }
      if (s.aed.resume === undefined) {
        s.aed.resume = null;
      }
      return true;
    }

    return {
      setMode: setMode,
      startPulse: function (now) { return begin(s.pulse, now); },
      endPulse: function (now) { return finish(s.pulse, now); },
      compress: compress,
      ventilate: ventilate,
      resume: resume,
      arriveAed: function (now) { return begin(s.aed, now); },
      shock: function (now) { return finish(s.aed, now); },
      // やり方を渡さなければ、今のやり方のまま
      reset: function (mode) { s = emptyState(mode === undefined ? s.mode : mode); },
      snapshot: snapshot,
      exportState: exportState,
      importState: importState
    };
  }

  function isNumber(v) {
    return typeof v === 'number' && isFinite(v);
  }

  function isValidSpan(x) {
    if (!x || !(x.start === null || isNumber(x.start)) || !(x.end === null || isNumber(x.end))) {
      return false;
    }
    return x.end === null || (x.start !== null && x.end >= x.start);
  }

  // 換気は、始めた順に並び、重ならない。胸骨圧迫再開がないのは最後だけ
  function isValidBreaths(list) {
    if (!Array.isArray(list) || list.length > MAX_TAPS) {
      return false;
    }
    return list.every(function (b, i) {
      var prev = list[i - 1];
      return b && isNumber(b.start) && (b.end === null || (isNumber(b.end) && b.end >= b.start)) &&
        (b.end !== null || i === list.length - 1) && (!prev || b.start >= prev.end);
    });
  }

  function isValidState(x) {
    if (!x || !isValidSpan(x.pulse) || !isValidSpan(x.aed)) {
      return false;
    }
    if (x.mode !== undefined && MODES.indexOf(x.mode) < 0) {
      return false;
    }
    var resume = x.aed.resume;
    if (resume !== undefined && resume !== null && !(isNumber(resume) && x.aed.end !== null && resume >= x.aed.end)) {
      return false;
    }
    var breaths = x.compression && x.compression.breaths;
    if (breaths !== undefined && !isValidBreaths(breaths)) {
      return false;
    }
    var taps = x.compression && x.compression.taps;
    return Array.isArray(taps) && taps.length <= MAX_TAPS && taps.every(function (t, i) {
      return isNumber(t) && (i === 0 || t >= taps[i - 1]);
    });
  }

  var api = {
    PULSE_MIN_MS: PULSE_MIN_MS,
    PULSE_MAX_MS: PULSE_MAX_MS,
    COUNT_MS: COUNT_MS,
    RATE_MIN: RATE_MIN,
    RATE_MAX: RATE_MAX,
    WINDOW_COUNT: WINDOW_COUNT,
    PAUSE_MS: PAUSE_MS,
    BREATH_LIMIT_MS: BREATH_LIMIT_MS,
    RESUME_LIMIT_MS: RESUME_LIMIT_MS,
    CYCLE_COUNT: CYCLE_COUNT,
    SHOCK_LIMIT_MS: SHOCK_LIMIT_MS,
    BOUNCE_MS: BOUNCE_MS,
    PULSE_WARN_MS: PULSE_WARN_MS,
    SHOCK_WARN_MS: SHOCK_WARN_MS,
    PAUSE_WARN_MS: PAUSE_WARN_MS,
    isNear: isNear,
    MODES: MODES,
    DEFAULT_MODE: DEFAULT_MODE,
    createTimer: createTimer,
    formatSeconds: formatSeconds,
    secondsLeft: secondsLeft,
    judgePulse: judgePulse,
    judgeShock: judgeShock,
    judgeRate: judgeRate,
    judgeBreath: judgeBreath,
    judgeResume: judgeResume,
    judgeCycle: judgeCycle,
    compressionRate: compressionRate,
    splitRuns: splitRuns,
    movingRates: movingRates,
    describeCompression: describeCompression
  };

  root.BLSTimer = api;
})(this);
