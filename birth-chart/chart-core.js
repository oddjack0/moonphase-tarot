/* MoonPhase Tarot — birth chart calculation core.
   Pure functions, no DOM. Works in the browser (window.BCCore) and in Node
   (module.exports) so the exact code that ships is what gets tested.
   Ephemeris: Astronomy Engine (MIT, Don Cross) — passed in by the caller.
   Tropical zodiac. Longitudes are apparent ecliptic longitudes of date. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory;
  else root.BCCore = factory;
})(typeof self !== 'undefined' ? self : this, function (Astronomy) {
  'use strict';
  var D2R = Math.PI / 180, R2D = 180 / Math.PI;
  function norm360(x) { x = x % 360; return x < 0 ? x + 360 : x; }
  function angDiff(a, b) { /* signed smallest a-b, -180..180 */
    var d = norm360(a - b); return d > 180 ? d - 360 : d;
  }

  var SIGNS = [
    { name: 'Aries', glyph: '♈', element: 'Fire', mode: 'Cardinal' },
    { name: 'Taurus', glyph: '♉', element: 'Earth', mode: 'Fixed' },
    { name: 'Gemini', glyph: '♊', element: 'Air', mode: 'Mutable' },
    { name: 'Cancer', glyph: '♋', element: 'Water', mode: 'Cardinal' },
    { name: 'Leo', glyph: '♌', element: 'Fire', mode: 'Fixed' },
    { name: 'Virgo', glyph: '♍', element: 'Earth', mode: 'Mutable' },
    { name: 'Libra', glyph: '♎', element: 'Air', mode: 'Cardinal' },
    { name: 'Scorpio', glyph: '♏', element: 'Water', mode: 'Fixed' },
    { name: 'Sagittarius', glyph: '♐', element: 'Fire', mode: 'Mutable' },
    { name: 'Capricorn', glyph: '♑', element: 'Earth', mode: 'Cardinal' },
    { name: 'Aquarius', glyph: '♒', element: 'Air', mode: 'Fixed' },
    { name: 'Pisces', glyph: '♓', element: 'Water', mode: 'Mutable' }
  ];
  var BODIES = [
    { id: 'Sun', name: 'Sun', glyph: '☉' },
    { id: 'Moon', name: 'Moon', glyph: '☽' },
    { id: 'Mercury', name: 'Mercury', glyph: '☿' },
    { id: 'Venus', name: 'Venus', glyph: '♀' },
    { id: 'Mars', name: 'Mars', glyph: '♂' },
    { id: 'Jupiter', name: 'Jupiter', glyph: '♃' },
    { id: 'Saturn', name: 'Saturn', glyph: '♄' },
    { id: 'Uranus', name: 'Uranus', glyph: '♅' },
    { id: 'Neptune', name: 'Neptune', glyph: '♆' },
    { id: 'Pluto', name: 'Pluto', glyph: '♇' }
  ];

  function longitudeOf(id, date) {
    if (id === 'Sun') return norm360(Astronomy.SunPosition(date).elon);
    if (id === 'Moon') return norm360(Astronomy.EclipticGeoMoon(date).lon);
    return norm360(Astronomy.Ecliptic(Astronomy.GeoVector(id, date, true)).elon);
  }
  function isRetrograde(id, date) {
    if (id === 'Sun' || id === 'Moon') return false;
    var t = date.getTime(), span = 12 * 3600 * 1000;
    var before = longitudeOf(id, new Date(t - span));
    var after = longitudeOf(id, new Date(t + span));
    return angDiff(after, before) < 0;
  }
  /* Mean lunar node (Meeus, Astronomical Algorithms). Always retrograde. */
  function meanNode(date) {
    var jd = date.getTime() / 86400000 + 2440587.5;
    var T = (jd - 2451545.0) / 36525;
    return norm360(125.04452 - 1934.136261 * T + 0.0020708 * T * T + T * T * T / 450000);
  }
  function obliquity(date) { return Astronomy.e_tilt(date).tobl; }
  /* Local apparent sidereal time in degrees. Astronomy.SiderealTime gives
     GMST in hours; add longitude east. (Equation of equinoxes < ~1.2s of
     time, under 20 arcsec of angle — inside our Ascendant tolerance, and
     standard practice for chart software at this precision.) */
  function lstDegrees(date, lonEast) {
    return norm360(Astronomy.SiderealTime(date) * 15 + lonEast);
  }
  function mcLongitude(ramc, eps) {
    return norm360(Math.atan2(Math.sin(ramc * D2R), Math.cos(ramc * D2R) * Math.cos(eps * D2R)) * R2D);
  }
  function ascLongitude(ramc, lat, eps) {
    var y = Math.cos(ramc * D2R);
    var x = -(Math.sin(ramc * D2R) * Math.cos(eps * D2R) + Math.tan(lat * D2R) * Math.sin(eps * D2R));
    return norm360(Math.atan2(y, x) * R2D);
  }
  function raToLon(ra, eps) {
    return norm360(Math.atan2(Math.sin(ra * D2R), Math.cos(ra * D2R) * Math.cos(eps * D2R)) * R2D);
  }
  /* One Placidus intermediate cusp. kind: 11,12 (above horizon, fraction of
     diurnal semi-arc) or 2,3 (below horizon, fraction of nocturnal semi-arc).
     Returns null if the iteration cannot converge (circumpolar geometry). */
  function placidusCusp(ramc, lat, eps, house) {
    var frac = { 11: 1 / 3, 12: 2 / 3, 2: 1 / 3, 3: 2 / 3 }[house];
    var below = house === 2 || house === 3;
    var ra = ramc + (below ? 90 + 90 * frac : 90 * frac); /* equator guess */
    for (var i = 0; i < 60; i++) {
      var lon = raToLon(ra, eps);
      var decl = Math.asin(Math.sin(eps * D2R) * Math.sin(lon * D2R)) * R2D;
      var arg = -Math.tan(lat * D2R) * Math.tan(decl * D2R);
      if (arg < -1 || arg > 1) return null; /* circumpolar: no semi-arc */
      var dsa = Math.acos(arg) * R2D; /* diurnal semi-arc, degrees of RA */
      var nsa = 180 - dsa;
      var target = below ? ramc + dsa + frac * nsa : ramc + frac * dsa;
      if (Math.abs(angDiff(target, ra)) < 1e-7) { ra = target; break; }
      ra = target;
      if (i === 59) return null;
    }
    return raToLon(ra, eps);
  }
  /* Returns {cusps:[12 longitudes, index0=house1], system, fallback:bool}
     system: 'placidus' | 'whole'. Falls back to Whole Sign (flagged) when
     Placidus is requested but geometry fails or |lat| > 66.5. */
  function houses(date, lat, lonEast, system) {
    var ramc = lstDegrees(date, lonEast);
    var eps = obliquity(date);
    var asc = ascLongitude(ramc, lat, eps);
    var mc = mcLongitude(ramc, eps);
    var fallback = false, cusps = null;
    if (system === 'placidus') {
      if (Math.abs(lat) > 66.5) fallback = true;
      else {
        var c11 = placidusCusp(ramc, lat, eps, 11);
        var c12 = placidusCusp(ramc, lat, eps, 12);
        var c2 = placidusCusp(ramc, lat, eps, 2);
        var c3 = placidusCusp(ramc, lat, eps, 3);
        if (c11 === null || c12 === null || c2 === null || c3 === null) fallback = true;
        else {
          cusps = [asc, c2, c3, norm360(mc + 180), norm360(c11 + 180), norm360(c12 + 180),
                   norm360(asc + 180), norm360(c2 + 180), norm360(c3 + 180), mc, c11, c12];
          /* sanity: cusps must march forward around the circle */
          for (var i = 0; i < 12; i++) {
            var step = norm360(cusps[(i + 1) % 12] - cusps[i]);
            if (step <= 0 || step >= 180) { fallback = true; cusps = null; break; }
          }
        }
      }
    }
    if (!cusps) {
      var base = Math.floor(asc / 30) * 30;
      cusps = [];
      for (var j = 0; j < 12; j++) cusps.push(norm360(base + 30 * j));
      return { cusps: cusps, system: 'whole', fallback: fallback, asc: asc, mc: mc, ramc: ramc };
    }
    return { cusps: cusps, system: 'placidus', fallback: false, asc: asc, mc: mc, ramc: ramc };
  }
  function houseOf(lon, cusps) {
    for (var i = 0; i < 12; i++) {
      var start = cusps[i], end = cusps[(i + 1) % 12];
      if (norm360(lon - start) < norm360(end - start)) return i + 1;
    }
    return 12;
  }
  var ASPECTS = [
    { name: 'Conjunction', glyph: '☌', angle: 0, orb: 8 },
    { name: 'Sextile', glyph: '⚹', angle: 60, orb: 5 },
    { name: 'Square', glyph: '□', angle: 90, orb: 7 },
    { name: 'Trine', glyph: '△', angle: 120, orb: 8 },
    { name: 'Opposition', glyph: '☍', angle: 180, orb: 8 }
  ];
  /* points: [{id,name,glyph,lon}] — orb widened by 2° when Sun/Moon involved. */
  function aspects(points) {
    var out = [];
    for (var i = 0; i < points.length; i++) for (var j = i + 1; j < points.length; j++) {
      var a = points[i], b = points[j];
      var sep = Math.abs(angDiff(a.lon, b.lon));
      for (var k = 0; k < ASPECTS.length; k++) {
        var asp = ASPECTS[k];
        var maxOrb = asp.orb + ((a.id === 'Sun' || a.id === 'Moon' || b.id === 'Sun' || b.id === 'Moon') ? 2 : 0);
        var orb = Math.abs(sep - asp.angle);
        if (orb <= maxOrb) {
          out.push({ a: a, b: b, name: asp.name, glyph: asp.glyph, angle: asp.angle, orb: orb });
          break;
        }
      }
    }
    out.sort(function (x, y) { return x.orb - y.orb; });
    return out;
  }
  function sunAltitude(date, lat, lonEast) {
    var obs = new Astronomy.Observer(lat, lonEast, 0);
    var eq = Astronomy.Equator('Sun', date, obs, true, true);
    var hor = Astronomy.Horizon(date, obs, eq.ra, eq.dec, 'normal');
    return hor.altitude;
  }
  /* Full chart. opts: {date:Date(UTC instant), lat, lon, system,
     knownTime:bool}. When knownTime is false the caller passes local noon;
     asc/mc/houses/PoF come back null and must not be shown. */
  function chart(opts) {
    var date = opts.date, lat = opts.lat, lon = opts.lon;
    var placements = BODIES.map(function (b) {
      var l = longitudeOf(b.id, date);
      return { id: b.id, name: b.name, glyph: b.glyph, lon: l,
               sign: Math.floor(l / 30), degInSign: l % 30,
               retrograde: isRetrograde(b.id, date), house: null };
    });
    var nodeLon = meanNode(date);
    var node = { id: 'Node', name: 'North Node (mean)', glyph: '☊', lon: nodeLon,
                 sign: Math.floor(nodeLon / 30), degInSign: nodeLon % 30,
                 retrograde: true, house: null };
    var result = { date: date, lat: lat, lon: lon, placements: placements, node: node,
                   asc: null, mc: null, cusps: null, houseSystem: null,
                   houseFallback: false, partOfFortune: null, isDayChart: null };
    var sun = placements[0], moon = placements[1];
    if (opts.knownTime) {
      var h = houses(date, lat, lon, opts.system || 'placidus');
      result.asc = h.asc; result.mc = h.mc; result.cusps = h.cusps;
      result.houseSystem = h.system; result.houseFallback = h.fallback;
      placements.concat([node]).forEach(function (p) { p.house = houseOf(p.lon, h.cusps); });
      result.isDayChart = sunAltitude(date, lat, lon) > 0;
      var pof = result.isDayChart ? h.asc + moon.lon - sun.lon : h.asc + sun.lon - moon.lon;
      pof = norm360(pof);
      result.partOfFortune = { id: 'PoF', name: 'Part of Fortune', glyph: '⊗', lon: pof,
        sign: Math.floor(pof / 30), degInSign: pof % 30, retrograde: false,
        house: houseOf(pof, h.cusps) };
    }
    var pts = placements.slice();
    if (opts.knownTime) {
      pts.push({ id: 'ASC', name: 'Ascendant', glyph: 'AC', lon: result.asc });
      pts.push({ id: 'MC', name: 'Midheaven', glyph: 'MC', lon: result.mc });
    }
    result.aspects = aspects(pts);
    /* element / modality balance over the 10 planets (+ Ascendant if known) */
    var bal = { Fire: 0, Earth: 0, Air: 0, Water: 0, Cardinal: 0, Fixed: 0, Mutable: 0 };
    placements.forEach(function (p) { bal[SIGNS[p.sign].element]++; bal[SIGNS[p.sign].mode]++; });
    if (opts.knownTime) {
      var as = SIGNS[Math.floor(result.asc / 30)];
      bal[as.element]++; bal[as.mode]++;
    }
    result.balance = bal;
    return result;
  }
  /* Moon sign at local midnight start/end of the birth date — for the
     unknown-time warning. startUtc/endUtc are the UTC instants of local
     00:00 and next-day 00:00. */
  function moonSignSpan(startUtc, endUtc) {
    var a = longitudeOf('Moon', startUtc), b = longitudeOf('Moon', endUtc);
    return { startLon: a, endLon: b, changes: Math.floor(a / 30) !== Math.floor(b / 30) ||
             norm360(b - a) > 30 };
  }

  /* ---------- timezone: wall-clock time in an IANA zone -> UTC instant ----
     Uses the browser/Node Intl tz database (historical DST included).
     Returns {status:'ok'|'ambiguous'|'nonexistent', candidates:[{utc:Date,
     offsetMinutes}], ...}. For 'nonexistent' (spring-forward gap) candidates
     holds the two bracketing interpretations and gapMinutes. */
  var dtfCache = {};
  function partsInZone(date, tz) {
    var dtf = dtfCache[tz] || (dtfCache[tz] = new Intl.DateTimeFormat('en-US', {
      timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit',
      day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit'
    }));
    var o = {};
    dtf.formatToParts(date).forEach(function (p) { o[p.type] = p.value; });
    return { y: +o.year, mo: +o.month, d: +o.day, h: (+o.hour) % 24, mi: +o.minute, s: +o.second };
  }
  function wallAsUtcMs(w) { return Date.UTC(w.y, w.mo - 1, w.d, w.h, w.mi, w.s || 0); }
  function offsetMinutesAt(date, tz) {
    var p = partsInZone(date, tz);
    return Math.round((wallAsUtcMs(p) - Math.floor(date.getTime() / 1000) * 1000) / 60000);
  }
  function resolveWallTime(wall, tz) {
    var wallMs = wallAsUtcMs(wall);
    var offsets = {};
    for (var dh = -48; dh <= 48; dh += 6) {
      offsets[offsetMinutesAt(new Date(wallMs + dh * 3600000), tz)] = true;
    }
    var valid = [], seen = {};
    Object.keys(offsets).forEach(function (offStr) {
      var off = +offStr;
      var utcMs = wallMs - off * 60000;
      if (seen[utcMs]) return; seen[utcMs] = true;
      var p = partsInZone(new Date(utcMs), tz);
      if (p.y === wall.y && p.mo === wall.mo && p.d === wall.d &&
          p.h === wall.h && p.mi === wall.mi) {
        valid.push({ utc: new Date(utcMs), offsetMinutes: off });
      }
    });
    valid.sort(function (a, b) { return a.utc - b.utc; });
    if (valid.length === 1) return { status: 'ok', candidates: valid };
    if (valid.length > 1) return { status: 'ambiguous', candidates: valid };
    /* nonexistent: bracket with the offsets either side of the gap */
    var offs = Object.keys(offsets).map(Number).sort(function (a, b) { return a - b; });
    var bracketing = offs.map(function (off) {
      return { utc: new Date(wallMs - off * 60000), offsetMinutes: off };
    }).filter(function (c, i, arr) {
      return arr.findIndex(function (x) { return x.utc.getTime() === c.utc.getTime(); }) === i;
    });
    var gap = offs.length > 1 ? Math.max.apply(null, offs) - Math.min.apply(null, offs) : 0;
    return { status: 'nonexistent', candidates: bracketing, gapMinutes: gap };
  }

  return {
    SIGNS: SIGNS, BODIES: BODIES, ASPECTS: ASPECTS,
    norm360: norm360, angDiff: angDiff, longitudeOf: longitudeOf,
    isRetrograde: isRetrograde, meanNode: meanNode, obliquity: obliquity,
    lstDegrees: lstDegrees, houses: houses, houseOf: houseOf,
    aspects: aspects, chart: chart, moonSignSpan: moonSignSpan,
    resolveWallTime: resolveWallTime, offsetMinutesAt: offsetMinutesAt,
    partsInZone: partsInZone
  };
});
