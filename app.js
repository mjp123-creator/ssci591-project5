// LA Rail Station Finder — SSCI 591 Project 5 (Jiapei Mei).
// Grew out of Project 3, which adapted Esri's "Intro to FeatureLayer" sample.
// New in Project 5: line filter, station search, "stations near me", phone layout.
const SERVICE_URL = 'https://services5.arcgis.com/7nsPwEMP38bSkCjy/arcgis/rest/services/RAIL_BRT/FeatureServer/0';

const $ = id => document.getElementById(id);
const status = $('status');
const resultsList = $('results');
const setStatus = text => { status.textContent = text; };

// Phone layout: the tool panel can be collapsed so the map gets the whole screen.
const panel = $('panel');
const toggle = $('panelToggle');
const setPanel = open => {
  panel.classList.toggle('collapsed', !open);
  toggle.setAttribute('aria-expanded', String(open));
  toggle.textContent = open ? 'Hide tools' : 'Show tools';
  fitPadding();
};
// Fix found in phone testing: the open tool sheet hid the stations it had just
// listed. The map now keeps its focus area below the sheet.
let mapRef = null;
function fitPadding() {
  if (!mapRef) return;
  const covered = isPhone() && !panel.classList.contains('collapsed');
  mapRef.padding = { top: covered ? panel.offsetHeight : 0, left: 0, right: 0, bottom: 0 };
}
window.addEventListener('resize', () => fitPadding());
toggle.addEventListener('click', () => setPanel(panel.classList.contains('collapsed')));
const isPhone = () => window.matchMedia('(max-width: 700px)').matches;

const slowTimer = setTimeout(() => {
  setStatus('Loading is taking longer than expected. Check your connection and reload if needed.');
}, 20000);

