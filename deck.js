import { isMediaItem } from './video.js';
import { cloneShape } from './shape.js';
import { cloneGuides, validateGuides } from './guides.js';
import { validateOriginalPPTX } from './pptx-source.js';
/** Multi-slide projects. The asset registry is shared; each slide owns its canvas and items. */
import { createProject, uid, validateProject, validateProjectBatch, sourceManifest } from './core.js';

const MAX_SLIDES = 100;
const MAX_ITEMS = 10000;

function fail(message) { throw new Error(`Invalid figure deck: ${message}`); }
function object(value, label) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail(`${label} must be an object.`);
  return value;
}
function safeId(value, label) {
  if (typeof value !== 'string' || value.length > 100 || !/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(value)) fail(`${label} must be a safe ID of 1–100 characters.`);
  return value;
}
function safeName(value, label, fallback) {
  if (value === undefined) return fallback;
  if (typeof value !== 'string' || value.length > 300) fail(`${label} must be text of at most 300 characters.`);
  return value;
}

export function createDeck() {
  const p = createProject();
  const slide = { id: uid(), name: 'Slide 1', canvas: p.canvas, items: [] };
  return { format: 'figure-editor', version: 2, id: p.id, name: p.name, assets: [], slides: [slide], activeSlideId: slide.id };
}

/** Return a canonical copy. Existing single-figure v1 files migrate without altering assets. */
export function validateDeck(input) {
  const p = object(input, 'project');
  if (p.format !== 'figure-editor') fail('only figure-editor projects are supported.');
  if (p.version === 1) {
    const legacy = validateProject(p);
    const slide = { id: uid(), name: 'Slide 1', canvas: legacy.canvas, items: legacy.items };
    return { format: 'figure-editor', version: 2, id: legacy.id, name: legacy.name, assets: legacy.assets, slides: [slide], activeSlideId: slide.id };
  }
  if (p.version !== 2) fail('only figure-editor versions 1 and 2 are supported.');
  const deckId = safeId(p.id, 'project.id');
  const name = safeName(p.name, 'project.name', 'Untitled figure');
  if (!Array.isArray(p.slides) || !p.slides.length || p.slides.length > MAX_SLIDES) fail(`projects must contain 1–${MAX_SLIDES} slides.`);
  const slideIDs = new Set();
  const guides = [];
  let itemCount = 0;
  const views = p.slides.map((raw, index) => {
    const slide = object(raw, `slide ${index + 1}`);
    const slideId = safeId(slide.id, 'slide.id');
    if (slideIDs.has(slideId)) fail(`duplicate slide ID ${slideId}.`);
    slideIDs.add(slideId);
    guides.push(slide.guides === undefined ? undefined : validateGuides(slide.guides));
    if (!Array.isArray(slide.items)) fail('slide.items must be an array.');
    itemCount += slide.items.length;
    if (itemCount > MAX_ITEMS) fail(`projects may contain at most ${MAX_ITEMS.toLocaleString('en-US')} objects across all slides.`);
    return { format: 'figure-editor', version: 1, id: slideId, name: safeName(slide.name, 'slide.name', `Slide ${index + 1}`), canvas: slide.canvas, items: slide.items, assets: p.assets };
  });
  const activeSlideId = safeId(p.activeSlideId, 'activeSlideId');
  if (!slideIDs.has(activeSlideId)) fail('activeSlideId refers to a missing slide.');
  // Asset bytes are validated once; every slide still receives full geometry and reference checks.
  const validated = validateProjectBatch(views, { shareAssets: true });
  const itemIDs = new Set();
  for (const slide of validated) for (const item of slide.items) {
    if (itemIDs.has(item.id)) fail(`duplicate object ID ${item.id} across slides.`);
    itemIDs.add(item.id);
  }
  return {
    format: 'figure-editor', version: 2, id: deckId, name, assets: validated[0].assets,
    slides: validated.map((slide, index) => ({ id: slide.id, name: slide.name, canvas: slide.canvas, items: slide.items, ...(guides[index] !== undefined ? { guides: guides[index] } : {}) })), activeSlideId,
    ...(p.originalPptx === undefined ? {} : { originalPptx: validateOriginalPPTX(p.originalPptx) }),
  };
}

export function cloneSlide(slide) {
  return { ...slide, canvas: { ...slide.canvas }, ...(slide.guides !== undefined ? { guides: cloneGuides(slide.guides) } : {}),
    items: slide.items.map(item => ({ ...item, ...cloneShape(item), ...(item.crop ? { crop: { ...item.crop } } : {}),
      ...(item.shadow ? { shadow: { ...item.shadow } } : {}) })) };
}

/** Cheap independent undo snapshot of an already validated deck; binary data are immutable strings. */
export function cloneDeck(deck) {
  return { ...deck, assets: deck.assets.map(asset => ({ ...asset })), slides: deck.slides.map(cloneSlide) };
}

export function currentSlide(deck) {
  const slide = deck.slides.find(value => value.id === deck.activeSlideId);
  if (!slide) fail('activeSlideId refers to a missing slide.');
  return slide;
}

/** Create a canvas object referencing an existing project asset, using the Place button's fit and stagger. */
export function createAssetItem(slide, asset, position) {
  const scale = Math.min(1, slide.canvas.width * 0.43 / asset.width, slide.canvas.height * 0.65 / asset.height);
  const offset = 60 + (slide.items.length % 6) * 18;
  const type = asset.mime === 'text/html' ? 'html' : asset.mime === 'video/mp4' ? 'video' : 'image';
  return {
    id: uid(), type, assetId: asset.id, name: asset.name,
    x: position?.x ?? offset, y: position?.y ?? offset, width: asset.width * scale, height: asset.height * scale,
    rotation: 0, opacity: 1, locked: false, hidden: false,
  };
}

