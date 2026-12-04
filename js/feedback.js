// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 keiimai

// ボタンを押したときの手応え（振動・触感・クリック音）
(function (root) {
  'use strict';

  var L = BLSLabels;
  var Store = BLSStore;

  // Android では、振動の命令（Vibration API）を使う。指で操作する端末だけを対象にする
  var canVibrate = typeof navigator.vibrate === 'function' && root.matchMedia('(pointer: coarse)').matches;

  function vibrate(pattern) {
    if (!canVibrate) {
      return;
    }
    try {
      navigator.vibrate(pattern);
    } catch (e) {
      // 振動できなくても、計測はそのまま使える
    }
  }

  // iPhone には振動の命令がない。大きなボタンの上に見えないラベルを重ね、
  // 指で押したときにスイッチ部品（input switch）が切り替わる触感を使う。
  // iOS 26.5 からは、プログラムから切り替えても触感が出ないため、指が実際に触れる形にしている
  function addSwitch(pad) {
    var label = document.createElement('label');
    label.className = 'pad-switch';
    label.setAttribute('aria-hidden', 'true');
    var input = document.createElement('input');
    input.type = 'checkbox';
    input.setAttribute('switch', '');
    input.tabIndex = -1;
    label.appendChild(input);
    pad.appendChild(label);
  }

  // クリック音。振動が使えるか分からない端末では、初めから入れておく
  var saved = Store.loadSound();
  var soundOn = typeof saved === 'boolean' ? saved : !canVibrate;
  var audio = null;

  // 音は、指が離れたときなどの操作の中でないと使い始められない
  function wakeAudio() {
    if (!soundOn) {
      return;
    }
    try {
      audio = audio || new (root.AudioContext || root.webkitAudioContext)({ latencyHint: 'interactive' });
      if (audio.state !== 'running') {
        audio.resume().catch(function () {});
      }
    } catch (e) {
      // 音が出せない端末でも、計測はそのまま使える
    }
  }

  ['pointerdown', 'pointerup', 'touchend', 'click'].forEach(function (type) {
    root.addEventListener(type, wakeAudio, true);
  });

  function click() {
    if (!soundOn || !audio || audio.state !== 'running') {
      return;
    }
    var t = audio.currentTime;
    var oscillator = audio.createOscillator();
    var gain = audio.createGain();
    oscillator.type = 'triangle';
    oscillator.frequency.setValueAtTime(1800, t);
    oscillator.frequency.exponentialRampToValueAtTime(500, t + 0.025);
    gain.gain.setValueAtTime(0.5, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.035);
    oscillator.connect(gain);
    gain.connect(audio.destination);
    oscillator.start(t);
    oscillator.stop(t + 0.04);
  }

  var button = document.getElementById('button-sound');

  function showSound() {
    button.textContent = soundOn ? L.soundOn : L.soundOff;
    button.setAttribute('aria-pressed', String(soundOn));
  }

  button.addEventListener('click', function () {
    soundOn = !soundOn;
    Store.saveSound(soundOn);
    showSound();
    wakeAudio();
  });

  showSound();
  if (!canVibrate) {
    addSwitch(document.getElementById('pad'));
  }

  root.BLSFeedback = {
    // ボタンを受け付けたとき。音は鳴らさない（受講者に秒数が伝わらないように）
    press: function () {
      vibrate(30);
    },
    // 圧迫を 1 回数えたとき
    compress: function () {
      vibrate(30);
      click();
    },
    // 1 分が終わったとき
    minute: function () {
      vibrate([200, 100, 200]);
    }
  };
})(this);
