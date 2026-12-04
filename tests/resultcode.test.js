// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 keiimai

(function () {
  'use strict';

  var T = BLSTimer;
  var Code = BLSResultCode;

  // 脈拍・呼吸、30:2 を 2 サイクル（換気 5 秒）、3 サイクル目の 16 回目のあとに AED が到着、除細動、圧迫再開
  function sample() {
    var timer = T.createTimer('30:2');
    timer.startPulse(1000);
    timer.endPulse(8200);
    var t = 10000;
    for (var c = 0; c < 2; c++) {
      for (var i = 0; i < 30; i++) {
        timer.compress(t);
        t += 500;
      }
      timer.ventilate(t);
      t += 5000;
    }
    for (var j = 0; j < 16; j++) {
      timer.compress(t);
      t += 500;
    }
    timer.arriveAed(t + 500);
    timer.shock(t + 10500);
    timer.resume(t + 11500);
    return timer;
  }

  function pick(c) {
    return JSON.stringify([c.mode, c.count, c.rate, c.judge, c.cycles, c.cycleJudge, c.pauses, c.breath, c.tempo]);
  }

  function n(ms) {
    return ms.toString(36);
  }

  // 圧迫と圧迫の間隔（62 進数の 2 文字）
  var DIGITS = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
  function beats(list) {
    return list.map(function (ms) { return DIGITS.charAt(Math.floor(ms / 62)) + DIGITS.charAt(ms % 62); }).join('');
  }

  test('結果のリンク: 文字にして戻すと、同じ結果と判定になる', function () {
    var snap = sample().snapshot(80000);
    var r = Code.decodeResult(Code.encodeResult(snap));
    equal(r.finishedAt, 69000);
    equal(r.mode, '30:2');
    equal(r.pulse.ms, 7200);
    equal(r.pulse.judge, 'good');
    equal(pick(r.compression), pick(snap.compression.detail));
    equal(r.compression.count, 76);
    equal(r.compression.endedBy, 'aed');
    equal(r.compression.ms, 48500);
    equalList(r.compression.cycles.map(function (c) { return c.count; }), [30, 30, 16]);
    equalList(r.compression.pauses.map(function (p) { return p.ms; }), [5000, 5000]);
    equalList(r.compression.cycles.map(function (c) { return c.status; }), ['done', 'done', 'cut']);
    equalList(r.compression.pauses.map(function (p) { return p.kind; }), ['breath', 'breath']);
    // テンポの移動平均：30 回のサイクルは 5 回目から 26 個、16 回のサイクルは 12 個
    equal(r.compression.tempo.length, 26 * 2 + 12);
    equal(r.compression.tempo.every(function (b) { return b.rate === 120; }), true);
    equal(r.aed.ms, 10000);
    equal(r.aed.judge, 'good');
    equal(r.resume.ms, 1000);
    equal(r.resume.judge, 'good');
  });

  test('結果のリンク: 連続胸骨圧迫も、やり方ごと戻す', function () {
    var timer = T.createTimer('continuous');
    for (var t = 0; t < 60000; t += 500) {
      timer.compress(t === 20000 ? 23000 : t);
    }
    var snap = timer.snapshot(60000);
    var r = Code.decodeResult(Code.encodeResult(snap));
    equal(r.mode, 'continuous');
    equal(r.compression.endedBy, 'minute');
    equal(pick(r.compression), pick(snap.compression.detail));
    equal(r.compression.cycleJudge, null);
    equal(r.compression.breath.count, 0);
  });

  test('結果のリンク: 終わっていない項目は空にし、何も終わっていなければ作らない', function () {
    var timer = T.createTimer();
    equal(Code.encodeResult(timer.snapshot(0)), null);
    timer.startPulse(0);
    timer.endPulse(6000);
    timer.compress(7000);
    var r = Code.decodeResult(Code.encodeResult(timer.snapshot(8000)));
    equal(r.pulse.ms, 6000);
    equal(r.compression, null);
    equal(r.aed, null);
    equal(r.resume, null);
  });

  test('結果のリンク: 形の合わないものは読まない', function () {
    // 1.終了.やり方.脈拍・呼吸.まとまり.換気.胸骨圧迫の終わり.除細動.再開
    function code(x) {
      var parts = ['1', '1', '2', '', '', '', '', '', ''];
      Object.keys(x).forEach(function (i) { parts[i] = x[i]; });
      return parts.join('.');
    }
    // 0.5 秒の間に換気をはさんだ 2 つのまとまり
    var runs = '0-' + beats([500]) + '_' + n(1000) + '-' + beats([500]);
    var breath = n(600) + '-' + n(1000);
    // 読める形（比べるため）
    equal(Code.decodeResult(code({ 7: '5' })).aed.ms, 5);
    equal(Code.decodeResult(code({ 4: runs, 5: breath })).compression.breath.count, 1);
    equal(Code.decodeResult(code({ 4: '0-' + beats([500, 500, 500, 500]) })).compression.tempo[0].rate, 120);
    equal(Code.decodeResult(code({ 4: '0-' + beats([150, 1499]) })).compression.count, 3);
    equal(Code.decodeResult(code({ 4: '0-' })).compression.count, 1);
    equal(Code.decodeResult(code({ 4: '0-' + beats([500]), 6: n(3000) })).compression.endedBy, 'aed');
    [
      '',
      'x',
      code({ 0: '2', 7: '5' }),                                 // 形の番号が違う
      code({ 7: '5' }).slice(2),                                // 区切りの数が違う
      code({ 2: 'x', 7: '5' }),                                 // やり方が違う
      code({ 3: 'zz!' }),                                       // 36 進数でない
      code({ 4: n(500) + '-' + beats([500]) }),                 // 最初のまとまりが 0 から始まらない
      code({ 4: runs }),                                        // まとまりの間が 1.5 秒より短く、換気もない
      code({ 2: 'c', 4: runs, 5: breath }),                     // 連続胸骨圧迫なのに換気がある
      code({ 4: runs, 5: n(600) + '-' + n(1200) }),            // 胸骨圧迫再開が、次のまとまりの始まりでない
      code({ 4: runs, 5: n(600) + '-_' + n(700) + '-' + n(1000) }), // 再開のない換気が最後でない
      code({ 4: runs, 5: breath + '_' + n(1600) + '-' + n(1700) }), // 最後のまとまりのあとなのに、再開がある
      code({ 4: '0-' + beats(Array(121).fill(500)) }),          // 1 分を超えている
      code({ 4: '0-' + beats([149]) }),                         // 間隔が 0.15 秒より短い
      code({ 4: '0-' + beats([1500]) }),                        // 間隔が 1.5 秒（中断）なのに、同じまとまり
      code({ 4: '0-' + beats([500]).slice(1) }),                // 間隔の文字が 2 文字ずつでない
      code({ 4: '0-' + beats([500]) + '!' }),                   // 間隔に使えない文字がある
      code({ 4: '0-' + beats([500]) + '-1' }),                  // 区切りの数が違う
      code({ 4: '0-' + beats([500]), 6: n(400) }),              // 胸骨圧迫の終わりが、最後の圧迫より前
      code({ 4: '0-' + beats([500]), 6: n(T.COUNT_MS) }),       // 胸骨圧迫の終わりが、1 分を超えている
      code({ 3: '1', 6: n(500) }),                              // 圧迫がないのに、胸骨圧迫の終わりがある
      code({ 3: '1', 8: '5' })                                  // 除細動がないのに、再開がある
    ].forEach(function (text) {
      equal(Code.decodeResult(text), null);
    });
  });
})();