/** Lightweight live v1 view for the existing editor/exporter. Reassignments must be synced to the deck. */
export function slideProject(deck, slideId = deck.activeSlideId) {
  const slide = deck.slides.find(value => value.id === slideId);
  if (!slide) fail('requested slide does not exist.');
  return { format: 'figure-editor', version: 1, id: deck.id, name: deck.name, assets: deck.assets, canvas: slide.canvas, items: slide.items };
}

export function serializeDeck(deck) { return JSON.stringify(validateDeck(deck), null, 2); }

function ensureRoom(deck, extraItems = 0) {
  if (deck.slides.length >= MAX_SLIDES) throw new Error(`A project can contain at most ${MAX_SLIDES} slides.`);
  if (deck.slides.reduce((sum, slide) => sum + slide.items.length, extraItems) > MAX_ITEMS) throw new Error(`A project can contain at most ${MAX_ITEMS.toLocaleString('en-US')} objects across all slides.`);
}

/** Insert a blank slide after the active slide, retaining its canvas dimensions/background. */
export function addSlide(deck) {
  const active = currentSlide(deck);
  ensureRoom(deck);
  const slide = { id: uid(), name: `Slide ${deck.slides.length + 1}`, canvas: { ...active.canvas }, items: [] };
  deck.slides.splice(deck.slides.indexOf(active) + 1, 0, slide);
  deck.activeSlideId = slide.id;
  return slide;
}

/** Duplicate editable content, giving the slide and its objects new identities; assets remain shared. */
export function duplicateSlide(deck, sourceId = deck.activeSlideId, name) {
  const sourceIndex = deck.slides.findIndex(page => page.id === sourceId);
  if (sourceIndex < 0) fail(`Unknown slide: ${sourceId}.`);
  const source = deck.slides[sourceIndex];
  ensureRoom(deck, source.items.length);
  const copyName = safeName(name, 'slide.name', `${source.name.slice(0, 295)} copy`);
  if (!copyName.trim()) fail('slide.name cannot be blank.');
  const slide = {
    id: uid(), name: copyName, canvas: { ...source.canvas },
    ...(source.guides !== undefined ? { guides: cloneGuides(source.guides, { newIds: true }) } : {}),
    items: source.items.map(item => ({ ...item, ...cloneShape(item), ...(item.crop ? { crop: { ...item.crop } } : {}),
      ...(item.shadow ? { shadow: { ...item.shadow } } : {}), id: uid() })),
  };
  deck.slides.splice(sourceIndex + 1, 0, slide);
  deck.activeSlideId = slide.id;
  return slide;
}

/** Delete only the active slide. Original/shared assets are retained for the remaining project. */
export function deleteSlide(deck) {
  const active = currentSlide(deck);
  if (deck.slides.length <= 1) throw new Error('The last slide cannot be deleted.');
  const index = deck.slides.indexOf(active);
  deck.slides.splice(index, 1);
  const next = deck.slides[Math.min(index, deck.slides.length - 1)];
  deck.activeSlideId = next.id;
  return next;
}

/** Move a selected group to an original-order boundary, retaining all record identities. */
export function moveSlides(deck, selectedSlideIds, insertionIndex) {
  if (!Number.isInteger(insertionIndex) || insertionIndex < 0 || insertionIndex > deck.slides.length) {
    throw new Error('The slide insertion position must be an integer between 0 and the slide count.');
  }
  const ids = new Set(selectedSlideIds);
  if (!ids.size) throw new Error('Select at least one slide to move.');
  const moving = deck.slides.filter(slide => ids.has(slide.id));
  if (moving.length !== ids.size) throw new Error('A slide selected for moving does not exist.');
  const removedBefore = deck.slides.slice(0, insertionIndex).filter(slide => ids.has(slide.id)).length;
  const reordered = deck.slides.filter(slide => !ids.has(slide.id));
  reordered.splice(insertionIndex - removedBefore, 0, ...moving);
  if (reordered.every((slide, index) => slide === deck.slides[index])) return false;
  deck.slides = reordered;
  return true;
}

/** Index the objects using each asset in slide and layer order. The live deck is already validated. */
export function deckAssetUsage(deck) {
  const usage = new Map(deck.assets.map(asset => [asset.id, []]));
  for (const slide of deck.slides) for (const item of slide.items) if (isMediaItem(item)) {
    usage.get(item.assetId).push({ slideId: slide.id, slideName: slide.name, itemId: item.id, hidden: item.hidden });
  }
  return usage;
}

export function deckSourceManifest(input) {
  const deck = validateDeck(input);
  const base = sourceManifest(slideProject(deck));
  const usage = deckAssetUsage(deck);
  return {
    format: 'figure-editor-source-manifest', version: 2, project: { id: deck.id, name: deck.name }, activeSlideId: deck.activeSlideId,
    slides: deck.slides.map(slide => ({
      id: slide.id, name: slide.name, itemCount: slide.items.length,
      canvas: { ...slide.canvas, unit: 'CSS px', pixelsPerInch: 96, widthMM: slide.canvas.width / 96 * 25.4, heightMM: slide.canvas.height / 96 * 25.4 },
    })),
    exportNotes: { ...base.exportNotes, slides: 'PNG and SVG exports contain only the selected slide. The editable project retains all slides and their shared original assets.' },
    sources: base.sources.map(source => ({ ...source, usedBy: usage.get(source.id) })),
  };
}