try {
  const [FeatureLayer, GraphicsLayer, Graphic] = await Promise.all([
    $arcgis.import('@arcgis/core/layers/FeatureLayer.js'),
    $arcgis.import('@arcgis/core/layers/GraphicsLayer.js'),
    $arcgis.import('@arcgis/core/Graphic.js')
  ]);
  const mapEl = $('map');
  await mapEl.viewOnReady();
  mapRef = mapEl;

  // Historical LINE values from the source, not modern Metro letter names.
  const lineColors = [
    ['Gold', '#b17b00'], ['Blue', '#176bb4'], ['EXPO', '#008a91'],
    ['Green', '#40813b'], ['Red', '#d33436'], ['Purple', '#8055a2'],
    ['Red/Purple', '#883e65'], ['Blue/EXPO', '#245e76']
  ];
  const marker = color => ({
    type: 'simple-marker', style: 'circle', size: 10,
    color, outline: { color: '#ffffff', width: 1.2 }
  });

  const stations = new FeatureLayer({
    url: SERVICE_URL,
    title: 'Rail line (source label)',
    outFields: ['OBJECTID', 'STATION', 'LINE'],
    renderer: {
      type: 'unique-value', field: 'LINE',
      defaultSymbol: marker('#555555'), defaultLabel: 'Other',
      uniqueValueInfos: lineColors.map(([value, color]) => ({ value, label: value, symbol: marker(color) }))
    },
    popupTemplate: {
      title: '{STATION}',
      content: [{ type: 'fields', fieldInfos: [
        { fieldName: 'STATION', label: 'Station' },
        { fieldName: 'LINE', label: 'Line (source label)' }
      ] }]
    }
  });
  const youLayer = new GraphicsLayer({ title: 'Your location', listMode: 'hide', legendEnabled: false });
  mapEl.map.addMany([stations, youLayer]);
  await mapEl.whenLayerView(stations);

  // One live query feeds search and "near me" (about 90 points, a few KB).
  const { features: raw } = await stations.queryFeatures({
    where: '1=1', outFields: ['OBJECTID', 'STATION', 'LINE'],
    returnGeometry: true, outSpatialReference: { wkid: 4326 }
  });
  // Fix found in real-phone testing: the source stores Pico and 7th St/Metro Center
  // (Blue/EXPO) twice, so lists showed them twice. Keep one record per station + line.
  const seen = new Set();
  const all = raw.filter(f => {
    const key = `${f.attributes.STATION}|${f.attributes.LINE}`;
    return seen.has(key) ? false : seen.add(key);
  });
  all.forEach(f => { f.popupTemplate = stations.popupTemplate; });
  all.sort((a, b) => a.attributes.STATION.localeCompare(b.attributes.STATION));

  clearTimeout(slowTimer);
  let currentLine = '';
  const visible = () => all.filter(f => !currentLine || f.attributes.LINE.split('/').includes(currentLine));
  const baseStatus = () => {
    const n = visible().length;
    return currentLine
      ? `${n} ${currentLine} line stations shown (live from LA GeoHub).`
      : `${n} stations loaded live from LA GeoHub. Filter, search, or tap a station.`;
  };
  setStatus(baseStatus());

  const showStation = async f => {
    await mapEl.goTo({ target: f.geometry, zoom: 15 });
    mapEl.openPopup({ features: [f], location: f.geometry });
    if (isPhone()) setPanel(false);
  };

  const renderResults = (list, extra = f => '') => {
    resultsList.replaceChildren(...list.map(f => {
      const li = document.createElement('li');
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = `${f.attributes.STATION} — ${f.attributes.LINE}${extra(f)}`;
      b.addEventListener('click', () => showStation(f));
      li.append(b);
      return li;
    }));
  };

  // 1) Line filter: a server-side definitionExpression, so the map and the lists agree.
  $('lineFilter').addEventListener('change', e => {
    currentLine = e.target.value;
    stations.definitionExpression = currentLine
      ? `LINE = '${currentLine}' OR LINE LIKE '${currentLine}/%' OR LINE LIKE '%/${currentLine}'`
      : null;
    mapEl.closePopup();
    setStatus(baseStatus());
    runSearch();
  });

  // 2) Station search by name (respects the line filter).
  const search = $('search');
  const runSearch = () => {
    const q = search.value.trim().toLowerCase();
    if (!q) { resultsList.replaceChildren(); return; }
    const hits = visible().filter(f => f.attributes.STATION.toLowerCase().includes(q)).slice(0, 8);
    if (!hits.length) {
      const li = document.createElement('li');
      li.className = 'empty';
      li.textContent = 'No station matches that name on this line.';
      resultsList.replaceChildren(li);
      return;
    }
    renderResults(hits);
  };
  search.addEventListener('input', runSearch);
  search.addEventListener('keydown', e => {
    if (e.key === 'Enter') {
      const first = resultsList.querySelector('button');
      if (first) first.click();
    }
  });

  // 3) Stations near me: browser geolocation (needs https, which Vercel provides).
  const km = (lat1, lon1, lat2, lon2) => {
    const r = Math.PI / 180, R = 6371;
    const dLat = (lat2 - lat1) * r, dLon = (lon2 - lon1) * r;
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(a));
  };
  $('nearMe').addEventListener('click', () => {
    if (!('geolocation' in navigator)) { setStatus('This browser cannot share a location.'); return; }
    setStatus('Finding your location…');
    navigator.geolocation.getCurrentPosition(pos => {
      const { latitude: lat, longitude: lon } = pos.coords;
      const here = { type: 'point', latitude: lat, longitude: lon };
      youLayer.removeAll();
      youLayer.add(new Graphic({
        geometry: here,
        symbol: { type: 'simple-marker', style: 'circle', size: 14, color: '#1a73e8', outline: { color: '#ffffff', width: 3 } }
      }));
      const nearest = visible()
        .map(f => ({ f, d: km(lat, lon, f.geometry.latitude, f.geometry.longitude) }))
        .sort((a, b) => a.d - b.d).slice(0, 5);
      search.value = '';
      if (isPhone()) setPanel(true);
      const dist = new Map(nearest.map(({ f, d }) => [f, d]));
      renderResults(nearest.map(n => n.f), f => ` (${dist.get(f).toFixed(1)} km)`);
      if (nearest[0].d > 50) {
        setStatus(`You are about ${Math.round(nearest[0].d)} km from the nearest LA rail station. The five closest are listed.`);
        mapEl.goTo(nearest.map(n => n.f.geometry));
      } else {
        setStatus(`The five closest stations are listed. Nearest: ${nearest[0].f.attributes.STATION}, ${nearest[0].d.toFixed(1)} km away (straight line).`);
        mapEl.goTo([here, ...nearest.map(n => n.f.geometry)]);
      }
    }, err => {
      setStatus(err.code === 1
        ? 'Location permission was declined. You can still filter and search.'
        : 'Your location could not be found. Try again, or use search.');
    }, { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 });
  });

  if (isPhone()) setPanel(false);
} catch (error) {
  clearTimeout(slowTimer);
  setStatus('The map or station service could not load. Check your connection and reload.');
  console.error('Map initialization failed:', error);
}
