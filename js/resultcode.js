// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 keiimai

// 計測結果を、結果ページのリンクの # より後ろに入れる文字列にする・戻す（CCF計測器と同じ作り）。
// # より後ろはサーバーに送られないので、結果は端末の外に出ない。
// 時間はミリ秒を 36 進数で書く。判定は、受け取った側で計算し直す。
//
//   1.終了時刻（秒）.やり方.脈拍・呼吸.胸骨圧迫のまとまり.換気.胸骨圧迫の終わり.AED到着〜除細動.除細動〜再開
//
//   やり方：2 は 30:2、c は連続胸骨圧迫
//   胸骨圧迫のまとまり：「始まり-間隔」を _ でつなぐ（始まりは、1 回目の圧迫を 0 とした時刻）。
//     間隔は、まとまりの中の圧迫と圧迫の間（ミリ秒）を、62 進数（0-9a-zA-Z）の 2 文字ずつで並べる。
//     間隔は 0.15 秒以上 1.5 秒未満なので、2 文字に収まる。終わりと回数は、間隔から求める。
//     テンポの移動平均を、受け取った側でも同じに描き直すため、1 回ずつの間隔を入れる
//   換気：「換気開始-胸骨圧迫再開」を _ でつなぐ（胸骨圧迫が終わっても再開していなければ、再開は空）
//   胸骨圧迫の終わり：AED の到着で終わったときの時刻（1 分が終わったときは空）
//   終わっていない項目は空にする
(function (root) {
  'use strict';

  var T = root.BLSTimer;
  var FORMAT = '1';
  var PARTS = 9;
  var MODE_CODE = { '30:2': '2', continuous: 'c' };
  var CODE_MODE = { '2': '30:2', c: 'continuous' };
  var DIGITS = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';

  function number(ms) {
    return Math.round(ms).toString(36);
  }

  function parse(text) {
    return /^[0-9a-z]{1,10}$/.test(text) ? parseInt(text, 36) : NaN;
  }

  function optional(text) {
    return text === '' ? null : parse(text);
  }

  function list(text) {
    return text === '' ? [] : text.split('_');
  }

  // 圧迫と圧迫の間隔を 62 進数の 2 文字にする（1.5 秒未満なので収まる）
  function beat(ms) {
    return DIGITS.charAt(Math.floor(ms / 62)) + DIGITS.charAt(ms % 62);
  }

  function readBeats(text) {
    if (!/^([0-9a-zA-Z]{2})*$/.test(text)) {
      return null;
    }
    var list = [];
    for (var i = 0; i < text.length; i += 2) {
      list.push(DIGITS.indexOf(text.charAt(i)) * 62 + DIGITS.indexOf(text.charAt(i + 1)));
    }
    return list;
  }

  function encodeRun(r) {
    return number(r.start) + '-' + r.beats.map(beat).join('');
  }

  // 何も終わっていなければ null
  function encodeResult(snap) {
    if (snap.finishedAt === null) {
      return null;
    }
    var c = snap.compression;
    var done = c.phase === 'done';
    return [
      FORMAT,
      number(Math.floor(snap.finishedAt / 1000)),
      MODE_CODE[snap.mode],
      snap.pulse.phase === 'done' ? number(snap.pulse.ms) : '',
      done ? c.runs.map(encodeRun).join('_') : '',
      done ? c.breaths.map(function (b) {
        return number(b.start) + '-' + (b.end === null ? '' : number(b.end));
      }).join('_') : '',
      done && c.endedBy === 'aed' ? number(c.elapsed) : '',
      snap.aed.phase === 'done' ? number(snap.aed.ms) : '',
      snap.resume.phase === 'done' ? number(snap.resume.ms) : ''
    ].join('.');
  }

  // 換気。始めた順に並び、重ならない。再開がないのは最後だけ
  function readBreaths(text, end) {
    var breaths = [];
    var items = list(text);
    for (var i = 0; i < items.length; i++) {
      var x = items[i].split('-');
      if (x.length !== 2) {
        return null;
      }
      var b = { start: parse(x[0]), end: optional(x[1]) };
      var prev = breaths[breaths.length - 1];
      var ok = !isNaN(b.start) && !Number.isNaN(b.end) && b.start < end &&
        (b.end === null ? i === items.length - 1 : b.end >= b.start && b.end < end) &&
        (!prev || b.start >= prev.end);
      if (!ok) {
        return null;
      }
      breaths.push(b);
    }
    return breaths;
  }

  function breathBetween(breaths, a, b) {
    return breaths.some(function (x) { return x.start >= a && x.start < b; });
  }

  // 1 回の間隔は 0.15 秒以上 1.5 秒未満
  function beatFits(ms) {
    return ms >= T.BOUNCE_MS && ms < T.PAUSE_MS;
  }

  // 胸骨圧迫として、あり得る形か。まとまりの間は、1.5 秒以上あいているか、換気をはさむ
  function readRuns(text, breaths, end) {
    var runs = [];
    var items = list(text);
    for (var i = 0; i < items.length; i++) {
      var x = items[i].split('-');
      var beats = x.length === 2 ? readBeats(x[1]) : null;
      if (beats === null || !beats.every(beatFits)) {
        return null;
      }
      var run = { start: parse(x[0]), end: 0, count: beats.length + 1, beats: beats };
      run.end = beats.reduce(function (sum, ms) { return sum + ms; }, run.start);
      var prev = runs[runs.length - 1];
      var ok = !isNaN(run.start) && run.end <= end && run.end < T.COUNT_MS &&
        (prev ? run.start - prev.end >= T.PAUSE_MS || breathBetween(breaths, prev.end, run.start) : run.start === 0);
      if (!ok) {
        return null;
      }
      runs.push(run);
    }
    return runs;
  }

  // 換気は、まとまりの間に 1 つまで。胸骨圧迫再開は、次のまとまりの始まり。最後のまとまりのあとは、再開していない
  function breathsFit(runs, breaths) {
    var used = {};
    return breaths.every(function (b) {
      for (var i = 0; i < runs.length; i++) {
        var next = runs[i + 1];
        if (b.start >= runs[i].end && (!next || b.start < next.start)) {
          if (used[i]) {
            return false;
          }
          used[i] = true;
          return next ? b.end === next.start : b.end === null;
        }
      }
      return false;
    });
  }

  // 読めない文字列なら null を返す
  function decodeResult(code) {
    var parts = String(code).split('.');
    if (parts.length !== PARTS || parts[0] !== FORMAT) {
      return null;
    }
    var finishedAt = parse(parts[1]);
    var mode = CODE_MODE.hasOwnProperty(parts[2]) ? CODE_MODE[parts[2]] : null;
    var pulse = optional(parts[3]);
    var cut = optional(parts[6]);
    var end = cut === null ? T.COUNT_MS : cut;
    var breaths = Number.isNaN(cut) ? null : readBreaths(parts[5], end);
    var runs = breaths === null ? null : readRuns(parts[4], breaths, end);
    var shock = optional(parts[7]);
    var resume = optional(parts[8]);
    if (isNaN(finishedAt) || mode === null || Number.isNaN(pulse) || runs === null || Number.isNaN(shock) ||
      Number.isNaN(resume) || (resume !== null && shock === null) ||
      (breaths.length > 0 && mode !== '30:2') || !breathsFit(runs, breaths) ||
      (cut !== null && (runs.length === 0 || cut >= T.COUNT_MS))) {
      return null;
    }

    var compression = null;
    if (runs.length > 0) {
      compression = T.describeCompression({ mode: mode, runs: runs, breaths: breaths }, end, true);
      compression.runs = runs;
      compression.breaths = breaths;
      compression.ms = end;
      compression.endedBy = cut === null ? 'minute' : 'aed';
    }

    if (pulse === null && compression === null && shock === null) {
      return null;
    }
    return {
      finishedAt: finishedAt * 1000,
      mode: mode,
      pulse: pulse === null ? null : { ms: pulse, judge: T.judgePulse(pulse) },
      compression: compression,
      aed: shock === null ? null : { ms: shock, judge: T.judgeShock(shock) },
      resume: resume === null ? null : { ms: resume, judge: T.judgeResume(resume) }
    };
  }

  root.BLSResultCode = {
    encodeResult: encodeResult,
    decodeResult: decodeResult
  };
})(this);
