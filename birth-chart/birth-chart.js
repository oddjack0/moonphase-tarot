/* MoonPhase Tarot — birth chart calculator UI.
   All client-side. Birth data is never sent anywhere. */
(function () {
'use strict';
var core = window.BCCore(window.Astronomy);
var SIGNS = core.SIGNS, TEXTS = window.BC_TEXTS;
var $ = function (id) { return document.getElementById(id); };
function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
function norm360(x) { return core.norm360(x); }
function fmtDeg(lon) { /* "Leo 12°33′" */
  var s = Math.floor(norm360(lon) / 30), d = norm360(lon) % 30;
  var deg = Math.floor(d), min = Math.round((d - deg) * 60);
  if (min === 60) { min = 0; deg++; if (deg === 30) { deg = 0; s = (s + 1) % 12; } }
  return SIGNS[s].name + ' ' + deg + '°' + (min < 10 ? '0' : '') + min + '′';
}
function fmtDegShort(lon) { var d = norm360(lon) % 30, deg = Math.floor(d), min = Math.round((d - deg) * 60); if (min === 60) { min = 0; deg = (deg + 1) % 30; } return deg + '°' + (min < 10 ? '0' : '') + min + '′'; }
function fmtOrb(o) { var deg = Math.floor(o), min = Math.round((o - deg) * 60); if (min === 60) { min = 0; deg++; } return deg + '°' + (min < 10 ? '0' : '') + min + '′'; }
function fmtOffset(mins) {
  var sign = mins < 0 ? '−' : '+', a = Math.abs(mins);
  var h = Math.floor(a / 60), m = a % 60;
  return 'UTC' + sign + (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m;
}
var MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
function fmtDate(y, mo, d) { return d + ' ' + MONTHS[mo - 1] + ' ' + y; }
function cuspNote(lon) {
  var d = norm360(lon) % 30, s = Math.floor(norm360(lon) / 30);
  if (d < 1) return 'On the cusp — within a degree of ' + SIGNS[(s + 11) % 12].name + ', so you may feel both signs.';
  if (d > 29) return 'On the cusp — within a degree of ' + SIGNS[(s + 1) % 12].name + ', so you may feel both signs.';
  return '';
}

/* ---------------- state ---------------- */
var state = {
  city: null,            /* {name, cc, admin, lat, lon, tz} */
  houseSystem: 'placidus',
  timeChoice: null,      /* index into resolution candidates, for ambiguous/nonexistent */
  lastInput: null,       /* everything needed to re-render / export */
  lastChart: null
};

/* ---------------- city autocomplete (lazy dataset) ---------------- */
var citiesLoading = false, citiesReady = false;
function loadCities(cb) {
  if (citiesReady) { cb && cb(); return; }
  if (citiesLoading) { var t = setInterval(function () { if (citiesReady) { clearInterval(t); cb && cb(); } }, 60); return; }
  citiesLoading = true;
  $('bcCityHint').textContent = 'Loading city list…';
  var s = document.createElement('script');
  s.src = 'cities.js';
  s.onload = function () {
    citiesReady = true;
    $('bcCityHint').textContent = '34,000+ cities with their timezones. Small town not listed? Use the manual option below with the nearest city’s timezone.';
    cb && cb();
  };
  s.onerror = function () { citiesLoading = false; $('bcCityHint').textContent = 'City list failed to load — please use the manual coordinates option below.'; };
  document.head.appendChild(s);
}
function normText(s) { return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(); }
var regionNames = null;
try { regionNames = new Intl.DisplayNames(['en'], { type: 'region' }); } catch (e) { /* older browser */ }
function countryName(cc) { try { return regionNames ? regionNames.of(cc) : cc; } catch (e) { return cc; } }
function searchCities(q) {
  var nq = normText(q.trim());
  if (nq.length < 2 || !window.__BC_CITIES) return [];
  var starts = [], contains = [], cities = window.__BC_CITIES;
  for (var i = 0; i < cities.length && (starts.length < 8 || contains.length < 8); i++) {
    var name = normText(cities[i][0]);
    if (name.indexOf(nq) === 0) { if (starts.length < 8) starts.push(cities[i]); }
    else if (contains.length < 8 && name.indexOf(nq) > 0) contains.push(cities[i]);
  }
  return starts.concat(contains).slice(0, 8);
}
var acSel = -1, acItems = [];
function renderAc(items) {
  acItems = items; acSel = items.length ? 0 : -1;
  var list = $('bcCityList');
  if (!items.length) { list.className = 'ac-list'; list.innerHTML = ''; $('bcCity').setAttribute('aria-expanded', 'false'); return; }
  list.innerHTML = items.map(function (c, i) {
    var tz = window.__BC_TZ[c[5]];
    var place = [c[2], countryName(c[1])].filter(Boolean).join(', ');
    return '<div class="ac-item' + (i === acSel ? ' sel' : '') + '" role="option" data-i="' + i + '"><b>' + esc(c[0]) + '</b>' +
      (place ? ' — ' + esc(place) : '') + ' <span class="tz">' + esc(tz) + '</span></div>';
  }).join('');
  list.className = 'ac-list show';
  $('bcCity').setAttribute('aria-expanded', 'true');
  Array.prototype.forEach.call(list.children, function (el) {
    el.addEventListener('mousedown', function (ev) { ev.preventDefault(); pickCity(acItems[+el.getAttribute('data-i')]); });
  });
}
function pickCity(c) {
  if (!c) return;
  state.city = { name: c[0], cc: c[1], admin: c[2], lat: c[3], lon: c[4], tz: window.__BC_TZ[c[5]] };
  $('bcCity').value = c[0] + (c[2] ? ', ' + c[2] : '') + ', ' + countryName(c[1]);
  renderAc([]);
  var chip = $('bcCityChip');
  chip.textContent = '☾ ' + state.city.name + ' · ' + Math.abs(c[3]).toFixed(2) + '°' + (c[3] < 0 ? 'S' : 'N') + ' ' +
    Math.abs(c[4]).toFixed(2) + '°' + (c[4] < 0 ? 'W' : 'E') + ' · ' + state.city.tz;
  chip.className = 'chip show';
  /* prefill manual fields so an override starts from the city values */
  $('bcLat').placeholder = c[3]; $('bcLon').placeholder = c[4];
}
$('bcCity').addEventListener('focus', function () { loadCities(); });
$('bcCity').addEventListener('input', function () {
  state.city = null; $('bcCityChip').className = 'chip';
  var q = this.value;
  loadCities(function () { if ($('bcCity').value === q) renderAc(searchCities(q)); });
});
$('bcCity').addEventListener('keydown', function (ev) {
  if (!acItems.length) return;
  if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
    ev.preventDefault();
    acSel = (acSel + (ev.key === 'ArrowDown' ? 1 : -1) + acItems.length) % acItems.length;
    Array.prototype.forEach.call($('bcCityList').children, function (el, i) { el.className = 'ac-item' + (i === acSel ? ' sel' : ''); });
  } else if (ev.key === 'Enter') { ev.preventDefault(); pickCity(acItems[acSel]); }
  else if (ev.key === 'Escape') renderAc([]);
});
document.addEventListener('click', function (ev) {
  if (!$('bcCityList').contains(ev.target) && ev.target !== $('bcCity')) renderAc([]);
});

/* ---------------- form wiring ---------------- */
$('bcUnknownTime').addEventListener('change', function () {
  $('bcTime').disabled = this.checked;
  if (this.checked) $('bcTimeWarn').innerHTML = '';
});
Array.prototype.forEach.call($('bcHouseSeg').children, function (btn) {
  btn.addEventListener('click', function () {
    state.houseSystem = btn.getAttribute('data-system');
    Array.prototype.forEach.call($('bcHouseSeg').children, function (b) { b.className = b === btn ? 'sel' : ''; });
    if (state.lastInput) calculate(true);
  });
});
(function fillTzSelect() {
  var sel = $('bcTzSelect'), zones = [];
  try { zones = Intl.supportedValuesOf('timeZone'); } catch (e) { zones = []; }
  zones.forEach(function (z) { var o = document.createElement('option'); o.value = z; o.textContent = z.replace(/_/g, ' '); sel.appendChild(o); });
})();

function showError(msg) { var e = $('bcError'); e.textContent = msg; e.className = 'error show'; }
function clearError() { $('bcError').className = 'error'; }

/* Resolve the form into {utc:Date, lat, lon, tzLabel, offsetMinutes,
   warnings:[html], resolution} or throw Error with a user-facing message. */
function resolveInput() {
  var dateVal = $('bcDate').value;
  if (!dateVal) throw new Error('Please enter your birth date.');
  var dp = dateVal.split('-').map(Number);
  var y = dp[0], mo = dp[1], d = dp[2];
  if (!(y >= 1700 && y <= 2200)) throw new Error('Please enter a birth year between 1700 and 2200.');
  var knownTime = !$('bcUnknownTime').checked;
  var h = 12, mi = 0;
  if (knownTime) {
    var tv = $('bcTime').value;
    if (!tv) throw new Error('Please enter your birth time — or tick “I don’t know my birth time”.');
    var tp = tv.split(':').map(Number); h = tp[0]; mi = tp[1];
  }
  /* place */
  var lat = parseFloat($('bcLat').value), lon = parseFloat($('bcLon').value);
  var manualPlace = isFinite(lat) && isFinite(lon);
  var placeLabel = '';
  if (manualPlace) {
    if (lat < -90 || lat > 90) throw new Error('Latitude must be between −90 and 90.');
    if (lon < -180 || lon > 180) throw new Error('Longitude must be between −180 and 180.');
    placeLabel = 'the coordinates you entered (' + lat.toFixed(3) + '°, ' + lon.toFixed(3) + '°)';
  } else if (state.city) {
    lat = state.city.lat; lon = state.city.lon;
    placeLabel = state.city.name + (state.city.admin ? ', ' + state.city.admin : '') + ', ' + countryName(state.city.cc);
  } else {
    throw new Error('Please choose your birthplace from the city list — or open the manual option and enter coordinates.');
  }
  /* timezone */
  var tzOverride = $('bcTzSelect').value;
  var offsetVal = $('bcOffset').value;
  var wall = { y: y, mo: mo, d: d, h: h, mi: mi, s: 0 };
  var warnings = [], utc, offsetMinutes, tzLabel, resolution = null;
  if (offsetVal !== '' && isFinite(parseFloat(offsetVal))) {
    offsetMinutes = Math.round(parseFloat(offsetVal) * 60);
    utc = new Date(Date.UTC(y, mo - 1, d, h, mi) - offsetMinutes * 60000);
    tzLabel = 'fixed offset ' + fmtOffset(offsetMinutes) + ' (your override)';
  } else {
    var tz = tzOverride || (state.city && state.city.tz);
    if (!tz) throw new Error('Please choose a timezone in the manual option (no city timezone to fall back on).');
    resolution = core.resolveWallTime(wall, tz);
    var idx = 0;
    if (resolution.status === 'nonexistent') {
      /* default: shift forward past the gap (the interpretation whose local
         clock reading is after the entered time) */
      idx = resolution.candidates.findIndex(function (c) {
        var p = core.partsInZone(c.utc, tz);
        return Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi) > Date.UTC(y, mo - 1, d, h, mi);
      });
      if (idx < 0) idx = 0;
    }
    if (state.timeChoice !== null && resolution.candidates[state.timeChoice]) idx = state.timeChoice;
    var chosen = resolution.candidates[idx];
    utc = chosen.utc; offsetMinutes = chosen.offsetMinutes;
    tzLabel = tz.replace(/_/g, ' ') + ' (' + fmtOffset(offsetMinutes) + ')';
    resolution.chosenIndex = idx; resolution.tz = tz;
    /* daylight-saving note: offset above the year's minimum usually = DST */
    try {
      var janOff = core.offsetMinutesAt(new Date(Date.UTC(y, 0, 15)), tz);
      var julOff = core.offsetMinutesAt(new Date(Date.UTC(y, 6, 15)), tz);
      if (janOff !== julOff && offsetMinutes === Math.max(janOff, julOff) && resolution.status === 'ok') {
        tzLabel += ', daylight saving in effect';
      }
    } catch (e) { /* tz label stays plain */ }
  }
  if (y < 1900) warnings.push('<b>Historical birth:</b> before standard time (roughly pre-1900) many places kept local mean time, so the timezone above is the tz database’s best reconstruction. Treat the Rising sign and houses as approximate, and use the manual override if you know the historical offset.');
  else if (y < 1970) warnings.push('<b>Pre-1970 birth:</b> timezone and daylight-saving rules were patchier then. We’ve applied the historical rules for ' + esc(tzLabel.split(' (')[0]) + ' and shown the exact offset used — if your family remembers the clocks differently, the manual override lets you test it.');
  return { y: y, mo: mo, d: d, h: h, mi: mi, knownTime: knownTime, lat: lat, lon: lon,
           placeLabel: placeLabel, utc: utc, offsetMinutes: offsetMinutes,
           tzLabel: tzLabel, resolution: resolution, warnings: warnings,
           name: $('bcName').value.trim() };
}

/* Ambiguous / nonexistent local time: show the choice in the form. */
function renderTimeWarning(input) {
  var box = $('bcTimeWarn'), r = input.resolution;
  if (!r || r.status === 'ok' || !input.knownTime) { box.innerHTML = ''; return; }
  var tz = r.tz;
  var opts = r.candidates.map(function (c, i) {
    var p = core.partsInZone(c.utc, tz);
    var local = fmtDate(p.y, p.mo, p.d) + ', ' + String(p.h).padStart(2, '0') + ':' + String(p.mi).padStart(2, '0');
    return '<label><input type="radio" name="bcTimeChoice" value="' + i + '"' + (i === r.chosenIndex ? ' checked' : '') + '>' +
      'Interpret as ' + local + ' local (' + fmtOffset(c.offsetMinutes) + ') = ' +
      c.utc.toISOString().slice(11, 16) + ' UTC</label>';
  }).join('');
  var head = r.status === 'ambiguous'
    ? '<b>That clock time happened twice.</b> Clocks went back that night in ' + esc(tz.replace(/_/g, ' ')) + ', so ' +
      String(input.h).padStart(2, '0') + ':' + String(input.mi).padStart(2, '0') + ' occurred once in daylight time and again in standard time — an hour apart, which can move your Rising sign. Which one was it? If you don’t know, the first is the more common reading of a birth record.'
    : '<b>That clock time never happened.</b> Clocks jumped forward in ' + esc(tz.replace(/_/g, ' ')) + ' that day, skipping ' +
      String(input.h).padStart(2, '0') + ':' + String(input.mi).padStart(2, '0') + ' entirely. Birth records sometimes use the pre-change clock. Choose how to interpret it — we’ve defaulted to shifting forward past the gap.';
  box.innerHTML = '<div class="warn">' + head + opts + '</div>';
  Array.prototype.forEach.call(box.querySelectorAll('input[name=bcTimeChoice]'), function (radio) {
    radio.addEventListener('change', function () { state.timeChoice = +radio.value; calculate(true); });
  });
}

/* ---------------- chart wheel (SVG) ---------------- */
var ASPECT_COLORS = { Conjunction: '#d9b45b', Sextile: '#a78bda', Square: '#e07856', Trine: '#7fb8a4', Opposition: '#d98aa5' };
var ELEMENT_TINT = { Fire: 'rgba(224,120,86,.10)', Earth: 'rgba(168,184,120,.10)', Air: 'rgba(238,217,160,.07)', Water: 'rgba(120,160,216,.10)' };
/* Spread display longitudes so glyphs don't collide (min 7° apart). */
function spreadLons(points) {
  var items = points.map(function (p) { return { p: p, lon: p.lon, disp: p.lon }; })
    .sort(function (a, b) { return a.lon - b.lon; });
  for (var pass = 0; pass < 40; pass++) {
    var moved = false;
    for (var i = 0; i < items.length; i++) {
      var a = items[i], b = items[(i + 1) % items.length];
      var gap = norm360(b.disp - a.disp);
      if (gap < 7) { var push = (7 - gap) / 2; a.disp = norm360(a.disp - push); b.disp = norm360(b.disp + push); moved = true; }
    }
    if (!moved) break;
  }
  return items;
}
function wheelSVG(chart, knownTime, size) {
  var c = size / 2, asc = knownTime ? chart.asc : 0;
  function pt(lon, r) {
    var a = (180 - (norm360(lon - asc))) * Math.PI / 180;
    return [c + r * Math.cos(a), c + r * Math.sin(a)];
  }
  function arcPath(lon1, lon2, r) {
    var p1 = pt(lon1, r), p2 = pt(lon2, r);
    return 'M' + p1[0].toFixed(1) + ' ' + p1[1].toFixed(1) + ' A' + r + ' ' + r + ' 0 0 0 ' + p2[0].toFixed(1) + ' ' + p2[1].toFixed(1);
  }
  var R = c - 8, rSign = R, rSignIn = R * 0.84, rHouse = R * 0.70, rPlanet = R * 0.60, rAspect = R * 0.47;
  var s = [];
  s.push('<svg viewBox="0 0 ' + size + ' ' + size + '" role="img" aria-label="Natal chart wheel">');
  s.push('<circle cx="' + c + '" cy="' + c + '" r="' + R + '" fill="none" stroke="#d9b45b" stroke-width="1.6"/>');
  s.push('<circle cx="' + c + '" cy="' + c + '" r="' + rSignIn + '" fill="none" stroke="rgba(217,180,91,.55)" stroke-width="1"/>');
  s.push('<circle cx="' + c + '" cy="' + c + '" r="' + rHouse + '" fill="none" stroke="rgba(217,180,91,.35)" stroke-width="1"/>');
  s.push('<circle cx="' + c + '" cy="' + c + '" r="' + rAspect + '" fill="rgba(12,9,24,.45)" stroke="rgba(217,180,91,.35)" stroke-width="1"/>');
  /* sign ring */
  for (var i = 0; i < 12; i++) {
    var lon0 = i * 30;
    var seg = arcPath(lon0, lon0 + 30, (rSign + rSignIn) / 2);
    s.push('<path d="' + seg + '" fill="none" stroke="' + ELEMENT_TINT[SIGNS[i].element] + '" stroke-width="' + (rSign - rSignIn) + '"/>');
    var b1 = pt(lon0, rSignIn), b2 = pt(lon0, rSign);
    s.push('<line x1="' + b1[0].toFixed(1) + '" y1="' + b1[1].toFixed(1) + '" x2="' + b2[0].toFixed(1) + '" y2="' + b2[1].toFixed(1) + '" stroke="rgba(217,180,91,.5)" stroke-width="1"/>');
    for (var t = 5; t < 30; t += 5) {
      var t1 = pt(lon0 + t, rSign), t2 = pt(lon0 + t, rSign - (t % 10 === 0 ? 9 : 5));
      s.push('<line x1="' + t1[0].toFixed(1) + '" y1="' + t1[1].toFixed(1) + '" x2="' + t2[0].toFixed(1) + '" y2="' + t2[1].toFixed(1) + '" stroke="rgba(217,180,91,.45)" stroke-width="1"/>');
    }
    var gp = pt(lon0 + 15, (rSign + rSignIn) / 2);
    s.push('<text x="' + gp[0].toFixed(1) + '" y="' + gp[1].toFixed(1) + '" fill="#eed9a0" font-size="' + (size * 0.042) + '" text-anchor="middle" dominant-baseline="central">' + SIGNS[i].glyph + '</text>');
  }
  /* house cusps + numbers */
  if (knownTime && chart.cusps) {
    chart.cusps.forEach(function (cusp, i) {
      var angle = (i === 0 || i === 9);
      var p1 = pt(cusp, rAspect), p2 = pt(cusp, rSignIn);
      s.push('<line x1="' + p1[0].toFixed(1) + '" y1="' + p1[1].toFixed(1) + '" x2="' + p2[0].toFixed(1) + '" y2="' + p2[1].toFixed(1) + '" stroke="' +
        (angle ? '#d9b45b' : 'rgba(179,168,207,.4)') + '" stroke-width="' + (angle ? 2 : 1) + '"/>');
      var mid = cusp + norm360(chart.cusps[(i + 1) % 12] - cusp) / 2;
      var np = pt(mid, (rHouse + rAspect) / 2 + 4);
      s.push('<text x="' + np[0].toFixed(1) + '" y="' + np[1].toFixed(1) + '" fill="#7e74a3" font-size="' + (size * 0.028) + '" text-anchor="middle" dominant-baseline="central">' + (i + 1) + '</text>');
    });
    var acP = pt(chart.asc, rSign + 2), mcP = pt(chart.mc, rSign + 2);
    s.push('<text x="' + Math.max(16, acP[0]) + '" y="' + (acP[1] - 4) + '" fill="#eed9a0" font-size="' + (size * 0.03) + '" font-weight="600">AC</text>');
    s.push('<text x="' + mcP[0].toFixed(1) + '" y="' + Math.max(14, mcP[1] - 2) + '" fill="#eed9a0" font-size="' + (size * 0.03) + '" font-weight="600" text-anchor="middle">MC</text>');
  }
  /* aspect lines */
  var byId = {};
  chart.placements.forEach(function (p) { byId[p.id] = p; });
  if (knownTime) { byId.ASC = { lon: chart.asc }; byId.MC = { lon: chart.mc }; }
  chart.aspects.forEach(function (a) {
    if (!byId[a.a.id] || !byId[a.b.id]) return;
    var p1 = pt(byId[a.a.id].lon, rAspect), p2 = pt(byId[a.b.id].lon, rAspect);
    s.push('<line x1="' + p1[0].toFixed(1) + '" y1="' + p1[1].toFixed(1) + '" x2="' + p2[0].toFixed(1) + '" y2="' + p2[1].toFixed(1) +
      '" stroke="' + ASPECT_COLORS[a.name] + '" stroke-width="' + (a.orb < 2 ? 1.6 : 1) + '" opacity="' + (a.orb < 2 ? 0.85 : 0.45) + '"/>');
  });
  /* planets */
  var pts = chart.placements.concat([chart.node]);
  if (chart.partOfFortune) pts = pts.concat([chart.partOfFortune]);
  spreadLons(pts).forEach(function (item) {
    var p = item.p;
    var tick1 = pt(p.lon, rSignIn), tick2 = pt(p.lon, rSignIn - 10);
    s.push('<line x1="' + tick1[0].toFixed(1) + '" y1="' + tick1[1].toFixed(1) + '" x2="' + tick2[0].toFixed(1) + '" y2="' + tick2[1].toFixed(1) + '" stroke="#eed9a0" stroke-width="1.4"/>');
    var gp = pt(item.disp, rPlanet);
    s.push('<text x="' + gp[0].toFixed(1) + '" y="' + gp[1].toFixed(1) + '" fill="#f0e9da" font-size="' + (size * 0.045) + '" text-anchor="middle" dominant-baseline="central">' + p.glyph + '</text>');
    var dp = pt(item.disp, rPlanet - size * 0.052);
    s.push('<text x="' + dp[0].toFixed(1) + '" y="' + dp[1].toFixed(1) + '" fill="#b3a8cf" font-size="' + (size * 0.024) + '" text-anchor="middle" dominant-baseline="central">' +
      Math.floor(p.degInSign) + '°' + (p.retrograde ? '℞' : '') + '</text>');
  });
  s.push('<text x="' + c + '" y="' + (c - 4) + '" fill="#d9b45b" font-size="' + (size * 0.05) + '" text-anchor="middle">☾</text>');
  s.push('<text x="' + c + '" y="' + (c + size * 0.045) + '" fill="#7e74a3" font-size="' + (size * 0.022) + '" text-anchor="middle" letter-spacing="2">MOONPHASE</text>');
  s.push('</svg>');
  return s.join('');
}

/* ---------------- render results ---------------- */
function signImg(signIdx) { return '../assets/signs/' + SIGNS[signIdx].name.toLowerCase() + '.jpg'; }
function bigThreeCell(kind, placement, text, extra) {
  var sign = SIGNS[placement.sign];
  var cusp = cuspNote(placement.lon);
  return '<div class="cell"><img src="' + signImg(placement.sign) + '" alt="' + sign.name + ' artwork">' +
    '<div class="pad"><div class="k">' + kind + '</div>' +
    '<div class="sign">' + sign.glyph + ' ' + sign.name + '</div>' +
    '<div class="deg">' + fmtDegShort(placement.lon) + ' ' + sign.name + (extra || '') + '</div>' +
    (cusp ? '<p class="cuspflag">' + cusp + '</p>' : '') +
    '<p>' + text + '</p>' +
    '<a class="more" href="../signs/' + sign.name.toLowerCase() + '.html">Read the ' + sign.name + ' story →</a>' +
    '</div></div>';
}
function balanceHTML(bal, knownTime) {
  function rows(keys) {
    var max = Math.max.apply(null, keys.map(function (k) { return bal[k]; }).concat([1]));
    return keys.map(function (k) {
      return '<div class="brow"><span class="bl">' + k + '</span><span class="bar"><i style="width:' +
        Math.round(bal[k] / max * 100) + '%"></i></span><span class="bn">' + bal[k] + '</span></div>';
    }).join('');
  }
  var dominant = ['Fire', 'Earth', 'Air', 'Water'].sort(function (a, b) { return bal[b] - bal[a]; })[0];
  var domMode = ['Cardinal', 'Fixed', 'Mutable'].sort(function (a, b) { return bal[b] - bal[a]; })[0];
  var flavour = {
    Fire: 'Fire leads: this chart runs on spark, appetite and momentum — life is approached head-on.',
    Earth: 'Earth leads: this chart is built, not wished into being — practical, sensual, and hard to knock over.',
    Air: 'Air leads: this chart lives in ideas and conversation — connection is how it breathes.',
    Water: 'Water leads: this chart feels its way — intuition and empathy are the primary instruments.'
  }[dominant];
  var modeFlavour = {
    Cardinal: 'Cardinal energy dominates, so beginnings come naturally; finishing is the discipline.',
    Fixed: 'Fixed energy dominates, so staying power is the gift; flexibility is the discipline.',
    Mutable: 'Mutable energy dominates, so adaptability is the gift; choosing one direction is the discipline.'
  }[domMode];
  return '<div class="balance-bars">' + rows(['Fire', 'Earth', 'Air', 'Water']) + '</div>' +
    '<div class="balance-bars" style="margin-top:14px">' + rows(['Cardinal', 'Fixed', 'Mutable']) + '</div>' +
    '<p style="margin-top:12px">' + flavour + ' ' + modeFlavour + '</p>' +
    '<p class="hint">Counted over the ten planets' + (knownTime ? ' plus the Ascendant.' : ' (no Ascendant without a birth time).') + '</p>';
}
function renderResults(input, chart, moonSpan, sunSpan) {
  var sun = chart.placements[0], moon = chart.placements[1];
  var warnings = input.warnings.slice();
  if (!input.knownTime) {
    warnings.push('<b>No birth time — noon chart.</b> Planet signs below are calculated for local noon and are accurate for the day, but your Rising sign, houses and Part of Fortune can’t be known without a time, so we’ve left them out rather than guess. Aspects involving the Moon are approximate — she moves about 13° a day.');
    if (moonSpan && moonSpan.changes) {
      warnings.push('<b>Your Moon changed sign on your birthday.</b> She was in ' + SIGNS[Math.floor(moonSpan.startLon / 30)].name +
        ' at the start of the day and ' + SIGNS[Math.floor(moonSpan.endLon / 30)].name + ' by the end of it, so your Moon sign depends on your birth time. The noon position shown is ' + fmtDeg(moon.lon) + '.');
    }
    if (sunSpan && sunSpan.changes) {
      warnings.push('<b>Your Sun changed sign on your birthday</b> — you were born on the cusp between ' +
        SIGNS[Math.floor(sunSpan.startLon / 30)].name + ' and ' + SIGNS[Math.floor(sunSpan.endLon / 30)].name +
        '. The noon position shown is ' + fmtDeg(sun.lon) + '; your exact birth time decides it.');
    }
  }
  if (chart.houseFallback) {
    warnings.push('<b>High latitude:</b> Placidus houses break down above about 66.5° latitude, so this chart uses Whole Sign houses instead. Planet signs and degrees are unaffected.');
  }
  var meta = (input.name ? '<b>' + esc(input.name) + '</b> · ' : '') +
    'Born <b>' + fmtDate(input.y, input.mo, input.d) + '</b>' +
    (input.knownTime ? ' at <b>' + String(input.h).padStart(2, '0') + ':' + String(input.mi).padStart(2, '0') + '</b>' : ' (time unknown)') +
    ' in <b>' + esc(input.placeLabel) + '</b><br>Timezone used: <b>' + esc(input.tzLabel) + '</b> · ' +
    'UTC instant: <b>' + input.utc.toISOString().slice(0, 10) + ' ' + input.utc.toISOString().slice(11, 16) + ' UTC</b>' +
    (input.knownTime ? ' · Houses: <b>' + (chart.houseSystem === 'placidus' ? 'Placidus' : 'Whole Sign') + '</b>' : '') +
    ' · Tropical zodiac<br><span class="hint">Timezone look wrong? Open “Manual coordinates &amp; timezone override” above and recalculate — the chart updates instantly.</span>';

  var risingCell;
  if (input.knownTime) {
    var ascSign = Math.floor(chart.asc / 30);
    risingCell = bigThreeCell('Rising Sign · Ascendant',
      { sign: ascSign, lon: chart.asc }, TEXTS.rising[ascSign],
      ' · Midheaven ' + fmtDeg(chart.mc));
  } else {
    risingCell = '<div class="cell"><img src="../assets/cards/18-moon.jpg" alt="The Moon tarot card">' +
      '<div class="pad"><div class="k">Rising Sign · Ascendant</div>' +
      '<div class="sign">Unknown</div><div class="deg">needs a birth time</div>' +
      '<p>Your Rising sign is the sign climbing the eastern horizon at the minute you were born — it changes roughly every two hours, so without a birth time any answer would be a guess. A birth certificate, hospital record or a parent’s memory can unlock it, plus your houses and Part of Fortune. Everything else on this page is already yours.</p>' +
      '</div></div>';
  }

  var rows = chart.placements.concat([chart.node]).concat(chart.partOfFortune ? [chart.partOfFortune] : [])
    .map(function (p) {
      return '<tr><td><span class="g">' + p.glyph + '</span> <b>' + p.name + '</b>' +
        (p.retrograde ? ' <span class="rx">℞ retrograde</span>' : '') + '</td>' +
        '<td>' + SIGNS[p.sign].glyph + ' ' + SIGNS[p.sign].name + '</td>' +
        '<td>' + fmtDegShort(p.lon) + '</td>' +
        '<td>' + (p.house ? p.house : '—') + '</td></tr>';
    }).join('');
  if (input.knownTime) {
    rows += '<tr><td><b>Ascendant</b></td><td>' + SIGNS[Math.floor(chart.asc / 30)].glyph + ' ' + SIGNS[Math.floor(chart.asc / 30)].name + '</td><td>' + fmtDegShort(chart.asc) + '</td><td>1</td></tr>';
    rows += '<tr><td><b>Midheaven (MC)</b></td><td>' + SIGNS[Math.floor(chart.mc / 30)].glyph + ' ' + SIGNS[Math.floor(chart.mc / 30)].name + '</td><td>' + fmtDegShort(chart.mc) + '</td><td>10</td></tr>';
  }

  var aspectRows = chart.aspects.length ? chart.aspects.map(function (a) {
    return '<li><span class="ag">' + a.a.glyph + ' ' + a.glyph + ' ' + a.b.glyph + '</span> ' +
      a.a.name + ' ' + a.name.toLowerCase() + ' ' + a.b.name +
      '<span class="orb">orb ' + fmtOrb(a.orb) + '</span></li>';
  }).join('') : '<li>No major aspects within orb — a chart of independent voices.</li>';

  var interp = chart.placements.slice(2).map(function (p) {
    var line = TEXTS.planet[p.id][p.sign];
    var houseTxt = p.house ? ' It sits ' + TEXTS.house[p.house - 1] + '.' : '';
    var rxTxt = p.retrograde ? ' Retrograde at birth, its energy turns inward first — a reflective, rework-it style rather than a flaw.' : '';
    return '<p><span class="g">' + p.glyph + '</span> <b>' + p.name + ' in ' + SIGNS[p.sign].name + '</b> (' + fmtDegShort(p.lon) + ') — ' + line + houseTxt + rxTxt + '</p>';
  }).join('');
  interp += '<p><span class="g">☊</span> <b>North Node (mean) in ' + SIGNS[chart.node.sign].name + '</b> (' + fmtDegShort(chart.node.lon) + ') — the direction of growth: the qualities of ' +
    SIGNS[chart.node.sign].name + ' are the ones life keeps inviting you to practise, especially when the opposite sign (' +
    SIGNS[(chart.node.sign + 6) % 12].name + ') feels more comfortable.' +
    (chart.node.house ? ' It sits ' + TEXTS.house[chart.node.house - 1] + '.' : '') + '</p>';
  if (chart.partOfFortune) {
    interp += '<p><span class="g">⊗</span> <b>Part of Fortune in ' + SIGNS[chart.partOfFortune.sign].name + '</b> (' + fmtDegShort(chart.partOfFortune.lon) + ') — traditionally, where ease and good luck gather most naturally; it sits ' +
      TEXTS.house[chart.partOfFortune.house - 1] + '. Calculated with the ' + (chart.isDayChart ? 'day' : 'night') + ' formula, as the Sun was ' +
      (chart.isDayChart ? 'above' : 'below') + ' the horizon.</p>';
  }

  $('results').innerHTML =
    '<section><div class="sec-head" style="text-align:center;max-width:720px;margin:0 auto 8px">' +
    '<h2>Your <em>Big Three</em></h2><div class="rule"></div></div>' +
    '<p class="meta">' + meta + '</p>' +
    warnings.map(function (w) { return '<div class="warn" style="max-width:820px;margin:10px auto">' + w + '</div>'; }).join('') +
    '<div class="big3">' +
      bigThreeCell('Sun Sign · Core Identity', sun, TEXTS.sun[sun.sign]) +
      bigThreeCell('Moon Sign · Emotional Nature', moon, TEXTS.moon[moon.sign]) +
      risingCell +
    '</div>' +
    '<div class="wheelwrap">' +
      '<div class="wheelbox">' + wheelSVG(chart, input.knownTime, 640) +
      '<p class="hint" style="text-align:center;margin-top:8px">' +
      (input.knownTime ? 'Ascendant on the left, Midheaven at top. Numbers are houses (' + (chart.houseSystem === 'placidus' ? 'Placidus' : 'Whole Sign') + ').'
                       : 'No birth time, so the wheel is set with 0° Aries on the left and houses are omitted.') +
      ' Lines: <span style="color:#d9b45b">conjunction</span>, <span style="color:#a78bda">sextile</span>, ' +
      '<span style="color:#e07856">square</span>, <span style="color:#7fb8a4">trine</span>, <span style="color:#d98aa5">opposition</span>.</p></div>' +
      '<div class="panel"><span class="tag">Placements</span>' +
      '<table><thead><tr><th>Body</th><th>Sign</th><th>Degree</th><th>House</th></tr></thead><tbody>' + rows + '</tbody></table>' +
      '<p class="hint" style="margin-top:10px">Tropical zodiac. North Node is the mean node. ℞ = retrograde at birth.</p></div>' +
    '</div>' +
    '<div class="grid2" style="margin-top:22px">' +
      '<div class="cell"><span class="tag">Aspects</span><ul class="aspect-list">' + aspectRows + '</ul>' +
      '<p class="hint" style="margin-top:10px">Major aspects only, tightest first. Orbs: conjunction/opposition/trine 8°, square 7°, sextile 5° — widened by 2° when the Sun or Moon is involved.</p></div>' +
      '<div class="cell"><span class="tag">Element &amp; Modality Balance</span>' + balanceHTML(chart.balance, input.knownTime) + '</div>' +
    '</div>' +
    '<div class="panel interp" style="margin-top:22px"><span class="tag">Your Placements, Read</span>' + interp + '</div>' +
    '<div class="actions no-print">' +
      '<button class="btn" id="bcShare">Download Chart Image (free)</button>' +
      '<button class="btn ghost" id="bcPrint">Print / Save PDF (free)</button>' +
    '</div>' +
    packHTML() +
    packPrintPages(input, chart, sun, moon) +
    '</section>';
  $('results').className = 'show';
  wirePack();
  $('bcShare').addEventListener('click', function () { downloadShareImage(input, chart); });
  $('bcPrint').addEventListener('click', function () { document.body.classList.remove('pack-print'); window.print(); });
}

/* ---------------- printable pack (optional, code-unlocked) ----------------
   The chart itself is never gated. Only the high-resolution print pack is.
   The unlock code is checked against its SHA-256 hash; the code itself is
   not in this file. This is an honour-system gate by design — everything
   is generated locally, so there is no server to enforce anything. */
var PACK_HASH = '5657b4fb53d357661678df4d6b82e7af49a89829503e9026078ff19496b2d0ad';
function packUnlocked() { try { return localStorage.getItem('bc-pack-unlocked') === '1'; } catch (e) { return false; } }
function packHTML() {
  if (packUnlocked()) {
    return '<div class="pack no-print"><span class="tag">Printable Pack · Unlocked</span>' +
      '<h3>Your keepsake pack is ready</h3>' +
      '<p>Generated on your device from this chart: a high-resolution poster-ratio chart image, plus a print-ready pack with your Big Three art cards, placements and aspects. Print at home or save as PDF.</p>' +
      '<div class="actions" style="margin:6px 0 0"><button class="btn" id="bcPoster">Download Poster Chart (PNG)</button>' +
      '<button class="btn ghost" id="bcPackPrint">Print / Save PDF Pack</button></div>' +
      '<p class="msg ok">Unlocked on this device — thank you for supporting MoonPhase Tarot. ☾</p></div>';
  }
  return '<div class="pack no-print"><span class="tag">Optional Keepsake</span>' +
    '<h3>The Printable Birth Chart Pack</h3>' +
    '<p>Everything above is free, forever. If you’d like a keepsake, the printable pack on our Ko-fi unlocks a high-resolution poster-ratio chart, Big Three art cards with the original MoonPhase sign artwork, and print-ready placements &amp; aspects pages — all generated from your chart, on your device.</p>' +
    '<p><a class="btn" href="https://ko-fi.com/oddjack" target="_blank" rel="noopener">Get the Printable Pack on Ko-fi</a></p>' +
    '<p class="hint">Already have your unlock code? Enter it here:</p>' +
    '<div class="unlockrow"><input type="text" id="bcPackCode" placeholder="Unlock code" autocomplete="off">' +
    '<button class="btn ghost" id="bcPackUnlock">Unlock</button></div>' +
    '<p class="msg" id="bcPackMsg"></p></div>';
}
function packPrintPages(input, chart, sun, moon) {
  var cards = [
    { k: 'Sun Sign', p: sun }, { k: 'Moon Sign', p: moon }
  ];
  if (input.knownTime) cards.push({ k: 'Rising Sign', p: { sign: Math.floor(chart.asc / 30), lon: chart.asc } });
  return '<div class="print-only pack-page"><h2>' + (input.name ? esc(input.name) + ' — ' : '') + 'Big Three Art Cards</h2>' +
    '<p class="body">Born ' + fmtDate(input.y, input.mo, input.d) + ' in ' + esc(input.placeLabel) + ' · MoonPhase Tarot</p>' +
    '<div class="pack-cards">' + cards.map(function (cd) {
      return '<div class="pcard"><img src="' + signImg(cd.p.sign) + '" alt="' + SIGNS[cd.p.sign].name + ' artwork">' +
        '<div class="pad"><div class="k" style="font-size:.66rem;letter-spacing:.24em;text-transform:uppercase">' + cd.k + '</div>' +
        '<div style="font-family:var(--serif);font-size:1.6rem;font-weight:600">' + SIGNS[cd.p.sign].glyph + ' ' + SIGNS[cd.p.sign].name + '</div>' +
        '<div>' + fmtDeg(cd.p.lon) + '</div></div></div>';
    }).join('') + '</div></div>';
}
function wirePack() {
  var unlockBtn = $('bcPackUnlock');
  if (unlockBtn) {
    unlockBtn.addEventListener('click', function () {
      var code = $('bcPackCode').value.trim();
      var msg = $('bcPackMsg');
      if (!code) { msg.textContent = 'Enter the code from your Ko-fi download.'; return; }
      if (!window.crypto || !crypto.subtle) { msg.textContent = 'This browser can’t verify codes (needs a secure connection). Try the live site over HTTPS.'; return; }
      crypto.subtle.digest('SHA-256', new TextEncoder().encode(code)).then(function (buf) {
        var hex = Array.prototype.map.call(new Uint8Array(buf), function (b) { return b.toString(16).padStart(2, '0'); }).join('');
        if (hex === PACK_HASH) {
          try { localStorage.setItem('bc-pack-unlocked', '1'); } catch (e) { /* private mode */ }
          if (state.lastInput) calculate(true);
        } else {
          msg.textContent = 'That code doesn’t match — check for typos, or find it in your Ko-fi download.';
        }
      });
    });
    $('bcPackCode').addEventListener('keydown', function (ev) { if (ev.key === 'Enter') unlockBtn.click(); });
  }
  var poster = $('bcPoster');
  if (poster) poster.addEventListener('click', function () { downloadPoster(state.lastInput, state.lastChart); });
  var pp = $('bcPackPrint');
  if (pp) pp.addEventListener('click', function () { document.body.classList.add('pack-print'); window.print(); });
}

/* ---------------- canvas images (share card + poster) ---------------- */
function loadImg(src) {
  return new Promise(function (resolve) {
    var img = new Image();
    img.onload = function () { resolve(img); };
    img.onerror = function () { resolve(null); };
    img.src = src;
  });
}
function drawWheelCanvas(ctx, chart, knownTime, cx, cy, R) {
  var asc = knownTime ? chart.asc : 0;
  function pt(lon, r) {
    var a = (180 - norm360(lon - asc)) * Math.PI / 180;
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  }
  var rSignIn = R * 0.84, rHouse = R * 0.70, rPlanet = R * 0.60, rAspect = R * 0.47;
  ctx.strokeStyle = '#d9b45b'; ctx.lineWidth = Math.max(1.5, R * 0.006);
  [R, rSignIn, rHouse, rAspect].forEach(function (r) {
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
  });
  var i, p1, p2;
  for (i = 0; i < 12; i++) {
    p1 = pt(i * 30, rSignIn); p2 = pt(i * 30, R);
    ctx.strokeStyle = 'rgba(217,180,91,.55)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(p1[0], p1[1]); ctx.lineTo(p2[0], p2[1]); ctx.stroke();
    var gp = pt(i * 30 + 15, (R + rSignIn) / 2);
    ctx.fillStyle = '#eed9a0'; ctx.font = (R * 0.085) + 'px serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(SIGNS[i].glyph, gp[0], gp[1]);
  }
  if (knownTime && chart.cusps) {
    chart.cusps.forEach(function (cusp, idx) {
      var a = pt(cusp, rAspect), b = pt(cusp, rSignIn);
      ctx.strokeStyle = (idx === 0 || idx === 9) ? '#d9b45b' : 'rgba(179,168,207,.4)';
      ctx.lineWidth = (idx === 0 || idx === 9) ? 2.2 : 1;
      ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
    });
  }
  var byId = {};
  chart.placements.forEach(function (p) { byId[p.id] = p; });
  if (knownTime) { byId.ASC = { lon: chart.asc }; byId.MC = { lon: chart.mc }; }
  chart.aspects.forEach(function (a) {
    if (!byId[a.a.id] || !byId[a.b.id]) return;
    var x = pt(byId[a.a.id].lon, rAspect), y = pt(byId[a.b.id].lon, rAspect);
    ctx.strokeStyle = ASPECT_COLORS[a.name]; ctx.globalAlpha = a.orb < 2 ? 0.85 : 0.45; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(x[0], x[1]); ctx.lineTo(y[0], y[1]); ctx.stroke();
    ctx.globalAlpha = 1;
  });
  var pts = chart.placements.concat([chart.node]);
  if (chart.partOfFortune) pts = pts.concat([chart.partOfFortune]);
  spreadLons(pts).forEach(function (item) {
    var gp = pt(item.disp, rPlanet);
    ctx.fillStyle = '#f0e9da'; ctx.font = (R * 0.09) + 'px serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(item.p.glyph, gp[0], gp[1]);
    var dp = pt(item.disp, rPlanet - R * 0.105);
    ctx.fillStyle = '#b3a8cf'; ctx.font = (R * 0.048) + 'px Jost, sans-serif';
    ctx.fillText(Math.floor(item.p.degInSign) + '°' + (item.p.retrograde ? '℞' : ''), dp[0], dp[1]);
  });
  ctx.fillStyle = '#d9b45b'; ctx.font = (R * 0.1) + 'px serif'; ctx.textAlign = 'center';
  ctx.fillText('☾', cx, cy - R * 0.02);
}
function saveCanvas(canvas, filename) {
  canvas.toBlob(function (blob) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 400);
  }, 'image/png');
}
function bigThreeLines(input, chart) {
  var sun = chart.placements[0], moon = chart.placements[1];
  var lines = [
    { label: '☉ Sun in ' + SIGNS[sun.sign].name, sub: fmtDeg(sun.lon), sign: sun.sign },
    { label: '☽ Moon in ' + SIGNS[moon.sign].name, sub: fmtDeg(moon.lon), sign: moon.sign }
  ];
  if (input.knownTime) {
    var as = Math.floor(chart.asc / 30);
    lines.push({ label: '↑ ' + SIGNS[as].name + ' Rising', sub: fmtDeg(chart.asc), sign: as });
  }
  return lines;
}
function downloadShareImage(input, chart) {
  var W = 1200, H = 1500;
  var canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H;
  var ctx = canvas.getContext('2d');
  var lines = bigThreeLines(input, chart);
  Promise.all(lines.map(function (l) { return loadImg(signImg(l.sign)); })).then(function (imgs) {
    var grad = ctx.createRadialGradient(W / 2, H * 0.32, 80, W / 2, H * 0.5, W);
    grad.addColorStop(0, '#211a47'); grad.addColorStop(1, '#0c0918');
    ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = '#d9b45b'; ctx.lineWidth = 3; ctx.strokeRect(28, 28, W - 56, H - 56);
    ctx.strokeStyle = 'rgba(217,180,91,.4)'; ctx.lineWidth = 1; ctx.strokeRect(42, 42, W - 84, H - 84);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#d9b45b'; ctx.font = '34px Jost, sans-serif';
    ctx.fillText('☾  M O O N P H A S E   T A R O T', W / 2, 108);
    ctx.fillStyle = '#f0e9da'; ctx.font = '600 72px "Cormorant Garamond", Georgia, serif';
    ctx.fillText(input.name ? input.name + '’s Birth Chart' : 'My Birth Chart', W / 2, 188);
    ctx.fillStyle = '#b3a8cf'; ctx.font = '32px Jost, sans-serif';
    ctx.fillText(fmtDate(input.y, input.mo, input.d) + ' · ' + input.placeLabel, W / 2, 240);
    drawWheelCanvas(ctx, chart, input.knownTime, W / 2, 640, 330);
    var colW = (W - 160) / lines.length, y0 = 1060;
    lines.forEach(function (l, i) {
      var x = 80 + colW * i + colW / 2;
      if (imgs[i]) {
        ctx.save();
        ctx.beginPath(); ctx.arc(x, y0 + 62, 62, 0, Math.PI * 2); ctx.clip();
        ctx.drawImage(imgs[i], x - 62, y0, 124, 124);
        ctx.restore();
        ctx.strokeStyle = '#d9b45b'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(x, y0 + 62, 62, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.fillStyle = '#eed9a0'; ctx.font = '600 40px "Cormorant Garamond", Georgia, serif';
      ctx.fillText(l.label, x, y0 + 178);
      ctx.fillStyle = '#b3a8cf'; ctx.font = '28px Jost, sans-serif';
      ctx.fillText(l.sub, x, y0 + 220);
    });
    ctx.fillStyle = '#7e74a3'; ctx.font = '27px Jost, sans-serif';
    ctx.fillText('Free birth chart calculator · MoonPhase Tarot', W / 2, H - 78);
    saveCanvas(canvas, 'moonphase-birth-chart.png');
  });
}
function downloadPoster(input, chart) {
  var W = 2480, H = 3508; /* A4 at 300dpi */
  var canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H;
  var ctx = canvas.getContext('2d');
  var lines = bigThreeLines(input, chart);
  Promise.all(lines.map(function (l) { return loadImg(signImg(l.sign)); })).then(function (imgs) {
    var grad = ctx.createRadialGradient(W / 2, H * 0.3, 200, W / 2, H * 0.5, W * 1.2);
    grad.addColorStop(0, '#211a47'); grad.addColorStop(1, '#0c0918');
    ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = '#d9b45b'; ctx.lineWidth = 6; ctx.strokeRect(70, 70, W - 140, H - 140);
    ctx.strokeStyle = 'rgba(217,180,91,.4)'; ctx.lineWidth = 2; ctx.strokeRect(100, 100, W - 200, H - 200);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#d9b45b'; ctx.font = '62px Jost, sans-serif';
    ctx.fillText('☾  M O O N P H A S E   T A R O T', W / 2, 240);
    ctx.fillStyle = '#f0e9da'; ctx.font = '600 150px "Cormorant Garamond", Georgia, serif';
    ctx.fillText(input.name ? input.name + '’s Birth Chart' : 'Birth Chart', W / 2, 410);
    ctx.fillStyle = '#b3a8cf'; ctx.font = '58px Jost, sans-serif';
    ctx.fillText(fmtDate(input.y, input.mo, input.d) +
      (input.knownTime ? ' · ' + String(input.h).padStart(2, '0') + ':' + String(input.mi).padStart(2, '0') : '') +
      ' · ' + input.placeLabel, W / 2, 505);
    drawWheelCanvas(ctx, chart, input.knownTime, W / 2, 1560, 920);
    var colW = (W - 360) / lines.length, y0 = 2620;
    lines.forEach(function (l, i) {
      var x = 180 + colW * i + colW / 2;
      if (imgs[i]) {
        ctx.save();
        ctx.beginPath(); ctx.arc(x, y0 + 130, 130, 0, Math.PI * 2); ctx.clip();
        ctx.drawImage(imgs[i], x - 130, y0, 260, 260);
        ctx.restore();
        ctx.strokeStyle = '#d9b45b'; ctx.lineWidth = 4;
        ctx.beginPath(); ctx.arc(x, y0 + 130, 130, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.fillStyle = '#eed9a0'; ctx.font = '600 84px "Cormorant Garamond", Georgia, serif';
      ctx.fillText(l.label, x, y0 + 370);
      ctx.fillStyle = '#b3a8cf'; ctx.font = '54px Jost, sans-serif';
      ctx.fillText(l.sub, x, y0 + 450);
    });
    ctx.fillStyle = '#7e74a3'; ctx.font = '50px Jost, sans-serif';
    ctx.fillText('MoonPhase Tarot · tropical zodiac · ' +
      (input.knownTime ? (chart.houseSystem === 'placidus' ? 'Placidus' : 'Whole Sign') + ' houses' : 'no birth time — noon chart'), W / 2, H - 180);
    saveCanvas(canvas, 'moonphase-birth-chart-poster.png');
  });
}

/* ---------------- calculate ---------------- */
function calculate(keepScroll) {
  clearError();
  var input;
  try { input = resolveInput(); }
  catch (e) { showError(e.message); return; }
  renderTimeWarning(input);
  var chart = core.chart({ date: input.utc, lat: input.lat, lon: input.lon,
                           system: state.houseSystem, knownTime: input.knownTime });
  var moonSpan = null, sunSpan = null;
  if (!input.knownTime) {
    /* local day boundaries in the same timezone/offset as the noon chart */
    var dayStart = new Date(input.utc.getTime() - 12 * 3600000);
    var dayEnd = new Date(input.utc.getTime() + 12 * 3600000);
    moonSpan = core.moonSignSpan(dayStart, dayEnd);
    var s0 = core.longitudeOf('Sun', dayStart), s1 = core.longitudeOf('Sun', dayEnd);
    sunSpan = { startLon: s0, endLon: s1, changes: Math.floor(s0 / 30) !== Math.floor(s1 / 30) };
  }
  state.lastInput = input; state.lastChart = chart;
  renderResults(input, chart, moonSpan, sunSpan);
  if (!keepScroll) $('results').scrollIntoView({ behavior: 'smooth', block: 'start' });
}
$('bcGo').addEventListener('click', function () { state.timeChoice = null; calculate(false); });
['bcDate', 'bcTime', 'bcLat', 'bcLon', 'bcOffset'].forEach(function (id) {
  $(id).addEventListener('change', function () { state.timeChoice = null; });
});
})();
