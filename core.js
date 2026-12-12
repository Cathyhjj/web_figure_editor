import { validateSVGDocument, svgDataURL, svgDimensions } from './svg-vector.js';
/** Portable project model and exports. Geometry is measured in CSS pixels (96/in). */
import { isMP4, isMediaItem, posterSource } from './video.js';
import { HTML_MIME, looksLikeHTML, requireHTMLSnapshots, validateSnapshot } from './html-chart.js';
import { validateHTMLFigure } from './html-figure-model.js';
import { validateCrop, imageContentRect, imageCrop } from './crop.js';
import { validateShadow, imageShadowSVG, objectShadowSVG, imageBorderSVG, softEdgeBounds } from './shadow.js';
import { hasSoftEdge, softEdgeSVG, MAX_SOFT_EDGE, MAX_SOFT_EDGE_STRENGTH, MAX_RADIAL_RADIUS } from './soft-edge.js';
import { validateShape, validateGradient, shapeSVG as vectorShapeSVG } from './shape.js';
import { SHAPE_TYPES, isLineShape, shapeSVG as presetShapeSVG } from './shapes.js';
const LIMITS = Object.freeze({ assets: 500, items: 2000, assetBytes: 40 * 1024 * 1024, totalBytes: 160 * 1024 * 1024 });
const RASTER_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const PNG_SIGNATURE = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);

