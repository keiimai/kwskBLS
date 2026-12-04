// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 keiimai

// 端末の中への保存。同じサイトに置いた CCF計測器と混ざらないよう、名前をページの場所で分ける
(function (root) {
  'use strict';

  var PREFIX = 'bls:' + root.location.pathname.replace(/[^\/]*$/, '') + ':';

  function read(storageName, key) {
    try {
      return JSON.parse(root[storageName].getItem(PREFIX + key));
    } catch (e) {
      return null; // 読めなければ、保存がないものとして扱う
    }
  }

  function write(storageName, key, value) {
    try {
      root[storageName].setItem(PREFIX + key, JSON.stringify(value));
    } catch (e) {
      // 保存できない端末でも、計測はそのまま使える
    }
  }

  root.BLSStore = {
    // 計測の途中の状態。タブの中だけに残し、タブを閉じると消える
    loadState: function () { return read('sessionStorage', 'state'); },
    saveState: function (value) { write('sessionStorage', 'state', value); },
    clearState: function () {
      try {
        root.sessionStorage.removeItem(PREFIX + 'state');
      } catch (e) {
        // 消せない端末では何もしない
      }
    },
    // クリック音の設定。その端末に残す
    loadSound: function () { return read('localStorage', 'sound'); },
    saveSound: function (value) { write('localStorage', 'sound', value); },
    // 最後に選んだ胸骨圧迫のやり方（30:2 か連続胸骨圧迫）。その端末に残す
    loadMode: function () { return read('localStorage', 'mode'); },
    saveMode: function (value) { write('localStorage', 'mode', value); }
  };
})(this);
