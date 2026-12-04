// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 keiimai

// 画面いっぱいに重ねる「アプリを共有」。QR コードは開いたときに描く
(function () {
  'use strict';

  var BORDER = 4; // 読み取りに必要な、周りの白い余白（マス）

  var opener = document.getElementById('button-share');
  var overlay = document.getElementById('share');
  var canvas = document.getElementById('share-qr');
  var text = document.getElementById('share-url');

  // 1 マス = 1 ピクセルで描き、画面では CSS で拡大する
  function draw(url) {
    var qr = BLSQrCode.encode(url);
    var count = qr.size + BORDER * 2;
    canvas.width = count;
    canvas.height = count;
    var ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, count, count);
    ctx.fillStyle = '#000';
    qr.modules.forEach(function (row, r) {
      row.forEach(function (dark, c) {
        if (dark) {
          ctx.fillRect(c + BORDER, r + BORDER, 1, 1);
        }
      });
    });
    text.textContent = url;
  }

  function hide() {
    overlay.hidden = true;
    opener.focus();
  }

  opener.addEventListener('click', function () {
    draw(BLSAppUrl());
    overlay.hidden = false;
    overlay.querySelector('.share-close').focus();
  });

  // 画面全体を覆い、どこを押しても閉じる（下の計測ボタンを押してしまわないように）
  overlay.addEventListener('click', hide);

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && !overlay.hidden) {
      hide();
    }
  });
})();
