// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2023-2026 keiimai

// 結果ページ（CCF計測器と同じ作り）。リンクの # より後ろに結果があれば詳しく出し、
// なければこの端末で開いた結果の一覧を出す
(function () {
  'use strict';

  var T = BLSTimer;
  var L = BLSLabels;
  var Code = BLSResultCode;

  // このページの場所（同じサイトに置いた CCF計測器と混ざらないように分ける）
  var DIR = location.pathname.replace(/[^\/]*$/, '');
  // 一覧はこの端末のブラウザにだけ残す
  var STORAGE_KEY = 'bls:' + DIR + ':results';
  var MAX_RESULTS = 100;

  var pulseMin = T.PULSE_MIN_MS / 1000;
  var pulseMax = T.PULSE_MAX_MS / 1000;
  var shockLimit = T.SHOCK_LIMIT_MS / 1000;
  var breathLimit = T.BREATH_LIMIT_MS / 1000;
  var resumeLimit = T.RESUME_LIMIT_MS / 1000;

  var el = {
    backLink: document.querySelector('.back-link'),
    title: document.getElementById('page-title'),
    meta: document.getElementById('page-meta'),
    handoffButton: document.getElementById('button-handoff'),
    listButton: document.getElementById('button-list'),
    clearButton: document.getElementById('button-clear'),
    detail: document.getElementById('detail'),
    summary: document.getElementById('summary'),
    minute: document.getElementById('minute'),
    bar: document.getElementById('r-bar'),
    ticks: document.getElementById('r-ticks'),
    chips: document.getElementById('r-chips'),
    keyLong: document.getElementById('key-long'),
    tempo: document.getElementById('tempo'),
    plot: document.getElementById('t-plot'),
    tempoTicks: document.getElementById('t-ticks'),
    tempoEmpty: document.getElementById('t-empty'),
    keyBand: document.getElementById('key-band'),
    list: document.getElementById('list'),
    cards: document.getElementById('list-cards'),
    hint: document.getElementById('list-hint'),
    notice: document.getElementById('notice'),
    ask: document.getElementById('ask'),
    askText: document.getElementById('ask-text'),
    resetButton: document.getElementById('button-reset'),
    yes: document.getElementById('button-yes'),
    no: document.getElementById('button-no')
  };

  function loadList() {
    try {
      var list = JSON.parse(window.localStorage.getItem(STORAGE_KEY));
      return Array.isArray(list) ? list : [];
    } catch (e) {
      return [];
    }
  }

  function saveList(list) {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
    } catch (e) {
      // 保存できない端末でも、開いた結果は表示できる
    }
  }

  // 一覧に足して、何番目かを返す（保存できなければ null）
  function remember(code) {
    var list = loadList();
    if (list.indexOf(code) < 0) {
      list.push(code);
      saveList(list.slice(-MAX_RESULTS));
    }
    var index = loadList().indexOf(code);
    return index < 0 ? null : index + 1;
  }

  function seconds(ms) {
    return T.formatSeconds(ms) + L.seconds;
  }

  function pad2(n) {
    return n < 10 ? '0' + n : String(n);
  }

  // 1 分間の中の時刻。16500 → '0:16'
  function minuteClock(ms) {
    var s = Math.floor(ms / 1000);
    return Math.floor(s / 60) + ':' + pad2(s % 60);
  }

  function clockOfDay(time) {
    var d = new Date(time);
    return d.getHours() + ':' + pad2(d.getMinutes());
  }

  function dateTime(time) {
    var d = new Date(time);
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' + clockOfDay(time);
  }

  function node(tag, className, text) {
    var n = document.createElement(tag);
    if (className) {
      n.className = className;
    }
    if (text !== undefined) {
      n.textContent = text;
    }
    return n;
  }

  function toneOf(judge) {
    if (judge === null || judge === undefined) {
      return '';
    }
    return judge === 'good' ? 'good' : 'poor';
  }

  function showOnly(section) {
    el.detail.hidden = section !== el.detail;
    el.list.hidden = section !== el.list;
    el.notice.hidden = section !== el.notice;
  }

  function showDetail(r, number) {
    showOnly(el.detail);
    el.title.textContent = L.resultTitle;
    el.meta.textContent = L.resultMeta(number, dateTime(r.finishedAt), L.modeName[r.mode]);
    // 連続胸骨圧迫では、中断の長さを判定しない
    el.keyLong.parentNode.hidden = r.mode !== '30:2';
    el.handoffButton.hidden = false;
    el.listButton.hidden = false;
    el.clearButton.hidden = true;
    renderSummary(r);
    el.minute.hidden = r.compression === null;
    el.tempo.hidden = r.compression === null;
    if (r.compression) {
      renderBar(r.compression);
      renderChips(r.compression);
      renderTempo(r.compression);
    }
  }

  // 計測画面の「結果」と同じ 6 つ（連続胸骨圧迫は 4 つ）。終わっていない項目は「未実施」
  function renderSummary(r) {
    el.summary.textContent = '';
    var c = r.compression;
    var is302 = r.mode === '30:2';

    item('pulse', L.result.pulse.note(pulseMin, pulseMax),
      r.pulse ? seconds(r.pulse.ms) : L.none, r.pulse ? L.judge[r.pulse.judge] : L.notDone, r.pulse ? r.pulse.judge : null);

    if (c) {
      var compressionNote = L.result.compression.note(T.RATE_MIN, T.RATE_MAX);
      if (c.endedBy === 'aed') {
        compressionNote += L.cycleSep + L.result.compression.aedNote(seconds(c.ms));
      }
      item('compression', compressionNote, c.count + L.times,
        [c.rate === null ? '' : L.rate(c.rate), c.judge === null ? '' : L.judge[c.judge]].filter(Boolean).join(' '), c.judge);
      if (is302) {
        item('cycles', L.result.cycles.note(T.CYCLE_COUNT),
          c.cycles.map(function (x) { return x.count; }).join(L.cycleSep),
          c.cycleJudge === null ? '' : L.judge[c.cycleJudge], c.cycleJudge);
        var b = c.breath;
        if (b.count === 0) {
          item('breath', L.result.breath.note(breathLimit), L.none, L.noPause, null);
        } else {
          item('breath', L.result.breath.note(breathLimit), L.longest(T.formatSeconds(b.longest)),
            b.judge === null ? b.count + L.times : L.breathState(b.count, b.longCount, L.judge[b.judge]), b.judge);
        }
      }
    } else {
      (is302 ? ['compression', 'cycles', 'breath'] : ['compression']).forEach(function (name) {
        var note = name === 'compression' ? L.result.compression.note(T.RATE_MIN, T.RATE_MAX) :
          (name === 'cycles' ? L.result.cycles.note(T.CYCLE_COUNT) : L.result.breath.note(breathLimit));
        item(name, note, L.none, L.notDone, null);
      });
    }

    item('aed', L.result.aed.note(shockLimit),
      r.aed ? seconds(r.aed.ms) : L.none, r.aed ? L.judge[r.aed.judge] : L.notDone, r.aed ? r.aed.judge : null);
    item('resume', L.result.resume.note(resumeLimit),
      r.resume ? seconds(r.resume.ms) : L.none, r.resume ? L.judge[r.resume.judge] : L.notDone, r.resume ? r.resume.judge : null);

    function item(name, note, value, state, judge) {
      var li = node('li', 'summary-item' + (toneOf(judge) ? ' tone-' + toneOf(judge) : ''));
      li.appendChild(node('span', 'item-name', L.result[name].name));
      li.appendChild(node('span', 'item-value num', value));
      li.appendChild(node('span', 'item-note', note));
      li.appendChild(node('span', 'item-state num', state));
      el.summary.appendChild(li);
    }
  }

  // 1 分の中の位置（%）
  function percent(ms) {
    return Math.min(100, ms / T.COUNT_MS * 100) + '%';
  }

  // 0:00 から 1:00 まで、10 秒ごとの目盛り
  function renderTicks(box) {
    box.textContent = '';
    for (var t = 0; t <= T.COUNT_MS; t += 10000) {
      var tick = node('span', '', minuteClock(t));
      tick.style.left = percent(t);
      box.appendChild(tick);
    }
  }

  // 1 分間を横 1 本の帯にし、中断を重ねる。AED の到着で終わったときは、そこから先を空ける
  function renderBar(c) {
    el.bar.textContent = '';
    c.pauses.forEach(function (p) {
      var g = node('div', 'gap gap-' + (p.judge === 'long' ? 'long' : 'pause'));
      g.style.left = percent(p.start);
      g.style.width = percent(p.ms);
      el.bar.appendChild(g);
    });
    if (c.ms < T.COUNT_MS) {
      var rest = node('div', 'gap gap-after');
      rest.style.left = percent(c.ms);
      rest.style.width = percent(T.COUNT_MS - c.ms);
      el.bar.appendChild(rest);
    }
    renderTicks(el.ticks);
  }

  // テンポの推移。直近 5 回の移動平均を、1 分の中の位置（その 5 回目の圧迫の時刻）に線で描く。
  // 100〜120/分の帯を敷き、帯から外れた所の線は赤にする。続けて押したまとまりの中だけをつなぐ。
  // 図の上で指やポインターを動かすと（キーボードでは左右の矢印で）、いちばん近い所の時刻と値を出す
  var SVG_NS = 'http://www.w3.org/2000/svg';
  var TEMPO_STEP = 20; // 縦の目盛りの間隔（/分）

  function renderTempo(c) {
    var points = c.tempo;
    el.plot.textContent = '';
    el.keyBand.textContent = L.tempoKey(T.RATE_MIN, T.RATE_MAX);
    el.tempoEmpty.hidden = points.length > 0;
    el.plot.hidden = points.length === 0;
    el.tempoTicks.hidden = points.length === 0;
    if (points.length === 0) {
      return;
    }

    // 縦の範囲。100〜120 の帯がいつも入り、外れた値も収まるよう、20 ずつ広げる
    var rates = points.map(function (b) { return b.rate; });
    var low = Math.min(T.RATE_MIN - TEMPO_STEP, Math.floor(Math.min.apply(null, rates) / TEMPO_STEP) * TEMPO_STEP);
    var high = Math.max(T.RATE_MAX + TEMPO_STEP, Math.ceil(Math.max.apply(null, rates) / TEMPO_STEP) * TEMPO_STEP);
    function y(rate) {
      return (high - rate) / (high - low) * 100;
    }
    function x(b) {
      return b.end / T.COUNT_MS * 100;
    }

    var band = node('div', 't-band');
    band.style.top = y(T.RATE_MAX) + '%';
    band.style.height = (y(T.RATE_MIN) - y(T.RATE_MAX)) + '%';
    el.plot.appendChild(band);

    for (var v = low; v <= high; v += TEMPO_STEP) {
      var grid = node('span', 't-grid');
      grid.appendChild(node('span', 't-y', String(v)));
      grid.style.top = y(v) + '%';
      el.plot.appendChild(grid);
    }

    // AED の到着で終わったときは、そこから先を計っていないと示す
    if (c.ms < T.COUNT_MS) {
      var rest = node('div', 't-after');
      rest.style.left = percent(c.ms);
      el.plot.appendChild(rest);
    }

    // 線は、横に伸ばしても太さが変わらないようにする（vector-effect）。
    // 1 区間ずつ、後ろの点の判定で色を分ける。まとまりに点が 1 つしかないときは、短い印を置く
    var svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('class', 't-lines');
    svg.setAttribute('viewBox', '0 0 1000 1000');
    svg.setAttribute('preserveAspectRatio', 'none');
    svg.setAttribute('aria-hidden', 'true');
    points.forEach(function (b, i) {
      var prev = points[i - 1];
      var joined = prev && prev.run === b.run;
      var next = points[i + 1];
      if (!joined && next && next.run === b.run) {
        return;
      }
      var line = document.createElementNS(SVG_NS, 'line');
      var from = joined ? prev : b;
      line.setAttribute('x1', (x(from) * 10).toFixed(1));
      line.setAttribute('y1', (y(from.rate) * 10).toFixed(1));
      line.setAttribute('x2', (x(b) * 10).toFixed(1));
      line.setAttribute('y2', (y(b.rate) * 10).toFixed(1));
      line.setAttribute('class', (b.judge === 'good' ? 'good' : 'poor') + (joined ? '' : ' single'));
      line.setAttribute('vector-effect', 'non-scaling-stroke');
      svg.appendChild(line);
    });
    el.plot.appendChild(svg);

    var mark = node('span', 't-mark');
    var tip = node('span', 't-tip');
    mark.hidden = true;
    tip.hidden = true;
    el.plot.appendChild(mark);
    el.plot.appendChild(tip);

    var current = -1;
    function show(i) {
      current = Math.max(0, Math.min(points.length - 1, i));
      var b = points[current];
      mark.className = 't-mark ' + (b.judge === 'good' ? 'good' : 'poor');
      mark.style.left = tip.style.left = x(b) + '%';
      mark.style.top = tip.style.top = y(b.rate) + '%';
      tip.textContent = L.tempoLabel(minuteClock(b.start), minuteClock(b.end), b.rate, L.judge[b.judge]);
      tip.className = 't-tip' + (b.end > T.COUNT_MS * 0.75 ? ' at-right' : (b.end < T.COUNT_MS * 0.25 ? ' at-left' : ''));
      mark.hidden = false;
      tip.hidden = false;
    }
    function hide() {
      mark.hidden = true;
      tip.hidden = true;
    }
    // 指やポインターの横の位置に、いちばん近い点
    function nearest(event) {
      var box = el.plot.getBoundingClientRect();
      var at = (event.clientX - box.left) / box.width * T.COUNT_MS;
      var best = 0;
      points.forEach(function (b, i) {
        if (Math.abs(b.end - at) < Math.abs(points[best].end - at)) {
          best = i;
        }
      });
      return best;
    }

    el.plot.tabIndex = 0;
    el.plot.setAttribute('role', 'img');
    el.plot.setAttribute('aria-label', L.tempoSummary(Math.min.apply(null, rates), Math.max.apply(null, rates),
      points.filter(function (b) { return b.judge !== 'good'; }).length, points.length));
    el.plot.onpointerdown = el.plot.onpointermove = function (event) {
      show(nearest(event));
    };
    el.plot.onpointerleave = function (event) {
      if (event.pointerType === 'mouse') {
        hide();
      }
    };
    el.plot.onkeydown = function (event) {
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault();
        show(current < 0 ? points.length - 1 : current + (event.key === 'ArrowLeft' ? -1 : 1));
      } else if (event.key === 'Escape') {
        hide();
      }
    };
    el.plot.onblur = hide;
    renderTicks(el.tempoTicks);
  }

  // 圧迫のまとまり（30:2 なら 1 サイクル）と、それを区切った換気・中断を、起きた順に並べる
  function renderChips(c) {
    el.chips.textContent = '';
    var cutTag = c.endedBy === 'aed' ? L.aedCutTag : L.cutTag;
    var breathNumber = 0;
    var pauseNumber = 0;
    c.cycles.forEach(function (x, i) {
      var notes = [];
      if (x.rate !== null) {
        notes.push(L.rate(x.rate) + (x.rateJudge === 'good' ? '' : ' ' + L.judge[x.rateJudge]));
      }
      if (x.countJudge !== null && x.countJudge !== 'good') {
        notes.push(L.judge[x.countJudge]);
      }
      notes.push(L.startedAt(minuteClock(x.start)));
      if (x.status === 'cut') {
        notes.push(cutTag);
      }
      var off = (x.countJudge !== null && x.countJudge !== 'good') || (x.rateJudge !== null && x.rateJudge !== 'good');
      chip(off ? 'over' : 'cycle', L.cycleLabel(i + 1), x.count + L.times, notes.join(' ・ '));

      var p = x.after;
      if (p) {
        var label = p.kind === 'breath' ? L.breathLabel(++breathNumber) : L.pauseLabel(++pauseNumber);
        var pauseNotes = [L.startedAt(minuteClock(p.start))];
        if (p.open) {
          pauseNotes.push(cutTag);
        }
        chip(p.judge === 'long' ? 'over' : 'pause', label, seconds(p.ms), pauseNotes.join(' ・ '));
      }
    });

    function chip(className, label, value, note) {
      var li = node('li', className);
      li.appendChild(node('span', 'chip-label', label));
      li.appendChild(node('span', 'chip-value', value));
      li.appendChild(node('span', 'chip-note', note));
      el.chips.appendChild(li);
    }
  }

  function showList() {
    showOnly(el.list);
    var list = loadList();
    el.title.textContent = L.listTitle;
    el.meta.textContent = L.listMeta(list.length);
    el.handoffButton.hidden = true;
    el.listButton.hidden = true;
    el.clearButton.hidden = list.length === 0;
    el.cards.textContent = '';
    el.hint.textContent = list.length === 0 ? L.listEmpty : L.listHint;

    // 新しい結果を上に出す。番号は開いた順のまま
    for (var i = list.length - 1; i >= 0; i--) {
      addCard(list[i], i);
    }

    function addCard(code, i) {
      var r = Code.decodeResult(code);
      if (!r) {
        return;
      }
      var card = node('button', 'card');
      card.type = 'button';
      var head = node('span', 'card-head');
      head.appendChild(node('b', '', L.resultNumber(i + 1)));
      head.appendChild(node('span', 'num', clockOfDay(r.finishedAt)));
      card.appendChild(head);

      var c = r.compression;
      card.appendChild(row(r.pulse ? r.pulse.judge : null, L.result.pulse.name, r.pulse ? seconds(r.pulse.ms) : L.none));
      card.appendChild(row(c ? c.judge : null, L.result.compression.name,
        c ? c.count + L.times + (c.rate === null ? '' : ' ・ ' + L.rate(c.rate)) : L.none));
      if (r.mode === '30:2') {
        card.appendChild(row(c ? c.breath.judge : null, L.result.breath.name,
          c && c.breath.longest !== null ? L.longest(T.formatSeconds(c.breath.longest)) : L.none));
      }
      card.appendChild(row(r.aed ? r.aed.judge : null, L.result.aed.name, r.aed ? seconds(r.aed.ms) : L.none));
      card.appendChild(row(r.resume ? r.resume.judge : null, L.result.resume.name, r.resume ? seconds(r.resume.ms) : L.none));

      card.addEventListener('click', function () {
        location.hash = code;
      });
      el.cards.appendChild(card);
    }

    function row(judge, label, value) {
      var r = node('span', 'card-row' + (toneOf(judge) ? ' tone-' + toneOf(judge) : ''));
      r.appendChild(node('span', '', label));
      r.appendChild(node('span', 'num', value));
      return r;
    }
  }

  function showNotice(text) {
    showOnly(el.notice);
    el.title.textContent = L.resultTitle;
    el.meta.textContent = '';
    el.handoffButton.hidden = true;
    el.listButton.hidden = false;
    el.clearButton.hidden = true;
    el.notice.textContent = text;
  }

  function route() {
    var code = location.hash.slice(1);
    if (!code) {
      showList();
      return;
    }
    var r = Code.decodeResult(code);
    if (r) {
      showDetail(r, remember(code));
    } else {
      showNotice(L.invalid);
    }
    window.scrollTo(0, 0);
  }

  // 計測画面の「詳しい結果」で開いたときは、「計測画面へ」で前の画面に戻る。
  // 新しく計測画面を開くと、この結果ページが「戻る」の先に残り、次の計測のあとで古い結果を渡してしまうことがあるため。
  // この中で別の結果を開いたあとは、ふつうのリンクとして計測画面を開く
  var openedFromMeasure = isMeasurePage(document.referrer);

  function isMeasurePage(url) {
    try {
      var u = new URL(url);
      return u.origin === location.origin && (u.pathname === DIR || u.pathname === DIR + 'index.html');
    } catch (e) {
      return false;
    }
  }

  el.backLink.addEventListener('click', function (e) {
    if (openedFromMeasure && history.length > 1) {
      e.preventDefault();
      history.back();
    }
  });

  // 別のタブで結果を開いたときや、このタブに戻ったときは、一覧を作り直す
  function refreshList() {
    if (!el.list.hidden) {
      showList();
    }
  }

  window.addEventListener('storage', function (e) {
    if (e.key === STORAGE_KEY) {
      refreshList();
    }
  });

  window.addEventListener('pageshow', function (e) {
    if (e.persisted) {
      refreshList();
    }
  });

  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible') {
      refreshList();
    }
  });

  el.handoffButton.addEventListener('click', function () {
    BLSHandoff.open(location.href, el.handoffButton);
  });

  el.listButton.addEventListener('click', function () {
    location.hash = '';
  });

  // 消す前に確かめる（ブラウザの小窓は出ない環境があるので、ページの中に出す）。
  // ［一覧を消去］と［リセット］で、同じ確かめの画面を使う
  var askAction = null;
  var askOpener = null;

  function openAsk(question, yes, action, opener) {
    el.askText.textContent = question;
    el.yes.textContent = yes;
    askAction = action;
    askOpener = opener;
    el.ask.hidden = false;
    el.no.focus();
  }

  function closeAsk() {
    el.ask.hidden = true;
    if (askOpener) {
      askOpener.focus();
    }
  }

  el.clearButton.addEventListener('click', function () {
    openAsk(L.clearQuestion, L.clearYes, function () {
      saveList([]);
      showList();
    }, el.clearButton);
  });

  // 計測画面の［リセット］と同じ。計測を消して、計測画面を最初から開く（結果の一覧は消さない）
  el.resetButton.addEventListener('click', function () {
    openAsk(L.resetQuestion, L.resetYes, function () {
      BLSStore.clearState();
      if (openedFromMeasure && history.length > 1) {
        history.back();
      } else {
        location.href = BLSAppUrl();
      }
    }, el.resetButton);
  });

  el.yes.addEventListener('click', function () {
    el.ask.hidden = true;
    if (askAction) {
      askAction();
    }
  });

  el.no.addEventListener('click', closeAsk);

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && !el.ask.hidden) {
      closeAsk();
    }
  });

  el.keyLong.textContent = L.keyLong(breathLimit);

  window.addEventListener('hashchange', function () {
    openedFromMeasure = false;
    route();
  });
  route();
})();
