// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 keiimai

(function () {
  'use strict';

  var sets = window.BLSLabelSets;

  // 言葉の項目の一覧（関数は、それ以上たどらない）
  function keysOf(obj, prefix) {
    return Object.keys(obj).reduce(function (list, key) {
      var value = obj[key];
      var nested = value !== null && typeof value === 'object';
      return list.concat(nested ? keysOf(value, prefix + key + '.') : [prefix + key + ':' + typeof value]);
    }, []).sort();
  }

  test('画面の言葉: 日本語と英語の項目と種類がそろっている', function () {
    equalList(keysOf(sets.en, ''), keysOf(sets.ja, ''));
  });

  test('画面の言葉: 判定のすべてに言葉がある', function () {
    ['short', 'long', 'slow', 'fast', 'late', 'good'].forEach(function (judge) {
      equal(typeof sets.ja.judge[judge], 'string');
      equal(typeof sets.en.judge[judge], 'string');
    });
  });

  test('画面の言葉: 基準の数字が文に入る', function () {
    equal(sets.ja.pulse.idle(5, 10), '5秒以上10秒以内');
    equal(sets.ja.pulse.done.long(5, 10), '長い（10秒超）');
    equal(sets.ja.aed.done.good(45), '良好（45秒以内）');
    equal(sets.en.aed.done.late(45), 'Over 45 s');
    equal(sets.ja.compression.rateNow(110, ''), '圧迫のテンポ 110/分');
    equal(sets.en.compression.rateNow(130, 'Too fast'), 'Compression rate 130/min (Too fast)');
  });

  test('画面の言葉: アドレスに lang がなければ日本語', function () {
    equal(window.BLSLang, 'ja');
    equal(window.BLSLabels, sets.ja);
  });
})();