export function uid() {
  return globalThis.crypto?.randomUUID?.() ?? `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

export function createProject() {
  return { format: 'figure-editor', version: 1, id: uid(), name: 'Untitled figure', canvas: { width: 960, height: 640, background: '#ffffff' }, assets: [], items: [] };
}

function fail(message) { throw new Error(`Invalid figure project: ${message}`); }
function object(value, label) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail(`${label} must be an object.`);
  return value;
}
function string(value, label, max = 1000, fallback) {
  if (value === undefined && fallback !== undefined) return fallback;
  if (typeof value !== 'string' || value.length > max) fail(`${label} must be text of at most ${max} characters.`);
  return value;
}
function number(value, label, min, max, fallback) {
  if (value === undefined && fallback !== undefined) return fallback;
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) fail(`${label} must be a finite number between ${min} and ${max}.`);
  return value;
}
function boolean(value, label) {
  if (value === undefined) return false;
  if (typeof value !== 'boolean') fail(`${label} must be true or false.`);
  return value;
}
function id(value, label, max = 100) {
  const result = string(value, label, max);
  if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(result)) fail(`${label} contains unsupported characters.`);
  return result;
}
function choice(value, label, options, fallback) {
  const result = value ?? fallback;
  if (!options.includes(result)) fail(`${label} is unsupported.`);
  return result;
}
function color(value, label, fallback) {
  const result = string(value, label, 40, fallback);
  if (!/^(?:#[a-fA-F0-9]{3,4}|#[a-fA-F0-9]{6}|#[a-fA-F0-9]{8}|none|transparent|black|white|red|green|blue|gray|grey)$/i.test(result)) fail(`${label} must be a hex color or a supported plain color.`);
  return result;
}

function dataURL(value, mime, label, inertOriginal = false) {
  if ((!inertOriginal && !RASTER_MIMES.has(mime) && mime !== 'video/mp4' && mime !== HTML_MIME && mime !== 'image/svg+xml') || (inertOriginal && !['image/svg+xml', 'text/html', 'application/zip'].includes(mime))) fail(`${label} has an unsupported MIME type.`);
  const result = string(value, label, Math.ceil(LIMITS.assetBytes / 3) * 4 + 64);
  const prefix = `data:${mime};base64,`;
  if (!result.startsWith(prefix)) fail(`${label} must be an embedded base64 ${mime} image, not a file path or external URL.`);
  const payload = result.slice(prefix.length);
  if (!payload.length || payload.length % 4 || !/^[A-Za-z0-9+/]*={0,2}$/.test(payload)) fail(`${label} contains invalid base64 data.`);
  const byteLength = payload.length / 4 * 3 - (payload.endsWith('==') ? 2 : payload.endsWith('=') ? 1 : 0);
  if (byteLength > LIMITS.assetBytes) fail(`${label} exceeds the 40 MB asset limit.`);
  // A MIME label alone must not turn an embedded script or SVG into a raster asset.
  if (!inertOriginal) {
    const header = atob(payload.slice(0, 11000));
    const valid = mime === 'image/svg+xml' ? true : mime === HTML_MIME ? looksLikeHTML(Uint8Array.from(header, char => char.charCodeAt(0)))
      : mime === 'image/png' ? PNG_SIGNATURE.every((v, i) => header.charCodeAt(i) === v)
      : mime === 'image/jpeg' ? header.charCodeAt(0) === 255 && header.charCodeAt(1) === 216 && header.charCodeAt(2) === 255
        : mime === 'video/mp4' ? isMP4(Uint8Array.from(header, char => char.charCodeAt(0)))
        : header.startsWith('RIFF') && header.slice(8, 12) === 'WEBP';
    if (!valid) fail(`${label} bytes do not match its MIME type.`);
  }
  return { value: result, byteLength };
}

/**
 * Every edit, preview and save validates the whole project again, yet asset bytes rarely change.
 * Remember each canonical asset so an identical one skips the base64 scan and SVG serialization.
 * A hit requires every field to be identical: strings by value and SVG/HTML documents by reference.
 * Parsed files and clipboard data always arrive as new objects, so they are still fully checked.
 * Canonical documents are shared by undo snapshots and must never be mutated in place.
 */
const VALIDATED_ASSET_TTL = 10 * 60 * 1000;
const validatedAssets = new Map();
let validatedAssetSweep = 0;

function validatedAsset(raw) {
  const entry = validatedAssets.get(raw.id);
  if (!entry) return null;
  const keys = Object.keys(raw);
  // Validation returns a new SVG/HTML document, while the project keeps the one that was checked.
  if (keys.length !== entry.keys || !keys.every(key => Object.hasOwn(entry.asset, key)
    && (raw[key] === entry.asset[key] || raw[key] === entry.source[key]))) return null;
  entry.used = Date.now();
  return entry;
}

function rememberValidatedAsset(asset, bytes, raw) {
  const now = Date.now();
  // Do not keep the images of closed projects alive: drop entries that are no longer validated.
  if (now - validatedAssetSweep > 60000 || validatedAssets.size >= LIMITS.assets * 2) {
    validatedAssetSweep = now;
    for (const [key, entry] of validatedAssets) if (now - entry.used > VALIDATED_ASSET_TTL) validatedAssets.delete(key);
    if (validatedAssets.size >= LIMITS.assets * 2) validatedAssets.clear();
  }
  validatedAssets.set(asset.id, { asset: { ...asset }, source: { svgDocument: raw.svgDocument, htmlFigure: raw.htmlFigure }, keys: Object.keys(asset).length, bytes, used: now });
}

/** Validate untrusted parsed JSON, discard unknown fields, and return a fresh model. */
export function validateProject(input) {
  return validateProjectInternal(input);
}

/** Deck views can share one canonical registry. Standalone results remain independent. */
export function validateProjectBatch(inputs, { shareAssets = false } = {}) {
  if (!Array.isArray(inputs) || inputs.length > 100) fail('a validation batch must contain at most 100 projects.');
  const assetCache = new Map();
  return inputs.map(input => {
    const project = validateProjectInternal(input, assetCache);
    if (!shareAssets) project.assets = project.assets.map(asset => ({ ...asset }));
    return project;
  });
}

function validateProjectInternal(input, assetCache) {
  const p = object(input, 'project');
  if (p.format !== 'figure-editor' || p.version !== 1) fail('only figure-editor version 1 projects are supported.');
  const c = object(p.canvas, 'canvas');
  if (!Array.isArray(p.assets) || p.assets.length > LIMITS.assets) fail('assets must be an array with at most 500 entries.');
  if (!Array.isArray(p.items) || p.items.length > LIMITS.items) fail('items must be an array with at most 2000 entries.');
  const project = {
    format: 'figure-editor', version: 1, id: id(p.id, 'project.id'), name: string(p.name, 'project.name', 300, 'Untitled figure'),
    canvas: { width: number(c.width, 'canvas.width', 1, 16000), height: number(c.height, 'canvas.height', 1, 16000), background: color(c.background, 'canvas.background', '#ffffff') }, assets: [], items: [],
  };
  const cachedAssets = assetCache?.get(p.assets);
  const assetsById = cachedAssets?.byId ?? new Map();
  let totalBytes = 0;
  if (cachedAssets) {
    project.assets = cachedAssets.assets;
  } else for (const raw of p.assets) {
    const a = object(raw, 'asset');
    const assetID = id(a.id, 'asset.id');
    if (assetsById.has(assetID)) fail(`duplicate asset ID ${assetID}.`);
    const known = validatedAsset(a);
    if (known) {
      totalBytes += known.bytes;
      if (totalBytes > LIMITS.totalBytes) fail('embedded assets exceed the 160 MB project limit.');
      const copy = { ...known.asset };
      project.assets.push(copy);
      assetsById.set(assetID, copy);
      continue;
    }
    const bytesBefore = totalBytes;
    const mime = string(a.mime, 'asset.mime', 100);
    const svgDocument = mime === 'image/svg+xml' ? validateSVGDocument(a.svgDocument) : null;
    if (svgDocument && svgDataURL(svgDocument) !== a.dataUrl) fail('SVG bytes do not match the validated vector document.');
    const embedded = dataURL(a.dataUrl, mime, 'asset.dataUrl');
    totalBytes += embedded.byteLength;
    const asset = {
      id: assetID, name: string(a.name, 'asset.name', 1000, 'Image'), mime, dataUrl: embedded.value,
      width: number(a.width, 'asset.width', 1, 100000), height: number(a.height, 'asset.height', 1, 100000),
      size: number(a.size, 'asset.size', 0, Number.MAX_SAFE_INTEGER, embedded.byteLength),
      lastModified: number(a.lastModified, 'asset.lastModified', 0, Number.MAX_SAFE_INTEGER, 0),
      sourceKind: choice(a.sourceKind, 'asset.sourceKind', ['copy', 'linked'], 'copy'),
    };
    if (svgDocument) {
      asset.svgDocument = svgDocument;
      const dimensions = svgDimensions(svgDocument);
      if (dimensions.width !== asset.width || dimensions.height !== asset.height) fail('SVG dimensions do not match its document.');
    }
    if (mime === 'video/mp4') {
      const poster = dataURL(a.posterDataUrl, 'image/png', 'asset.posterDataUrl');
      asset.posterDataUrl = poster.value; totalBytes += poster.byteLength;
      asset.posterWidth = number(a.posterWidth, 'asset.posterWidth', 1, 1920);
      asset.posterHeight = number(a.posterHeight, 'asset.posterHeight', 1, 1080);
      asset.duration = number(a.duration, 'asset.duration', Number.MIN_VALUE, Number.MAX_SAFE_INTEGER);
    }
    if (mime === HTML_MIME) {
      const poster = dataURL(a.posterDataUrl, 'image/png', 'asset.posterDataUrl');
      const metadata = validateSnapshot(poster.value);
      asset.posterDataUrl = poster.value; totalBytes += poster.byteLength;
      asset.posterWidth = number(a.posterWidth, 'asset.posterWidth', 1, 8192);
      asset.posterHeight = number(a.posterHeight, 'asset.posterHeight', 1, 8192);
      if (asset.posterWidth !== metadata.posterWidth || asset.posterHeight !== metadata.posterHeight) fail('HTML snapshot dimensions do not match its PNG.');
      asset.hasSnapshot = boolean(a.hasSnapshot, 'asset.hasSnapshot');
      if (asset.width > 4096 || asset.height > 4096 || asset.width * asset.height > 4_000_000) fail('HTML chart viewport is too large.');
    }
    for (const key of ['relativePath', 'fingerprint']) if (a[key] !== undefined) asset[key] = string(a[key], `asset.${key}`, 2000);
    if (a.mcpRootId !== undefined) {
      if (typeof a.mcpRootId !== 'string' || !/^[0-9a-f]{64}$/.test(a.mcpRootId)) fail('asset.mcpRootId must be a lowercase SHA-256 identifier.');
      asset.mcpRootId = a.mcpRootId;
    }
    if (a.sourceOrigin !== undefined) asset.sourceOrigin = choice(a.sourceOrigin, 'asset.sourceOrigin', ['file', 'clipboard']);
    if (a.linkToken !== undefined) asset.linkToken = id(a.linkToken, 'asset.linkToken', 200);
    if (a.linkPersistence !== undefined) asset.linkPersistence = choice(a.linkPersistence, 'asset.linkPersistence', ['browser', 'session']);
    if (a.rasterized !== undefined) asset.rasterized = boolean(a.rasterized, 'asset.rasterized');
    if (a.rasterizationScale !== undefined) asset.rasterizationScale = number(a.rasterizationScale, 'asset.rasterizationScale', Number.MIN_VALUE, 16);
    if (a.originalDataUrl !== undefined || a.originalMime !== undefined) {
      const originalMime = string(a.originalMime, 'asset.originalMime', 100);
      const original = dataURL(a.originalDataUrl, originalMime, 'asset.originalDataUrl', true);
      asset.originalDataUrl = original.value;
      asset.originalMime = originalMime;
      totalBytes += original.byteLength;
      if (a.originalName !== undefined) asset.originalName = string(a.originalName, 'asset.originalName', 300);
    }
    if (a.htmlFigure !== undefined) {
      if (mime !== 'image/png') fail('Editable HTML Figures require a PNG preview.');
      asset.htmlFigure = validateHTMLFigure(a.htmlFigure);
      const bytes = new TextEncoder().encode(asset.htmlFigure.html).length;
      if (bytes > 12 * 1024 * 1024) fail('editable HTML exceeds 12 MB.');
      totalBytes += bytes;
    }
    if (totalBytes > LIMITS.totalBytes) fail('embedded assets exceed the 160 MB project limit.');
    rememberValidatedAsset(asset, totalBytes - bytesBefore, a);
    project.assets.push(asset);
    assetsById.set(assetID, asset);
  }
  if (assetCache && !cachedAssets) assetCache.set(p.assets, { assets: project.assets, byId: assetsById });
  const itemIDs = new Set();
  let shapeCommands = 0;
  for (const raw of p.items) {
    const item = object(raw, 'item');
    const itemID = id(item.id, 'item.id');
    if (itemIDs.has(itemID)) fail(`duplicate item ID ${itemID}.`);
    itemIDs.add(itemID);
    const type = choice(item.type, 'item.type', ['image', 'video', 'html', 'text', 'shape', ...SHAPE_TYPES]);
    const canonical = {
      id: itemID, type, name: string(item.name, 'item.name', 1000, type === 'text' ? 'Text' : type === 'image' ? 'Image' : type === 'video' ? 'Video' : 'Shape'),
      x: number(item.x, 'item.x', -100000, 100000), y: number(item.y, 'item.y', -100000, 100000),
      width: number(item.width, 'item.width', isLineShape(item) ? 0 : 0.01, 100000), height: number(item.height, 'item.height', isLineShape(item) ? 0 : 0.01, 100000),
      rotation: number(item.rotation, 'item.rotation', -36000, 36000, 0), opacity: number(item.opacity, 'item.opacity', 0, 1, 1),
      locked: boolean(item.locked, 'item.locked'), hidden: boolean(item.hidden, 'item.hidden'),
    };
    if (isMediaItem(canonical)) {
      canonical.assetId = id(item.assetId, 'item.assetId');
      const asset = assetsById.get(canonical.assetId);
      if (!asset) fail(`image ${itemID} refers to a missing asset.`);
      if ((type === 'video') !== (asset.mime === 'video/mp4')) fail(`item ${itemID} has an incompatible asset type.`);
      if ((type === 'html') !== (asset.mime === HTML_MIME)) fail(`item ${itemID} has an incompatible asset type.`);
      if (['video', 'html'].includes(type) && (item.crop !== undefined || item.shadow !== undefined || item.softEdge !== undefined)) fail('video and HTML crop, shadow and soft edges are not supported.');
      if (item.imageFit !== undefined) {
        if (type !== 'image' || item.imageFit !== 'contain') fail('imageFit must be contain on an image object.');
        canonical.imageFit = 'contain';
      }
      if (item.crop !== undefined) canonical.crop = validateCrop(item.crop);
      if (item.shadow !== undefined) canonical.shadow = validateShadow(item.shadow);
      if(type==='image' && ['stroke','strokeWidth','strokeGradient'].some(key=>item[key]!==undefined)){
        canonical.stroke=color(item.stroke,'item.stroke','none');
        canonical.strokeWidth=number(item.strokeWidth,'item.strokeWidth',0,1000,0);
        canonical.strokeOpacity=number(item.strokeOpacity,'item.strokeOpacity',0,1,1);
        canonical.strokeDash=choice(item.strokeDash,'item.strokeDash',['solid','dash','dot'],'solid');
        if(item.strokeGradient!==undefined)canonical.strokeGradient=validateGradient(item.strokeGradient);
      }
    } else if (type === 'text') {
      canonical.text = string(item.text, 'item.text', 100000, '').replace(/\r\n?/g, '\n');
      canonical.fontFamily = string(item.fontFamily, 'item.fontFamily', 200, 'Arial');
      canonical.fontSize = number(item.fontSize, 'item.fontSize', 1, 2000, 24);
      canonical.fontWeight = choice(item.fontWeight, 'item.fontWeight', ['normal', 'bold', '100', '200', '300', '400', '500', '600', '700', '800', '900', 100, 200, 300, 400, 500, 600, 700, 800, 900], 'normal');
      canonical.fontStyle = choice(item.fontStyle, 'item.fontStyle', ['normal', 'italic', 'oblique'], 'normal');
      canonical.color = color(item.color, 'item.color', '#111827');
      canonical.align = choice(item.align, 'item.align', ['left', 'center', 'right'], 'left');
    } else {
      canonical.fill = color(item.fill, 'item.fill', isLineShape(item) ? 'none' : '#ffffff');
      canonical.stroke = color(item.stroke, 'item.stroke', '#111827');
      canonical.strokeWidth = number(item.strokeWidth, 'item.strokeWidth', 0, 1000, 2);
      canonical.fillOpacity = number(item.fillOpacity, 'item.fillOpacity', 0, 1, 1);
      canonical.strokeOpacity = number(item.strokeOpacity, 'item.strokeOpacity', 0, 1, 1);
      if(item.fillGradient !== undefined && !isLineShape(item))canonical.fillGradient=validateGradient(item.fillGradient);
      if(item.strokeGradient !== undefined)canonical.strokeGradient=validateGradient(item.strokeGradient);
      canonical.strokeDash = choice(item.strokeDash, 'item.strokeDash', ['solid', 'dash', 'dot'], 'solid');
      if (isLineShape(item) && item.connector !== undefined) {
        canonical.connector = choice(item.connector, 'item.connector', ['elbow', 'curved']);
        canonical.connectorFlipX = boolean(item.connectorFlipX, 'item.connectorFlipX');
        canonical.connectorFlipY = boolean(item.connectorFlipY, 'item.connectorFlipY');
      }
      if (type === 'shape') {
        Object.assign(canonical, validateShape(item));
        shapeCommands += canonical.paths.reduce((sum,p)=>sum+p.commands.length,0);
        if (shapeCommands > 50000) fail('shape geometry exceeds 50,000 commands.');
      }
      if (type === 'roundRect') canonical.cornerRadius = number(item.cornerRadius, 'item.cornerRadius', 0, 0.5, 1 / 6);
    }
    if (item.shadow !== undefined) canonical.shadow = validateShadow(item.shadow);
    if (item.softEdge !== undefined) canonical.softEdge = number(item.softEdge, 'item.softEdge', 0, MAX_SOFT_EDGE);
    if (item.softEdgeMode !== undefined || item.softEdgeAngle !== undefined || item.softEdgeStrength !== undefined || item.softEdgeRadius !== undefined) {
      if (type !== 'image') fail('softEdgeMode, softEdgeAngle, softEdgeRadius and softEdgeStrength require an image object.');
      if (item.softEdgeMode !== undefined) canonical.softEdgeMode = choice(item.softEdgeMode, 'item.softEdgeMode', ['all', 'single', 'radial']);
      if (item.softEdgeAngle !== undefined) canonical.softEdgeAngle = number(item.softEdgeAngle, 'item.softEdgeAngle', 0, 360);
      if (item.softEdgeRadius !== undefined) canonical.softEdgeRadius = number(item.softEdgeRadius, 'item.softEdgeRadius', 0, MAX_RADIAL_RADIUS);
      if (item.softEdgeStrength !== undefined) canonical.softEdgeStrength = number(item.softEdgeStrength, 'item.softEdgeStrength', 0, MAX_SOFT_EDGE_STRENGTH);
    }
    project.items.push(canonical);
  }
  return project;
}

export function serializeProject(project) { return JSON.stringify(validateProject(project), null, 2); }

function xml(value) {
  // XML 1.0 forbids these controls even when they came from legal JSON strings.
  return String(value).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '\uFFFD')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}
function n(value) { return Number(value.toFixed(6)).toString(); }

function manifest(project) {
  return {
    format: 'figure-editor-source-manifest', version: 1,
    project: { id: project.id, name: project.name },
    canvas: { ...project.canvas, unit: 'CSS px', pixelsPerInch: 96, widthMM: project.canvas.width / 96 * 25.4, heightMM: project.canvas.height / 96 * 25.4 },
    exportNotes: {
      svg: 'Text, editor shapes and SVG assets remain vector. PNG, JPEG, WebP and legacy flattened SVG assets remain raster. Fonts are referenced by family and are not embedded.',
      png: 'All content is rasterized. DPI changes export pixel dimensions and the PNG resolution metadata, not the resolution of the original images.',
      crop: 'Image crops retain the complete embedded source and store a per-object visible rectangle. Restore original reveals the full source at its current scale.',
      video: 'MP4 originals are embedded in projects and PPTX exports. PNG, SVG, PDF, and HTML reports show the stored poster frame.',
      html: 'HTML originals are embedded in projects and run in an isolated chart view. Static exports use the saved PNG snapshot. Interactive zoom and hover state are temporary.',
      localSources: 'Portable projects embed material copies. Local file handles are browser-local permissions, are not serialized, and may require permission or relinking after reopening.',
    },
    sources: project.assets.map(a => ({
      id: a.id, name: a.name, mime: a.mime, width: a.width, height: a.height, size: a.size, lastModified: a.lastModified,
      sourceKind: a.sourceKind, embeddedCopy: true, ...(a.relativePath !== undefined ? { relativePath: a.relativePath } : {}),
      ...(a.sourceOrigin !== undefined ? { sourceOrigin: a.sourceOrigin } : {}),
      ...(a.fingerprint !== undefined ? { fingerprint: a.fingerprint } : {}),
      ...(a.mcpRootId !== undefined ? { mcpRootId: a.mcpRootId } : {}),
      ...(a.linkToken !== undefined ? { linkToken: a.linkToken, linkTokenScope: 'Browser-local reference; file handle is not embedded.' } : {}),
      ...(a.linkPersistence !== undefined ? { linkPersistence: a.linkPersistence } : {}),
      ...(a.rasterized !== undefined ? { rasterized: a.rasterized } : {}),
      ...(a.rasterizationScale !== undefined ? { rasterizationScale: a.rasterizationScale } : {}),
      ...(a.originalMime ? { originalMime: a.originalMime, originalEmbedded: true, renderedAs: a.mime === 'image/svg+xml' ? 'vector' : 'raster' } : {}),
      usedBy: project.items.filter(i => isMediaItem(i) && i.assetId === a.id).map(i => i.id),
    })),
  };
}

export function sourceManifest(project) { return manifest(validateProject(project)); }

function svgFromCanonical(project, { gradientRotation, pixelViewport = false } = {}) {
  requireHTMLSnapshots(project);
  const { width, height, background } = project.canvas;
  // Raster patches must cover even the last source pixel. Converting their viewport
  // through physical units can leave a partially transparent rim in the browser.
  const viewportLength = value => pixelViewport ? n(value) + 'px' : n(value / 96 * 25.4) + 'mm';
  const assets = new Map(project.assets.map(a => [a.id, a]));
  const usedIDs = new Set(project.items.map(item => item.id));
  let shadowIndex = 0;
  const effectID = prefix => { let id; do { id = `${prefix}-${shadowIndex++}`; } while (usedIDs.has(id)); usedIDs.add(id); return id; };
  const lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<svg xmlns="http://www.w3.org/2000/svg" width="${viewportLength(width)}" height="${viewportLength(height)}" viewBox="0 0 ${n(width)} ${n(height)}">`,
    `<title>${xml(project.name)}</title>`,
    '<desc>Figure Editor export. Text, shapes and SVG assets are vector; bitmap images remain raster. Fonts are not embedded.</desc>',
    `<metadata>${xml(JSON.stringify(manifest(project)))}</metadata>`,
    `<rect width="${n(width)}" height="${n(height)}" fill="${xml(background)}"/>`,
  ];
  for (const item of project.items) {
    if (item.hidden) continue;
    const paintItem=gradientRotation===undefined ? item : {...item,gradientRotation};
    const { width: w, height: h } = item;
    lines.push(`<g id="${xml(item.id)}" transform="translate(${n(item.x)} ${n(item.y)}) rotate(${n(item.rotation)} ${n(w / 2)} ${n(h / 2)})" opacity="${n(item.opacity)}">`);
    const contentStart = lines.length;
    if (isMediaItem(item)) {
      const asset = assets.get(item.assetId), c = imageCrop(item), rect = imageContentRect(item, asset);
      if (item.crop) {
        const origin = item.imageFit === 'contain' ? ` x="${n(rect.x)}" y="${n(rect.y)}"` : '';
        lines.push(`<svg${origin} width="${n(rect.width)}" height="${n(rect.height)}" viewBox="${c.x} ${c.y} ${c.width} ${c.height}" preserveAspectRatio="none" overflow="hidden">`);
      }
      lines.push(`<image x="${item.crop ? 0 : n(rect.x)}" y="${item.crop ? 0 : n(rect.y)}" width="${item.crop ? '1' : n(rect.width)}" height="${item.crop ? '1' : n(rect.height)}" preserveAspectRatio="none" href="${xml(posterSource(asset))}"/>`);
      if (item.crop) lines.push('</svg>');
      if(item.type==='image')lines.push(imageBorderSVG(paintItem,`picture-border-${project.id}-${item.id}`));
    } else if (item.type === 'text') {
      const textX = item.align === 'center' ? w / 2 : item.align === 'right' ? w : 0;
      const anchor = item.align === 'center' ? 'middle' : item.align === 'right' ? 'end' : 'start';
      lines.push(`<text xml:space="preserve" font-family="${xml(item.fontFamily + ', Arial, sans-serif')}" font-size="${n(item.fontSize)}" font-weight="${xml(item.fontWeight)}" font-style="${xml(item.fontStyle)}" fill="${xml(item.color)}" text-anchor="${anchor}">`);
      item.text.split('\n').forEach((line, index) => lines.push(`<tspan x="${n(textX)}" y="${n(item.fontSize * (1 + index * 1.2))}">${xml(line)}</tspan>`));
      lines.push('</text>');
    } else if (item.type === 'shape') {
      lines.push(vectorShapeSVG(paintItem, `shape-${project.id}-${item.id}`));
    } else {
      lines.push(presetShapeSVG(paintItem, `preset-${project.id}-${item.id}`));
    }
    const feathered = hasSoftEdge(item);
    if (item.shadow || feathered) {
      const source = lines.splice(contentStart).join('\n');
      const content = feathered ? softEdgeSVG(item, source, effectID(`figure-soft-edge-${project.id}-${item.id}`), softEdgeBounds(item, assets.get(item.assetId))) : source;
      lines.push(item.type === 'image'
        ? imageShadowSVG(item, assets.get(item.assetId), effectID(`figure-shadow-${project.id}-${item.id}`)) + content
        : objectShadowSVG(item, content, effectID(`figure-native-shadow-${project.id}-${item.id}`)));
    }
    lines.push('</g>');
  }
  lines.push('</svg>');
  return lines.join('\n');
}

