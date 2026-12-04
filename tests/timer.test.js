// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 keiimai

(function () {
  'use strict';

  var T = BLSTimer;

  // 毎分 rate 回のテンポで 30 回押し、30 回目の 0.2 秒あとに換気開始、30 回目から pause ミリ秒あけて胸骨圧迫再開、を 1 分間くり返す
  function thirtyToTwo(timer, rate, pause) {
    var t = 0;
    var n = 0;
    while (t < T.COUNT_MS) {
      timer.compress(t);
      n++;
      if (n % 30 === 0) {
        timer.ventilate(t + 200);
      }
      t += n % 30 === 0 ? pause : 60000 / rate;
    }
    return timer.snapshot(T.COUNT_MS).compression;
  }

  // start ミリ秒から、step ミリ秒ごとに count 回押す。次に押す時刻を返す
  function press(timer, start, count, step) {
    for (var i = 0; i < count; i++) {
      timer.compress(start + i * step);
    }
    return start + count * step;
  }

  // 毎分 rate 回のテンポで、1 分間続けて押す
  function continuous(timer, rate) {
    // 端末の時計と同じく、時刻は整数のミリ秒にする（足し続けると小数の誤差がたまる）
    for (var i = 0; i <= rate; i++) {
      timer.compress(Math.round(i * 60000 / rate));
    }
    return timer.snapshot(T.COUNT_MS).compression;
  }

  test('秒表示: 0.1 秒単位で切り捨て、小数の誤差を出さない', function () {
    equal(T.formatSeconds(0), '0.0');
    equal(T.formatSeconds(300), '0.3');
    equal(T.formatSeconds(4999), '4.9');
    equal(T.formatSeconds(10099), '10.0');
    equal(T.formatSeconds(45100), '45.1');
  });

  test('残り時間: 0.1 秒でも残っていれば 1 秒、過ぎたら 0 秒', function () {
    equal(T.secondsLeft(60000), 60);
    equal(T.secondsLeft(59999), 60);
    equal(T.secondsLeft(1), 1);
    equal(T.secondsLeft(0), 0);
    equal(T.secondsLeft(-50), 0);
  });

  test('脈拍・呼吸の判定: 5.0〜10.0 秒が良好（4.9 秒は短い、10.1 秒は長い）', function () {
    equal(T.judgePulse(0), 'short');
    equal(T.judgePulse(4999), 'short');
    equal(T.judgePulse(5000), 'good');
    equal(T.judgePulse(10000), 'good');
    equal(T.judgePulse(10099), 'good');
    equal(T.judgePulse(10100), 'long');
  });

  test('除細動の判定: 45.0 秒までが良好（45.1 秒は超過）', function () {
    equal(T.judgeShock(0), 'good');
    equal(T.judgeShock(45000), 'good');
    equal(T.judgeShock(45099), 'good');
    equal(T.judgeShock(45100), 'late');
  });

  test('黄にする所: AED は 35.0 秒から、換気・中断・圧迫再開は 7.0 秒から、脈拍・呼吸は 8.0 秒から', function () {
    equal(T.isNear(34999, T.SHOCK_WARN_MS), false);
    equal(T.isNear(35000, T.SHOCK_WARN_MS), true);
    equal(T.isNear(6999, T.PAUSE_WARN_MS), false);
    equal(T.isNear(7000, T.PAUSE_WARN_MS), true);
    equal(T.isNear(7999, T.PULSE_WARN_MS), false);
    equal(T.isNear(8000, T.PULSE_WARN_MS), true);
    // 黄にする所は、悪いと決まる所より前にある
    equal(T.SHOCK_WARN_MS < T.SHOCK_LIMIT_MS, true);
    equal(T.PAUSE_WARN_MS < T.BREATH_LIMIT_MS && T.PAUSE_WARN_MS < T.RESUME_LIMIT_MS, true);
    equal(T.PULSE_WARN_MS > T.PULSE_MIN_MS && T.PULSE_WARN_MS < T.PULSE_MAX_MS, true);
  });

  test('テンポの判定: 100〜120 が良好', function () {
    equal(T.judgeRate(null), null);
    equal(T.judgeRate(99), 'slow');
    equal(T.judgeRate(100), 'good');
    equal(T.judgeRate(120), 'good');
    equal(T.judgeRate(121), 'fast');
  });

  test('脈拍・呼吸: 開始から終了までを計り、2 回目の終了は受け付けない', function () {
    var timer = T.createTimer();
    equal(timer.endPulse(500), false);
    equal(timer.snapshot(500).pulse.phase, 'idle');
    equal(timer.startPulse(1000), true);
    equal(timer.startPulse(1500), false);
    equal(timer.snapshot(8200).pulse.phase, 'running');
    equal(timer.snapshot(8200).pulse.ms, 7200);
    equal(timer.endPulse(8200), true);
    equal(timer.endPulse(9000), false);
    equal(timer.snapshot(20000).pulse.ms, 7200);
    equal(timer.snapshot(20000).pulse.judge, 'good');
  });

  test('胸骨圧迫: 1 回目で 1 分が始まる', function () {
    var timer = T.createTimer();
    equal(timer.snapshot(5000).compression.phase, 'idle');
    timer.compress(5000);
    equal(timer.snapshot(5000).compression.count, 1);
    equal(timer.snapshot(5000).compression.secondsLeft, 60);
    equal(timer.snapshot(64999).compression.phase, 'running');
    equal(timer.snapshot(65000).compression.phase, 'done');
    equal(timer.snapshot(65000).compression.secondsLeft, 0);
  });

  test('胸骨圧迫: 60 秒ちょうどからは数えない', function () {
    var timer = T.createTimer();
    timer.compress(0);
    equal(timer.compress(59999), true);
    equal(timer.compress(60000), false);
    equal(timer.compress(70000), false);
    equal(timer.snapshot(70000).compression.count, 2);
  });

  test('胸骨圧迫: 0.15 秒より短い間隔の 2 回目は数えない', function () {
    var timer = T.createTimer();
    timer.compress(0);
    equal(timer.compress(149), false);
    equal(timer.compress(150), true);
    equal(timer.snapshot(150).compression.count, 2);
  });

  test('テンポ: 間隔が 2 つたまるまでは出さない', function () {
    equal(T.compressionRate([]), null);
    equal(T.compressionRate([0]), null);
    equal(T.compressionRate([0, 500]), null);
    equal(T.compressionRate([0, 500, 1000]), 120);
  });

  test('テンポ: 1.5 秒以上あいた所は除く', function () {
    equal(T.compressionRate([0, 500, 1000, 2499]), Math.round(60000 * 3 / 2499));
    equal(T.compressionRate([0, 500, 1000, 2500]), 120);
    equal(T.compressionRate([0, 2000, 4000]), null);
  });

  test('テンポ: 換気をはさんだ間隔は、1.5 秒より短くても除く', function () {
    var breaths = [{ start: 1100, end: 2000 }];
    equal(T.compressionRate([0, 500, 1000, 2000], breaths), 120);
    // 換気の前後は別のまとまりにする
    var runs = T.splitRuns([0, 500, 1000, 1500, 2000, 3000], [{ start: 2100, end: 3000 }]);
    equalList(runs, [{ start: 0, end: 2000, count: 5, beats: [500, 500, 500, 500] }, { start: 3000, end: 3000, count: 1, beats: [] }]);
  });

  test('続けて圧迫: 110/分なら 110 回でテンポ 110', function () {
    var c = continuous(T.createTimer(), 110);
    equal(c.count, 110);
    equal(c.rate, 110);
    equal(c.judge, 'good');
  });

  test('30:2: 換気の長さが 1〜9 秒でも、テンポは変わらない', function () {
    [1000, 1600, 1900, 3000, 5000, 9000].forEach(function (pause) {
      [[99, 'slow'], [100, 'good'], [110, 'good'], [120, 'good'], [121, 'fast']].forEach(function (x) {
        var c = thirtyToTwo(T.createTimer('30:2'), x[0], pause);
        equal(c.rate, x[0]);
        equal(c.judge, x[1]);
      });
    });
  });

  test('30:2: 回数はそのまま数える（110/分・換気 5 秒なら 90 回）', function () {
    equal(thirtyToTwo(T.createTimer('30:2'), 110, 5000).count, 90);
  });

  test('AED: 到着から除細動までを計り、到着の前の除細動は受け付けない', function () {
    var timer = T.createTimer();
    equal(timer.shock(100), false);
    equal(timer.arriveAed(1000), true);
    equal(timer.arriveAed(2000), false);
    equal(timer.snapshot(31000).aed.secondsLeft, 15);
    equal(timer.snapshot(46100).aed.judge, 'late');
    equal(timer.snapshot(46100).aed.secondsLeft, 0);
    equal(timer.shock(46000), true);
    equal(timer.shock(47000), false);
    equal(timer.snapshot(90000).aed.ms, 45000);
    equal(timer.snapshot(90000).aed.judge, 'good');
  });

  test('項目は順に進み、AED が到着すると胸骨圧迫は終わる', function () {
    var timer = T.createTimer();
    equal(timer.snapshot(0).empty, true);
    press(timer, 0, 10, 500);
    timer.arriveAed(10000);
    var snap = timer.snapshot(20000);
    equal(snap.empty, false);
    equal(snap.running, true);
    equal(snap.compression.phase, 'done');
    equal(snap.compression.endedBy, 'aed');
    equal(snap.compression.elapsed, 10000);
    equal(snap.compression.count, 10);
    equal(snap.aed.phase, 'running');
    equal(snap.pulse.phase, 'idle');
    equal(timer.compress(20000), false); // AED が到着したあとは数えない
    equal(timer.ventilate(20000), false);
    timer.shock(30000);
    equal(timer.snapshot(31000).resume.phase, 'running'); // 圧迫の再開を待つ
    equal(timer.snapshot(31000).allDone, false);
    timer.resume(32000);
    snap = timer.snapshot(40000);
    equal(snap.running, false);
    equal(snap.allDone, true); // 脈拍・呼吸をとばしていても、圧迫再開まで終われば終了
    equal(snap.finishedAt, 32000);

    // 1 分が終わってから AED が到着したときは、1 分で終わったとする
    timer = T.createTimer();
    timer.compress(0);
    timer.arriveAed(70000);
    equal(timer.snapshot(70000).compression.endedBy, 'minute');
    equal(timer.snapshot(70000).compression.elapsed, T.COUNT_MS);

    // 圧迫の前に AED が到着したら、胸骨圧迫は始まらない
    timer = T.createTimer();
    timer.arriveAed(0);
    equal(timer.compress(1000), false);
    equal(timer.snapshot(2000).compression.phase, 'idle');
  });

  test('テンポの移動平均: 5 回目から、1 回押すごとに直近 5 回（4 つの間隔）で求める', function () {
    var timer = T.createTimer();
    press(timer, 0, 4, 500);
    equal(timer.snapshot(1600).compression.recentRate, null);
    equal(timer.snapshot(1600).compression.recentJudge, null);
    timer.compress(2000);
    equal(timer.snapshot(2100).compression.recentRate, 120);
    equal(timer.snapshot(2100).compression.recentJudge, 'good');
    // 1 回押すごとに、古い 1 回が抜けて新しい 1 回が入る
    press(timer, 2400, 4, 400);
    var c = timer.snapshot(3700).compression;
    equalList(c.detail.tempo.map(function (b) { return [b.start, b.end, b.rate]; }),
      [[0, 2000, 120], [500, 2400, 126], [1000, 2800, 133], [1500, 3200, 141], [2000, 3600, 150]]);
    equal(c.recentRate, 150);
    equal(c.recentJudge, 'fast');
    // 1 分の全体のテンポは、これまでどおり 1 回目からの平均
    equal(c.rate, Math.round(60000 * 8 / 3600));

    // 換気のあとは、そこから 5 回目までは出さず、前の値を残す
    timer = T.createTimer('30:2');
    press(timer, 0, 6, 500);
    timer.ventilate(2800);
    press(timer, 6000, 4, 600);
    c = timer.snapshot(8000).compression;
    equalList(c.detail.tempo.map(function (b) { return [b.rate, b.run]; }), [[120, 0], [120, 0]]);
    equal(c.recentRate, 120);
    timer.compress(8400);
    c = timer.snapshot(8500).compression;
    equalList(c.detail.tempo.map(function (b) { return [b.rate, b.run]; }), [[120, 0], [120, 0], [100, 1]]);
    // 1 分が終わったあとは、今のテンポを出さない
    equal(timer.snapshot(T.COUNT_MS).compression.recentRate, null);
  });

  test('換気: 換気開始から胸骨圧迫再開まで。9.9 秒までが良好、10.0 秒からが長い', function () {
    equal(T.judgeBreath(9999), 'good');
    equal(T.judgeBreath(10000), 'long');
    var timer = T.createTimer('30:2');
    equal(timer.ventilate(0), false); // 圧迫の前は受け付けない
    press(timer, 0, 3, 500);
    equal(timer.snapshot(1200).compression.pause, null);
    equal(timer.ventilate(1200), true);
    equal(timer.ventilate(1300), false); // 換気中
    var pause = timer.snapshot(1300).compression.pause;
    equal(pause.kind, 'breath');
    equal(pause.ms, 100); // 1.5 秒に届かなくても、換気開始から計る
    equal(pause.judge, null); // 再開するまでは、10 秒に届いたときだけ決まる
    equal(timer.snapshot(11199).compression.pause.judge, null);
    equal(timer.snapshot(11200).compression.pause.judge, 'long');
    timer.compress(11199); // 胸骨圧迫再開
    var x = timer.snapshot(12000).compression;
    equal(x.pause, null);
    equal(x.count, 4);
    equal(x.detail.pauses.length, 1);
    equal(x.detail.pauses[0].ms, 9999);
    equal(x.detail.pauses[0].judge, 'good');
    equal(x.detail.breath.judge, 'good');
  });

  test('30回ごと: 換気で区切り、回数とテンポを出す', function () {
    var timer = T.createTimer('30:2');
    var t = press(timer, 0, 30, 500);
    timer.ventilate(t);
    t = press(timer, t + 5000, 30, 500);
    timer.ventilate(t);
    t = press(timer, t + 5000, 30, 500);
    timer.ventilate(t);
    var d = timer.snapshot(T.COUNT_MS).compression.detail;
    equalList(d.cycles.map(function (c) { return c.count; }), [30, 30, 30]);
    // 最後は換気の途中で 1 分が終わった（換気に入っていたので、3 サイクル目も数え終えている）
    equalList(d.cycles.map(function (c) { return c.status; }), ['done', 'done', 'done']);
    equalList(d.cycles.map(function (c) { return c.rate; }), [120, 120, 120]);
    equal(d.cycleJudge, 'good');
    equalList(d.pauses.map(function (p) { return p.ms; }), [5000, 5000, 5000]);
    equalList(d.pauses.map(function (p) { return p.open; }), [false, false, true]);
    equal(d.breath.count, 3);
    equal(d.breath.longest, 5000);
    equal(d.breath.judge, 'good');
  });

  test('30回ごと: 30 回でないサイクルがあれば、そのサイクルと全体を「30回でない」にする', function () {
    var timer = T.createTimer('30:2');
    var t = press(timer, 0, 30, 500);
    timer.ventilate(t);
    t = press(timer, t + 5000, 28, 500);
    timer.ventilate(t);
    press(timer, t + 5000, 40, 500);
    var d = timer.snapshot(T.COUNT_MS).compression.detail;
    equalList(d.cycles.map(function (c) { return c.countJudge; }), ['good', 'few', null]);
    equal(d.cycles[2].status, 'cut'); // 1 分が終わった所で切れたので判定しない
    equal(d.cycleJudge, 'off');
  });

  test('30:2: 換気開始を押さずにあいた所は、サイクルを区切らず、10 秒に届いたときだけ「長い」とする', function () {
    var timer = T.createTimer('30:2');
    var t = press(timer, 0, 15, 500);
    t = press(timer, t + 2500, 15, 500);
    timer.ventilate(t);
    press(timer, t + 5000, 10, 500);
    var d = timer.snapshot(T.COUNT_MS).compression.detail;
    equalList(d.cycles.map(function (c) { return c.count; }), [30, 10]);
    equalList(d.pauses.map(function (p) { return p.kind; }), ['gap', 'breath', 'gap']);
    // 最後は 27 秒から押していないので、10 秒に届いている
    equalList(d.pauses.map(function (p) { return p.judge; }), [null, 'good', 'long']);
    equal(d.breath.count, 1);
    equal(d.breath.judge, 'good'); // 換気の判定には入れない
    // 計測中は、10 秒に届いたら赤にする
    var live = T.createTimer('30:2');
    press(live, 0, 5, 500);
    equal(live.snapshot(11999).compression.pause.judge, null);
    equal(live.snapshot(12000).compression.pause.judge, 'long');
    equal(d.cycles[0].after.kind, 'breath');
    equal(d.cycles[0].countJudge, 'good');
  });

  test('連続胸骨圧迫: 換気開始は受け付けず、サイクルと換気を判定しない', function () {
    var timer = T.createTimer('continuous');
    timer.compress(0);
    equal(timer.ventilate(500), false);
    continuous(timer, 110);
    var d = timer.snapshot(T.COUNT_MS).compression.detail;
    equal(d.cycles.length, 1);
    equal(d.cycles[0].status, 'cut');
    equal(d.cycleJudge, null);
    equal(d.breath.count, 0);
    equal(d.breath.judge, null);

    // あいた所（1.5 秒以上）でまとまりを区切り、中断として示す
    timer = T.createTimer('continuous');
    var t = press(timer, 0, 10, 500);
    press(timer, t + 2500, 10, 500);
    d = timer.snapshot(T.COUNT_MS).compression.detail;
    equalList(d.cycles.map(function (c) { return c.status; }), ['gap', 'gap']); // 最後も、押すのをやめたまま 1 分が終わった
    equalList(d.cycles.map(function (c) { return c.countJudge; }), [null, null]);
    equal(d.pauses[0].kind, 'gap');
    equal(d.pauses[0].judge, null);
  });

  test('やり方: 圧迫を数え始めたら変えられず、リセットしても変わらない', function () {
    var timer = T.createTimer('continuous');
    equal(timer.snapshot(0).mode, 'continuous');
    equal(timer.setMode('x'), false);
    equal(timer.setMode('30:2'), true);
    timer.compress(0);
    equal(timer.setMode('continuous'), false);
    equal(timer.snapshot(100).mode, '30:2');
    timer.reset();
    equal(timer.snapshot(100).mode, '30:2');
    timer.reset('continuous');
    equal(timer.snapshot(100).mode, 'continuous');
    equal(T.createTimer().snapshot(0).mode, 'continuous'); // 決めていなければ連続胸骨圧迫
    equal(T.createTimer('x').snapshot(0).mode, 'continuous');
  });

  test('AED: 到着した所で胸骨圧迫を終え、そこまでの換気と中断を判定する', function () {
    var timer = T.createTimer();
    press(timer, 0, 10, 500);
    timer.arriveAed(5000);
    timer.shock(25000);
    var snap = timer.snapshot(26000);
    equal(snap.resume.phase, 'running');
    equal(snap.resume.ms, 1000);
    equal(snap.resume.judge, null);
    equal(timer.resume(27000), true);
    snap = timer.snapshot(27500);
    equal(snap.resume.phase, 'done');
    equal(snap.resume.ms, 2000);
    equal(snap.resume.judge, 'good');
    equal(snap.compression.count, 10);
    var d = snap.compression.detail;
    equal(d.pauses.length, 0);
    equal(d.cycles[0].status, 'cut');
    equal(d.cycles[0].countJudge, null);

    // 換気中に AED が到着したら、換気はそこまでの長さにする（再開はしていない）
    timer = T.createTimer('30:2');
    press(timer, 0, 10, 500);
    timer.ventilate(5000);
    timer.arriveAed(17000);
    d = timer.snapshot(18000).compression.detail;
    equalList(d.pauses.map(function (p) { return [p.kind, p.ms, p.open, p.judge]; }), [['breath', 12000, true, 'long']]);
    equal(d.breath.longCount, 1);

    // 圧迫が止まったまま AED が到着したら、そこまでを中断とする（30:2 では 10 秒に届けば長い）
    timer = T.createTimer('30:2');
    press(timer, 0, 10, 500);
    timer.arriveAed(16000);
    d = timer.snapshot(16000).compression.detail;
    equalList(d.pauses.map(function (p) { return [p.kind, p.ms, p.judge]; }), [['gap', 11500, 'long']]);
  });

  test('除細動から圧迫の再開: 9.9 秒までが良好、10.0 秒からが長い', function () {
    equal(T.judgeResume(9999), 'good');
    equal(T.judgeResume(10000), 'long');
    var timer = T.createTimer();
    press(timer, 0, 4, 500);
    timer.arriveAed(2000);
    timer.shock(20000);
    equal(timer.snapshot(29999).resume.judge, null); // 再開するまでは、10 秒に届いたときだけ決まる
    equal(timer.snapshot(30000).resume.judge, 'long');
    timer.resume(30000);
    var resume = timer.snapshot(31000).resume;
    equal(resume.ms, 10000);
    equal(resume.judge, 'long');

    timer = T.createTimer();
    press(timer, 0, 4, 500);
    timer.arriveAed(2000);
    timer.shock(20000);
    timer.resume(29999);
    equal(timer.snapshot(31000).resume.judge, 'good');
  });

  test('除細動のあとの再開: 除細動の前は残さず、再開で最後の項目が終わる', function () {
    var timer = T.createTimer();
    timer.startPulse(0);
    timer.endPulse(7000);
    timer.compress(8000);
    timer.arriveAed(9000);
    equal(timer.resume(10000), false); // 除細動の前は残さない
    timer.shock(70000);
    equal(timer.compress(71000), false); // AED が到着したあとは数えない
    equal(timer.snapshot(71000).allDone, false);
    equal(timer.resume(72500), true);
    equal(timer.resume(73000), false);
    var snap = timer.snapshot(80000);
    equal(snap.resume.ms, 2500);
    equal(snap.allDone, true);
    equal(snap.finishedAt, 72500);
  });

  test('リセット: すべて最初に戻る', function () {
    var timer = T.createTimer();
    timer.startPulse(0);
    timer.compress(1000);
    timer.arriveAed(2000);
    timer.reset();
    equal(timer.snapshot(3000).empty, true);
  });

  test('保存と復元: 続きから計れる', function () {
    var a = T.createTimer();
    a.startPulse(0);
    a.endPulse(6000);
    a.compress(7000);
    a.compress(7500);
    var b = T.createTimer();
    equal(b.importState(JSON.parse(JSON.stringify(a.exportState()))), true);
    equalList(b.snapshot(9000), a.snapshot(9000));
    b.compress(8000);
    equal(b.snapshot(9000).compression.count, 3);
    equal(a.snapshot(9000).compression.count, 2);
    b.arriveAed(9000);
    equal(b.snapshot(9000).compression.phase, 'done');
  });

  test('保存と復元: やり方・換気・圧迫の再開を残す前の形も読み込める', function () {
    var timer = T.createTimer();
    var ok = { start: null, end: null };
    equal(timer.importState({ pulse: ok, compression: { taps: [] }, aed: { start: 0, end: 1000 } }), true);
    equal(timer.snapshot(2000).resume.phase, 'running');
    var state = timer.exportState();
    equal(state.aed.resume, null);
    equal(state.mode, '30:2');
    equalList(state.compression.breaths, []);
  });

  test('保存と復元: 換気中の状態も続きから計れる', function () {
    var a = T.createTimer('30:2');
    press(a, 0, 5, 500);
    a.ventilate(2500);
    var b = T.createTimer('continuous');
    equal(b.importState(JSON.parse(JSON.stringify(a.exportState()))), true);
    equal(b.snapshot(4000).compression.pause.kind, 'breath');
    b.compress(6000);
    equal(b.snapshot(6500).compression.detail.pauses[0].ms, 3500);
  });

  test('保存と復元: 形が合わないものは受け付けない', function () {
    var ok = { start: null, end: null };
    var taps = { taps: [] };
    [
      null,
      {},
      { pulse: ok, aed: ok },
      { pulse: ok, aed: ok, compression: { taps: 'x' } },
      { pulse: ok, aed: ok, compression: { taps: [2, 1] } },
      { pulse: ok, aed: ok, compression: { taps: [null] } },
      { pulse: { start: null, end: 5 }, aed: ok, compression: taps },
      { pulse: { start: 9, end: 5 }, aed: ok, compression: taps },
      { pulse: ok, aed: { start: 'x', end: null }, compression: taps },
      { pulse: ok, aed: { start: 0, end: 5, resume: 3 }, compression: taps },
      { pulse: ok, aed: { start: 0, end: null, resume: 3 }, compression: taps },
      { mode: 'x', pulse: ok, aed: ok, compression: taps },
      { pulse: ok, aed: ok, compression: { taps: [], breaths: 'x' } },
      { pulse: ok, aed: ok, compression: { taps: [], breaths: [{ start: 5, end: 3 }] } },
      { pulse: ok, aed: ok, compression: { taps: [], breaths: [{ start: 1, end: null }, { start: 5, end: 6 }] } },
      { pulse: ok, aed: ok, compression: { taps: [], breaths: [{ start: 1, end: 6 }, { start: 5, end: 7 }] } }
    ].forEach(function (bad) {
      var timer = T.createTimer();
      equal(timer.importState(bad), false);
      equal(timer.snapshot(0).empty, true);
    });
  });
})();
