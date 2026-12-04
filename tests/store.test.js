// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 keiimai

(function () {
  'use strict';

  var prefix = 'bls:' + location.pathname.replace(/[^\/]*$/, '') + ':';

  test('保存: CCF計測器と混ざらない名前で残し、そのまま読み出せる', function () {
    BLSStore.saveState({ view: 'aed' });
    equal(BLSStore.loadState().view, 'aed');
    equal(sessionStorage.getItem(prefix + 'state'), '{"view":"aed"}');
    sessionStorage.removeItem(prefix + 'state');
    equal(BLSStore.loadState(), null);
  });

  test('保存: 壊れたものは、保存がないものとして扱う', function () {
    sessionStorage.setItem(prefix + 'state', '{');
    equal(BLSStore.loadState(), null);
    sessionStorage.removeItem(prefix + 'state');
  });

  test('保存: クリック音の設定を残す', function () {
    BLSStore.saveSound(false);
    equal(BLSStore.loadSound(), false);
    localStorage.removeItem(prefix + 'sound');
    equal(BLSStore.loadSound(), null);
  });
})();