export function projectToSVG(project) { return svgFromCanonical(validateProject(project)); }

function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let j = 0; j < 8; j++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return (crc ^ 0xffffffff) >>> 0;
}

async function withPNGResolution(blob, dpi) {
  const data = new Uint8Array(await blob.arrayBuffer());
  if (!PNG_SIGNATURE.every((v, i) => data[i] === v)) throw new Error('The browser returned an invalid PNG.');
  const chunk = new Uint8Array(21);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, 9);
  chunk.set([112, 72, 89, 115], 4); // pHYs
  const pixelsPerMeter = Math.round(dpi / 0.0254);
  view.setUint32(8, pixelsPerMeter);
  view.setUint32(12, pixelsPerMeter);
  chunk[16] = 1;
  view.setUint32(17, crc32(chunk.subarray(4, 17)));
  const parts = [data.subarray(0, 8)];
  let offset = 8;
  let inserted = false;
  while (offset + 12 <= data.length) {
    const length = new DataView(data.buffer, data.byteOffset + offset, 4).getUint32(0);
    const end = offset + length + 12;
    if (end > data.length) throw new Error('The browser returned a truncated PNG.');
    const type = String.fromCharCode(...data.subarray(offset + 4, offset + 8));
    if (type !== 'pHYs') parts.push(data.subarray(offset, end));
    if (type === 'IHDR') { parts.push(chunk); inserted = true; }
    offset = end;
    if (type === 'IEND') break;
  }
  if (!inserted) throw new Error('The browser returned a PNG without dimensions.');
  return new Blob(parts, { type: 'image/png' });
}

