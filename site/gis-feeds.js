/* Copyright (c) 2026 Christopher Brown. All rights reserved. Proprietary and confidential. */
/* Ping Alert — Dynamic Base GIS Layer & Feed Ingestion Engine
   Supports: ArcGIS REST (FeatureServer / MapServer), WebEOC / CAP GeoJSON, OGC WMS, Local GeoJSON / KML Upload.
   Multi-engine rendering: Leaflet (L.geoJSON / L.tileLayer.wms), Google Maps 2D (google.maps.Data / ImageMapType),
   and Offline Tactical Vector SVG (projected GeoJSON coordinates + interactive popups). */

(function (global) {
  'use strict';

  const STORAGE_KEY = 'ping-alert-gis-feeds-v1';
  const MAP_SETTINGS_STORAGE_KEY = 'ping-alert-map-settings-v1';
  const MAX_PERSIST_BYTES = 1800000; // ~1.8 MB safe cap inside localStorage
  const FETCH_TIMEOUT_MS = 9000;

  const FEED_TYPE_META = {
    arcgis:  {
      label: 'ArcGIS REST (FeatureServer / MapServer)',
      badge: 'ArcGIS REST',
      defaultColor: '#0284C7',
      urlPlaceholder: 'https://host/arcgis/rest/services/.../FeatureServer/0',
      urlHint: 'FeatureServer / MapServer URLs automatically query GeoJSON (/query?where=1%3D1&outFields=*&f=geojson) unless Tile Overlay is selected.',
      needsUrl: true,
      needsWmsLayers: false,
      needsFile: false,
      hasIngestMode: true
    },
    webeoc:  {
      label: 'WebEOC / CAP GeoJSON Feed',
      badge: 'WebEOC / CAP',
      defaultColor: '#DC2626',
      urlPlaceholder: 'https://api.weather.gov/alerts/active?point=33.9744,-98.5084 or /sample-incidents.json',
      urlHint: 'Accepts GeoJSON FeatureCollections (including NWS CAP) or WebEOC incident JSON arrays with lat/lng coordinates.',
      needsUrl: true,
      needsWmsLayers: false,
      needsFile: false,
      hasIngestMode: false
    },
    wms:     {
      label: 'OGC WMS Layer',
      badge: 'OGC WMS',
      defaultColor: '#7C3AED',
      urlPlaceholder: 'https://mesonet.agron.iastate.edu/cgi-bin/wms/nexrad/n0r.cgi',
      urlHint: 'Enter the OGC WMS base endpoint URL and specify the LAYERS parameter below.',
      needsUrl: true,
      needsWmsLayers: true,
      needsFile: false,
      hasIngestMode: false
    },
    geojson: {
      label: 'GeoJSON / KML URL',
      badge: 'GeoJSON / KML',
      defaultColor: '#0D9488',
      urlPlaceholder: 'https://example.mil/gis/sheppard-shelters.geojson or /layer.kml',
      urlHint: 'Direct HTTP(S) or relative URL returning GeoJSON (.geojson / .json) or KML (.kml).',
      needsUrl: true,
      needsWmsLayers: false,
      needsFile: false,
      hasIngestMode: false
    },
    file:    {
      label: 'Local File Upload (.geojson / .json / .kml)',
      badge: 'Uploaded File',
      defaultColor: '#059669',
      urlPlaceholder: '',
      urlHint: 'Upload a local GeoJSON (.geojson, .json) or KML (.kml) file parsed directly in the browser.',
      needsUrl: false,
      needsWmsLayers: false,
      needsFile: true,
      hasIngestMode: false
    }
  };

  const INGEST_MODE_OPTIONS = [
    { value: 'geojson', label: 'Feature Query (GeoJSON / Interactive Popups)' },
    { value: 'tile', label: 'MapServer Tile Overlay ({z}/{y}/{x})' }
  ];

  function typeLabel(type) {
    return (FEED_TYPE_META[type] && FEED_TYPE_META[type].label) ? FEED_TYPE_META[type].label : String(type || 'Unknown');
  }

  function typeBadge(type) {
    return (FEED_TYPE_META[type] && FEED_TYPE_META[type].badge) ? FEED_TYPE_META[type].badge : typeLabel(type);
  }

  function getFeedTypeOptions() {
    return Object.keys(FEED_TYPE_META).map(k => ({
      value: k,
      label: FEED_TYPE_META[k].label,
      badge: FEED_TYPE_META[k].badge,
      defaultColor: FEED_TYPE_META[k].defaultColor,
      urlPlaceholder: FEED_TYPE_META[k].urlPlaceholder,
      urlHint: FEED_TYPE_META[k].urlHint,
      needsUrl: !!FEED_TYPE_META[k].needsUrl,
      needsWmsLayers: !!FEED_TYPE_META[k].needsWmsLayers,
      needsFile: !!FEED_TYPE_META[k].needsFile,
      hasIngestMode: !!FEED_TYPE_META[k].hasIngestMode
    }));
  }

  function getIngestModeOptions() {
    return INGEST_MODE_OPTIONS.map(o => ({ ...o }));
  }

  function getFeedDefaultPrefs() {
    let interval = '60';
    let opacity = 0.90;
    try {
      let ms = null;
      if (global.MapSettings && typeof global.MapSettings.get === 'function') {
        ms = global.MapSettings.get();
      } else {
        const raw = global.localStorage.getItem(MAP_SETTINGS_STORAGE_KEY);
        if (raw) ms = JSON.parse(raw);
      }
      if (ms && typeof ms === 'object') {
        if (['manual', '30', '60', '300'].includes(String(ms.defaultFeedInterval))) {
          interval = String(ms.defaultFeedInterval);
        }
        const opPct = Number(ms.defaultFeedOpacity);
        if (Number.isFinite(opPct) && opPct >= 10 && opPct <= 100) {
          opacity = Number((opPct / 100).toFixed(2));
        }
      }
    } catch (_) {}
    return { interval, opacity };
  }

  function escHtml(s) {
    return String(s === null || s === undefined ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function nowZuluStamp() {
    const d = new Date();
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const dd = String(d.getUTCDate()).padStart(2, '0');
    const mon = months[d.getUTCMonth()];
    const yyyy = d.getUTCFullYear();
    const hh = String(d.getUTCHours()).padStart(2, '0');
    const mm = String(d.getUTCMinutes()).padStart(2, '0');
    const ss = String(d.getUTCSeconds()).padStart(2, '0');
    return `${dd} ${mon} ${yyyy} ${hh}${mm}:${ss}Z`;
  }

  function isSafeFeedUrl(raw) {
    if (!raw || typeof raw !== 'string') return false;
    const s = raw.trim();
    if (!s) return false;
    if (/^\s*(javascript|vbscript|file):/i.test(s)) return false;
    if (s.startsWith('/') || s.startsWith('./') || s.startsWith('../')) return true;
    try {
      const u = new URL(s, global.location ? global.location.href : 'http://localhost/');
      return u.protocol === 'http:' || u.protocol === 'https:' || u.protocol === 'data:';
    } catch (_) {
      return false;
    }
  }

  /* =========================================================================
     Surveyed Sheppard AFB Fallback Samples (All strictly on-base, NEVER on runway)
     ========================================================================= */
  function buildSampleFacilitiesGeoJson() {
    const z = nowZuluStamp();
    return {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          id: 'SAF-FAC-420',
          geometry: { type: 'Point', coordinates: [-98.5084, 33.9744] },
          properties: {
            Facility_Name: 'Wing HQ (Bldg 400) — 82 TRW Command Post & Wing Ops',
            Building: 'Wing HQ (Bldg 400)',
            Type: 'Command & Control / Hardened EOC',
            Capacity: '185 personnel',
            Status: 'Operational — 24/7 Watch',
            Backup_Power: 'Dual Diesel Gen (72-hr)',
            Updated_Zulu: z
          }
        },
        {
          type: 'Feature',
          id: 'SAF-FAC-1200',
          geometry: { type: 'Point', coordinates: [-98.509259, 33.973109] },
          properties: {
            Facility_Name: '82 MDG Medical Clinic & Triage Shelter',
            Building: 'Bldg 1200',
            Type: 'Medical / Triage',
            Capacity: '240 beds / triage bays',
            Status: 'Nominal — Trauma Ready',
            Backup_Power: 'Hospital UPS + Generator',
            Updated_Zulu: z
          }
        },
        {
          type: 'Feature',
          id: 'SAF-FAC-920',
          geometry: { type: 'Point', coordinates: [-98.510124, 33.974475] },
          properties: {
            Facility_Name: 'Building 920 — Student Dormitory Tornado Shelter',
            Building: 'Bldg 920',
            Type: 'Hardened Tornado Shelter',
            Capacity: '950 trainees',
            Status: 'Shelter Ready — Inspected',
            Backup_Power: 'Emergency Lighting Active',
            Updated_Zulu: z
          }
        },
        {
          type: 'Feature',
          id: 'SAF-FAC-1900',
          geometry: { type: 'Point', coordinates: [-98.509470, 33.978960] },
          properties: {
            Facility_Name: 'Building 1900 — Technical Training Primary Shelter',
            Building: 'Bldg 1900',
            Type: 'Severe Weather Shelter',
            Capacity: '620 personnel',
            Status: 'Open — Green',
            Backup_Power: 'Battery Bank',
            Updated_Zulu: z
          }
        },
        {
          type: 'Feature',
          id: 'SAF-FAC-2100',
          geometry: { type: 'Point', coordinates: [-98.507540, 33.980020] },
          properties: {
            Facility_Name: 'Building 2100 — Maintenance Training & Assembly Shelter',
            Building: 'Bldg 2100',
            Type: 'Assembly / Shelter',
            Capacity: '540 personnel',
            Status: 'Open — Green',
            Backup_Power: 'Standby Generator',
            Updated_Zulu: z
          }
        },
        {
          type: 'Feature',
          id: 'SAF-GATE-NORTH',
          geometry: { type: 'Point', coordinates: [-98.515440, 33.982440] },
          properties: {
            Facility_Name: 'North Gate Entry Control Point (Missile Rd)',
            Building: 'ECP-1',
            Type: 'Security Forces Gate',
            Capacity: '2 Inbound / 2 Outbound Lanes',
            Status: 'Open — FPCON BRAVO',
            Assigned_Unit: '82 SFS BDOC',
            Updated_Zulu: z
          }
        },
        {
          type: 'Feature',
          id: 'SAF-GATE-MAIN',
          geometry: { type: 'Point', coordinates: [-98.512290, 33.963870] },
          properties: {
            Facility_Name: 'Main Gate Entry Control Point (Sheppard Access Rd)',
            Building: 'ECP-2',
            Type: 'Security Forces Gate',
            Capacity: '3 Inbound / 2 Outbound Lanes',
            Status: 'Open — FPCON BRAVO',
            Assigned_Unit: '82 SFS BDOC',
            Updated_Zulu: z
          }
        },
        {
          type: 'Feature',
          id: 'SAF-GATE-CLINIC',
          geometry: { type: 'Point', coordinates: [-98.518280, 33.978470] },
          properties: {
            Facility_Name: 'Clinic Gate Entry Control Point (9th Avenue)',
            Building: 'ECP-3',
            Type: 'Security Forces Gate',
            Capacity: '1 Inbound / 1 Outbound Lane',
            Status: 'Restricted — Peak Hours / Medical',
            Assigned_Unit: '82 SFS BDOC',
            Updated_Zulu: z
          }
        }
      ]
    };
  }

  function buildSampleWebEocGeoJson() {
    const z = nowZuluStamp();
    return {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          id: 'WEBEOC-INC-4101',
          geometry: {
            type: 'LineString',
            coordinates: [
              [-98.515440, 33.982440],
              [-98.513800, 33.981400],
              [-98.511900, 33.980350]
            ]
          },
          properties: {
            Incident_ID: 'WEOC-26-4101',
            Board: 'Road Closures & Gate Status',
            Title: 'Missile Road Single-Lane Utility Work (North Gate Approach)',
            Severity: 'Advisory (Amber)',
            Status: 'Active — Escort & Flag Control',
            Road_Or_Facility: 'Missile Rd (ECP-1 to Bldg 2100)',
            Assigned_Unit: '82 CES / 82 SFS',
            Updated_Zulu: z
          }
        },
        {
          type: 'Feature',
          id: 'WEBEOC-INC-4102',
          geometry: { type: 'Point', coordinates: [-98.512290, 33.964420] },
          properties: {
            Incident_ID: 'WEOC-26-4102',
            Board: 'Gate Operations',
            Title: 'Main Gate Random Antiterrorism Measure (RAM) Queue — 8 min delay',
            Severity: 'Monitor',
            Status: 'Active — Lane 2 Inspection',
            Road_Or_Facility: 'Main Gate (Sheppard Access Rd)',
            Assigned_Unit: '82 SFS BDOC',
            Updated_Zulu: z
          }
        },
        {
          type: 'Feature',
          id: 'WEBEOC-INC-4103',
          geometry: { type: 'Point', coordinates: [-98.508650, 33.977620] },
          properties: {
            Incident_ID: 'WEOC-26-4103',
            Board: 'Infrastructure & Utilities',
            Title: 'Scheduled Chilled-Water Valve Isolation (Training Campus North)',
            Severity: 'Routine',
            Status: 'In Progress — No Mission Impact',
            Road_Or_Facility: 'Bldg 1900 Utility Vault',
            Assigned_Unit: '82 CES Utilities',
            Updated_Zulu: z
          }
        },
        {
          type: 'Feature',
          id: 'WEBEOC-INC-4104',
          geometry: {
            type: 'Polygon',
            coordinates: [[
              [-98.5162, 33.9766],
              [-98.5136, 33.9766],
              [-98.5136, 33.9748],
              [-98.5162, 33.9748],
              [-98.5162, 33.9766]
            ]]
          },
          properties: {
            Incident_ID: 'WEOC-26-4104',
            Board: 'Active Incidents',
            Title: 'West Motor Pool Staging & HazMat Exercise Cordon',
            Severity: 'Exercise / Controlled',
            Status: 'Active — Safety Officer On Scene',
            Road_Or_Facility: 'West Campus Support Lot',
            Assigned_Unit: '82 CES Fire / EM',
            Updated_Zulu: z
          }
        }
      ]
    };
  }

  function buildSampleNwsFallbackGeoJson() {
    const z = nowZuluStamp();
    return {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          id: 'NWS-CAP-FALLBACK-1',
          geometry: {
            type: 'Polygon',
            coordinates: [[
              [-98.5260, 33.9980],
              [-98.4820, 33.9940],
              [-98.4850, 33.9540],
              [-98.5290, 33.9580],
              [-98.5260, 33.9980]
            ]]
          },
          properties: {
            Event: 'Wind Advisory (Simulated Offline Fallback)',
            Severity: 'Moderate',
            Urgency: 'Expected',
            Area: 'Wichita County / Sheppard AFB, TX',
            Headline: 'Simulated NWS CAP Fallback — 30 kt gusts near Sheppard AFB (live NWS unreachable)',
            Sender: 'NWS Norman OK (Simulated Fallback)',
            Updated_Zulu: z
          }
        }
      ]
    };
  }

  /* =========================================================================
     Parsers & Normalizers (ArcGIS REST / Esri JSON / WebEOC / CAP / GeoJSON / KML)
     ========================================================================= */
  function buildArcGisQueryUrl(rawUrl) {
    const s = String(rawUrl || '').trim();
    if (!s) return '';
    if (/\/query(\?|$)/i.test(s)) {
      if (/[?&]f=/i.test(s)) return s;
      return s + (s.includes('?') ? '&f=geojson' : '?f=geojson');
    }
    const clean = s.replace(/\/+$/, '');
    if (/\/(FeatureServer|MapServer)\/\d+$/i.test(clean)) {
      return `${clean}/query?where=1%3D1&outFields=*&f=geojson`;
    }
    if (/\/(FeatureServer|MapServer)$/i.test(clean)) {
      return `${clean}/0/query?where=1%3D1&outFields=*&f=geojson`;
    }
    return s;
  }

  function esriGeomToGeoJson(g) {
    if (!g || typeof g !== 'object') return null;
    if (typeof g.x === 'number' && typeof g.y === 'number') {
      // Heuristic: if coordinates look like Web Mercator (abs > 180), convert EPSG:3857 -> WGS84
      if (Math.abs(g.x) > 180 || Math.abs(g.y) > 90) {
        const lng = (g.x / 20037508.34) * 180;
        const lat = (Math.atan(Math.exp((g.y / 20037508.34) * Math.PI)) * 360) / Math.PI - 90;
        return { type: 'Point', coordinates: [lng, lat] };
      }
      return { type: 'Point', coordinates: [g.x, g.y] };
    }
    const convCoord = (c) => {
      if (!Array.isArray(c) || c.length < 2) return null;
      const x = Number(c[0]), y = Number(c[1]);
      if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
      if (Math.abs(x) > 180 || Math.abs(y) > 90) {
        const lng = (x / 20037508.34) * 180;
        const lat = (Math.atan(Math.exp((y / 20037508.34) * Math.PI)) * 360) / Math.PI - 90;
        return [lng, lat];
      }
      return [x, y];
    };
    if (Array.isArray(g.rings) && g.rings.length) {
      const rings = g.rings.map(r => r.map(convCoord).filter(Boolean)).filter(r => r.length >= 3);
      return rings.length ? { type: 'Polygon', coordinates: rings } : null;
    }
    if (Array.isArray(g.paths) && g.paths.length) {
      const paths = g.paths.map(p => p.map(convCoord).filter(Boolean)).filter(p => p.length >= 2);
      if (paths.length === 1) return { type: 'LineString', coordinates: paths[0] };
      return paths.length > 1 ? { type: 'MultiLineString', coordinates: paths } : null;
    }
    if (Array.isArray(g.points) && g.points.length) {
      const pts = g.points.map(convCoord).filter(Boolean);
      return pts.length ? { type: 'MultiPoint', coordinates: pts } : null;
    }
    return null;
  }

  function extractLatLngFromRecord(rec) {
    if (!rec || typeof rec !== 'object') return null;
    const latKeys = ['lat', 'latitude', 'Lat', 'Latitude', 'LAT', 'LATITUDE', 'y', 'Y'];
    const lngKeys = ['lng', 'lon', 'long', 'longitude', 'Lng', 'Lon', 'Longitude', 'LNG', 'LON', 'LONGITUDE', 'x', 'X'];
    let lat = null, lng = null;
    for (const k of latKeys) {
      if (rec[k] !== undefined && rec[k] !== null && rec[k] !== '') {
        const v = Number(rec[k]);
        if (Number.isFinite(v) && v >= -90 && v <= 90) { lat = v; break; }
      }
    }
    for (const k of lngKeys) {
      if (rec[k] !== undefined && rec[k] !== null && rec[k] !== '') {
        const v = Number(rec[k]);
        if (Number.isFinite(v) && v >= -180 && v <= 180) { lng = v; break; }
      }
    }
    if (lat !== null && lng !== null) return [lng, lat];
    if (rec.location && typeof rec.location === 'object') return extractLatLngFromRecord(rec.location);
    if (rec.coordinates && typeof rec.coordinates === 'object' && !Array.isArray(rec.coordinates)) {
      return extractLatLngFromRecord(rec.coordinates);
    }
    return null;
  }

  function normalizeToFeatureCollection(raw) {
    const plotted = [];
    const advisories = [];

    if (!raw || typeof raw !== 'object') {
      throw new Error('Response is not a valid JSON object or array.');
    }

    // Standard GeoJSON FeatureCollection
    if (raw.type === 'FeatureCollection' && Array.isArray(raw.features)) {
      raw.features.forEach((f, idx) => {
        if (!f || typeof f !== 'object') return;
        const props = (f.properties && typeof f.properties === 'object') ? { ...f.properties } : {};
        let geom = f.geometry || null;
        // NWS CAP fallback: check affected-zone geometry if provided on properties
        if (!geom && props.affectedZoneGeometry && typeof props.affectedZoneGeometry === 'object') {
          geom = props.affectedZoneGeometry;
        } else if (!geom && props.zoneGeometry && typeof props.zoneGeometry === 'object') {
          geom = props.zoneGeometry;
        }
        if (geom && geom.type && geom.coordinates) {
          plotted.push({ type: 'Feature', id: f.id || `feat-${idx}`, geometry: geom, properties: props });
        } else {
          advisories.push({
            id: f.id || `adv-${idx}`,
            title: props.event || props.headline || props.title || props.name || `Advisory #${idx + 1}`,
            severity: props.severity || props.urgency || 'Advisory',
            area: props.areaDesc || props.area || 'Sheppard AFB Area',
            properties: props
          });
        }
      });
      return { fc: { type: 'FeatureCollection', features: plotted }, advisories };
    }

    // Single GeoJSON Feature
    if (raw.type === 'Feature') {
      return normalizeToFeatureCollection({ type: 'FeatureCollection', features: [raw] });
    }

    // Raw GeoJSON Geometry
    if (typeof raw.type === 'string' && Array.isArray(raw.coordinates) &&
        ['Point', 'MultiPoint', 'LineString', 'MultiLineString', 'Polygon', 'MultiPolygon'].includes(raw.type)) {
      return {
        fc: { type: 'FeatureCollection', features: [{ type: 'Feature', id: 'geom-0', geometry: raw, properties: { Geometry: raw.type } }] },
        advisories: []
      };
    }

    // ArcGIS / Esri JSON { features: [{ attributes, geometry }] }
    if (Array.isArray(raw.features) && raw.features.every(f => f && (f.attributes || f.geometry))) {
      if (raw.error && raw.error.message) {
        throw new Error(`ArcGIS REST error: ${raw.error.message}`);
      }
      raw.features.forEach((f, idx) => {
        const geom = f.geometry && f.geometry.type && f.geometry.coordinates ? f.geometry : esriGeomToGeoJson(f.geometry);
        const props = f.properties || f.attributes || {};
        if (geom) {
          plotted.push({ type: 'Feature', id: f.id || props.OBJECTID || props.FID || `esri-${idx}`, geometry: geom, properties: props });
        } else {
          advisories.push({
            id: `esri-adv-${idx}`,
            title: props.name || props.title || props.Name || `Record #${idx + 1}`,
            severity: props.status || 'Record',
            area: '',
            properties: props
          });
        }
      });
      return { fc: { type: 'FeatureCollection', features: plotted }, advisories };
    }

    // ArcGIS REST error payload
    if (raw.error && raw.error.message) {
      throw new Error(`Endpoint error: ${raw.error.message}`);
    }

    // WebEOC-style incident array or wrapped array ({ incidents | records | items | data | rows })
    const arr = Array.isArray(raw)
      ? raw
      : (Array.isArray(raw.incidents) ? raw.incidents
        : (Array.isArray(raw.records) ? raw.records
          : (Array.isArray(raw.items) ? raw.items
            : (Array.isArray(raw.data) ? raw.data
              : (Array.isArray(raw.rows) ? raw.rows : null)))));

    if (arr) {
      arr.forEach((rec, idx) => {
        if (!rec || typeof rec !== 'object') return;
        const coords = extractLatLngFromRecord(rec);
        const props = { ...rec };
        if (coords) {
          plotted.push({
            type: 'Feature',
            id: rec.id || rec.incident_id || rec.Incident_ID || `weoc-${idx}`,
            geometry: { type: 'Point', coordinates: coords },
            properties: props
          });
        } else {
          advisories.push({
            id: rec.id || `weoc-adv-${idx}`,
            title: rec.title || rec.incident || rec.name || rec.event || `Incident #${idx + 1}`,
            severity: rec.severity || rec.priority || 'Incident',
            area: rec.location || rec.area || '',
            properties: props
          });
        }
      });
      return { fc: { type: 'FeatureCollection', features: plotted }, advisories };
    }

    throw new Error('Unrecognized JSON format (expected GeoJSON FeatureCollection, ArcGIS REST JSON, or WebEOC incident array).');
  }

  /* --- Client-Side KML Parser (Placemark Point, LineString, Polygon, MultiGeometry + ExtendedData) --- */
  function parseKmlCoordinates(text) {
    if (!text) return [];
    const tokens = String(text).trim().split(/\s+/).filter(Boolean);
    const out = [];
    for (const tok of tokens) {
      const parts = tok.split(',');
      if (parts.length < 2) continue;
      const lng = parseFloat(parts[0]);
      const lat = parseFloat(parts[1]);
      if (Number.isFinite(lat) && Number.isFinite(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
        out.push([lng, lat]);
      }
    }
    return out;
  }

  function firstChildByLocalName(parent, localName) {
    if (!parent || !parent.childNodes) return null;
    for (let i = 0; i < parent.childNodes.length; i++) {
      const n = parent.childNodes[i];
      if (n.nodeType === 1 && n.localName === localName) return n;
    }
    return null;
  }

  function descendantsByLocalName(root, localName) {
    const out = [];
    const all = root.getElementsByTagName('*');
    for (let i = 0; i < all.length; i++) {
      if (all[i].localName === localName) out.push(all[i]);
    }
    return out;
  }

  function extractKmlGeometries(node) {
    const geoms = [];
    const directPoints = [];
    const directLines = [];
    const directPolys = [];
    const walk = (el) => {
      for (let i = 0; i < el.childNodes.length; i++) {
        const ch = el.childNodes[i];
        if (ch.nodeType !== 1) continue;
        const ln = ch.localName;
        if (ln === 'Point') {
          const cEl = descendantsByLocalName(ch, 'coordinates')[0];
          const pts = parseKmlCoordinates(cEl ? cEl.textContent : '');
          if (pts.length) directPoints.push({ type: 'Point', coordinates: pts[0] });
        } else if (ln === 'LineString') {
          const cEl = descendantsByLocalName(ch, 'coordinates')[0];
          const pts = parseKmlCoordinates(cEl ? cEl.textContent : '');
          if (pts.length >= 2) directLines.push({ type: 'LineString', coordinates: pts });
        } else if (ln === 'Polygon') {
          const outerEl = firstChildByLocalName(ch, 'outerBoundaryIs');
          const outerCoordEl = outerEl ? descendantsByLocalName(outerEl, 'coordinates')[0] : descendantsByLocalName(ch, 'coordinates')[0];
          const outer = parseKmlCoordinates(outerCoordEl ? outerCoordEl.textContent : '');
          if (outer.length >= 3) {
            const first = outer[0], last = outer[outer.length - 1];
            if (first[0] !== last[0] || first[1] !== last[1]) outer.push([first[0], first[1]]);
            const rings = [outer];
            for (let j = 0; j < ch.childNodes.length; j++) {
              const inEl = ch.childNodes[j];
              if (inEl.nodeType === 1 && inEl.localName === 'innerBoundaryIs') {
                const ic = descendantsByLocalName(inEl, 'coordinates')[0];
                const hole = parseKmlCoordinates(ic ? ic.textContent : '');
                if (hole.length >= 3) {
                  if (hole[0][0] !== hole[hole.length - 1][0] || hole[0][1] !== hole[hole.length - 1][1]) hole.push([hole[0][0], hole[0][1]]);
                  rings.push(hole);
                }
              }
            }
            directPolys.push({ type: 'Polygon', coordinates: rings });
          }
        } else if (ln === 'MultiGeometry') {
          walk(ch);
        }
      }
    };
    walk(node);
    geoms.push(...directPoints, ...directLines, ...directPolys);
    return geoms;
  }

  function parseKmlToGeoJson(kmlText) {
    if (!kmlText || !String(kmlText).trim()) {
      throw new Error('KML file is empty.');
    }
    const parser = new DOMParser();
    const doc = parser.parseFromString(String(kmlText), 'text/xml');
    const parseErr = doc.getElementsByTagName('parsererror');
    if (parseErr && parseErr.length > 0) {
      throw new Error('Invalid KML XML syntax.');
    }
    const placemarks = descendantsByLocalName(doc, 'Placemark');
    if (!placemarks.length) {
      throw new Error('No <Placemark> elements found in KML file.');
    }
    const features = [];
    placemarks.forEach((pm, idx) => {
      const nameEl = firstChildByLocalName(pm, 'name');
      const descEl = firstChildByLocalName(pm, 'description');
      const props = {};
      if (nameEl && nameEl.textContent.trim()) props.Name = nameEl.textContent.trim();
      if (descEl && descEl.textContent.trim()) props.Description = descEl.textContent.trim();
      descendantsByLocalName(pm, 'Data').forEach(d => {
        const k = d.getAttribute('name');
        const vEl = firstChildByLocalName(d, 'value');
        if (k && vEl) props[k] = vEl.textContent.trim();
      });
      descendantsByLocalName(pm, 'SimpleData').forEach(sd => {
        const k = sd.getAttribute('name');
        if (k) props[k] = sd.textContent.trim();
      });
      if (!props.Name) props.Name = `Placemark ${idx + 1}`;
      const geoms = extractKmlGeometries(pm);
      geoms.forEach((g, gi) => {
        features.push({
          type: 'Feature',
          id: pm.getAttribute('id') || `kml-${idx}-${gi}`,
          geometry: g,
          properties: { ...props }
        });
      });
    });
    if (!features.length) {
      throw new Error('KML Placemarks contained no valid Point, LineString, or Polygon coordinates.');
    }
    return { type: 'FeatureCollection', features };
  }

  /* =========================================================================
     Default Pre-Wired Feed Catalog
     ========================================================================= */
  function createDefaultFeeds() {
    return [
      {
        id: 'feed-nws-alerts',
        name: 'NWS Weather Alerts (Live CAP/GeoJSON)',
        type: 'webeoc',
        url: 'https://api.weather.gov/alerts/active?point=33.9744,-98.5084',
        wmsLayers: '',
        color: '#D97706',
        builtIn: true,
        fallbackKind: 'nws',
        visible: true,
        opacity: 0.85,
        interval: '60',
        authNote: 'Public NOAA/NWS CAP GeoJSON endpoint (no auth header required)',
        status: 'off',
        statusDetail: 'Toggle on to ingest live NWS CAP feed',
        lastUpdated: null,
        featureCount: 0,
        advisories: [],
        geojson: null
      },
      {
        id: 'feed-nexrad-radar',
        name: 'Live NEXRAD Weather Radar (NOAA / IEM)',
        type: 'wms',
        url: 'https://mesonet.agron.iastate.edu/cgi-bin/wms/nexrad/n0r.cgi',
        wmsLayers: 'nexrad-n0r-900913',
        color: '#0EA5E9',
        builtIn: true,
        fallbackKind: null,
        visible: true,
        opacity: 0.55,
        interval: '300',
        authNote: 'Public NOAA / Iowa Environmental Mesonet NEXRAD base reflectivity WMS (no auth header required)',
        status: 'loading',
        statusDetail: 'Live NEXRAD radar overlay',
        lastUpdated: null,
        featureCount: 0,
        advisories: [],
        geojson: null
      },
      {
        id: 'feed-sheppard-facilities',
        name: 'Sheppard Base GIS — Critical Facilities & Shelters',
        type: 'arcgis',
        url: '',
        wmsLayers: '',
        color: '#0284C7',
        builtIn: true,
        fallbackKind: 'facilities',
        visible: false,
        opacity: 0.90,
        interval: 'manual',
        authNote: 'Surveyed Sheppard AFB fallback sample; enter NIPRNet FeatureServer URL for live sync',
        status: 'off',
        statusDetail: 'ArcGIS FeatureServer feed (surveyed Sheppard AFB sample)',
        lastUpdated: null,
        featureCount: 0,
        advisories: [],
        geojson: null
      },
      {
        id: 'feed-sheppard-webeoc',
        name: 'Sheppard WebEOC — Active Incident & Road Closure Feed',
        type: 'webeoc',
        url: '',
        wmsLayers: '',
        color: '#DC2626',
        builtIn: true,
        fallbackKind: 'webeoc',
        visible: false,
        opacity: 0.90,
        interval: '60',
        authNote: 'Surveyed Sheppard AFB fallback sample; enter WebEOC proxy URL if federated',
        status: 'off',
        statusDetail: 'WebEOC GeoJSON incident & gate-status feed',
        lastUpdated: null,
        featureCount: 0,
        advisories: [],
        geojson: null
      }
    ];
  }

  /* =========================================================================
     Feed Manager Singleton
     ========================================================================= */
  let feeds = [];
  let panelOpen = false;
  let hostApi = null; // Wired from console.html
  const pollTimers = new Map();
  const changeListeners = new Set();

  // Per-engine layer references
  const leafletLayers = new Map();       // feedId -> L.Layer
  const gmapsDataLayers = new Map();     // feedId -> google.maps.Data
  const gmapsWmsOverlays = new Map();    // feedId -> google.maps.ImageMapType
  let gmapsInfoWindow = null;
  let activeVectorPopup = null;          // { feedId, featureIdx, lat, lng }
  const renderedCountByFeed = new Map(); // feedId -> count

  function serializeFeedSummary(f) {
    return {
      id: f.id,
      name: f.name,
      type: f.type,
      typeLabel: typeLabel(f.type),
      typeBadge: typeBadge(f.type),
      url: f.url || '',
      wmsLayers: f.wmsLayers || '',
      fileName: f.fileName || '',
      ingestMode: f.arcgisMode === 'tile' ? 'tile' : 'geojson',
      color: f.color || (FEED_TYPE_META[f.type] ? FEED_TYPE_META[f.type].defaultColor : '#0284C7'),
      builtIn: !!f.builtIn,
      fallbackKind: f.fallbackKind || null,
      visible: !!f.visible,
      opacity: typeof f.opacity === 'number' ? f.opacity : 0.85,
      interval: f.interval || 'manual',
      authNote: f.authNote || '',
      status: f.status || 'off',
      statusDetail: f.statusDetail || '',
      lastUpdated: f.lastUpdated || null,
      featureCount: f.featureCount || 0,
      advisoryCount: Array.isArray(f.advisories) ? f.advisories.length : 0,
      renderedCount: renderedCountByFeed.get(f.id) || 0,
      hasGeoJson: !!(f.geojson && Array.isArray(f.geojson.features) && f.geojson.features.length > 0)
    };
  }

  function listFeeds() {
    return feeds.map(serializeFeedSummary);
  }

  function getFeed(feedId) {
    const f = feeds.find(x => x.id === feedId);
    return f ? serializeFeedSummary(f) : null;
  }

  function notifyChange(reason) {
    const snapshot = listFeeds();
    changeListeners.forEach(cb => {
      try { cb(snapshot, reason || 'change'); } catch (_) {}
    });
    try {
      if (typeof global.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
        global.dispatchEvent(new CustomEvent('pa-gis-feeds-changed', {
          detail: { feeds: snapshot, reason: reason || 'change' }
        }));
      }
    } catch (_) {}
  }

  function onChange(cb) {
    if (typeof cb !== 'function') return () => {};
    changeListeners.add(cb);
    return () => changeListeners.delete(cb);
  }

  function loadPersistedFeeds() {
    const defaults = createDefaultFeeds();
    try {
      const raw = global.localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        feeds = defaults;
        return;
      }
      const saved = JSON.parse(raw);
      if (!saved || !Array.isArray(saved.feeds)) {
        feeds = defaults;
        return;
      }
      const savedMap = new Map();
      saved.feeds.forEach(s => { if (s && s.id) savedMap.set(s.id, s); });

      const savedVersion = Number(saved.version) || 1;
      const merged = defaults.map(def => {
        const s = savedMap.get(def.id);
        if (!s) return def;
        // One-time upgrade: weather feeds become default-on for catalogs saved before this release.
        const migrateWeatherOn = savedVersion < 2 && (def.id === 'feed-nws-alerts' || def.id === 'feed-nexrad-radar');
        return {
          ...def,
          name: (typeof s.name === 'string' && s.name.trim()) ? s.name.trim() : def.name,
          url: (typeof s.url === 'string') ? s.url : def.url,
          color: (typeof s.color === 'string' && s.color.trim()) ? s.color.trim() : def.color,
          authNote: (typeof s.authNote === 'string') ? s.authNote : (def.authNote || ''),
          visible: migrateWeatherOn ? true : !!s.visible,
          opacity: typeof s.opacity === 'number' ? Math.max(0, Math.min(1, s.opacity)) : def.opacity,
          interval: ['manual', '30', '60', '300'].includes(String(s.interval)) ? String(s.interval) : def.interval
        };
      });

      saved.feeds.forEach(s => {
        if (!s || !s.id || s.builtIn || merged.some(m => m.id === s.id)) return;
        merged.push({
          id: String(s.id),
          name: String(s.name || 'Custom Feed'),
          type: FEED_TYPE_META[s.type] ? s.type : 'webeoc',
          url: String(s.url || ''),
          wmsLayers: String(s.wmsLayers || ''),
          fileName: String(s.fileName || ''),
          arcgisMode: (s.arcgisMode === 'tile' || s.ingestMode === 'tile') ? 'tile' : 'geojson',
          color: String(s.color || (FEED_TYPE_META[s.type] ? FEED_TYPE_META[s.type].defaultColor : '#0284C7')),
          authNote: String(s.authNote || ''),
          builtIn: false,
          fallbackKind: null,
          visible: !!s.visible,
          opacity: typeof s.opacity === 'number' ? Math.max(0, Math.min(1, s.opacity)) : 0.85,
          interval: ['manual', '30', '60', '300'].includes(String(s.interval)) ? String(s.interval) : 'manual',
          status: s.type === 'file' && s.geojson ? 'live' : 'off',
          statusDetail: s.type === 'file' && s.geojson ? `Uploaded ${s.fileName || 'file'}` : 'Pending refresh',
          lastUpdated: s.lastUpdated || null,
          featureCount: s.geojson && Array.isArray(s.geojson.features) ? s.geojson.features.length : 0,
          advisories: Array.isArray(s.advisories) ? s.advisories : [],
          geojson: s.geojson || null
        });
      });

      feeds = merged;
    } catch (_) {
      feeds = defaults;
    }
  }

  function persistFeeds() {
    try {
      const serializable = feeds.map(f => ({
        id: f.id,
        name: f.name,
        type: f.type,
        url: f.url || '',
        wmsLayers: f.wmsLayers || '',
        fileName: f.fileName || '',
        arcgisMode: f.arcgisMode || 'geojson',
        color: f.color,
        authNote: f.authNote || '',
        builtIn: !!f.builtIn,
        visible: !!f.visible,
        opacity: f.opacity,
        interval: f.interval,
        lastUpdated: f.lastUpdated || null,
        // Persist uploaded file GeoJSON (within safe size limit) so local uploads survive reload
        geojson: f.type === 'file' ? f.geojson : null
      }));
      let json = JSON.stringify({ version: 2, feeds: serializable });
      if (json.length > MAX_PERSIST_BYTES) {
        const trimmed = serializable.map(item => {
          if (item.type === 'file' && item.geojson && JSON.stringify(item.geojson).length > 350000) {
            return { ...item, geojson: null };
          }
          return item;
        });
        json = JSON.stringify({ version: 2, feeds: trimmed });
      }
      global.localStorage.setItem(STORAGE_KEY, json);
    } catch (_) {
      // Ignore storage quota errors gracefully
    }
  }

  /* =========================================================================
     Fetching & Auto-Refresh Polling
     ========================================================================= */
  async function fetchWithTimeout(url, headers) {
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const tid = ctrl ? setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS) : null;
    try {
      const resp = await fetch(url, {
        method: 'GET',
        headers: headers || {},
        signal: ctrl ? ctrl.signal : undefined
      });
      if (!resp.ok) {
        throw new Error(`HTTP ${resp.status} ${resp.statusText || ''}`.trim());
      }
      return resp;
    } catch (err) {
      if (err && err.name === 'AbortError') throw new Error('Request timed out');
      throw err;
    } finally {
      if (tid) clearTimeout(tid);
    }
  }

  function applyFallbackSample(feed, reason) {
    let fc = null;
    if (feed.fallbackKind === 'facilities') fc = buildSampleFacilitiesGeoJson();
    else if (feed.fallbackKind === 'webeoc') fc = buildSampleWebEocGeoJson();
    else if (feed.fallbackKind === 'nws') fc = buildSampleNwsFallbackGeoJson();
    if (!fc) return false;
    feed.geojson = fc;
    feed.advisories = [];
    feed.featureCount = fc.features.length;
    feed.status = 'fallback';
    feed.statusDetail = reason ? `Simulated Fallback (${reason})` : 'Simulated Fallback — Surveyed Sheppard AFB sample';
    feed.lastUpdated = nowZuluStamp();
    return true;
  }

  async function refreshFeed(feedId) {
    const feed = feeds.find(f => f.id === feedId);
    if (!feed) return;

    // Uploaded file feeds do not fetch remotely
    if (feed.type === 'file') {
      if (feed.geojson && Array.isArray(feed.geojson.features)) {
        feed.featureCount = feed.geojson.features.length;
        feed.status = 'live';
        feed.statusDetail = `Loaded ${feed.fileName || 'local file'}`;
        feed.lastUpdated = nowZuluStamp();
      } else {
        feed.status = 'error';
        feed.statusDetail = 'No uploaded geometry in memory (re-upload file)';
        feed.featureCount = 0;
      }
      persistFeeds();
      syncAllFeedsToMap();
      renderFeedsUi();
      notifyChange('refresh');
      return;
    }

    // OGC WMS layers or ArcGIS tile overlays render directly as tile layers
    if (feed.type === 'wms' || (feed.type === 'arcgis' && feed.arcgisMode === 'tile')) {
      if (!isSafeFeedUrl(feed.url)) {
        feed.status = 'error';
        feed.statusDetail = 'Invalid overlay URL';
      } else if (feed.type === 'wms') {
        feed.wmsTileLoaded = 0;
        feed.wmsTileError = 0;
        const eng = hostApi ? hostApi.getEngine() : 'vector';
        feed.status = eng === 'vector' ? 'off' : 'loading';
        feed.statusDetail = eng === 'vector'
          ? 'WMS needs tile map — switch basemap to Map, Satellite, or Hybrid.'
          : `Requesting WMS tiles (${feed.wmsLayers || 'default'})…`;
        feed.lastUpdated = nowZuluStamp();
      } else {
        feed.status = 'live';
        feed.statusDetail = 'ArcGIS MapServer tile overlay';
        feed.lastUpdated = nowZuluStamp();
      }
      persistFeeds();
      syncAllFeedsToMap();
      renderFeedsUi();
      notifyChange('refresh');
      return;
    }

    // Built-in sample-backed ArcGIS / WebEOC feeds without a live external URL
    if (!feed.url || !feed.url.trim()) {
      if (feed.builtIn && feed.fallbackKind) {
        applyFallbackSample(feed, '');
      } else {
        feed.status = 'error';
        feed.statusDetail = 'Feed URL is empty';
      }
      persistFeeds();
      syncAllFeedsToMap();
      renderFeedsUi();
      notifyChange('refresh');
      return;
    }

    // Live HTTP fetch
    feed.status = 'loading';
    feed.statusDetail = 'Fetching live feed…';
    renderFeedsUi();
    notifyChange('refresh-start');

    try {
      const targetUrl = feed.type === 'arcgis' ? buildArcGisQueryUrl(feed.url) : feed.url.trim();
      const headers = {};
      if (feed.type === 'webeoc' && /api\.weather\.gov/i.test(targetUrl)) {
        headers['Accept'] = 'application/geo+json, application/json';
      } else if (feed.type === 'geojson') {
        headers['Accept'] = 'application/geo+json, application/json, application/vnd.google-earth.kml+xml, application/xml, text/xml, text/plain, */*';
      } else {
        headers['Accept'] = 'application/geo+json, application/json, text/plain, */*';
      }
      const resp = await fetchWithTimeout(targetUrl, headers);
      const text = await resp.text();
      let fc, advisories = [];
      if (feed.type === 'geojson' && (/\.kml(\?|$)/i.test(targetUrl) || text.trim().startsWith('<'))) {
        fc = parseKmlToGeoJson(text);
      } else {
        let parsed;
        try {
          parsed = JSON.parse(text);
        } catch (_) {
          throw new Error('Endpoint did not return valid JSON / GeoJSON');
        }
        const norm = normalizeToFeatureCollection(parsed);
        fc = norm.fc;
        advisories = norm.advisories;
      }
      feed.geojson = fc;
      feed.advisories = advisories;
      feed.featureCount = fc.features.length;
      feed.lastUpdated = nowZuluStamp();
      feed.status = 'live';
      if (feed.id === 'feed-nws-alerts' && fc.features.length === 0 && advisories.length === 0) {
        feed.statusDetail = 'Live — 0 active alerts';
      } else if (advisories.length > 0 && fc.features.length === 0) {
        feed.statusDetail = `Live — ${advisories.length} non-plotted advisory${advisories.length === 1 ? '' : 's'}`;
      } else if (advisories.length > 0) {
        feed.statusDetail = `Live — ${fc.features.length} plotted, ${advisories.length} non-plotted`;
      } else {
        feed.statusDetail = `Live — ${fc.features.length} feature${fc.features.length === 1 ? '' : 's'}`;
      }
    } catch (err) {
      const reason = (err && err.message) ? String(err.message) : 'Network/CORS error';
      if (feed.builtIn && feed.fallbackKind) {
        applyFallbackSample(feed, 'live unreachable');
      } else {
        feed.status = 'error';
        feed.statusDetail = `Error: ${reason}`;
        feed.lastUpdated = nowZuluStamp();
        feed.featureCount = 0;
        feed.geojson = null;
        feed.advisories = [];
      }
    }

    persistFeeds();
    syncAllFeedsToMap();
    renderFeedsUi();
    notifyChange('refresh');
  }

  function schedulePollForFeed(feed) {
    if (pollTimers.has(feed.id)) {
      clearInterval(pollTimers.get(feed.id));
      pollTimers.delete(feed.id);
    }
    if (!feed.visible || feed.interval === 'manual' || feed.type === 'file') return;
    const sec = parseInt(feed.interval, 10);
    if (!Number.isFinite(sec) || sec <= 0) return;
    const tid = setInterval(() => {
      const current = feeds.find(x => x.id === feed.id);
      if (!current || !current.visible) {
        clearInterval(tid);
        pollTimers.delete(feed.id);
        return;
      }
      refreshFeed(feed.id);
    }, sec * 1000);
    pollTimers.set(feed.id, tid);
  }

  function syncAllPollTimers() {
    // Clear timers for removed feeds
    for (const [fid, tid] of pollTimers.entries()) {
      if (!feeds.some(f => f.id === fid)) {
        clearInterval(tid);
        pollTimers.delete(fid);
      }
    }
    feeds.forEach(schedulePollForFeed);
  }

  /* =========================================================================
     Popup HTML Builder (HTML-Escaped Layer Name + Attributes)
     ========================================================================= */
  function buildPopupHtml(feed, feature) {
    const props = (feature && feature.properties && typeof feature.properties === 'object') ? feature.properties : {};
    const title = props.Facility_Name || props.Title || props.Event || props.Name || props.name || props.title || props.headline || 'Feature Details';
    const entries = Object.entries(props).filter(([k, v]) => {
      if (v === null || v === undefined || v === '') return false;
      if (typeof v === 'object') return false;
      if (k.startsWith('@') || k === 'affectedZones' || k === 'references') return false;
      return true;
    }).slice(0, 12);

    const rows = entries.map(([k, v]) => {
      const label = k.replace(/_/g, ' ');
      const val = String(v).length > 180 ? String(v).slice(0, 177) + '…' : String(v);
      return `<tr><th>${escHtml(label)}</th><td>${escHtml(val)}</td></tr>`;
    }).join('');

    return `
      <div class="gis-feed-popup-content" data-gis-feed-popup="1" data-gis-feed-id="${escHtml(feed.id)}">
        <div class="gis-feed-popup-layer" style="border-left:3px solid ${escHtml(feed.color)};padding-left:6px;">
          ${escHtml(feed.name)}
        </div>
        <div class="gis-feed-popup-title">${escHtml(title)}</div>
        ${rows ? `<table class="gis-feed-popup-tbl"><tbody>${rows}</tbody></table>` : '<div style="font-size:12px;color:var(--ink-muted);">No additional attributes.</div>'}
      </div>
    `;
  }

  function hideVectorPopup() {
    activeVectorPopup = null;
    const el = document.getElementById('gis-feed-popup');
    if (el) el.remove();
  }

  function showVectorPopupAt(feed, feature, featureIdx, lat, lng) {
    const wrap = document.getElementById('gis-canvas-wrap');
    if (!wrap || !hostApi) return;
    hideVectorPopup();
    activeVectorPopup = { feedId: feed.id, featureIdx, lat, lng };
    const pt = hostApi.project(lat, lng);
    const pop = document.createElement('div');
    pop.id = 'gis-feed-popup';
    pop.className = 'gis-feed-dom-popup';
    pop.setAttribute('role', 'dialog');
    pop.setAttribute('aria-label', `${feed.name} feature details`);
    pop.innerHTML = `
      <button type="button" class="gis-feed-dom-popup-close" aria-label="Close feature details">×</button>
      ${buildPopupHtml(feed, feature)}
    `;
    const w = wrap.clientWidth || 700;
    const h = wrap.clientHeight || 500;
    const panelEl = document.getElementById('gis-feeds-panel');
    let maxRight = w - 308;
    if (panelOpen && panelEl && !panelEl.hidden) {
      const wrapR = wrap.getBoundingClientRect();
      const panR = panelEl.getBoundingClientRect();
      if (panR.width > 0) {
        maxRight = Math.max(12, Math.min(maxRight, (panR.left - wrapR.left) - 308));
      }
    }
    const left = Math.max(12, Math.min(maxRight, pt.x - 140));
    const top = Math.max(58, Math.min(h - 200, pt.y - 160));
    pop.style.left = `${Math.round(left)}px`;
    pop.style.top = `${Math.round(top)}px`;
    wrap.appendChild(pop);
    const closeBtn = pop.querySelector('.gis-feed-dom-popup-close');
    if (closeBtn) closeBtn.addEventListener('click', hideVectorPopup);
  }

  function featureAnchorLatLng(feature) {
    if (!feature || !feature.geometry) return null;
    const g = feature.geometry;
    if (g.type === 'Point' && Array.isArray(g.coordinates)) {
      return { lat: g.coordinates[1], lng: g.coordinates[0] };
    }
    if (g.type === 'LineString' && Array.isArray(g.coordinates) && g.coordinates.length) {
      const mid = g.coordinates[Math.floor(g.coordinates.length / 2)];
      return { lat: mid[1], lng: mid[0] };
    }
    if (g.type === 'Polygon' && Array.isArray(g.coordinates) && g.coordinates[0] && g.coordinates[0].length) {
      const ring = g.coordinates[0];
      let la = 0, lo = 0;
      ring.forEach(c => { lo += c[0]; la += c[1]; });
      return { lat: la / ring.length, lng: lo / ring.length };
    }
    if (g.type === 'MultiPoint' && g.coordinates && g.coordinates[0]) {
      return { lat: g.coordinates[0][1], lng: g.coordinates[0][0] };
    }
    if (g.type === 'MultiLineString' && g.coordinates && g.coordinates[0] && g.coordinates[0][0]) {
      return { lat: g.coordinates[0][0][1], lng: g.coordinates[0][0][0] };
    }
    if (g.type === 'MultiPolygon' && g.coordinates && g.coordinates[0] && g.coordinates[0][0] && g.coordinates[0][0][0]) {
      return { lat: g.coordinates[0][0][0][1], lng: g.coordinates[0][0][0][0] };
    }
    return null;
  }

  /* =========================================================================
     High-Contrast Point Marker SVGs & Auto-Framing Beside Open Panel
     ========================================================================= */
  function buildPointMarkerSvg(feedType, color) {
    const c = escHtml(color || '#0284C7');
    if (feedType === 'webeoc') {
      // High-contrast warning diamond with thick white halo and exclamation mark
      return `<svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
        <polygon points="12,1.5 22.5,12 12,22.5 1.5,12" fill="${c}" stroke="#FFFFFF" stroke-width="2.6" stroke-linejoin="round"/>
        <rect x="11" y="7" width="2" height="6.2" rx="1" fill="#FFFFFF"/>
        <circle cx="12" cy="15.8" r="1.3" fill="#FFFFFF"/>
      </svg>`;
    }
    if (feedType === 'file') {
      // High-contrast circle marker with thick white halo and inner ring
      return `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 22 22" aria-hidden="true">
        <circle cx="11" cy="11" r="8.5" fill="${c}" stroke="#FFFFFF" stroke-width="2.6"/>
        <circle cx="11" cy="11" r="3.2" fill="none" stroke="#FFFFFF" stroke-width="2"/>
      </svg>`;
    }
    // ArcGIS REST facility marker: crisp rounded square badge with thick white halo and facility dot
    return `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 22 22" aria-hidden="true">
      <rect x="2.5" y="2.5" width="17" height="17" rx="4.5" fill="${c}" stroke="#FFFFFF" stroke-width="2.6"/>
      <rect x="7.5" y="7.5" width="7" height="7" rx="1.4" fill="#FFFFFF"/>
    </svg>`;
  }

  function collectCoordBounds(coords, acc) {
    if (!Array.isArray(coords) || !coords.length) return;
    if (typeof coords[0] === 'number' && typeof coords[1] === 'number') {
      const lng = coords[0], lat = coords[1];
      if (Number.isFinite(lat) && Number.isFinite(lng)) {
        if (lat < acc.minLat) acc.minLat = lat;
        if (lat > acc.maxLat) acc.maxLat = lat;
        if (lng < acc.minLng) acc.minLng = lng;
        if (lng > acc.maxLng) acc.maxLng = lng;
        acc.count += 1;
      }
      return;
    }
    for (let i = 0; i < coords.length; i++) collectCoordBounds(coords[i], acc);
  }

  function frameFeaturesBesidePanel(force) {
    if (!panelOpen || !hostApi || typeof hostApi.fitBoundsAside !== 'function') return;
    const wrap = document.getElementById('gis-canvas-wrap');
    const panel = document.getElementById('gis-feeds-panel');
    if (!wrap || !panel || panel.hidden) return;
    const wrapR = wrap.getBoundingClientRect();
    const panR = panel.getBoundingClientRect();
    if (panR.width <= 0 || wrapR.width <= 0) return;

    const visibleGeoFeeds = feeds.filter(f => f.visible && f.geojson && Array.isArray(f.geojson.features) && f.geojson.features.length > 0);
    if (!visibleGeoFeeds.length) return;

    // If not forced, check whether any rendered feature center is covered by the panel or outside map bounds
    if (!force) {
      const rendered = [...wrap.querySelectorAll('.gis-feed-feature')];
      if (rendered.length > 0) {
        let occluded = 0;
        for (const el of rendered) {
          const r = el.getBoundingClientRect();
          if (r.width <= 0 && r.height <= 0) continue;
          const cx = r.left + r.width / 2;
          const cy = r.top + r.height / 2;
          const insidePanel = cx >= panR.left - 4 && cx <= panR.right + 4 && cy >= panR.top - 4 && cy <= panR.bottom + 4;
          const outsideMap = cx < wrapR.left + 8 || cx > wrapR.right - 8 || cy < wrapR.top + 8 || cy > wrapR.bottom - 8;
          if (insidePanel || outsideMap) occluded += 1;
        }
        if (occluded === 0) return;
      }
    }

    // Prefer tight base-level feeds if present so a huge county polygon doesn't zoom out too far
    const baseAcc = { minLat: 90, maxLat: -90, minLng: 180, maxLng: -180, count: 0 };
    const allAcc = { minLat: 90, maxLat: -90, minLng: 180, maxLng: -180, count: 0 };
    visibleGeoFeeds.forEach(f => {
      const fAcc = { minLat: 90, maxLat: -90, minLng: 180, maxLng: -180, count: 0 };
      f.geojson.features.forEach(feat => {
        if (feat && feat.geometry && feat.geometry.coordinates) {
          collectCoordBounds(feat.geometry.coordinates, fAcc);
          collectCoordBounds(feat.geometry.coordinates, allAcc);
        }
      });
      if (fAcc.count > 0 && (fAcc.maxLat - fAcc.minLat) < 0.12 && (fAcc.maxLng - fAcc.minLng) < 0.12) {
        if (fAcc.minLat < baseAcc.minLat) baseAcc.minLat = fAcc.minLat;
        if (fAcc.maxLat > baseAcc.maxLat) baseAcc.maxLat = fAcc.maxLat;
        if (fAcc.minLng < baseAcc.minLng) baseAcc.minLng = fAcc.minLng;
        if (fAcc.maxLng > baseAcc.maxLng) baseAcc.maxLng = fAcc.maxLng;
        baseAcc.count += fAcc.count;
      }
    });

    const acc = baseAcc.count > 0 ? baseAcc : allAcc;
    if (acc.count === 0) return;
    const rightPadPx = Math.max(0, wrapR.right - panR.left);
    hostApi.fitBoundsAside(acc.minLat, acc.maxLat, acc.minLng, acc.maxLng, rightPadPx);
  }

  /* =========================================================================
     Engine-Specific Renderers (Leaflet / Google Maps 2D / Offline Vector SVG)
     ========================================================================= */
  function clearLeafletFeeds(leafletInstance) {
    for (const layer of leafletLayers.values()) {
      try {
        if (leafletInstance && leafletInstance.hasLayer(layer)) {
          leafletInstance.removeLayer(layer);
        }
      } catch (_) {}
    }
    leafletLayers.clear();
  }

  function syncLeafletFeeds(leafletInstance, L) {
    if (!leafletInstance || !L) return;
    clearLeafletFeeds(leafletInstance);
    renderedCountByFeed.clear();

    feeds.forEach(feed => {
      if (!feed.visible) return;
      const op = Math.max(0, Math.min(1, Number(feed.opacity)));

      if (feed.type === 'wms' && isSafeFeedUrl(feed.url)) {
        const wms = L.tileLayer.wms(feed.url.trim(), {
          layers: feed.wmsLayers || '',
          format: 'image/png',
          transparent: true,
          opacity: op
        });
        wms.on('tileload', () => {
          feed.wmsTileLoaded = (feed.wmsTileLoaded || 0) + 1;
          if (feed.status !== 'live') {
            feed.status = 'live';
            feed.statusDetail = `Live WMS tiles (${feed.wmsLayers || 'default'})`;
            feed.lastUpdated = nowZuluStamp();
            renderFeedsUi();
          }
        });
        wms.on('tileerror', () => {
          feed.wmsTileError = (feed.wmsTileError || 0) + 1;
          if (!feed.wmsTileLoaded && feed.status !== 'error') {
            feed.status = 'error';
            feed.statusDetail = 'WMS tiles unreachable or blocked (check URL / layer / CORS)';
            feed.lastUpdated = nowZuluStamp();
            renderFeedsUi();
          }
        });
        wms.addTo(leafletInstance);
        leafletLayers.set(feed.id, wms);
        renderedCountByFeed.set(feed.id, 1);
        return;
      }

      if (feed.type === 'arcgis' && feed.arcgisMode === 'tile' && isSafeFeedUrl(feed.url)) {
        const base = feed.url.trim().replace(/\/+$/, '');
        const tpl = base.includes('{z}') ? base : `${base}/tile/{z}/{y}/{x}`;
        const tl = L.tileLayer(tpl, { opacity: op, maxZoom: 19 });
        tl.addTo(leafletInstance);
        leafletLayers.set(feed.id, tl);
        renderedCountByFeed.set(feed.id, 1);
        return;
      }

      if (!feed.geojson || !Array.isArray(feed.geojson.features) || feed.geojson.features.length === 0) {
        renderedCountByFeed.set(feed.id, 0);
        return;
      }

      let count = 0;
      const cls = `gis-feed-feature gis-feed-${feed.id.replace(/[^a-zA-Z0-9_-]/g, '')}`;
      const geoLayer = L.geoJSON(feed.geojson, {
        style: (feature) => {
          const gtype = feature && feature.geometry ? feature.geometry.type : '';
          const isLine = gtype === 'LineString' || gtype === 'MultiLineString';
          return {
            color: feed.color,
            weight: isLine ? 4.5 : 3.2,
            opacity: op,
            fillColor: feed.color,
            fillOpacity: Number((op * 0.36).toFixed(3)),
            className: cls
          };
        },
        pointToLayer: (feature, latlng) => {
          const sz = feed.type === 'webeoc' ? 22 : 20;
          const icon = L.divIcon({
            className: `${cls} gis-feed-point-icon`,
            html: buildPointMarkerSvg(feed.type, feed.color),
            iconSize: [sz, sz],
            iconAnchor: [sz / 2, sz / 2]
          });
          return L.marker(latlng, { icon, opacity: op });
        },
        onEachFeature: (feature, layer) => {
          count += 1;
          layer.on('click', (ev) => {
            try { if (ev && ev.originalEvent) ev.originalEvent.stopPropagation(); } catch (_) {}
            const anchor = (ev && ev.latlng)
              ? { lat: ev.latlng.lat, lng: ev.latlng.lng }
              : featureAnchorLatLng(feature);
            if (anchor) {
              showVectorPopupAt(feed, feature, count - 1, anchor.lat, anchor.lng);
            }
          });
          layer.on('add', () => {
            try {
              const el = layer.getElement && layer.getElement();
              if (el) {
                el.setAttribute('data-gis-feed-id', feed.id);
                el.setAttribute('data-gis-feed-opacity', String(op));
                el.style.cursor = 'pointer';
              }
            } catch (_) {}
          });
        }
      });
      geoLayer.addTo(leafletInstance);
      // Tag DOM elements immediately if already attached
      try {
        geoLayer.eachLayer(l => {
          const el = l.getElement && l.getElement();
          if (el) {
            el.setAttribute('data-gis-feed-id', feed.id);
            el.setAttribute('data-gis-feed-opacity', String(op));
          }
        });
      } catch (_) {}
      leafletLayers.set(feed.id, geoLayer);
      renderedCountByFeed.set(feed.id, count);
    });
  }

  function clearGoogleFeeds(gmapsInstance) {
    for (const dl of gmapsDataLayers.values()) {
      try { dl.setMap(null); } catch (_) {}
    }
    gmapsDataLayers.clear();
    if (gmapsInstance && gmapsInstance.overlayMapTypes) {
      for (const ov of gmapsWmsOverlays.values()) {
        try {
          const arr = gmapsInstance.overlayMapTypes;
          for (let i = arr.getLength() - 1; i >= 0; i--) {
            if (arr.getAt(i) === ov) arr.removeAt(i);
          }
        } catch (_) {}
      }
    }
    gmapsWmsOverlays.clear();
  }

  function tileToMercatorBbox(x, y, z) {
    const origin = 20037508.342789244;
    const res = (2 * origin) / Math.pow(2, z);
    const minx = -origin + x * res;
    const maxx = -origin + (x + 1) * res;
    const maxy = origin - y * res;
    const miny = origin - (y + 1) * res;
    return `${minx},${miny},${maxx},${maxy}`;
  }

  function syncGoogleFeeds(gmapsInstance, gm) {
    if (!gmapsInstance || !gm) return;
    clearGoogleFeeds(gmapsInstance);
    renderedCountByFeed.clear();

    if (!gmapsInfoWindow) {
      gmapsInfoWindow = new gm.InfoWindow({ maxWidth: 330 });
    }

    feeds.forEach(feed => {
      if (!feed.visible) return;
      const op = Math.max(0, Math.min(1, Number(feed.opacity)));

      if (feed.type === 'wms' && isSafeFeedUrl(feed.url)) {
        const wmsType = new gm.ImageMapType({
          name: feed.name,
          tileSize: new gm.Size(256, 256),
          opacity: op,
          getTileUrl: (coord, zoom) => {
            const bbox = tileToMercatorBbox(coord.x, coord.y, zoom);
            const sep = feed.url.includes('?') ? '&' : '?';
            return `${feed.url.trim()}${sep}SERVICE=WMS&REQUEST=GetMap&VERSION=1.1.1&SRS=EPSG:3857&LAYERS=${encodeURIComponent(feed.wmsLayers || '')}&STYLES=&FORMAT=image/png&TRANSPARENT=true&WIDTH=256&HEIGHT=256&BBOX=${bbox}`;
          }
        });
        gmapsInstance.overlayMapTypes.push(wmsType);
        gmapsWmsOverlays.set(feed.id, wmsType);
        renderedCountByFeed.set(feed.id, 1);
        return;
      }

      if (feed.type === 'arcgis' && feed.arcgisMode === 'tile' && isSafeFeedUrl(feed.url)) {
        const base = feed.url.trim().replace(/\/+$/, '');
        const tileType = new gm.ImageMapType({
          name: feed.name,
          tileSize: new gm.Size(256, 256),
          opacity: op,
          getTileUrl: (coord, zoom) => {
            if (base.includes('{z}')) {
              return base.replace('{z}', zoom).replace('{y}', coord.y).replace('{x}', coord.x);
            }
            return `${base}/tile/${zoom}/${coord.y}/${coord.x}`;
          }
        });
        gmapsInstance.overlayMapTypes.push(tileType);
        gmapsWmsOverlays.set(feed.id, tileType);
        renderedCountByFeed.set(feed.id, 1);
        return;
      }

      if (!feed.geojson || !Array.isArray(feed.geojson.features) || feed.geojson.features.length === 0) {
        renderedCountByFeed.set(feed.id, 0);
        return;
      }

      const dataLayer = new gm.Data({ map: gmapsInstance });
      const added = dataLayer.addGeoJson(feed.geojson);
      dataLayer.setStyle(() => ({
        strokeColor: feed.color,
        strokeWeight: 3.5,
        strokeOpacity: op,
        fillColor: feed.color,
        fillOpacity: Number((op * 0.36).toFixed(3)),
        icon: {
          path: gm.SymbolPath.CIRCLE,
          scale: 9,
          fillColor: feed.color,
          fillOpacity: op,
          strokeColor: '#FFFFFF',
          strokeWeight: 2.5,
          strokeOpacity: op
        }
      }));
      dataLayer.addListener('click', (ev) => {
        const props = {};
        if (ev.feature && typeof ev.feature.forEachProperty === 'function') {
          ev.feature.forEachProperty((val, key) => { props[key] = val; });
        }
        gmapsInfoWindow.setContent(buildPopupHtml(feed, { properties: props }));
        if (ev.latLng) gmapsInfoWindow.setPosition(ev.latLng);
        gmapsInfoWindow.open(gmapsInstance);
      });
      gmapsDataLayers.set(feed.id, dataLayer);
      renderedCountByFeed.set(feed.id, Array.isArray(added) ? added.length : feed.geojson.features.length);
    });
  }

  function renderVectorSvgMarkup(projectFn) {
    renderedCountByFeed.clear();
    let html = '';

    feeds.forEach(feed => {
      if (!feed.visible) return;
      if (feed.type === 'wms' || (feed.type === 'arcgis' && feed.arcgisMode === 'tile')) {
        renderedCountByFeed.set(feed.id, 0);
        return;
      }
      if (!feed.geojson || !Array.isArray(feed.geojson.features) || feed.geojson.features.length === 0) {
        renderedCountByFeed.set(feed.id, 0);
        return;
      }

      const op = Math.max(0, Math.min(1, Number(feed.opacity)));
      let count = 0;
      let inner = '';
      const ptsToStr = (coords) => coords.map(c => {
        const p = projectFn(c[1], c[0]);
        return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
      }).join(' ');

      const renderPointSvg = (p, attrs) => {
        const x = p.x, y = p.y;
        const c = escHtml(feed.color);
        if (feed.type === 'webeoc') {
          const dPts = `${x.toFixed(1)},${(y - 9).toFixed(1)} ${(x + 9).toFixed(1)},${y.toFixed(1)} ${x.toFixed(1)},${(y + 9).toFixed(1)} ${(x - 9).toFixed(1)},${y.toFixed(1)}`;
          return `<polygon ${attrs} points="${dPts}" fill="${c}" stroke="#FFFFFF" stroke-width="2.4" stroke-linejoin="round"/>`;
        }
        if (feed.type === 'arcgis') {
          return `<rect ${attrs} x="${(x - 7).toFixed(1)}" y="${(y - 7).toFixed(1)}" width="14" height="14" rx="3.5" fill="${c}" stroke="#FFFFFF" stroke-width="2.4"/>`;
        }
        return `<circle ${attrs} cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="8" fill="${c}" stroke="#FFFFFF" stroke-width="2.4"/>`;
      };

      const renderGeom = (geom, idx) => {
        if (!geom || !geom.type) return;
        const attrs = `class="gis-feed-feature" data-gis-feed-id="${escHtml(feed.id)}" data-gis-feed-idx="${idx}" data-gis-feed-opacity="${op}" style="cursor:pointer;"`;
        if (geom.type === 'Point' && Array.isArray(geom.coordinates)) {
          const p = projectFn(geom.coordinates[1], geom.coordinates[0]);
          inner += renderPointSvg(p, attrs);
          count += 1;
        } else if (geom.type === 'MultiPoint' && Array.isArray(geom.coordinates)) {
          geom.coordinates.forEach(c => {
            const p = projectFn(c[1], c[0]);
            inner += renderPointSvg(p, attrs);
          });
          count += 1;
        } else if (geom.type === 'LineString' && Array.isArray(geom.coordinates)) {
          inner += `<polyline ${attrs} points="${ptsToStr(geom.coordinates)}" fill="none" stroke="${escHtml(feed.color)}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>`;
          count += 1;
        } else if (geom.type === 'MultiLineString' && Array.isArray(geom.coordinates)) {
          geom.coordinates.forEach(line => {
            inner += `<polyline ${attrs} points="${ptsToStr(line)}" fill="none" stroke="${escHtml(feed.color)}" stroke-width="3.6" stroke-linecap="round"/>`;
          });
          count += 1;
        } else if (geom.type === 'Polygon' && Array.isArray(geom.coordinates) && geom.coordinates[0]) {
          inner += `<polygon ${attrs} points="${ptsToStr(geom.coordinates[0])}" fill="${escHtml(feed.color)}" fill-opacity="0.36" stroke="${escHtml(feed.color)}" stroke-width="2.8"/>`;
          count += 1;
        } else if (geom.type === 'MultiPolygon' && Array.isArray(geom.coordinates)) {
          geom.coordinates.forEach(poly => {
            if (poly && poly[0]) {
              inner += `<polygon ${attrs} points="${ptsToStr(poly[0])}" fill="${escHtml(feed.color)}" fill-opacity="0.36" stroke="${escHtml(feed.color)}" stroke-width="2.8"/>`;
            }
          });
          count += 1;
        }
      };

      feed.geojson.features.forEach((feat, idx) => renderGeom(feat.geometry, idx));
      renderedCountByFeed.set(feed.id, count);
      html += `<g data-gis-feed-group="${escHtml(feed.id)}" opacity="${op.toFixed(2)}">${inner}</g>`;
    });

    return html;
  }

  function handleVectorSvgClick(ev) {
    const target = ev && ev.target && ev.target.closest ? ev.target.closest('[data-gis-feed-idx]') : null;
    if (!target) return false;
    const fid = target.getAttribute('data-gis-feed-id');
    const idx = parseInt(target.getAttribute('data-gis-feed-idx'), 10);
    const feed = feeds.find(f => f.id === fid);
    if (!feed || !feed.geojson || !feed.geojson.features[idx]) return false;
    const feat = feed.geojson.features[idx];
    const anchor = featureAnchorLatLng(feat);
    if (anchor) {
      ev.stopPropagation();
      showVectorPopupAt(feed, feat, idx, anchor.lat, anchor.lng);
      return true;
    }
    return false;
  }

  function syncAllFeedsToMap() {
    if (!hostApi) return;
    const engine = hostApi.getEngine();
    if (engine === 'leaflet') {
      const inst = hostApi.getLeafletInstance();
      if (inst && global.L) syncLeafletFeeds(inst, global.L);
    } else if (engine === 'google') {
      const inst = hostApi.getGoogleInstance();
      if (inst && global.google && global.google.maps) syncGoogleFeeds(inst, global.google.maps);
    } else if (engine === 'vector') {
      hostApi.renderVector();
    }
  }

  /* =========================================================================
     UI Rendering: Left-Rail Summary Card + Authoritative Floating Feeds Panel
     ========================================================================= */
  function statusPillInfo(feed, engine) {
    if (!feed.visible) {
      return { cls: 'gis-feed-st-off', text: 'Off' };
    }
    if (engine === 'vector' && (feed.type === 'wms' || (feed.type === 'arcgis' && feed.arcgisMode === 'tile'))) {
      return { cls: 'gis-feed-st-warn', text: 'WMS needs tile map' };
    }
    if (feed.status === 'loading') {
      return { cls: 'gis-feed-st-warn', text: feed.type === 'wms' ? 'Connecting WMS…' : 'Refreshing…' };
    }
    if (feed.status === 'error') {
      return { cls: 'gis-feed-st-err', text: 'Error' };
    }
    if (feed.status === 'fallback') {
      const cnt = feed.featureCount || 0;
      return { cls: 'gis-feed-st-warn', text: `Simulated Fallback · ${cnt} feat` };
    }
    if (feed.status === 'live') {
      if (feed.type === 'wms') return { cls: 'gis-feed-st-live', text: 'Live · WMS' };
      if (feed.id === 'feed-nws-alerts' && feed.featureCount === 0 && (!feed.advisories || feed.advisories.length === 0)) {
        return { cls: 'gis-feed-st-live', text: 'Live · 0 active alerts' };
      }
      const adv = (feed.advisories || []).length;
      const cntTxt = adv > 0 ? `${feed.featureCount} feat, ${adv} adv` : `${feed.featureCount} feat`;
      return { cls: 'gis-feed-st-live', text: `Live · ${cntTxt}` };
    }
    return { cls: 'gis-feed-st-off', text: 'Ready' };
  }

  function renderRailCardHtml() {
    const activeCount = feeds.filter(f => f.visible).length;
    return `
      <div class="gis-rail-card" id="gis-feeds-card">
        <div class="gis-rail-head">
          <span>Base GIS &amp; Dynamic Feeds</span>
          <span class="pill ${activeCount > 0 ? 'pill-ok' : ''}" id="gis-feeds-active-pill">${activeCount}/${feeds.length} active</span>
        </div>
        <div style="font-size:12px;color:var(--ink-secondary);line-height:1.35;">
          Ingest live ArcGIS REST, WebEOC / CAP GeoJSON, OGC WMS, or local GeoJSON / KML layers.
        </div>
        <div class="gis-rail-util-row">
          <button type="button" class="btn-std" id="gis-btn-open-feeds-panel" aria-expanded="${panelOpen ? 'true' : 'false'}" aria-controls="gis-feeds-panel">${panelOpen ? 'Hide Feeds Panel' : 'Open Feeds Panel'}</button>
          <button type="button" class="btn-std" id="gis-btn-add-feed-rail">+ Add Feed</button>
        </div>
      </div>
    `;
  }

  function renderPanelInnerHtml() {
    const engine = hostApi ? hostApi.getEngine() : 'vector';
    const activeCount = feeds.filter(f => f.visible).length;
    return `
      <div class="gis-feeds-head">
        <div>
          <div class="gis-feeds-title">Base GIS Layers &amp; Dynamic Feeds</div>
          <div class="gis-feeds-sub">${activeCount} of ${feeds.length} enabled · ArcGIS / WebEOC / CAP / WMS / File</div>
        </div>
        <div class="gis-feeds-head-actions">
          <button type="button" class="gis-mini-btn gis-feeds-add-btn" id="gis-btn-add-feed">+ Add Feed / Layer</button>
          <button type="button" class="gis-layers-close" id="gis-feeds-close" aria-label="Close dynamic feeds panel">×</button>
        </div>
      </div>
      <div class="gis-feeds-scroll" id="gis-feeds-list">
        ${feeds.map(f => {
          const meta = FEED_TYPE_META[f.type] || FEED_TYPE_META.webeoc;
          const st = statusPillInfo(f, engine);
          const pct = Math.round((Number(f.opacity) || 0) * 100);
          const showWmsNote = f.visible && engine === 'vector' && (f.type === 'wms' || (f.type === 'arcgis' && f.arcgisMode === 'tile'));
          return `
            <div class="gis-feed-item ${f.visible ? 'is-on' : ''}" data-gis-feed-card="${escHtml(f.id)}">
              <div class="gis-feed-row-top">
                <label class="gis-feed-toggle-lbl">
                  <input type="checkbox" data-feed-toggle="${escHtml(f.id)}" ${f.visible ? 'checked' : ''} />
                  <span class="gis-feed-swatch" style="background:${escHtml(f.color)};"></span>
                  <span class="gis-feed-name">${escHtml(f.name)}</span>
                </label>
                <span class="gis-feed-type-tag">${escHtml(meta.badge)}</span>
              </div>
              <div class="gis-feed-status-row">
                <span class="gis-feed-status-pill ${st.cls}" data-feed-status="${escHtml(f.id)}">${escHtml(st.text)}</span>
                ${f.lastUpdated ? `<span class="gis-feed-zulu tabular" data-feed-updated="${escHtml(f.id)}">${escHtml(f.lastUpdated)}</span>` : ''}
              </div>
              ${f.visible && f.statusDetail && (f.status === 'error' || f.status === 'fallback' || f.type === 'wms' || (f.advisories && f.advisories.length > 0)) ? `
                <div class="gis-feed-detail ${f.status === 'error' ? 'is-err' : ''}">${escHtml(f.statusDetail)}</div>
              ` : ''}
              ${showWmsNote ? `
                <div class="gis-feed-detail is-warn">WMS needs tile map — switch basemap to Map, Satellite, or Hybrid.</div>
              ` : ''}
              ${f.visible && f.advisories && f.advisories.length > 0 ? `
                <div class="gis-feed-advisories">
                  <strong>Non-plotted advisories (${f.advisories.length}):</strong>
                  ${f.advisories.slice(0, 3).map(a => `<div>• ${escHtml(a.title)} (${escHtml(a.severity)})</div>`).join('')}
                </div>
              ` : ''}
              <div class="gis-feed-controls">
                <label class="gis-feed-op-wrap" title="Layer opacity">
                  <span>Opacity</span>
                  <input type="range" min="0" max="100" step="5" value="${pct}" data-feed-opacity="${escHtml(f.id)}" aria-label="Opacity for ${escHtml(f.name)}" />
                  <span class="tabular gis-feed-op-val" data-feed-opacity-val="${escHtml(f.id)}">${pct}%</span>
                </label>
                <div class="gis-feed-ctrl-btns">
                  <select class="gis-feed-interval" data-feed-interval="${escHtml(f.id)}" aria-label="Auto-refresh interval for ${escHtml(f.name)}" ${f.type === 'file' ? 'disabled' : ''}>
                    <option value="manual" ${f.interval === 'manual' ? 'selected' : ''}>Manual</option>
                    <option value="30" ${f.interval === '30' ? 'selected' : ''}>30s</option>
                    <option value="60" ${f.interval === '60' ? 'selected' : ''}>60s</option>
                    <option value="300" ${f.interval === '300' ? 'selected' : ''}>5m</option>
                  </select>
                  <button type="button" class="gis-mini-btn" data-feed-refresh="${escHtml(f.id)}" aria-label="Refresh ${escHtml(f.name)} now">Refresh Now</button>
                  ${!f.builtIn ? `<button type="button" class="gis-mini-btn gis-feed-rm-btn" data-feed-remove="${escHtml(f.id)}" aria-label="Remove ${escHtml(f.name)}">Remove</button>` : ''}
                </div>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    `;
  }

  function renderFeedsUi() {
    const panelEl = document.getElementById('gis-feeds-panel');
    if (panelEl) {
      panelEl.hidden = !panelOpen;
      panelEl.innerHTML = renderPanelInnerHtml();
      bindPanelEvents(panelEl);
    }
    const activeCount = feeds.filter(f => f.visible).length;
    const pillEl = document.getElementById('gis-feeds-active-pill');
    if (pillEl) {
      pillEl.textContent = `${activeCount}/${feeds.length} active`;
      pillEl.className = `pill ${activeCount > 0 ? 'pill-ok' : ''}`;
    }
    const railToggleBtn = document.getElementById('gis-btn-open-feeds-panel');
    if (railToggleBtn) {
      railToggleBtn.textContent = panelOpen ? 'Hide Feeds Panel' : 'Open Feeds Panel';
      railToggleBtn.setAttribute('aria-expanded', String(panelOpen));
    }
    const tbBtn = document.getElementById('gis-btn-feeds');
    if (tbBtn) {
      tbBtn.setAttribute('aria-expanded', String(panelOpen));
      tbBtn.setAttribute('aria-pressed', String(panelOpen));
      tbBtn.removeAttribute('aria-label');
      const badge = tbBtn.querySelector('.gis-feeds-btn-badge');
      if (badge) {
        badge.textContent = activeCount > 0 ? String(activeCount) : '';
        badge.style.display = activeCount > 0 ? 'inline-flex' : 'none';
      }
    }
  }

  function togglePanel(forceState) {
    const next = typeof forceState === 'boolean' ? forceState : !panelOpen;
    panelOpen = next;
    if (panelOpen) {
      hideVectorPopup();
      if (hostApi && hostApi.closeLayersPanel) {
        hostApi.closeLayersPanel();
      }
    }
    renderFeedsUi();
    if (panelOpen) {
      requestAnimationFrame(() => frameFeaturesBesidePanel(false));
    }
  }

  function bindPanelEvents(panelEl) {
    const closeBtn = panelEl.querySelector('#gis-feeds-close');
    if (closeBtn) closeBtn.addEventListener('click', () => togglePanel(false));

    const addBtn = panelEl.querySelector('#gis-btn-add-feed');
    if (addBtn) addBtn.addEventListener('click', openAddFeedModal);

    panelEl.querySelectorAll('[data-feed-toggle]').forEach(chk => {
      chk.addEventListener('change', () => {
        const fid = chk.getAttribute('data-feed-toggle');
        setVisible(fid, chk.checked, { fromPanel: true });
      });
    });

    panelEl.querySelectorAll('[data-feed-opacity]').forEach(rng => {
      rng.addEventListener('input', () => {
        const fid = rng.getAttribute('data-feed-opacity');
        const pct = Math.max(0, Math.min(100, parseInt(rng.value, 10) || 0));
        const valEl = panelEl.querySelector(`[data-feed-opacity-val="${CSS.escape(fid)}"]`);
        if (valEl) valEl.textContent = `${pct}%`;
        setOpacity(fid, pct / 100, { skipPanelRender: true });
      });
    });

    panelEl.querySelectorAll('[data-feed-interval]').forEach(sel => {
      sel.addEventListener('change', () => {
        const fid = sel.getAttribute('data-feed-interval');
        setIntervalForFeed(fid, sel.value, { skipPanelRender: true });
      });
    });

    panelEl.querySelectorAll('[data-feed-refresh]').forEach(btn => {
      btn.addEventListener('click', () => {
        const fid = btn.getAttribute('data-feed-refresh');
        const feed = feeds.find(f => f.id === fid);
        if (!feed) return;
        if (!feed.visible) {
          feed.visible = true;
          schedulePollForFeed(feed);
        }
        refreshFeed(fid);
      });
    });

    panelEl.querySelectorAll('[data-feed-remove]').forEach(btn => {
      btn.addEventListener('click', () => {
        const fid = btn.getAttribute('data-feed-remove');
        removeFeed(fid);
      });
    });
  }

  function applyFeedOpacityInPlace(feed) {
    if (!hostApi) return;
    const op = Math.max(0, Math.min(1, Number(feed.opacity)));
    const engine = hostApi.getEngine();
    if (engine === 'leaflet') {
      const layer = leafletLayers.get(feed.id);
      if (layer) {
        if (typeof layer.setOpacity === 'function') {
          layer.setOpacity(op);
        } else if (typeof layer.eachLayer === 'function') {
          layer.eachLayer(l => {
            if (typeof l.setOpacity === 'function') {
              l.setOpacity(op);
            } else if (typeof l.setStyle === 'function') {
              l.setStyle({
                opacity: op,
                fillOpacity: Number((op * 0.36).toFixed(3))
              });
            }
            const el = l.getElement && l.getElement();
            if (el) el.setAttribute('data-gis-feed-opacity', String(op));
          });
        }
      }
    } else if (engine === 'google') {
      const dl = gmapsDataLayers.get(feed.id);
      if (dl && global.google && global.google.maps) {
        const gm = global.google.maps;
        dl.setStyle({
          strokeColor: feed.color,
          strokeWeight: 3.5,
          strokeOpacity: op,
          fillColor: feed.color,
          fillOpacity: Number((op * 0.36).toFixed(3)),
          icon: {
            path: gm.SymbolPath.CIRCLE,
            scale: 9,
            fillColor: feed.color,
            fillOpacity: op,
            strokeColor: '#FFFFFF',
            strokeWeight: 2.5,
            strokeOpacity: op
          }
        });
      }
      const ov = gmapsWmsOverlays.get(feed.id);
      if (ov && typeof ov.setOpacity === 'function') ov.setOpacity(op);
    } else if (engine === 'vector') {
      const g = document.querySelector(`#gis-svg-canvas [data-gis-feed-group="${CSS.escape(feed.id)}"]`);
      if (g) g.setAttribute('opacity', op.toFixed(2));
    }
  }

  function setVisible(feedId, visible, opts) {
    const feed = feeds.find(f => f.id === feedId);
    if (!feed) return { ok: false, error: 'Feed not found.' };
    feed.visible = !!visible;
    persistFeeds();
    schedulePollForFeed(feed);
    let refreshPromise = null;
    if (feed.visible) {
      if (!feed.geojson && feed.type !== 'wms' && feed.type !== 'file') {
        refreshPromise = refreshFeed(feed.id).then(() => {
          if (opts && opts.fromPanel && panelOpen) requestAnimationFrame(() => frameFeaturesBesidePanel(true));
        });
      } else {
        if (!feed.lastUpdated) feed.lastUpdated = nowZuluStamp();
        if (feed.status === 'off') {
          feed.status = feed.type === 'wms' ? 'loading' : (feed.type === 'file' ? 'live' : (feed.builtIn && !feed.url ? 'fallback' : 'live'));
        }
        syncAllFeedsToMap();
        renderFeedsUi();
        notifyChange('visibility');
        if (opts && opts.fromPanel && panelOpen) requestAnimationFrame(() => frameFeaturesBesidePanel(true));
      }
    } else {
      hideVectorPopup();
      syncAllFeedsToMap();
      renderFeedsUi();
      notifyChange('visibility');
    }
    return { ok: true, feed: serializeFeedSummary(feed), refreshPromise };
  }

  function setOpacity(feedId, opacityVal, opts) {
    const feed = feeds.find(f => f.id === feedId);
    if (!feed) return { ok: false, error: 'Feed not found.' };
    const raw = Number(opacityVal);
    if (!Number.isFinite(raw)) return { ok: false, error: 'Invalid opacity.' };
    const normalized = raw > 1 ? Math.max(0, Math.min(100, raw)) / 100 : Math.max(0, Math.min(1, raw));
    feed.opacity = Number(normalized.toFixed(2));
    applyFeedOpacityInPlace(feed);
    persistFeeds();
    if (!(opts && opts.skipPanelRender)) renderFeedsUi();
    notifyChange('opacity');
    return { ok: true, feed: serializeFeedSummary(feed) };
  }

  function setIntervalForFeed(feedId, intervalVal, opts) {
    const feed = feeds.find(f => f.id === feedId);
    if (!feed) return { ok: false, error: 'Feed not found.' };
    const str = String(intervalVal || 'manual');
    const clean = feed.type === 'file' ? 'manual' : (['manual', '30', '60', '300'].includes(str) ? str : 'manual');
    feed.interval = clean;
    schedulePollForFeed(feed);
    persistFeeds();
    if (!(opts && opts.skipPanelRender)) renderFeedsUi();
    notifyChange('interval');
    return { ok: true, feed: serializeFeedSummary(feed) };
  }

  function removeFeed(feedId) {
    const feed = feeds.find(f => f.id === feedId);
    if (!feed) return { ok: false, error: 'Feed not found.' };
    if (feed.builtIn) return { ok: false, error: 'Built-in feeds cannot be removed.' };
    if (pollTimers.has(feedId)) {
      clearInterval(pollTimers.get(feedId));
      pollTimers.delete(feedId);
    }
    feeds = feeds.filter(f => f.id !== feedId);
    hideVectorPopup();
    persistFeeds();
    syncAllFeedsToMap();
    renderFeedsUi();
    notifyChange('remove');
    if (hostApi && hostApi.showToast) hostApi.showToast(`Removed feed "${feed.name}".`, '');
    return { ok: true, removedId: feedId };
  }

  function removeCustomFeed(feedId) {
    return removeFeed(feedId);
  }

  function resetToDefaults() {
    for (const tid of pollTimers.values()) clearInterval(tid);
    pollTimers.clear();
    feeds = createDefaultFeeds();
    hideVectorPopup();
    persistFeeds();
    syncAllPollTimers();
    syncAllFeedsToMap();
    renderFeedsUi();
    notifyChange('reset');
    return { ok: true, feeds: listFeeds() };
  }

  async function testFeed(feedId) {
    const feed = feeds.find(f => f.id === feedId);
    if (!feed) return { ok: false, status: 'error', statusDetail: 'Feed not found.' };
    await refreshFeed(feedId);
    const updated = feeds.find(f => f.id === feedId);
    if (!updated) return { ok: false, status: 'error', statusDetail: 'Feed not found.' };
    return {
      ok: updated.status !== 'error',
      status: updated.status,
      statusDetail: updated.statusDetail || '',
      featureCount: updated.featureCount || 0,
      lastUpdated: updated.lastUpdated || null,
      feed: serializeFeedSummary(updated)
    };
  }

  async function parseUploadedFeedFile(file) {
    if (!file) return { ok: false, error: 'No file selected.' };
    try {
      const text = await file.text();
      let geojson;
      if (/\.kml$/i.test(file.name) || text.trim().startsWith('<')) {
        geojson = parseKmlToGeoJson(text);
      } else {
        let parsed;
        try { parsed = JSON.parse(text); } catch (_) { throw new Error('Malformed JSON / GeoJSON file.'); }
        const { fc } = normalizeToFeatureCollection(parsed);
        if (!fc.features.length) throw new Error('File contains 0 plottable geographic features.');
        geojson = fc;
      }
      const featureCount = geojson.features.length;
      return {
        ok: true,
        geojson,
        fileName: file.name,
        featureCount,
        summary: `✓ Parsed ${featureCount} feature${featureCount === 1 ? '' : 's'} from ${file.name}`
      };
    } catch (err) {
      return { ok: false, error: (err && err.message) ? err.message : 'Unable to parse file.' };
    }
  }

  function validateFeedConfig(config, opts) {
    const o = opts || {};
    const c = config || {};
    const type = FEED_TYPE_META[c.type] ? c.type : (o.existing ? o.existing.type : 'arcgis');
    const name = String(c.name || '').trim();
    if (!name) return { ok: false, error: 'Enter a display name for the feed or layer.' };

    const url = String(c.url || '').trim();
    const wmsLayers = String(c.wmsLayers || '').trim();
    const isBuiltIn = !!(o.existing && o.existing.builtIn);

    if (type !== 'file') {
      if (isBuiltIn && !url) {
        // Built-in fallback feeds allow blank URL (uses surveyed Sheppard AFB sample)
      } else if (!isSafeFeedUrl(url)) {
        return { ok: false, error: 'Enter a valid http(s):// or relative endpoint URL.' };
      }
    }
    if (type === 'wms' && !wmsLayers) {
      return { ok: false, error: 'Enter at least one OGC WMS layer name in the LAYERS field.' };
    }
    const geojson = c.geojson !== undefined ? c.geojson : (o.existing ? o.existing.geojson : null);
    if (type === 'file' && !geojson) {
      return { ok: false, error: 'Upload a valid .geojson, .json, or .kml file first.' };
    }

    const defs = getFeedDefaultPrefs();
    const rawOp = c.opacity !== undefined ? Number(c.opacity) : defs.opacity;
    const opacity = Number.isFinite(rawOp)
      ? Number((rawOp > 1 ? Math.max(10, Math.min(100, rawOp)) / 100 : Math.max(0.1, Math.min(1, rawOp))).toFixed(2))
      : defs.opacity;
    const rawInt = String(c.interval !== undefined ? c.interval : defs.interval);
    const interval = type === 'file' ? 'manual' : (['manual', '30', '60', '300'].includes(rawInt) ? rawInt : defs.interval);
    const ingestMode = (c.ingestMode === 'tile' || c.arcgisMode === 'tile') ? 'tile' : 'geojson';
    const color = String(c.color || (FEED_TYPE_META[type] ? FEED_TYPE_META[type].defaultColor : '#0284C7')).trim();
    const authNote = String(c.authNote !== undefined ? c.authNote : (o.existing ? o.existing.authNote || '' : '')).trim();
    const fileName = String(c.fileName !== undefined ? c.fileName : (o.existing ? o.existing.fileName || '' : ''));

    return {
      ok: true,
      normalized: {
        name,
        type,
        url: type === 'file' ? '' : url,
        wmsLayers: type === 'wms' ? wmsLayers : '',
        fileName: type === 'file' ? fileName : '',
        arcgisMode: type === 'arcgis' ? ingestMode : 'geojson',
        color,
        authNote,
        visible: c.visible !== undefined ? !!c.visible : true,
        opacity,
        interval,
        geojson: type === 'file' ? geojson : null
      }
    };
  }

  function addFeed(config, opts) {
    const check = validateFeedConfig(config);
    if (!check.ok) return { ok: false, error: check.error };
    const n = check.normalized;
    const newFeed = {
      id: 'feed-custom-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
      name: n.name,
      type: n.type,
      url: n.url,
      wmsLayers: n.wmsLayers,
      fileName: n.fileName,
      arcgisMode: n.arcgisMode,
      color: n.color,
      authNote: n.authNote,
      builtIn: false,
      fallbackKind: null,
      visible: n.visible,
      opacity: n.opacity,
      interval: n.interval,
      status: n.type === 'file' ? 'live' : (n.visible ? 'loading' : 'off'),
      statusDetail: n.type === 'file'
        ? `Uploaded ${n.fileName || 'file'}`
        : (n.visible ? 'Ingesting feed…' : 'Configured (toggled off)'),
      lastUpdated: n.type === 'file' ? nowZuluStamp() : null,
      featureCount: n.type === 'file' && n.geojson && Array.isArray(n.geojson.features) ? n.geojson.features.length : 0,
      advisories: [],
      geojson: n.type === 'file' ? n.geojson : null
    };

    feeds.push(newFeed);
    if (opts && opts.openPanel) panelOpen = true;
    persistFeeds();
    schedulePollForFeed(newFeed);
    renderFeedsUi();
    notifyChange('add');

    let refreshPromise = null;
    if (n.type === 'file') {
      syncAllFeedsToMap();
      if (opts && opts.openPanel && panelOpen) requestAnimationFrame(() => frameFeaturesBesidePanel(false));
    } else if (newFeed.visible || (opts && opts.forceRefresh)) {
      refreshPromise = refreshFeed(newFeed.id).then(() => {
        if (opts && opts.openPanel && panelOpen && n.type !== 'wms') {
          requestAnimationFrame(() => frameFeaturesBesidePanel(false));
        }
        return serializeFeedSummary(newFeed);
      });
    }
    return { ok: true, feed: serializeFeedSummary(newFeed), refreshPromise };
  }

  function updateFeed(feedId, patch) {
    const feed = feeds.find(f => f.id === feedId);
    if (!feed) return { ok: false, error: 'Feed not found.' };
    const p = patch || {};
    const mergedInput = {
      name: p.name !== undefined ? p.name : feed.name,
      type: (!feed.builtIn && p.type !== undefined) ? p.type : feed.type,
      url: p.url !== undefined ? p.url : feed.url,
      wmsLayers: p.wmsLayers !== undefined ? p.wmsLayers : feed.wmsLayers,
      fileName: p.fileName !== undefined ? p.fileName : feed.fileName,
      ingestMode: p.ingestMode !== undefined ? p.ingestMode : (p.arcgisMode !== undefined ? p.arcgisMode : feed.arcgisMode),
      color: p.color !== undefined ? p.color : feed.color,
      authNote: p.authNote !== undefined ? p.authNote : feed.authNote,
      visible: p.visible !== undefined ? !!p.visible : feed.visible,
      opacity: p.opacity !== undefined ? p.opacity : feed.opacity,
      interval: p.interval !== undefined ? p.interval : feed.interval,
      geojson: p.geojson !== undefined ? p.geojson : feed.geojson
    };
    const check = validateFeedConfig(mergedInput, { existing: feed });
    if (!check.ok) return { ok: false, error: check.error };
    const n = check.normalized;
    const sourceChanged = (feed.url !== n.url || feed.type !== n.type || feed.wmsLayers !== n.wmsLayers || feed.arcgisMode !== n.arcgisMode);

    feed.name = n.name;
    if (!feed.builtIn) feed.type = n.type;
    feed.url = n.url;
    feed.wmsLayers = n.wmsLayers;
    feed.fileName = n.fileName;
    feed.arcgisMode = n.arcgisMode;
    feed.color = n.color;
    feed.authNote = n.authNote;
    feed.visible = n.visible;
    feed.opacity = n.opacity;
    feed.interval = n.interval;
    if (feed.type === 'file' && n.geojson) {
      feed.geojson = n.geojson;
      feed.featureCount = Array.isArray(n.geojson.features) ? n.geojson.features.length : 0;
      feed.status = 'live';
      feed.statusDetail = `Uploaded ${feed.fileName || 'file'}`;
      feed.lastUpdated = nowZuluStamp();
    } else if (sourceChanged) {
      feed.geojson = null;
      feed.advisories = [];
      feed.featureCount = 0;
    }

    persistFeeds();
    schedulePollForFeed(feed);
    let refreshPromise = null;
    if (feed.visible && (sourceChanged || (!feed.geojson && feed.type !== 'wms' && feed.type !== 'file'))) {
      refreshPromise = refreshFeed(feed.id);
    } else {
      if (!feed.visible) hideVectorPopup();
      syncAllFeedsToMap();
      renderFeedsUi();
      notifyChange('update');
    }
    return { ok: true, feed: serializeFeedSummary(feed), refreshPromise };
  }

  /* =========================================================================
     Add Feed / Layer Modal
     ========================================================================= */
  function openAddFeedModal() {
    if (!hostApi || !hostApi.openModal) return;

    const defs = getFeedDefaultPrefs();
    const defOpPct = Math.round(defs.opacity * 100);
    let uploadedGeoJson = null;
    let uploadedFileName = '';
    let uploadedSummary = '';

    hostApi.openModal({
      title: 'Add Dynamic GIS Feed / Layer',
      sub: 'Ingest ArcGIS REST (FeatureServer / MapServer), WebEOC / CAP GeoJSON, OGC WMS, GeoJSON/KML URL, or local GeoJSON / KML files',
      wide: true,
      bodyHtml: `
        <div class="fields-grid">
          <div class="field-item">
            <label for="gf-type">Feed / Layer Type</label>
            <select id="gf-type" class="field-select">
              <option value="arcgis">ArcGIS REST (FeatureServer / MapServer)</option>
              <option value="webeoc">WebEOC / CAP GeoJSON Feed</option>
              <option value="wms">OGC WMS Layer</option>
              <option value="geojson">GeoJSON / KML URL</option>
              <option value="file">Local File Upload (.geojson / .json / .kml)</option>
            </select>
          </div>
          <div class="field-item">
            <label for="gf-name">Layer Display Name *</label>
            <input id="gf-name" class="field-input" type="text" placeholder="e.g., 82 CES Utilities FeatureServer or WebEOC Road Closures" />
          </div>

          <div class="field-item full" id="gf-url-row">
            <label for="gf-url" id="gf-url-label">Endpoint URL *</label>
            <input id="gf-url" class="field-input" type="url" placeholder="https://.../FeatureServer/0 or https://.../feed.geojson" />
            <div id="gf-url-hint" style="font-size:12px;color:var(--ink-muted);margin-top:2px;">
              FeatureServer/MapServer URLs automatically append <code>/query?where=1%3D1&amp;outFields=*&amp;f=geojson</code>.
            </div>
          </div>

          <div class="field-item" id="gf-arcgis-mode-row">
            <label for="gf-arcgis-mode">ArcGIS Ingestion Mode</label>
            <select id="gf-arcgis-mode" class="field-select">
              <option value="geojson">Feature Query (GeoJSON / Interactive Popups)</option>
              <option value="tile">MapServer Tile Overlay ({z}/{y}/{x})</option>
            </select>
          </div>

          <div class="field-item full" id="gf-wms-layers-row" style="display:none;">
            <label for="gf-wms-layers">WMS LAYERS Parameter *</label>
            <input id="gf-wms-layers" class="field-input" type="text" placeholder="e.g., nexrad-n0r-900913 or base:utilities" />
          </div>

          <div class="field-item full" id="gf-file-row" style="display:none;">
            <label for="gf-file">Select GeoJSON (.geojson, .json) or KML (.kml) File *</label>
            <input id="gf-file" class="field-input" type="file" accept=".geojson,.json,.kml,application/geo+json,application/json,application/vnd.google-earth.kml+xml" style="padding:5px 8px;height:auto;" />
            <div id="gf-file-status" style="font-size:12px;color:var(--ink-secondary);margin-top:4px;">No file parsed yet.</div>
          </div>

          <div class="field-item">
            <label for="gf-interval">Auto-Refresh Polling</label>
            <select id="gf-interval" class="field-select">
              <option value="manual" ${defs.interval === 'manual' ? 'selected' : ''}>Manual</option>
              <option value="30" ${defs.interval === '30' ? 'selected' : ''}>Every 30 seconds</option>
              <option value="60" ${defs.interval === '60' ? 'selected' : ''}>Every 60 seconds</option>
              <option value="300" ${defs.interval === '300' ? 'selected' : ''}>Every 5 minutes</option>
            </select>
          </div>
          <div class="field-item">
            <label for="gf-color">Layer Accent Color</label>
            <div style="display:flex;align-items:center;gap:8px;">
              <input id="gf-color" type="color" value="#0284C7" style="width:42px;height:32px;border:1px solid var(--border);border-radius:5px;cursor:pointer;padding:2px;background:var(--bg-input);" />
              <label for="gf-opacity" style="font-size:12px;margin:0;white-space:nowrap;">Opacity:</label>
              <input id="gf-opacity" type="range" min="10" max="100" step="5" value="${defOpPct}" style="flex:1;accent-color:var(--cobalt);" />
              <span id="gf-opacity-val" class="tabular" style="font-size:12px;font-weight:700;min-width:34px;">${defOpPct}%</span>
            </div>
          </div>
          <div class="field-item full">
            <label for="gf-auth-note">Auth / Proxy Header Note (optional)</label>
            <input id="gf-auth-note" class="field-input" type="text" placeholder="e.g., Public feed, or NIPRNet CORS proxy with X-API-Key header" />
          </div>
        </div>
        <div id="gf-error" class="event-field-error-banner" role="alert" style="display:none;margin-top:8px;"></div>
      `,
      footHtml: `
        <button type="button" class="btn-std" data-close-modal="modal-generic">Cancel</button>
        <button type="button" class="btn-custom-alert" id="btn-gf-submit">Add &amp; Ingest Feed</button>
      `
    });

    const typeSel = document.getElementById('gf-type');
    const nameInp = document.getElementById('gf-name');
    const urlRow = document.getElementById('gf-url-row');
    const urlInp = document.getElementById('gf-url');
    const urlHint = document.getElementById('gf-url-hint');
    const arcModeRow = document.getElementById('gf-arcgis-mode-row');
    const arcModeSel = document.getElementById('gf-arcgis-mode');
    const wmsRow = document.getElementById('gf-wms-layers-row');
    const wmsInp = document.getElementById('gf-wms-layers');
    const fileRow = document.getElementById('gf-file-row');
    const fileInp = document.getElementById('gf-file');
    const fileStatus = document.getElementById('gf-file-status');
    const intervalSel = document.getElementById('gf-interval');
    const colorInp = document.getElementById('gf-color');
    const opInp = document.getElementById('gf-opacity');
    const opVal = document.getElementById('gf-opacity-val');
    const authNoteInp = document.getElementById('gf-auth-note');
    const errEl = document.getElementById('gf-error');
    const submitBtn = document.getElementById('btn-gf-submit');

    const showErr = (msg) => {
      if (!errEl) return;
      if (!msg) { errEl.style.display = 'none'; errEl.textContent = ''; }
      else { errEl.style.display = 'block'; errEl.textContent = msg; }
    };

    const syncTypeFields = () => {
      const t = typeSel.value;
      const meta = FEED_TYPE_META[t] || FEED_TYPE_META.arcgis;
      showErr('');
      urlRow.style.display = meta.needsUrl ? '' : 'none';
      arcModeRow.style.display = meta.hasIngestMode ? '' : 'none';
      wmsRow.style.display = meta.needsWmsLayers ? '' : 'none';
      fileRow.style.display = meta.needsFile ? '' : 'none';
      intervalSel.disabled = t === 'file';
      if (t === 'file') intervalSel.value = 'manual';
      colorInp.value = meta.defaultColor;
      urlInp.placeholder = meta.urlPlaceholder;
      urlHint.textContent = meta.urlHint;
    };

    typeSel.addEventListener('change', syncTypeFields);
    opInp.addEventListener('input', () => { opVal.textContent = `${opInp.value}%`; });
    syncTypeFields();

    fileInp.addEventListener('change', async () => {
      showErr('');
      uploadedGeoJson = null;
      uploadedFileName = '';
      uploadedSummary = '';
      const f = fileInp.files && fileInp.files[0];
      if (!f) {
        fileStatus.textContent = 'No file selected.';
        return;
      }
      if (!nameInp.value.trim()) {
        nameInp.value = f.name.replace(/\.(geojson|json|kml)$/i, '');
      }
      const res = await parseUploadedFeedFile(f);
      if (res.ok) {
        uploadedGeoJson = res.geojson;
        uploadedFileName = res.fileName;
        uploadedSummary = res.summary;
        fileStatus.textContent = uploadedSummary;
        fileStatus.style.color = 'var(--ok-ink)';
      } else {
        fileStatus.textContent = `✗ ${res.error}`;
        fileStatus.style.color = 'var(--crit-ink)';
        showErr(res.error);
      }
    });

    submitBtn.addEventListener('click', async () => {
      showErr('');
      const type = typeSel.value;
      const res = addFeed({
        type,
        name: nameInp.value.trim(),
        url: urlInp.value.trim(),
        wmsLayers: wmsInp.value.trim(),
        ingestMode: arcModeSel.value,
        fileName: uploadedFileName,
        geojson: uploadedGeoJson,
        interval: intervalSel.value,
        color: colorInp.value || '#0284C7',
        opacity: (parseInt(opInp.value, 10) || defOpPct) / 100,
        authNote: authNoteInp ? authNoteInp.value.trim() : '',
        visible: true
      }, { openPanel: true, forceRefresh: true });

      if (!res.ok) {
        showErr(res.error);
        if (/name/i.test(res.error)) nameInp.focus();
        else if (/LAYERS/i.test(res.error)) wmsInp.focus();
        else if (/file/i.test(res.error)) fileInp.focus();
        else urlInp.focus();
        return;
      }

      if (hostApi.closeModal) hostApi.closeModal();
      if (type === 'file') {
        if (hostApi.showToast) hostApi.showToast(`Plotted ${res.feed.featureCount} feature(s) from ${uploadedFileName}.`, 'ok');
      } else if (res.refreshPromise) {
        const latest = await res.refreshPromise;
        if (hostApi.showToast && latest) {
          if (latest.status === 'error') {
            hostApi.showToast(`Feed added with error: ${latest.statusDetail}`, 'warn');
          } else {
            hostApi.showToast(`Ingested feed "${latest.name}".`, 'ok');
          }
        }
      }
    });
  }

  /* =========================================================================
     Lifecycle & Public API
     ========================================================================= */
  function init(api) {
    hostApi = api;
    if (!feeds.length) loadPersistedFeeds();
    syncAllPollTimers();
  }

  // Eagerly load persisted/default feed catalog on script load so first render shows accurate counts
  loadPersistedFeeds();

  // Cross-tab synchronization via storage event
  if (typeof global.addEventListener === 'function') {
    global.addEventListener('storage', (ev) => {
      if (ev && ev.key === STORAGE_KEY) {
        loadPersistedFeeds();
        syncAllPollTimers();
        syncAllFeedsToMap();
        renderFeedsUi();
        notifyChange('storage');
      }
    });
  }

  function mountUiBindings() {
    renderFeedsUi();
    const openBtn = document.getElementById('gis-btn-open-feeds-panel');
    if (openBtn) openBtn.addEventListener('click', () => togglePanel());
    const addRailBtn = document.getElementById('gis-btn-add-feed-rail');
    if (addRailBtn) addRailBtn.addEventListener('click', openAddFeedModal);
    const tbBtn = document.getElementById('gis-btn-feeds');
    if (tbBtn) tbBtn.addEventListener('click', () => togglePanel());

    // Any enabled feeds without loaded data yet (e.g. after page reload) auto-fetch now
    feeds.forEach(f => {
      if (f.visible && f.type !== 'file' && f.type !== 'wms' && !f.geojson && f.status !== 'loading') {
        refreshFeed(f.id);
      }
    });
  }

  function getDebugState() {
    const inst = hostApi && hostApi.getLeafletInstance ? hostApi.getLeafletInstance() : null;
    return feeds.map(f => {
      const lyr = leafletLayers.get(f.id);
      const isWmsLyr = !!(lyr && global.L && global.L.TileLayer && global.L.TileLayer.WMS && (lyr instanceof global.L.TileLayer.WMS) && (!inst || inst.hasLayer(lyr)));
      return {
        id: f.id,
        name: f.name,
        type: f.type,
        url: f.url || '',
        wmsLayers: f.wmsLayers || '',
        builtIn: !!f.builtIn,
        visible: !!f.visible,
        opacity: f.opacity,
        interval: f.interval,
        pollingActive: pollTimers.has(f.id),
        status: f.status,
        statusDetail: f.statusDetail || '',
        featureCount: f.featureCount || 0,
        advisoryCount: Array.isArray(f.advisories) ? f.advisories.length : 0,
        lastUpdated: f.lastUpdated || null,
        renderedCount: renderedCountByFeed.get(f.id) || 0,
        hasLeafletWmsLayer: isWmsLyr,
        wmsTileLoaded: f.wmsTileLoaded || 0,
        wmsTileError: f.wmsTileError || 0
      };
    });
  }

  global.GisFeeds = {
    init,
    mountUiBindings,
    renderRailCardHtml,
    renderFeedsUi,
    togglePanel,
    isPanelOpen: () => panelOpen,
    openAddFeedModal,
    refreshFeed,
    syncLeafletFeeds,
    clearLeafletFeeds,
    syncGoogleFeeds,
    clearGoogleFeeds,
    renderVectorSvgMarkup,
    handleVectorSvgClick,
    hideVectorPopup,
    syncAllFeedsToMap,
    getDebugState,
    parseKmlToGeoJson,
    normalizeToFeatureCollection,
    // Management API for Administration -> Settings -> Map & GIS Settings
    listFeeds,
    getFeed,
    typeLabel,
    typeBadge,
    getFeedTypeOptions,
    getIngestModeOptions,
    parseUploadedFeedFile,
    validateFeedConfig,
    addFeed,
    updateFeed,
    setVisible,
    setOpacity,
    setInterval: setIntervalForFeed,
    removeFeed,
    resetToDefaults,
    testFeed,
    onChange
  };

  global.__getGisFeedState = getDebugState;

  global.PA_TOUR_GIS_FEEDS_STEP = {
    short: 'Base GIS Layers & Feeds',
    title: 'Live ArcGIS, WebEOC & CAP Layer Ingestion',
    vs: 'vs. Legacy: siloed maps disconnected from base GIS',
    body: 'Pull live ArcGIS REST services, WebEOC and CAP GeoJSON feeds, OGC WMS layers, and KML uploads directly onto the command map with auto-refresh polling, opacity sliders, and feature popups. Watch officers see current base infrastructure, hazards, and responder boundaries in one operational picture instead of flipping between tools.'
  };
})(window);
