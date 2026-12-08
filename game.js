(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const canvas = $('view');
  const ctx = canvas.getContext('2d');
  const W = canvas.width;
  const H = canvas.height;
  const aim = { x: 216, y: 120 };
  const mint = '#a6f2c5';
  const peach = '#ffd8a1';
  const clamp = (n, low, high) => Math.max(low, Math.min(high, n));
  const mix = (a, b, amount) => a + (b - a) * amount;
  const random = (seed) => ((Math.sin(seed * 116.9 + 12.7) * 43758.5453) % 1 + 1) % 1;
  const motion = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const missions = [
    {
      title: 'Курс на маяк',
      intro: 'Шторм стих. Пройди через пять световых колец, чтобы найти путь к островам. Совмещай кольцо с прицелом и держи курс, пока не пролетишь сквозь него.',
      goal: 'ПРОЙДИ ЧЕРЕЗ КОЛЬЦА', label: 'КОЛЬЦА', amount: 5,
      targets: [[0, 0], [42, -20], [-36, 16], [27, 21], [-46, -23]],
      done: 'Маяк на связи! Он передал координаты трёх потерявшихся дронов.',
    },
    {
      title: 'Потерянный сигнал',
      intro: 'Найди три дрона над водой. Наведи прицел на дрон и нажми «Импульс», когда рамка станет зелёной. Дроны вернутся к маяку.',
      goal: 'ВЕРНИ СВЯЗЬ С ДРОНАМИ', label: 'ДРОНЫ', amount: 3,
      targets: [[22, -9], [-41, 12], [35, -20]],
      done: 'Все три дрона снова на связи. Авианосец «Фонарь» ждёт тебя на посадку.',
    },
    {
      title: 'Возвращение',
      intro: 'Держи посадочные огни в прицеле. Убавь тягу до 35–55% и удержи зелёную рамку, когда палуба приблизится. Если промахнёшься, сможешь зайти ещё раз.',
      goal: 'СЯДЬ НА АВИАНОСЕЦ', label: 'ДО ПАЛУБЫ', amount: 1,
      done: 'Ты вернул связь островам и посадил самолёт на палубу. Воздушный патруль выполнен!',
    },
  ];
  const controls = [...document.querySelectorAll('[data-control]')];
  const cards = [...document.querySelectorAll('[data-mission]')];
  const keys = new Map(Object.entries({
    ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
    KeyW: 'up', KeyS: 'down', KeyA: 'left', KeyD: 'right',
    KeyQ: 'slow', Minus: 'slow', NumpadSubtract: 'slow', KeyE: 'fast', Equal: 'fast', NumpadAdd: 'fast', Space: 'signal',
  }));
  const held = new Map();
  let selected = 0;
  let state = 'menu';
  let flight = null;
  let message = '';
  let messageTime = 0;
  let elapsed = 0;
  let soundOn = true;
  let audioContext;
  let score = 0;
  let lastFocus;

  function tone(frequency, duration = .12, end = frequency, volume = .045) {
    if (!soundOn) return;
    try {
      const Audio = window.AudioContext || window.webkitAudioContext;
      if (!Audio) return;
      audioContext ||= new Audio();
      if (audioContext.state === 'suspended') audioContext.resume().catch(() => {});
      const oscillator = audioContext.createOscillator();
      const gain = audioContext.createGain();
      const start = audioContext.currentTime;
      oscillator.type = 'triangle';
      oscillator.frequency.setValueAtTime(frequency, start);
      oscillator.frequency.exponentialRampToValueAtTime(end, start + duration);
      gain.gain.setValueAtTime(volume, start);
      gain.gain.exponentialRampToValueAtTime(.001, start + duration);
      oscillator.connect(gain).connect(audioContext.destination);
      oscillator.start(start);
      oscillator.stop(start + duration);
    } catch { /* The game is playable when audio is unavailable. */ }
  }

  function rect(x, y, width, height, color) {
    ctx.fillStyle = color;
    ctx.fillRect(Math.round(x), Math.round(y), Math.round(width), Math.round(height));
  }

  function polygon(points, color) {
    ctx.beginPath();
    ctx.moveTo(Math.round(points[0][0]), Math.round(points[0][1]));
    for (const [x, y] of points.slice(1)) ctx.lineTo(Math.round(x), Math.round(y));
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  }

  function line(x1, y1, x2, y2, color, width = 1) {
    ctx.beginPath();
    ctx.moveTo(Math.round(x1) + .5, Math.round(y1) + .5);
    ctx.lineTo(Math.round(x2) + .5, Math.round(y2) + .5);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  }

  function cloud(x, y, scale, shadow, lit) {
    ctx.save();
    ctx.translate(Math.round(x), Math.round(y));
    ctx.scale(scale, scale);
    polygon([[0,17],[7,17],[7,13],[15,13],[15,9],[24,9],[24,5],[34,5],[34,1],[49,1],[49,5],[59,5],[59,9],[72,9],[72,13],[87,13],[87,17],[100,17],[100,21],[14,21],[14,19],[0,19]], shadow);
    polygon([[17,13],[26,13],[26,9],[37,9],[37,5],[49,5],[49,8],[58,8],[58,12],[71,12],[71,15],[50,15],[50,12],[38,12],[38,15],[17,15]], lit);
    ctx.restore();
  }

  const waves = Array.from({ length: 155 }, (_, i) => ({
    x: random(i + 1) * (W + 80) - 40,
    depth: random(i + 201),
    size: random(i + 400),
    shade: random(i + 600),
  }));
  const skyBands = ['#385270','#435d7c','#536885','#65748e','#7c8296','#948b9b','#ac96a1','#c4a4a6','#dab2a7','#eac3a8','#f4cba7','#fbd5ac'];
  const seaBands = ['#677b8e','#5b7388','#4b6980','#415e76','#36556c','#2e4d66','#28455d','#243c55','#22374d'];
  const waveColors = ['#8092a1','#71889b','#547186','#39566e','#547389','#6a8193'];

  function landscape(time, horizon, shift, menu, phase = 0) {
    const skyHeight = Math.max(12, horizon);
    skyBands.forEach((color, i) => rect(0, i * skyHeight / 12, W, Math.ceil(skyHeight / 12) + 1, color));
    const sunX = (menu ? 338 : 328) - shift * .65;
    const sunY = horizon - (menu ? 33 : 44);
    for (let dy = -24; dy < 24; dy += 2) {
      const radius = Math.floor(Math.sqrt(24 * 24 - dy * dy) / 2) * 2;
      rect(sunX - radius, sunY + dy, radius * 2, 2, dy < 6 ? '#ffe4b2' : '#f9c297');
    }
    const cloudShift = shift * .75 + (motion ? Math.sin(time * .16) * 5 : 0);
    cloud(196 - cloudShift, horizon - 90, 1.33, '#667991', '#8494a6');
    cloud(290 - cloudShift, horizon - 65, 1.21, '#be9da6', '#e7b9af');
    cloud(331 - cloudShift, horizon - 32, .94, '#ca9da1', '#f7d0ac');
    cloud(70 - cloudShift, horizon - 57, .82, '#a18e9f', '#c4a2a3');
    cloud(371 - cloudShift, horizon - 104, .42, '#667990', '#8a97a8');
    for (let i = 0; i < 10; i += 1) {
      rect(211 + i * 31 - cloudShift, horizon - 17 - i % 4 * 3, 10 + i % 3 * 7, 1, '#eab9a4');
    }
    const seaHeight = H - horizon;
    seaBands.forEach((color, i) => rect(0, horizon + i * seaHeight / 9, W, Math.ceil(seaHeight / 9) + 1, color));
    const travel = menu || !motion ? time * .035 : phase;
    for (const wave of waves) {
      const position = (wave.depth + travel) % 1;
      const depth = position * position;
      const width = 2 + depth * 32 * wave.size;
      const x = ((wave.x + 490 - shift * (1 + depth * 2)) % 490 + 490) % 490 - 28;
      rect(x, horizon + 1 + depth * (seaHeight - 1), width, depth > .67 ? 2 : 1, waveColors[Math.floor(wave.shade * waveColors.length)]);
    }
    const island = shift * .85;
    polygon([[-35,horizon+7],[1-island,horizon-7],[27-island,horizon-11],[43-island,horizon-21],[57-island,horizon-21],[71-island,horizon-30],[80-island,horizon-30],[88-island,horizon-24],[96-island,horizon-24],[116-island,horizon-12],[151-island,horizon-7],[190-island,horizon+1],[154-island,horizon+8]], '#535d77');
    polygon([[-40,horizon+10],[26-island,horizon-7],[45-island,horizon-8],[56-island,horizon-14],[68-island,horizon-14],[75-island,horizon-19],[85-island,horizon-19],[93-island,horizon-12],[106-island,horizon-12],[120-island,horizon-3],[161-island,horizon+2],[136-island,horizon+9]], '#384c64');
    polygon([[290-island,horizon+2],[318-island,horizon-4],[346-island,horizon-4],[362-island,horizon-11],[374-island,horizon-11],[385-island,horizon-7],[401-island,horizon-7],[421-island,horizon-11],[465,horizon-11],[465,horizon+5]], '#5a6077');
    rect(298 - island, horizon + 7, 59, 1, '#a7979b');
  }

  function jet(time) {
    const bob = motion ? Math.round(Math.sin(time * 1.35) * 2) : 0;
    ctx.save();
    ctx.translate(0, bob);
    const wake = '#b9a2a4';
    polygon([[270,153],[290,153],[245,195],[222,203],[229,192]], '#e6b29a55');
    polygon([[286,155],[301,152],[279,198],[260,207],[266,196]], '#e6b29a55');
    line(264,169,233,193,wake); line(280,176,265,198,wake);
    polygon([[235,153],[250,132],[249,110],[260,111],[271,122],[282,123],[316,98],[339,80],[359,77],[366,81],[358,94],[341,109],[337,120],[372,142],[403,164],[401,169],[370,167],[319,153],[304,164],[288,166],[286,173],[270,173],[257,164],[236,164],[229,159]], '#202d42');
    polygon([[237,151],[260,137],[290,124],[305,109],[323,98],[335,89],[350,84],[359,82],[356,91],[337,110],[322,134],[299,152],[284,164],[260,161],[243,159]], '#adc1c5');
    polygon([[238,152],[277,122],[303,116],[289,133],[276,145],[253,155]], '#788d9d');
    polygon([[254,154],[269,143],[292,133],[315,116],[338,103],[356,88],[352,97],[331,119],[322,133],[299,153],[293,158],[276,166]], '#526982');
    polygon([[290,146],[325,119],[337,124],[365,143],[398,163],[374,164],[351,157],[319,146],[303,155]], '#bac6c4');
    polygon([[314,143],[330,132],[358,149],[383,159],[397,162],[398,166],[374,164],[340,156],[316,151],[304,156]], '#6d8392');
    line(344,143,385,160,'#d7d4be'); line(308,146,328,135,'#dce4d8');
    polygon([[321,103],[334,91],[344,88],[349,90],[342,99],[329,107],[321,108]], '#364a5f');
    polygon([[326,101],[336,93],[344,90],[345,92],[335,101]], '#cee4db');
    polygon([[245,151],[250,140],[247,112],[254,112],[267,130],[270,141],[261,153]], '#d5d9c9');
    polygon([[249,116],[254,119],[264,135],[258,145],[253,146]], '#a2b3b0');
    polygon([[250,116],[255,116],[259,122],[251,123]], '#ee8065');
    polygon([[279,158],[284,146],[282,125],[288,124],[301,137],[303,147],[291,158]], '#d9d9c5');
    polygon([[284,128],[290,127],[295,133],[285,135]], '#ee8065');
    polygon([[284,138],[294,135],[300,142],[292,153],[285,156]], '#9bafae');
    polygon([[243,154],[257,153],[273,160],[268,167],[255,165],[246,162]], '#273849');
    polygon([[270,159],[285,157],[292,161],[289,170],[279,172],[270,168]], '#273849');
    rect(251,156,10,5,'#e68c67'); rect(254,157,6,3,'#ffdea1');
    rect(275,161,10,6,'#ed916b'); rect(277,162,6,4,'#ffe2a5');
    rect(391,162,6,2,'#ee8065'); rect(310,142,8,2,'#e88871');
    rect(339,105,4,2,'#f8e0b0');
    ctx.restore();
  }

  function octagon(x, y, rx, ry, color, width) {
    const corners = [[-.54,-1],[.54,-1],[1,-.54],[1,.54],[.54,1],[-.54,1],[-1,.54],[-1,-.54]];
    corners.forEach(([px, py], i) => {
      const [nx, ny] = corners[(i + 1) % corners.length];
      line(x + px * rx, y + py * ry, x + nx * rx, y + ny * ry, color, width);
    });
  }

  function bracket(x, y, rx, ry, color) {
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
      line(x + sx * rx, y + sy * ry, x + sx * (rx - 5), y + sy * ry, color);
      line(x + sx * rx, y + sy * ry, x + sx * rx, y + sy * (ry - 5), color);
    }
  }

  function drone(x, y, age, locked) {
    const scale = 1 + Math.min(age, 5) * .16;
    ctx.save();
    ctx.translate(Math.round(x), Math.round(y));
    ctx.scale(scale, scale);
    polygon([[-12,0],[-8,-5],[-5,-4],[0,-8],[5,-4],[8,-5],[12,0],[9,4],[4,3],[0,7],[-4,3],[-9,4]], '#273847');
    polygon([[-10,-1],[-7,-4],[-3,-2],[0,-6],[3,-2],[7,-4],[10,-1],[6,2],[0,1],[-6,2]], '#d3ac83');
    rect(-2,-3,4,5,'#e9d8b8'); rect(-8,-1,2,2,locked ? mint : peach); rect(6,-1,2,2,locked ? mint : peach);
    ctx.restore();
    bracket(x,y,20 * scale,15 * scale,locked ? mint : peach);
  }

  function carrier(x, y, fraction, ready) {
    const p = clamp(fraction, 0, 1);
    const w = mix(11, 92, p ** 2);
    const h = mix(5, 65, p ** 2);
    const points = (list) => list.map(([px, py]) => [x + px * w, y + py * h]);
    polygon(points([[-.87,.55],[-1,1.1],[-.72,1.4],[.67,1.4],[.96,1.15],[.92,.45],[.36,-.5],[-.37,-.5]]), '#233647');
    polygon(points([[-.37,-.56],[.34,-.56],[.88,.42],[.79,.96],[-.90,.96],[-.97,.47]]), '#687b88');
    polygon(points([[-.17,-.50],[.12,-.50],[.45,.94],[-.49,.94]]), '#455a6b');
    polygon(points([[.38,-.37],[.49,-.47],[.63,-.26],[.72,.42],[.53,.39]]), '#283c4d');
    rect(x + w * .41, y - h * .5, Math.max(2, w * .19), Math.max(2, h * .32), '#a3a99e');
    for (let i = 0; i < 5; i += 1) {
      const offset = (i / 5 - .32) * h;
      rect(x - w * .023, y + offset, Math.max(1, w * .046), Math.max(1, h * .095), '#e6e5c4');
      rect(x - w * (.19 + i * .052), y + offset, 2, 2, mint);
      rect(x + w * (.19 + i * .052), y + offset, 2, 2, mint);
    }
    bracket(x, y, 14 + p * 13, 11 + p * 8, ready ? mint : peach);
  }

  function cockpit(color) {
    polygon([[0,0],[17,0],[25,117],[46,174],[56,194],[376,194],[389,174],[408,117],[415,0],[432,0],[432,243],[0,243]], '#172431');
    polygon([[17,7],[20,12],[32,118],[60,186],[55,193],[48,179],[24,121]], '#4b626e');
    polygon([[412,7],[408,22],[400,118],[371,186],[377,193],[389,173],[408,121]], '#4b626e');
    polygon([[0,193],[52,183],[100,194],[127,202],[305,202],[330,194],[379,183],[432,193],[432,243],[0,243]], '#283b46');
    polygon([[0,206],[53,194],[94,203],[123,219],[310,219],[339,203],[380,194],[432,206],[432,243],[0,243]], '#192832');
    rect(7,214,77,29,'#233842'); rect(96,220,35,23,'#334951');
    rect(348,214,77,29,'#233842'); rect(304,220,33,23,'#334951');
    rect(165,203,102,40,'#111e27'); rect(173,209,86,33,'#36534e'); rect(178,212,76,30,'#1f3935');
    for (let i = 0; i < 6; i += 1) {
      rect(19 + i * 9,220,5,3,i < 3 ? '#7cb79c' : '#577a75');
      rect(359 + i * 9,220,5,3,i > 2 ? '#7cb79c' : '#577a75');
    }
    for (let i = 0; i < 4; i += 1) {
      rect(24 + i * 13,230,8,4,'#3e5b61'); rect(363 + i * 13,230,8,4,'#3e5b61');
    }
    rect(186,226,60,8,'#122925');
    rect(187,227,58 * flight.throttle,6,flight.stage === 2 ? color : '#80c6a9');
    for (const mark of [.35,.55]) rect(187 + 58 * mark,224,1,13,'#c7e4c8');
    rect(193,217,46,2,'#51796e');
    line(aim.x - 12, aim.y, aim.x - 4, aim.y, '#1b363d', 3);
    line(aim.x + 4, aim.y, aim.x + 12, aim.y, '#1b363d', 3);
    line(aim.x, aim.y - 8, aim.x, aim.y - 4, '#1b363d', 3);
    line(aim.x, aim.y + 4, aim.x, aim.y + 8, '#1b363d', 3);
    line(aim.x - 12, aim.y, aim.x - 4, aim.y, color);
    line(aim.x + 4, aim.y, aim.x + 12, aim.y, color);
    line(aim.x, aim.y - 8, aim.x, aim.y - 4, color);
    line(aim.x, aim.y + 4, aim.x, aim.y + 8, color);
    rect(aim.x,aim.y,1,1,color);
  }

  function draw() {
    if (!flight || state === 'menu' || state === 'help' || state === 'brief') {
      landscape(motion ? elapsed : 0, 143, 0, true);
      jet(elapsed);
      return;
    }
    const target = targetPosition();
    const x = aim.x + target.x;
    const y = aim.y + target.y;
    const ready = isAligned(target);
    const horizon = clamp(125 - flight.y * 1.22, 38, 193);
    landscape(elapsed, horizon, flight.x * 1.03, false, flight.travel);
    if (flight.stage === 0) {
      const radius = mix(6, 79, clamp(flight.approach, 0, 1) ** 2.2);
      octagon(x, y, radius, radius * .82, '#31494c', 4);
      octagon(x, y, radius, radius * .82, ready ? mint : peach, 2);
      rect(x-1,y-radius*.82-2,3,3,'#f7f6df');
    } else if (flight.stage === 1) {
      drone(x, y, flight.age, ready);
    } else {
      carrier(x, y, flight.approach, ready && landingSpeed());
    }
    if (flight.flash > 0) {
      const r = (1 - flight.flash / .38) * 48 + 9;
      octagon(aim.x, aim.y, r, r * .8, '#d6ffd4', 1);
    }
    cockpit(ready && (flight.stage !== 2 || landingSpeed()) ? mint : peach);
    if (Math.abs(target.x) > 85 || Math.abs(target.y) > 53) {
      const ax = clamp(x, 65, W - 65);
      const ay = clamp(y, 48, 177);
      bracket(ax, ay, 7, 6, peach);
    }
  }

  function targetPosition() {
    const { stage, index, age, approach, x, y } = flight;
    if (stage === 2) {
      return { x: 27 - x + Math.sin(age * .45) * (1 - approach) * 5,
        y: 17 - y + Math.sin(age * .67) * (1 - approach) * 4 };
    }
    const [targetX, targetY] = missions[stage].targets[index];
    const drift = stage === 1 ? 12 : index ? 1.5 : 0;
    return { x: targetX - x + Math.sin(age * 1.25) * drift,
      y: targetY - y + Math.sin(age * 1.7) * drift * .55 };
  }

  function isAligned(target) {
    const rx = [16, 15, 13][flight.stage];
    const ry = [13, 12, 10][flight.stage];
    return (target.x / rx) ** 2 + (target.y / ry) ** 2 <= 1;
  }

  function landingSpeed() {
    return flight.throttle >= .348 && flight.throttle <= .552;
  }

  function syncControls() {
    for (const button of controls) button.classList.toggle('active', heldHas(button.dataset.control));
  }

  function clearControls() {
    held.clear();
    syncControls();
  }

  function heldHas(control) {
    for (const input of held.values()) if (input === control) return true;
    return false;
  }

  function setRadio(text = '', seconds = 0) {
    message = text;
    messageTime = seconds;
    if ($('radio').textContent !== text) $('radio').textContent = text;
  }

  function setState(next) {
    state = next;
    const active = ['play', 'paused', 'result', 'missed'].includes(state);
    document.body.classList.toggle('flying', active);
    $('menu').hidden = state !== 'menu';
    $('missions').hidden = active;
    $('hud').hidden = !active;
    $('controls').hidden = !active;
    $('pause').hidden = state !== 'play';
    $('overlay').hidden = state === 'menu' || state === 'play';
    if (!active && state === 'menu') $('footerHint').textContent = 'Сенсорное управление и клавиатура';
    if (active) $('footerHint').textContent = 'Стрелки / WASD · Q и E — тяга · пробел — импульс';
    clearControls();
  }

  function showDialog(nextState, { tag, title, text, nextLabel, onNext, backLabel, onBack }) {
    lastFocus = document.activeElement;
    setState(nextState);
    $('dialogTag').textContent = tag;
    $('dialogTitle').textContent = title;
    $('dialogText').textContent = text;
    $('next').textContent = nextLabel;
    $('next').onclick = onNext;
    $('back').textContent = backLabel;
    $('back').onclick = onBack;
    $('next').focus({ preventScroll: true });
  }

  function select(index) {
    selected = index;
    for (const card of cards) {
      const current = Number(card.dataset.mission) === index;
      card.classList.toggle('selected', current);
      card.setAttribute('aria-pressed', String(current));
    }
  }

  function menu(restoreFocus = false) {
    flight = null;
    select(selected);
    setState('menu');
    const focus = restoreFocus && lastFocus && lastFocus.closest('#menu') ? lastFocus : $('start');
    focus.focus({ preventScroll: true });
  }

  function brief(index) {
    select(index);
    const mission = missions[index];
    showDialog('brief', {
      tag: `МИССИЯ 0${index + 1} / 03`, title: mission.title, text: mission.intro,
      nextLabel: 'Начать', onNext: () => start(index), backLabel: 'В меню', onBack: () => menu(true),
    });
  }

  function start(index, retry = false) {
    if (index === 0 || !flight && !retry) score = 0;
    flight = { stage: index, index: 0, x: 0, y: 0, throttle: index === 2 ? .68 : .63,
      travel: 0, approach: 0, age: 0, cooldown: 0, flash: 0 };
    setState('play');
    $('objective').textContent = missions[index].goal;
    $('countLabel').textContent = missions[index].label;
    $('signal').disabled = index !== 1;
    $('signalLabel').textContent = index === 1 ? 'РАДИОСВЯЗЬ' : 'ИМПУЛЬС';
    setRadio(retry ? 'Новый заход. Наведи самолёт на огни.' : 'Управление у тебя. Вперёд!', 2.4);
    updateHud();
    $('pause').focus({ preventScroll: true });
    tone(220, .16, 365);
  }

  function pause() {
    if (state !== 'play') return;
    showDialog('paused', {
      tag: `МИССИЯ 0${flight.stage + 1}`, title: 'Пауза', text: missions[flight.stage].title,
      nextLabel: 'Продолжить', onNext: resume, backLabel: 'В меню', onBack: () => menu(),
    });
  }

  function resume() {
    setState('play');
    $('pause').focus({ preventScroll: true });
  }

  function completed() {
    const index = flight.stage;
    const mission = missions[index];
    score += index === 2 ? 300 : 0;
    let record = score;
    try {
      const previous = Number(localStorage.getItem('deck08-best')) || 0;
      record = Math.max(previous, score);
      localStorage.setItem('deck08-best', String(record));
    } catch { /* Scores can still be displayed without local storage. */ }
    const last = index === missions.length - 1;
    showDialog('result', {
      tag: last ? 'ПАТРУЛЬ ЗАВЕРШЁН' : 'МИССИЯ ВЫПОЛНЕНА',
      title: last ? 'На палубе!' : 'Отличная работа!',
      text: `${mission.done}\nОчки: ${score} · Рекорд: ${record}`,
      nextLabel: last ? 'Сначала' : 'Дальше', onNext: () => brief(last ? 0 : index + 1),
      backLabel: 'В меню', onBack: () => menu(),
    });
    tone(392, .31, 660);
  }

  function missedLanding(aligned) {
    const text = aligned ? 'На следующем заходе удерживай тягу в пределах 35–55%.' : 'На следующем заходе держи огни палубы прямо в прицеле.';
    showDialog('missed', {
      tag: 'ПОВТОРНЫЙ ЗАХОД', title: 'Палуба позади', text,
      nextLabel: 'Ещё заход', onNext: () => start(2, true), backLabel: 'В меню', onBack: () => menu(),
    });
    tone(200, .3, 104);
  }

  function collect() {
    score += flight.stage === 0 ? 100 : 150;
    if (flight.index + 1 === missions[flight.stage].amount) {
      updateHud(true);
      completed();
      return;
    }
    flight.index += 1;
    flight.age = 0;
    flight.approach = 0;
    setRadio(flight.stage === 0 ? 'Кольцо пройдено!' : 'Связь восстановлена!', 1.4);
    tone(440, .15, 660);
  }

  function updateHud(done = false) {
    $('speed').textContent = `${Math.round(155 + 393 * flight.throttle)}`;
    $('throttleValue').textContent = `${Math.round(flight.throttle * 100)}%`;
    const mission = missions[flight.stage];
    $('count').textContent = flight.stage === 2
      ? `${Math.max(0, Math.round(100 * (1 - flight.approach)))}%`
      : `${done ? mission.amount : flight.index}/${mission.amount}`;
  }

  function update(dt) {
    const dx = Number(heldHas('right')) - Number(heldHas('left'));
    const dy = Number(heldHas('down')) - Number(heldHas('up'));
    const throttle = Number(heldHas('fast')) - Number(heldHas('slow'));
    flight.x = clamp(flight.x + dx * 44 * dt, -76, 76);
    flight.y = clamp(flight.y + dy * 38 * dt, -47, 47);
    flight.throttle = clamp(flight.throttle + throttle * .38 * dt, .2, 1);
    flight.age += dt;
    flight.flash = Math.max(0, flight.flash - dt);
    flight.cooldown = Math.max(0, flight.cooldown - dt);
    flight.travel = (flight.travel + (flight.throttle * .25 + .07) * dt) % 1;
    messageTime = Math.max(0, messageTime - dt);
    const position = targetPosition();
    const aligned = isAligned(position);
    const stage = flight.stage;
    if (stage === 0) {
      flight.approach += (.11 + flight.throttle * .18) * dt;
      if (flight.approach >= 1) {
        if (aligned || Math.hypot(position.x, position.y) < 18) collect();
        else {
          flight.approach = 0;
          setRadio('Кольцо впереди. Держи его в прицеле.', 2);
          tone(170, .15, 120);
        }
      } else if (messageTime === 0) {
        setRadio(aligned ? 'Так держать!' : 'Совмести кольцо с прицелом');
      }
    } else if (stage === 1) {
      if (heldHas('signal') && flight.cooldown === 0) {
        flight.cooldown = .55;
        flight.flash = .38;
        if (aligned) collect();
        else {
          setRadio('Наведи прицел на дрон', 1);
          tone(265, .13, 160);
        }
      } else if (messageTime === 0) {
        setRadio(aligned ? 'Цель в прицеле! Дай импульс' : 'Следи за дроном');
      }
    } else {
      flight.approach += (.035 + flight.throttle * .075) * dt;
      if (flight.approach >= 1) {
        updateHud();
        if (aligned && landingSpeed()) completed();
        else missedLanding(aligned);
      } else if (messageTime === 0) {
        const advice = flight.throttle > .552 ? 'Убавь тягу до 35–55%' : flight.throttle < .348 ? 'Прибавь тягу до 35–55%'
          : aligned ? 'Держи курс и тягу' : 'Совмести посадочные огни с прицелом';
        if (message !== advice) setRadio(advice);
      }
    }
    if (state === 'play') updateHud();
  }

  $('start').onclick = () => brief(selected);
  $('help').onclick = () => showDialog('help', {
    tag: 'УПРАВЛЕНИЕ', title: 'Как играть',
    text: 'Стрелки — курс. Кнопки − и + меняют тягу. «Импульс» включается в миссии с дронами. На клавиатуре работают стрелки или WASD, Q и E для тяги и пробел для импульса.\nЛюбую миссию можно выбрать прямо из меню.',
    nextLabel: 'В полёт', onNext: () => brief(selected), backLabel: 'В меню', onBack: () => menu(true),
  });
  $('pause').onclick = pause;
  $('sound').onclick = () => {
    soundOn = !soundOn;
    $('sound').setAttribute('aria-pressed', String(soundOn));
    $('sound').querySelector('span').textContent = soundOn ? 'вкл' : 'выкл';
    tone(440, .08, 500);
  };
  for (const card of cards) card.onclick = () => brief(Number(card.dataset.mission));

  for (const button of controls) {
    button.addEventListener('pointerdown', (event) => {
      if (state !== 'play' || button.disabled || event.button !== 0) return;
      event.preventDefault();
      button.setPointerCapture(event.pointerId);
      held.set(event.pointerId, button.dataset.control);
      syncControls();
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      button.addEventListener(type, (event) => {
        held.delete(event.pointerId);
        syncControls();
      });
    }
    button.addEventListener('contextmenu', (event) => event.preventDefault());
  }

  window.addEventListener('keydown', (event) => {
    if (event.code === 'Escape' && !event.repeat) {
      if (state === 'play') pause();
      else if (state === 'paused') resume();
      else if (state !== 'menu') menu(true);
      return;
    }
    if (!$('overlay').hidden && event.code === 'Tab') {
      const edge = event.shiftKey ? $('next') : $('back');
      if (document.activeElement === edge) {
        event.preventDefault();
        (event.shiftKey ? $('back') : $('next')).focus();
      }
      return;
    }
    const input = keys.get(event.code);
    if (state !== 'play' || !input || event.ctrlKey || event.metaKey || event.altKey) return;
    event.preventDefault();
    held.set(event.code, input);
    syncControls();
  });
  window.addEventListener('keyup', (event) => {
    held.delete(event.code);
    syncControls();
  });
  window.addEventListener('blur', clearControls);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pause();
  });

  let previousTime;
  function frame(now) {
    const dt = clamp((now - (previousTime ?? now)) / 1000, 0, .05);
    previousTime = now;
    if (state !== 'paused') elapsed += dt;
    if (state === 'play') update(dt);
    draw();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