/** Render once at physical DPI; release the canvas and SVG URL after the consumer finishes. */
export async function withRasterCanvas(input, dpi, consume, format = 'PNG', { gradientRotation, patchSize } = {}) {
  const project = validateProject(input);
  // A local picture patch can be smaller than one CSS pixel or larger than a slide.
  // Use its true extent for the SVG viewBox while keeping the ordinary output pixel limits.
  if (patchSize) {
    for (const key of ['width', 'height']) project.canvas[key] = number(patchSize[key], `patch ${key}`, Number.MIN_VALUE, Number.MAX_SAFE_INTEGER);
  }
  number(dpi, 'export DPI', 1, 2400);
  if(gradientRotation!==undefined)number(gradientRotation, 'gradient rotation', -36000, 36000);
  const width = Math.max(1, Math.round(project.canvas.width * dpi / 96));
  const height = Math.max(1, Math.round(project.canvas.height * dpi / 96));
  if (width > 32767 || height > 32767 || width * height > 100000000) throw new Error(`${format} export exceeds 100 megapixels or 32767 pixels per side. Reduce canvas size or DPI.`);
  if (typeof document === 'undefined' || typeof Image === 'undefined') throw new Error(`${format} export requires a browser.`);
  if (document.fonts?.ready) await document.fonts.ready;
  const svgBlob = new Blob([svgFromCanonical(project,{gradientRotation, pixelViewport: !!patchSize})], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(svgBlob);
  let canvas;
  try {
    canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const image = await new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('The browser could not render the figure. Check the imported images and fonts.'));
      img.src = url;
    });
    const context = canvas.getContext('2d');
    if (!context) throw new Error('This browser could not allocate a drawing canvas. Reduce export size.');
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = 'high';
    context.drawImage(image, 0, 0, width, height);
    return await consume(canvas, context, project);
  } finally {
    URL.revokeObjectURL(url);
    if (canvas) { canvas.width = 0; canvas.height = 0; }
  }
}

/** Rasterize at the requested physical DPI and write a matching PNG pHYs chunk. */
export async function exportPNG(input, dpi = 300) {
  return withRasterCanvas(input, dpi, async canvas => {
    const blob = await new Promise((resolve, reject) => canvas.toBlob(value => value ? resolve(value) : reject(new Error('The browser could not encode this PNG. Reduce export size.')), 'image/png'));
    return withPNGResolution(blob, dpi);
  });
}

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.append(link);
  link.click();
  link.remove();
  // Defer cleanup so browsers can finish beginning the download.
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
