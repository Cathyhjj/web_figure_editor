import { openSVGEditor, editableSVGAsset } from './svg-editor.js';
import { shapeSVG as vectorShapeSVG, cloneShape } from './shape.js';
import { initShapeGallery } from './shape-catalog.js';
import { SAC_TEXT_STYLE } from './sac-theme.js';
import { createSACStyle, initSACStyles } from './sac-styles.js';
import { loadPosterPictures, attachPosterPictures } from './sac-poster.js';
import { initShapeDrawing } from './shape-drawing.js';
import { moveArrowPoint, rebuildArrow } from './vector-arrow.js';
import { appendArrowHandles, arrowMidpoints } from './vector-arrow-editor.js';
import { isMediaItem, posterSource } from './video.js';
import { createChartFrame } from './html-chart.js';
import { initHTMLImport } from './html-import.js';
import { openHTMLFigureEditor, isHTMLFigure } from './html-figure-editor.js';
import { uid, projectToSVG, exportPNG, downloadBlob } from './core.js';
import { splitDraft, sameDraftData, mergeDraft, draftAssetKey, draftAssetRange } from './draft-store.js';
import { createDeck, validateDeck, cloneDeck, currentSlide, createAssetItem, slideProject, deckSourceManifest, addSlide, duplicateSlide, moveSlides } from './deck.js';
import { pickProjectFile, readProjectFile, readProjectFileState, writeProjectFile, checkProjectFileRevision } from './project-files.js';
import { createRecentProjects, openRecentProject } from './recent-projects.js';
import { initRecentProjectMenu } from './recent-project-menu.js';
import { importFiles, pickImages, importFolderFiles, pickFolder, importDroppedFiles, linkAsset, refreshAsset, replaceAsset, prepareAssetImport } from './assets.js?v=locate-1';
import { buildAssetTree } from './asset-tree.js';
import { locateAsset } from './locate.js';
import { hasSavedLocalSource, needsLocalSource, saveClipboardAsset, savePastedSources } from './local-source.js';
import { generateHTMLReport } from './report.js';
import { exportPPTX, pptxLayout } from './pptx.js';
import { initPPTXImport, localAPI } from './pptx-import.js';
import { unchangedOriginalPPTX } from './pptx-source.js';
import { POWERPOINT_MIME, initPowerPointPaste } from './pptx-clipboard.js';
import { exportPDF } from './pdf.js';
import { initWindows } from './windows.js';
import { initSlideDrag } from './slide-drag.js';
import { imageShadowSVG, objectShadowSVG, imageBorderSVG, softEdgeBounds } from './shadow.js';
import { shadowEditorMarkup, bindShadowEditor } from './shadow-editor.js';
import { hasSoftEdge, softEdgeSVG } from './soft-edge.js';
import { softEdgeEditorMarkup, bindSoftEdgeEditor } from './soft-edge-editor.js';
import { isShapeItem, isLineShape, shapeSVG, shapeBounds } from './shapes.js';
import { opacityEditorMarkup, shapeEditorMarkup, bindShapeEditor } from './shape-editor.js';
import { imageContentRect, imageCrop, isCropped, cropImage } from './crop.js';
import { createCropEditor } from './crop-editor.js';
import { resizeItem, resizeMediaDimension } from './resize.js';
import { selectionRect, enclosedItemIds } from './selection.js';
import { initFontTools, fontValue } from './font-tools.js';
import { textPointerPosition, textEditorBounds } from './canvas-text-geometry.js';
import { UNITS, fromPixels, formatMeasurement, showMeasurement, readMeasurement } from './units.js';
import { applyLayout, selectionBounds } from './layout.js';
import { initGuideEditor } from './guide-editor.js';
import { itemContentKey, assetVisualInputs, sameInputs, createAssetLibrarySnapshot, assetLibraryMatches } from './render-cache.js';
import { createSlidePreviewTracker } from './slide-preview-cache.js';

import { CLIPBOARD_MIME, createSelection, encodeSelection, decodeSelection, pasteSelection, SLIDE_CLIPBOARD_MIME, SLIDES_CLIPBOARD_MIME, createSlidesClipboard, encodeSlides, decodeSlides, pasteSlides } from './clipboard.js';
import { selectionToPNG } from './clipboard-image.js';

import { formatTitle, formatSection, formatInspectorMarkup, bindFormatInspector } from './format-inspector.js';
import { createObjectContextMenu } from './object-context-menu.js';
import { connectAutomation, describeProject, validateStateDetail, checkSources, inspectSVG, prepareBatch, renderAutomation } from './automation.js';
import { checkExport } from './export-check.js';
import { createDraftWriter, sameDraftFile } from './draft-persistence.js';

const $ = id => document.getElementById(id);
const ns = 'http://www.w3.org/2000/svg';
let project = createDeck(), selected = new Set(), zoom = .75, undoStack = [], redoStack = [];
let selectedSlideIds = new Set([project.activeSlideId]), slideSelectionAnchor = project.activeSlideId;
let fitAfterSorter = false;
const slideSelectionSnapshots = new WeakMap();
let gesture = null, dirty = false, relinkTarget = null, draftTimer, draftDb, pendingText = null, lastPointerItem = null, lastTap = null;
let projectFileHandle = null, projectFileName = '', projectFileRevision = null, projectFilePersistent = true;
const assetOperations = new Map();
// Keep only the operations, never a second deck or rendered image. Applying runs
// the same validation, SVG decoding, revision checks and Undo path as batch_edit.
const automationPreviews = new Map();
// Keep file actions unavailable until the initial draft has finished restoring.
let projectEpoch = 0, editRevision = 0, fileOperation = true;
const AUTOSAVE_DELAY = 1500;
let autosaveEnabled = true, autosaveTimer, autosaveWriting = false, autosaveError = null;
let draftRevision = -1, draftError = null, lastFileSave = null;
try { autosaveEnabled = localStorage.getItem('figure-editor-autosave') !== 'off'; } catch { /* Keep the default when preferences are unavailable. */ }
const collapsedAssetFolders = new Set();
let selectedAssetIds = new Set();
let locatingAsset = false;
let lastPaste = null;
let clipboardWriteId = 0;
let readingSlideClipboard = false;
let libraryImports = 0;
let activeHTMLChart = null;
let canvasText = null;
let panelWindows = null;
const stageContentCache = new WeakMap(), slidePreviewCache = new WeakMap();
const slidePreviewTracker = createSlidePreviewTracker();
let inspectorRenderState = null, stageRenderState = null;
let assetLibrarySnapshot = null;
let measurementUnit = 'px';
try { const saved = localStorage.getItem('figure-editor-unit'); if (Object.hasOwn(UNITS, saved)) measurementUnit = saved; } catch {}
const canFormat = item => item && (item.type === 'image' || item.type === 'shape' || isShapeItem(item));
let shapeDrawing = null;
let libraryImportNotice = { hidden: true, text: '', error: false };
const recentProjects = createRecentProjects();
const recentMenu = initRecentProjectMenu({ history: recentProjects, isBusy: () => fileOperation, open: reopenRecentProject, browse: () => $('open-project').click() });
const clone = cloneDeck;
const slide = () => currentSlide(project);
const escapeHTML = s => String(s ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const chosen = () => slide().items.filter(i=>selected.has(i.id));
const byId = id => slide().items.find(i=>i.id===id);
const assetById = id => id===undefined?undefined:project.assets.find(a=>a.id===id);
function pruneSelection(visibleOnly=false){
 if(!selected.size)return;
 const items=slide().items;
 if(selected.size===1){
  const item=byId(selected.values().next().value);
  if(!item||(visibleOnly&&item.hidden))selected.clear();
  return;
 }
 const keep=new Set();
 for(const item of items)if(!visibleOnly||!item.hidden)keep.add(item.id);
 for(const id of selected)if(!keep.has(id))selected.delete(id);
}
const fontTools = initFontTools({ getItems: chosen, change: action=>change(action,project.activeSlideId), getUnit: () => measurementUnit });
const guideEditor = initGuideEditor({
 context: () => ({ project, slide: slide(), revision: editRevision }), getUnit: () => measurementUnit, getZoom: () => zoom,
 point, svg, change, renderStage, status, prepare: () => { flushText(); shapeDrawing?.cancel(); lastTap=null; lastPointerItem=null; }, isBusy: () => !!gesture || fileOperation,
});
function status(message, error=false) { $('status').textContent=message; $('status').classList.toggle('error',error); }
function snapshot(){const copy=clone(project);slideSelectionSnapshots.set(copy,{ids:[...selectedSlideIds],anchor:slideSelectionAnchor});return copy;}
function resetSlideSelection(){selectedSlideIds=new Set([project.activeSlideId]);slideSelectionAnchor=project.activeSlideId;}
function restoreSlideSelection(saved){const state=slideSelectionSnapshots.get(saved);if(state){selectedSlideIds=new Set(state.ids);slideSelectionAnchor=state.anchor;}else resetSlideSelection();}
function record(before,previewSlideId,{alreadyChanged=false}={}){undoStack.push(before); if(undoStack.length>50)undoStack.shift();redoStack=[];if(!alreadyChanged)changed(previewSlideId);}
function change(action,previewSlideId){settleObjectGesture();flushText();const before=snapshot();try{action();validateDeck(project);record(before,previewSlideId);render();return true;}catch(error){project=before;restoreSlideSelection(before);render();status(error.message,true);return false;}}
function changed(previewSlideId){if(previewSlideId!==false)slidePreviewTracker.invalidate(previewSlideId);dirty=true;editRevision++;automationPreviews.clear();clearTimeout(draftTimer);draftTimer=setTimeout(saveDraft,650);scheduleAutosave();renderAutosave();}
function base(type, x=80,y=80,width=160,height=80){return {id:uid(),type,name:type==='text'?'Text':type==='rect'?'Rectangle':type==='line'?'Line':'Image',x,y,width,height,rotation:0,opacity:1,locked:false,hidden:false};}
const cropEditor=createCropEditor((id,crop)=>{
 const item=byId(id);if(!item||item.locked)return false;
 if(!change(()=>{const updated=cropImage(item,crop);delete item.crop;Object.assign(item,updated);}))return false;
 status(isCropped(item)?'Image cropped. The original is kept; use Restore original to show it again.':'Full image restored.');return true;
});
function svg(tag, attrs={}, text){const el=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))el.setAttribute(k,v);if(text!==undefined)el.textContent=text;return el;}
function closeHTMLChart({dispose=false}={}){
 if(activeHTMLChart){
  if(dispose){activeHTMLChart.viewer.dispose();activeHTMLChart.host.remove();activeHTMLChart=null;}
  else activeHTMLChart.interacting=false;
 }
 $('html-chart-controls').hidden=true;
 if(!dispose)renderStage();
}
function syncHTMLChart(){
 const selection=selected.size===1?byId(selected.values().next().value):null;
 const state=activeHTMLChart,item=state&&byId(state.itemId),asset=state&&assetById(state.assetId);
 if(state){
  if(state.project!==project||state.slideId!==project.activeSlideId||item?.type!=='html'||item.hidden||item.assetId!==state.assetId||asset?.dataUrl!==state.source)closeHTMLChart({dispose:true});
  else if(selection!==item)state.interacting=false;
 }
 const resume=$('html-chart-interact');
 resume.hidden=selection?.type!=='html'||selection.hidden||!!activeHTMLChart?.interacting;
 if(!resume.hidden)resume.textContent=activeHTMLChart?.itemId===selection.id?'Resume interaction':'Interact with chart';
 if(!activeHTMLChart)return;
 const host=state.host,frame=state.viewer.frame;
 host.setAttribute('width',item.width);host.setAttribute('height',item.height);
 host.classList.toggle('is-interacting',state.interacting);
 frame.tabIndex=state.interacting?0:-1;
 frame.toggleAttribute('inert',!state.interacting);
 $('html-chart-controls').hidden=!state.interacting;
 Object.assign(frame.style,{width:`${asset.width}px`,height:`${asset.height}px`,transform:`scale(${item.width/asset.width},${item.height/asset.height})`});
}
async function saveHTMLSnapshot(state=activeHTMLChart,{automatic=false}={}){
 if(!state||state.capturing)return;
 state.capturing=true;$('html-chart-snapshot').disabled=true;
 try{
  const captured=await state.viewer.capture();
  if(activeHTMLChart!==state||state.project!==project||assetById(state.assetId)?.dataUrl!==state.source)return;
  // Decode as well as checking PNG signature/dimensions before accepting child data.
  const image=new Image();image.src=captured.posterDataUrl;await image.decode();
  if(activeHTMLChart!==state||state.project!==project||assetById(state.assetId)?.dataUrl!==state.source)return;
  if(automatic){settleObjectGesture();Object.assign(assetById(state.assetId),captured);changed(false);render();}
  else if(!change(()=>Object.assign(assetById(state.assetId),captured),false))return;
  if(state.interacting)status('Chart snapshot saved for static exports. You can keep using the chart or choose Done to return to layout.');
  else if(!automatic)status('Chart snapshot saved for static exports.');
 }catch(error){
  if(activeHTMLChart===state)status(automatic?'Chart is open. Use Save snapshot when it has finished drawing. '+error.message:error.message,!automatic);
 }finally{
  state.capturing=false;if(activeHTMLChart===state)$('html-chart-snapshot').disabled=false;
 }
}
function openHTMLChart(item){
 const asset=item&&assetById(item.assetId);if(item?.type!=='html'||!asset||item.hidden)return;
 if(activeHTMLChart?.itemId===item.id){activeHTMLChart.interacting=true;selected=new Set([item.id]);render();status('Chart interaction resumed. Choose Done to move the chart on the slide.');return;}
 closeHTMLChart({dispose:true});flushText();selected=new Set([item.id]);render();
 const state={itemId:item.id,assetId:asset.id,source:asset.dataUrl,project,slideId:project.activeSlideId,capturing:false,interacting:true,
  group:svg('g'),host:svg('foreignObject',{id:'html-chart-overlay'})};
 try{state.viewer=createChartFrame(asset,{
  onEscape:()=>{if(activeHTMLChart===state){closeHTMLChart();$('workspace').focus({preventScroll:true});status('Back to layout. Double-click the chart to interact again.');}},
  onWarning:message=>{if(activeHTMLChart===state)status(message,true);},
 });}catch(error){status('Could not open HTML chart. Choose a valid UTF-8 HTML file. '+error.message,true);return;}
 activeHTMLChart=state;
 state.host.append(state.viewer.frame);state.group.append(state.host);
 $('html-chart-snapshot').disabled=false;renderStage();
 status('Use the chart’s own controls to rotate, zoom or explore. Choose Done to move the chart on the slide.');
 state.viewer.ready.then(ready=>{
  if(!ready||activeHTMLChart!==state){if(activeHTMLChart===state)status('Chart loading timed out. Check that scripts and data are embedded or available.',true);return;}
  if(!asset.hasSnapshot)setTimeout(()=>{if(activeHTMLChart===state)saveHTMLSnapshot(state,{automatic:true});},500);
 });
}
$('html-chart-interact').onclick=()=>openHTMLChart(chosen()[0]);
$('html-chart-done').onclick=()=>{closeHTMLChart();$('workspace').focus({preventScroll:true});status('Drag to move the chart. Choose Resume interaction or double-click to use the chart again.');};
$('html-chart-snapshot').onclick=()=>saveHTMLSnapshot();
$('html-chart-controls').onpointerdown=e=>e.stopPropagation();
function svgText(item){
 const x=item.align==='center'?item.width/2:item.align==='right'?item.width:0;
 const text=svg('text',{x,y:item.fontSize,fill:item.color,'font-family':item.fontFamily+', Arial, sans-serif','font-size':item.fontSize,'font-weight':item.fontWeight,'font-style':item.fontStyle,'text-anchor':item.align==='center'?'middle':item.align==='right'?'end':'start','xml:space':'preserve'});
 String(item.text).split('\n').forEach((line,j)=>text.append(svg('tspan',{x,dy:j?item.fontSize*1.2:0},line||' ')));
 return text;
}
function appendItemContent(g,item,context='stage'){
  if(item.type==='image'){
    const asset=assetById(item.assetId);
    if(asset){
      const rect=imageContentRect(item,asset),c=imageCrop(item);
      const image=svg('image',{...(item.crop?{width:1,height:1}:rect),href:asset.dataUrl,preserveAspectRatio:'none'});
      if(item.crop){
        const viewport=svg('svg',{...rect,viewBox:`${c.x} ${c.y} ${c.width} ${c.height}`,preserveAspectRatio:'none',overflow:'hidden'});
        viewport.append(image);g.append(viewport);
      }else g.append(image);
    }
  }
  else if(item.type==='html'){const a=assetById(item.assetId);if(a)g.append(svg('image',{href:a.posterDataUrl,width:item.width,height:item.height,preserveAspectRatio:'none'}));}
  else if(item.type==='video'){const a=assetById(item.assetId);if(a){g.append(svg('image',{href:a.posterDataUrl,width:item.width,height:item.height,preserveAspectRatio:'none'}));const r=Math.min(item.width,item.height)*.09;g.append(svg('circle',{cx:item.width/2,cy:item.height/2,r,fill:'#111827b3'}));g.append(svg('path',{d:`M ${item.width/2-r*.3} ${item.height/2-r*.5} L ${item.width/2+r*.55} ${item.height/2} L ${item.width/2-r*.3} ${item.height/2+r*.5} Z`,fill:'#fff'}));}}
  else if(item.type==='text')g.append(svgText(item));
  else if(item.type==='shape')g.innerHTML=vectorShapeSVG(item,`vector-${context}-${item.id}`);
  else if(isShapeItem(item))g.innerHTML=shapeSVG(item,`preset-${context}-${item.id}`);
  if(item.type==='image')g.insertAdjacentHTML('beforeend',imageBorderSVG(item,`picture-border-${context}-${item.id}`));
  if(hasSoftEdge(item))g.innerHTML=softEdgeSVG(item,g.innerHTML,`soft-edge-${context}-${item.id}`,softEdgeBounds(item,item.assetId && assetById(item.assetId)));
  if(item.type==='image'&&item.shadow){const a=assetById(item.assetId);if(a)g.insertAdjacentHTML('afterbegin',imageShadowSVG(item,a,`shadow-${context}-${item.id}`));}
  if(!isMediaItem(item)&&item.shadow)g.innerHTML=objectShadowSVG(item,g.innerHTML,`native-shadow-${context}-${item.id}`);
}
function previewVideo(asset){
 if(!asset||asset.mime!=='video/mp4')return;
 const player=$('video-player');
 $('video-title').textContent=asset.name;player.poster=asset.posterDataUrl;player.src=asset.dataUrl;
 $('video-dialog').showModal();player.play().catch(()=>{});
}
$('video-close').onclick=()=>$('video-dialog').close();
$('video-dialog').addEventListener('close',()=>{const player=$('video-player');player.pause();player.removeAttribute('src');player.removeAttribute('poster');player.load();});
function renderSlides(){
 slidePreviewTracker.prepare(project.assets,project.slides);
 const validIds=new Set(project.slides.map(page=>page.id));
 selectedSlideIds=new Set([...selectedSlideIds].filter(id=>validIds.has(id)));
 if(!selectedSlideIds.has(project.activeSlideId))resetSlideSelection();
 if(!validIds.has(slideSelectionAnchor))slideSelectionAnchor=project.activeSlideId;
 const list=$('slide-list'),existing=new Map([...list.children].map(card=>[card.dataset.slide,card]));
 project.slides.forEach((page,index)=>{
  const card=existing.get(page.id)||document.createElement('button');existing.delete(page.id);card.type='button';card.className='slide-card';card.dataset.slide=page.id;card.draggable=false;
  card.setAttribute('aria-label',`Slide ${index+1}: ${page.name}`);card.title=`${page.name} · Drag to reorder`;
  // Recheck layout only after a model edit; selecting objects has no preview work.
  const {key,sources}=slidePreviewTracker.get(page);
  const cached=slidePreviewCache.get(card);
  if(!cached||cached.key!==key||!sameInputs(cached.sources,sources)){
   const preview=svg('svg',{class:'slide-preview',viewBox:`0 0 ${page.canvas.width} ${page.canvas.height}`,'aria-hidden':'true'});
   preview.style.setProperty('--slide-aspect',String(page.canvas.width/page.canvas.height));
   preview.append(svg('rect',{width:page.canvas.width,height:page.canvas.height,fill:page.canvas.background}));
   for(const item of page.items){
    if(item.hidden)continue;
    const g=svg('g',{transform:`translate(${item.x} ${item.y}) rotate(${item.rotation} ${item.width/2} ${item.height/2})`,opacity:item.opacity});
    appendItemContent(g,item,`preview-${page.id}`);preview.append(g);
   }
   if(card.firstElementChild)card.firstElementChild.replaceWith(preview);else card.append(preview);
   slidePreviewCache.set(card,{key,sources});
  }
  let caption=card.querySelector('.slide-caption');
  if(!caption){caption=document.createElement('span');caption.className='slide-caption';card.append(caption);}
  const label=`<span>${index+1}</span><span>${escapeHTML(page.name)}</span>`;
  if(caption.innerHTML!==label)caption.innerHTML=label;
  card.onclick=e=>{selectSlideCard(page.id,e);if(inSlideSorter())focusCurrentSlide();else card.focus({preventScroll:true});};if(list.children[index]!==card)list.insertBefore(card,list.children[index]||null);
 });
 for(const card of existing.values())card.remove();
 renderSlideSelection();
}
function inSlideSorter(){return !$('slide-sorter').hidden;}
function renderSlideSelection(){
 const sorting=inSlideSorter();
 for(const card of $('slide-list').children){
  const current=card.dataset.slide===project.activeSlideId;
  card.setAttribute('aria-current',String(current));
  card.setAttribute('aria-pressed',String(selectedSlideIds.has(card.dataset.slide)));
  card.tabIndex=sorting&&!current?-1:0;
 }
 const count=project.slides.length;
 $('sorter-slide-count').textContent=`${count} ${count===1?'slide':'slides'}${selectedSlideIds.size>1?' · '+selectedSlideIds.size+' selected':''}`;
 $('slide-name').value=slide().name;
 $('slide-position').textContent=`Slide ${project.slides.indexOf(slide())+1} of ${project.slides.length}`;
 $('slide-selection-count').textContent=`${selectedSlideIds.size} selected`;
 $('copy-slide').title=`Copy ${selectedSlideIds.size===1?'slide':selectedSlideIds.size+' slides'} (⌘ / Ctrl + C)`;
 $('duplicate-slide').title=`Duplicate ${selectedSlideIds.size===1?'slide':selectedSlideIds.size+' selected slides'}`;
 $('delete-slide').title=`Delete ${selectedSlideIds.size===1?'slide':selectedSlideIds.size+' selected slides'}`;
 $('delete-slide').disabled=selectedSlideIds.size===project.slides.length;
 $('new-slide').disabled=project.slides.length>=100;
 $('duplicate-slide').disabled=project.slides.length+selectedSlideIds.size>100;
 $('paste-slide').disabled=readingSlideClipboard||project.slides.length>=100;
}
function setSlideSorter(sorting){
 if(sorting===inSlideSorter())return;
 flushText();
 shapeDrawing?.cancel();
 objectMenu.close();
 const list=$('slide-list'),actions=$('new-slide').closest('.slide-actions');
 // Move the existing controls so the rail and grid share previews, focus and drag handling.
 if(sorting){
  $('slide-sorter').append(list);
  $('sorter-tools').append(actions);
 }else $('slides-panel').querySelector('.slides-note').before(actions,list);
 $('slide-sorter').hidden=!sorting;
 document.body.classList.toggle('sorter-mode',sorting);
 $('normal-view').setAttribute('aria-pressed',String(!sorting));
 $('slide-sorter-view').setAttribute('aria-pressed',String(sorting));
 $('view-slide-sorter').textContent=sorting?'Normal View':'Slide Sorter';
 if($('view-menu').matches(':popover-open'))$('view-menu').hidePopover();
 renderSlideSelection();
 if(sorting){
  focusCurrentSlide();
 }else{
  if(fitAfterSorter){fitAfterSorter=false;render();fit();}
  const card=list.querySelector('[aria-current="true"]');
  if(card?.getClientRects().length)card.scrollIntoView({block:'nearest',inline:'nearest'});
  $('workspace').focus();
 }
}
$('slide-sorter-view').onclick=()=>setSlideSorter(true);
$('normal-view').onclick=$('sorter-edit').onclick=()=>setSlideSorter(false);
$('view-slide-sorter').onclick=()=>setSlideSorter(!inSlideSorter());
function editSorterSlide(card){
 if(card.dataset.slide!==project.activeSlideId)selectSlide(card.dataset.slide);
 setSlideSorter(false);
}
$('slide-list').addEventListener('dblclick',event=>{
 const card=event.target.closest('.slide-card');
 if(inSlideSorter()&&card)editSorterSlide(card);
});
$('slide-list').addEventListener('keydown',event=>{
 const card=event.target.closest('.slide-card');
 if(!inSlideSorter()||!card||event.metaKey||event.ctrlKey||event.altKey)return;
 if(event.key==='Enter'){event.preventDefault();editSorterSlide(card);return;}
 if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End'].includes(event.key))return;
 event.preventDefault();
 const cards=[...$('slide-list').children],index=cards.indexOf(card);
 const secondRow=cards.findIndex(el=>el.offsetTop!==cards[0].offsetTop);
 const columns=secondRow<0?cards.length:secondRow;
 const last=cards.length-1,inLastRow=Math.floor(index/columns)===Math.floor(last/columns);
 const destinations={ArrowLeft:index-1,ArrowRight:index+1,ArrowUp:index<columns?index:index-columns,
  ArrowDown:inLastRow?index:index+columns,Home:0,End:last};
 const next=cards[Math.max(0,Math.min(cards.length-1,destinations[event.key]))];
 if(next!==card){selectSlideCard(next.dataset.slide,event);focusCurrentSlide();}
});
function selectSlide(id,{ids=new Set([id]),anchor=id}={}){
 if(!project.slides.some(page=>page.id===id))return;
 settleObjectGesture();
 flushText();project.activeSlideId=id;selectedSlideIds=ids;slideSelectionAnchor=anchor;editRevision++;automationPreviews.clear();selected.clear();lastTap=null;lastPointerItem=null;
 if(inSlideSorter()){
  syncHTMLChart();renderSlideSelection();fitAfterSorter=true;status(`Selected ${slide().name}.`);
 }else{render();fit();status(`Editing ${slide().name}. Assets are shared across slides.`);}
 saveDraft();
}
function selectSlideCard(id,event={}){
 const additive=event.metaKey||event.ctrlKey;
 let ids=new Set([id]),active=id,anchor=id;
 if(event.shiftKey){
  const start=project.slides.findIndex(page=>page.id===slideSelectionAnchor),end=project.slides.findIndex(page=>page.id===id);
  ids=new Set(additive?selectedSlideIds:[]);
  for(const page of project.slides.slice(Math.min(start,end),Math.max(start,end)+1))ids.add(page.id);
  anchor=slideSelectionAnchor;
 }else if(additive){
  ids=new Set(selectedSlideIds);
  if(ids.has(id)&&ids.size>1){ids.delete(id);active=ids.has(project.activeSlideId)?project.activeSlideId:project.slides.findLast(page=>ids.has(page.id)).id;}
  else ids.add(id);
 }
 selectSlide(active,{ids,anchor});
 if(ids.size>1)status(`${ids.size} slides selected. Copy to paste them together in slide order.`);
}
function editSlides(action,message){
 const keepSlideFocus=slideClipboardTarget(document.activeElement);
 const applied=change(()=>{action(project);resetSlideSelection();selected.clear();lastTap=null;lastPointerItem=null;});
 if(applied){fit();if(keepSlideFocus)focusCurrentSlide();else $('slide-list').querySelector('[aria-current="true"]')?.scrollIntoView({block:'nearest',inline:'nearest'});status(message);}
}
$('new-slide').onclick=()=>editSlides(addSlide,'New blank slide added. Place an asset or add text to begin.');
$('duplicate-slide').onclick=()=>{
 if($('duplicate-slide').disabled)return;
 try{
  const payload=createSlidesClipboard(project,selectedSlideIds);
  for(const page of payload.slides)page.name=`${page.name.slice(0,295)} copy`;
  insertClipboardSlide(payload);
 }catch(error){status(error.message,true);}
};
$('delete-slide').onclick=()=>{
 if($('delete-slide').disabled)return;
 const ids=new Set(selectedSlideIds),count=ids.size;
 editSlides(deck=>{
  const index=deck.slides.findIndex(page=>page.id===deck.activeSlideId);
  const next=deck.slides.slice(index+1).find(page=>!ids.has(page.id))||deck.slides.slice(0,index).findLast(page=>!ids.has(page.id));
  if(!next)throw new Error('The last slide cannot be deleted.');
  deck.slides=deck.slides.filter(page=>!ids.has(page.id));deck.activeSlideId=next.id;
 },`${count===1?'Slide':count+' slides'} deleted. Use Undo to restore.`);
};
$('slide-name').oninput=e=>{const value=e.target.value;settleObjectGesture();e.target.value=value;if(!pendingText)pendingText=snapshot();slide().name=value.trim().slice(0,120)||'Untitled slide';changed(false);};
$('slide-name').onblur=()=>{flushText();renderToolbar();};
initSlideDrag({
 list:$('slide-list'),
 context:()=>project,
 start(id,source){
  if(source!==project||!project.slides.some(page=>page.id===id))return null;
  if(!selectedSlideIds.has(id))selectSlide(id);
  else{flushText();selected.clear();render();}
  const token={project,revision:editRevision,ids:new Set(selectedSlideIds),activeId:project.activeSlideId,sorter:inSlideSorter()};
  status(`Moving ${token.ids.size===1?'slide':token.ids.size+' slides'}. Drop at the insertion line; Escape cancels.`);
  return token;
 },
 isCurrent(token){return token.project===project&&token.revision===editRevision&&token.sorter===inSlideSorter()&&token.activeId===project.activeSlideId&&token.ids.size===selectedSlideIds.size&&[...token.ids].every(id=>selectedSlideIds.has(id));},
 drop(token,index){
  const candidate={...project};
  if(!moveSlides(candidate,token.ids,index)){focusCurrentSlide();status('Slide order unchanged.');return;}
  if(change(()=>{project.slides=candidate.slides;})){focusCurrentSlide();status(`${token.ids.size===1?'Slide':token.ids.size+' slides'} moved. Use Undo to restore the previous order.`);}
 },
 cancel(reason){status(reason==='changed'?'Slide move cancelled because the project or selection changed.':'Slide move cancelled.');},
});
function renderStage(itemId){
 syncHTMLChart();
 const stage=$('stage'),liveGroup=activeHTMLChart?.group,page=slide(),selectionKey=JSON.stringify([...selected]);
 if(canvasText&&(byId(canvasText.item.id)!==canvasText.item||canvasText.item.locked||canvasText.item.hidden||selected.size!==1||!selected.has(canvasText.item.id))){
  removeCanvasText();flushText();
 }
 const localItem=typeof itemId==='string'?byId(itemId):null;
 const localGroup=localItem&&stage.querySelector(`[data-item="${CSS.escape(itemId)}"]`);
 // Text and inspector previews affect one item. A context/selection/zoom change
 // or live chart uses the complete reconciliation path instead.
 const partial=localItem&&!localItem.hidden&&localGroup&&stageRenderState?.page===page&&stageRenderState.zoom===zoom&&stageRenderState.selectionKey===selectionKey&&!activeHTMLChart&&!gesture;
 // Never detach the live iframe or its ancestors during redraws: doing so
 // reloads its document. Likewise a focused textarea must keep its selection and IME.
 const visibleIds=partial?null:new Set(page.items.filter(item=>!item.hidden).map(item=>item.id));
 const existing=partial?new Map([[itemId,localGroup]]):new Map();
 if(!partial)for(const child of [...stage.children]){
  const protectedGroup=canvasText&&canvasText.item.id===child.dataset.item?canvasText.group:activeHTMLChart&&activeHTMLChart.itemId===child.dataset.item?liveGroup:null;
  if(protectedGroup&&child!==protectedGroup)child.remove();
  else if(child.dataset.item&&visibleIds.has(child.dataset.item))existing.set(child.dataset.item,child);
  else if(child!==liveGroup&&child!==canvasText?.group)child.remove();
 }
 let next=partial?null:stage.firstElementChild,aboveInteractiveChart=false;
 if(!partial){
 stage.setAttribute('viewBox',`0 0 ${slide().canvas.width} ${slide().canvas.height}`);
 stage.style.width=`${slide().canvas.width*zoom}px`;stage.style.height=`${slide().canvas.height*zoom}px`;
 $('stage-wrap').style.width=`${slide().canvas.width*zoom}px`;$('stage-wrap').style.height=`${slide().canvas.height*zoom}px`;
 stage.style.background=slide().canvas.background;
 }
 for(const item of partial?[localItem]:page.items){
  if(item.hidden)continue;
  const live=activeHTMLChart?.itemId===item.id?activeHTMLChart:null;
  const editor=canvasText?.item===item?canvasText:null;
  const g=editor?.group||live?.group||existing.get(item.id)||svg('g');
  let controlsCurrent=false,controlsKey;
  for(const [key,value] of Object.entries({'data-item':item.id,transform:`translate(${item.x} ${item.y}) rotate(${item.rotation} ${item.width/2} ${item.height/2})`,opacity:item.opacity,class:`figure-item ${selected.has(item.id)?'selected':''}`}))if(g.getAttribute(key)!==String(value))g.setAttribute(key,value);
  if(item.type!=='text'||item.locked)g.removeAttribute('data-editable-text');
  if(editor){
   stageContentCache.delete(g);
   for(const child of [...g.children])if(child!==editor.host)child.remove();
   const source=svgText(item);source.setAttribute('visibility','hidden');g.insertBefore(source,editor.host);
   const bounds=textEditorBounds(g,item);
   for(const [key,value] of Object.entries(bounds))editor.host.setAttribute(key,value);
  }else if(live){stageContentCache.delete(g);for(const child of [...g.children])if(child!==live.host)child.remove();}
  else{
   const key=itemContentKey(item),sources=assetVisualInputs(assetById(item.assetId)),cached=stageContentCache.get(g);
   controlsKey=JSON.stringify([selected.has(item.id),selected.has(item.id)?selected.size:0,selected.has(item.id)||isLineShape(item)?zoom:0,aboveInteractiveChart]);
   if(cached&&cached.key===key&&sameInputs(cached.sources,sources)){
    controlsCurrent=cached.controlsKey===controlsKey&&!aboveInteractiveChart;
    if(!controlsCurrent)for(const child of [...g.childNodes])if(!cached.nodes.has(child))child.remove();
   }else{
    g.replaceChildren();appendItemContent(g,item);
    stageContentCache.set(g,{key,sources,nodes:new Set(g.childNodes)});
   }
  }
  if(!controlsCurrent){
  // Transparent geometry makes whitespace in a text box and thin lines selectable.
  const hit=isLineShape(item)?shapeBounds({...item,strokeWidth:Math.max(item.strokeWidth,8/zoom)}):{x:0,y:0,width:item.width,height:item.height};
  const target=svg('rect',{...hit,fill:'transparent',class:'item-hit',style:live?.interacting?'pointer-events:none':''});
  if(aboveInteractiveChart){
   // Keep foreground labels and pictures painted in order. Their layout hit
   // areas sit just behind the live chart, so only the overlapping part yields.
   g.classList.add('chart-foreground');
   target.setAttribute('data-hit-item',item.id);
   target.setAttribute('transform',g.getAttribute('transform'));
   stage.insertBefore(target,liveGroup);
  }else if(item.type==='text'&&!item.locked){
   g.setAttribute('data-editable-text','');g.prepend(target);
  }else g.append(target);
  if(selected.has(item.id)){
   g.append(svg('rect',{width:item.width,height:item.height,fill:'none',stroke:item.locked?'#777':'#9c357c','stroke-width':1.4/zoom,'stroke-dasharray':item.locked?`${4/zoom} ${3/zoom}`:'none','pointer-events':editor?'stroke':'none',...(editor?{'data-text-border':''}:{})}));
   if(selected.size===1&&!item.locked){
    const handles=isMediaItem(item)||isShapeItem(item)||item.type==='shape'?[
     ['w',0,item.height/2,'Stretch width',0],['e',item.width,item.height/2,'Stretch width',0],
     ['n',item.width/2,0,'Stretch height',90],['s',item.width/2,item.height,'Stretch height',90],
    ]:[];
    handles.push(['se',item.width,item.height,isMediaItem(item)?'Scale proportionally (Shift: resize freely)':'Resize',45]);
    for(const [direction,x,y,label,angle] of handles){
     const cursor=['ew-resize','nwse-resize','ns-resize','nesw-resize'][((Math.round((item.rotation+angle)/45)%4)+4)%4];
     const handle=svg('rect',{x:x-5/zoom,y:y-5/zoom,width:10/zoom,height:10/zoom,fill:'#fff',stroke:'#9c357c','stroke-width':1.5/zoom,'data-resize':item.id,'data-resize-handle':direction,'aria-label':label,class:'resize-handle',style:`cursor:${cursor}`});
     handle.append(svg('title',{},label));g.append(handle);
    }
    appendArrowHandles(g,item,zoom,svg);
   }
  }
  const cached=stageContentCache.get(g);if(cached)cached.controlsKey=controlsKey;
  }
  if(partial)continue;
  if(g===next)next=next.nextElementSibling;
  else if((live||editor)&&g.parentNode===stage){
   // Reorder siblings around a mounted iframe/textarea, never move its ancestor:
   // insertBefore on that ancestor reloads an iframe and drops a text selection.
   const after=g.nextElementSibling;
   while(next&&next!==g){const following=next.nextElementSibling;stage.insertBefore(next,after);next=following;}
   next=g.nextElementSibling;
  }
  else stage.insertBefore(g,next);
  if(live?.interacting)aboveInteractiveChart=true;
 }
 if(!partial&&gesture?.mode==='select'&&gesture.moved){
  stage.append(svg('rect',{...selectionRect(gesture.start,gesture.current),class:'selection-marquee','pointer-events':'none','aria-hidden':'true'}));
 }
 if(!partial)guideEditor.render();
 $('empty-state').hidden=slide().items.length>0 || !!slide().guides?.length;
 $('zoom-value').textContent=`${Math.round(zoom*100)}%`;
 $('selection-count').textContent=selected.size?`${selected.size} selected`:`${slide().items.length} object${slide().items.length === 1 ? "" : "s"}`;
 stageRenderState={page,zoom,selectionKey};
}
function renderAssets(){
 if(assetLibraryMatches(assetLibrarySnapshot,project.assets)&&$('asset-list').childElementCount){syncAssetSelection();return;}
 const list=$('asset-list'),scrollTop=$('assets-panel').scrollTop;
 // Read the current state directly so even an immediate rerender preserves a toggle.
 for(const folder of list.querySelectorAll('.asset-folder')){
  if(folder.open)collapsedAssetFolders.delete(folder.dataset.path);else collapsedAssetFolders.add(folder.dataset.path);
 }
 list.replaceChildren();
 if(!project.assets.length){const p=document.createElement('p');p.className='hint';p.textContent='Drop images, HTML charts, MP4 videos, or folders here to preview them. Folder structure is kept. Files are processed locally.';list.append(p);}
 function assetCard(a){
  const card=document.createElement('div');card.className='asset-card';card.dataset.asset=a.id;card.draggable=false;
  card.innerHTML=`<button class="asset-preview" data-action="select" title="Select existing object · Use Place to add a copy" aria-label="Select existing ${escapeHTML(a.name)} in project"><img draggable="false" loading="lazy" decoding="async" class="asset-thumb" alt="${escapeHTML(a.name)}"></button><div class="asset-name" title="${escapeHTML(a.relativePath||a.name)}">${escapeHTML(a.name)}</div><div class="asset-meta">${a.width} × ${a.height}${a.mime==='text/html'?' · Interactive HTML':''}${a.mime==='video/mp4'?` · MP4 · ${a.duration.toFixed(1)} s`:''} · ${a.sourceKind==='linked'?(a.linkPersistence==='session'?'Session link + copy':'Local link + copy'):hasSavedLocalSource(a)?'Local file + copy':'Portable copy'}${a.mime==='image/svg+xml'?' · Editable SVG':a.originalMime==='image/svg+xml'?' · SVG original available':''}</div><div class="asset-actions"><button data-action="place">Place</button><button data-action="relink">Link</button>${a.sourceKind==='linked'?'<button data-action="refresh">Refresh</button>':''}</div>`;
  // Assign the embedded image directly; the HTML parser would rescan megabytes of base64 for every card.
  card.querySelector('.asset-thumb').src=posterSource(a);
  card.setAttribute('role','group');
  const selectionLabel=document.createElement('div');selectionLabel.className='asset-selection-label';selectionLabel.textContent='Selected on canvas';card.append(selectionLabel);
  const locateButton=document.createElement('button');locateButton.type='button';locateButton.dataset.action='locate';locateButton.textContent='Locate';locateButton.title='Show source image in Finder';locateButton.setAttribute('aria-label',`Show ${a.name} in Finder`);locateButton.disabled=locatingAsset;card.querySelector('.asset-actions').insertBefore(locateButton,card.querySelector('[data-action="refresh"]'));
  if(a.mime==='video/mp4'){const preview=document.createElement('button');preview.dataset.action='preview';preview.textContent='Preview';card.querySelector('.asset-actions').append(preview);}
  card.onclick=async e=>{const action=e.target.closest('[data-action]')?.dataset.action;if(action==='preview')previewVideo(a);else if(action==='place')placeAsset(a);else if(action==='relink')await relink(a);else if(action==='refresh')await refresh(a);else if(action==='locate')await locate(a);else selectAsset(a);};return card;
 }
 function appendFolderContents(node,container){
  for(const folder of node.folders){
   const details=document.createElement('details');details.className='asset-folder';details.dataset.path=folder.path;details.open=!collapsedAssetFolders.has(folder.path);
   const summary=document.createElement('summary');summary.title=folder.path;
   summary.innerHTML=`<span class="folder-chevron" aria-hidden="true">›</span><svg aria-hidden="true"><use href="#i-folder"/></svg><span class="folder-name">${escapeHTML(folder.name)}</span><span class="folder-count" aria-label="${folder.count} assets">${folder.count}</span>`;
   const contents=document.createElement('div');contents.className='asset-folder-content';appendFolderContents(folder,contents);
   details.append(summary,contents);container.append(details);
  }
  for(const asset of node.assets)container.append(assetCard(asset));
 }
 appendFolderContents(buildAssetTree(project.assets),list);
 assetLibrarySnapshot=createAssetLibrarySnapshot(project.assets);
 $('assets-panel').scrollTop=scrollTop;
 syncAssetSelection();
}
function syncAssetSelection(revealAssetId){
 const nextIds=new Set(chosen().filter(isMediaItem).map(i=>i.assetId));
 const revealId=revealAssetId??[...nextIds].find(id=>!selectedAssetIds.has(id));
 selectedAssetIds=nextIds;
 let target;
 for(const card of $('asset-list').querySelectorAll('.asset-card')){
  const active=nextIds.has(card.dataset.asset);
  card.classList.toggle('selected',active);
  card.setAttribute('aria-label',`${card.querySelector('.asset-name').textContent}${active?' · Selected on canvas':''}`);
  if(active&&card.dataset.asset===revealId)target=card;
 }
 if(!target)return;
 // Reveal the source without scrolling the canvas or rebuilding the library during a drag.
 for(let folder=target.closest('.asset-folder');folder;folder=folder.parentElement.closest('.asset-folder')){
  folder.open=true;collapsedAssetFolders.delete(folder.dataset.path);
 }
 const panel=$('assets-panel'),bounds=panel.getBoundingClientRect(),cardBounds=target.getBoundingClientRect();
 const top=bounds.top+panel.clientTop,bottom=top+panel.clientHeight;
 if(cardBounds.top<top||cardBounds.height>panel.clientHeight)panel.scrollTop+=cardBounds.top-top;
 else if(cardBounds.bottom>bottom)panel.scrollTop+=cardBounds.bottom-bottom;
}
function renderLayers(){
 const list=$('layer-list'),items=[...slide().items].reverse();
 if(!items.length){if(!list.querySelector('.hint')){const p=document.createElement('p');p.className='hint';p.textContent='No objects on this slide yet.';list.replaceChildren(p);}return;}
 const existing=new Map([...list.children].filter(row=>row.dataset.layer).map(row=>[row.dataset.layer,row]));
 list.querySelector('.hint')?.remove();
 for(const [index,i] of items.entries()){
  const row=existing.get(i.id)||document.createElement('div');existing.delete(i.id);
  row.className=`layer-row ${selected.has(i.id)?'selected':''}`;row.dataset.layer=i.id;
  const key=JSON.stringify([i.type,i.name,i.hidden,i.locked]);
  if(row.dataset.renderKey!==key){
   row.innerHTML=`<button class="layer-select" title="Select object">${i.type==='html'?'◇':i.type==='video'?'▶':i.type==='image'?'▧':i.type==='text'?'T':i.type==='ellipse'?'○':i.type==='arrow'?'→':i.type==='doubleArrow'?'↔':i.type==='line'?'╱':'□'} <span>${escapeHTML(i.name)}</span></button><button data-action="hide" title="${i.hidden?'Show':'Hide'}">${i.hidden?'○':'●'}</button><button data-action="lock" title="${i.locked?'Unlock':'Lock'}">${i.locked?'▣':'◇'}</button>`;
   row.dataset.renderKey=key;
  }
  // Undo can replace the model object while retaining its ID and row.
  row.onclick=e=>{const action=e.target.closest('[data-action]')?.dataset.action;if(action)change(()=>{if(action==='hide')i.hidden=!i.hidden;else i.locked=!i.locked;},project.activeSlideId);else{flushText();if(e.shiftKey){selected.has(i.id)?selected.delete(i.id):selected.add(i.id);}else selected=new Set([i.id]);render();}};
  if(list.children[index]!==row)list.insertBefore(row,list.children[index]||null);
 }
 for(const row of existing.values())row.remove();
}
function field(label,key,value,type='number',extra=''){
 if(['x','y','width','height','fontSize'].includes(key)){
  label=label.replace('/ px','/ '+measurementUnit);
  extra=extra.replace(/(min|max)="([^"]+)"/g,(_,name,number)=>`${name}="${fromPixels(Number(number),measurementUnit)}"`).replace(/step="[^"]+"/g,'step="any"');
 }
 return `<label class="field"><span>${label}</span><input data-property="${key}" type="${type}" value="${escapeHTML(value)}" ${extra}></label>`;
}
function editSVG(item) {
 if(item.locked)return;
 flushText();const source=assetById(item.assetId),target=project,targetSlide=slide();
 try {openSVGEditor(source,vector=>{
  if(project!==target||slide()!==targetSlide||!targetSlide.items.includes(item)||item.locked||item.assetId!==source.id)throw new Error('The selected object changed. Open its SVG editor again.');
  const edited={id:uid(),name:source.name.replace(/\.svg$/i,'')+' (edited).svg',...vector,size:Math.floor(vector.dataUrl.split(',')[1].length*3/4),sourceKind:'copy',lastModified:Date.now(),originalMime:'image/svg+xml',originalDataUrl:source.originalDataUrl||source.dataUrl};
  if(!change(()=>{project.assets.push(edited);item.assetId=edited.id;}))throw new Error('Could not save the SVG edit.');
  status('SVG updated. Gradients and shadows remain vector. Use Undo to restore the previous version.');
 });}catch(error){status(error.message,true);}
}

function editHTMLFigure(item) {
 if(item.locked)return;
 flushText();const source=assetById(item.assetId),target=project,targetSlide=slide();
 openHTMLFigureEditor(source,rendered=>{
  if(project!==target||slide()!==targetSlide||!targetSlide.items.includes(item)||item.locked||item.assetId!==source.id)throw new Error('The selected Figure changed. Open its HTML editor again.');
  const edited={...source,id:uid(),name:source.name.replace(/(?: \(edited\))?\.png$/i,'')+' (edited).png',dataUrl:rendered.dataUrl,width:rendered.pixelWidth,height:rendered.pixelHeight,htmlFigure:rendered.htmlFigure,size:Math.floor(rendered.dataUrl.split(',')[1].length*3/4),lastModified:Date.now(),rasterizationScale:rendered.effectiveDpi/96};
  edited.sourceKind='copy';for(const key of ['fingerprint','linkToken','linkPersistence','mcpRootId'])delete edited[key];
  const fillsSlide=targetSlide.items.length===1&&item.x===0&&item.y===0&&item.width===targetSlide.canvas.width&&item.height===targetSlide.canvas.height&&!isCropped(item);
  if(!change(()=>{project.assets.push(edited);item.assetId=edited.id;const crop=imageCrop(item);item.height=item.width*rendered.height*crop.height/(rendered.width*crop.width);if(fillsSlide)targetSlide.canvas.height=item.height;},targetSlide.id))throw new Error('Could not save the HTML Figure edit.');
  status('HTML Figure updated. Its editable source and export image are saved together. Use Undo to restore the previous version.');
 });
}

function pictureInspectorMarkup(item, asset) {
 const crop = imageCrop(item), cropped = isCropped(item), contained = item.imageFit === 'contain';
 const area = imageContentRect(item, asset);
 const dpi = Math.round(Math.min(asset.width * crop.width / area.width, asset.height * crop.height / area.height) * 96);
 const disabled = item.locked ? 'disabled' : '';
 return `<label class="field"><span id="picture-fit-label">Picture fit</span><select id="picture-fit" aria-labelledby="picture-fit-label" ${disabled}>
   <option value="stretch" ${contained ? '' : 'selected'}>Stretch to frame</option>
   <option value="contain" ${contained ? 'selected' : ''}>Fit proportionally</option></select></label>
  <div class="image-crop-actions"><button id="crop-image" class="button" ${disabled}>${cropped ? 'Edit crop' : 'Crop'}</button>
   <button id="restore-image" class="button" ${item.locked || !cropped ? 'disabled' : ''}>Restore original</button></div>
  <p class="hint">Source: ${escapeHTML(asset.name)}<br>Original size: ${asset.width} × ${asset.height} px
   ${cropped ? `<br>Cropped area: ${Math.round(asset.width * crop.width)} × ${Math.round(asset.height * crop.height)} px` : ''}
   <br>${asset.mime === 'image/svg+xml' ? 'Vector SVG · resolution independent' : `Effective resolution: ${dpi} DPI`}
   <br>${contained ? 'The picture stays centered as you resize its frame.' : 'Drag a side handle to stretch one dimension. Drag the bottom-right corner to scale proportionally, or hold Shift to resize freely. Width and height fields keep proportions.'}</p>
  ${editableSVGAsset(asset) ? `<button id="edit-svg" class="button" ${disabled}>${asset.mime === 'image/svg+xml' ? 'Edit SVG elements' : 'Restore editable SVG'}</button>` : ''}`;
}

function renderInspector(){
 const items=chosen(), box=$('inspector');
 panelWindows?.setTitle('objects',items.length===1&&canFormat(items[0])?formatTitle(items[0]):'Object properties');
 const asset=items.length===1?assetById(items[0].assetId):null;
 const key=JSON.stringify([measurementUnit,items.length===1?items[0]:items.map(item=>item.id),asset&&[asset.name,asset.mime,asset.width,asset.height,asset.duration,asset.originalMime,!!asset.originalDataUrl]]);
 if(inspectorRenderState?.key===key&&sameInputs(inspectorRenderState.items,items)&&inspectorRenderState.asset===asset)return;
 inspectorRenderState={key,items,asset};
 if(items.length!==1){box.innerHTML=`<div class="section-heading">${items.length?'Multiple objects':'Object properties'}</div><p class="hint">${items.length?'Drag any selected object to move them together. Shift + click or Shift + drag on blank space to adjust the selection.':'Click text to edit it on the canvas. Drag an object to move it, or drag on blank space to select objects.'}</p>`;return;}
 const i=items[0];
 box.innerHTML=`<div class="section-heading">${i.type==='html'?'HTML chart':i.type==='video'?'Video':i.type==='image'?'Image':i.type==='text'?'Text':'Shape'} properties${i.locked?' · Locked':''}</div>${field('Name','name',i.name,'text')}<div class="field-row">${field('X / px','x',round(i.x),'number','step="1"')}${field('Y / px','y',round(i.y),'number','step="1"')}</div><div class="field-row">${field('Width / px','width',round(i.width),'number',`min="${isLineShape(i)?0:1}" step="1"`)}${field('Height / px','height',round(i.height),'number',`min="${isLineShape(i)?0:1}" step="1"`)}</div>${field('Rotation / °','rotation',round(i.rotation))}${opacityEditorMarkup(i)}`;
 if(i.type==='text')box.innerHTML+=`<label class="field"><span>Text content</span><textarea id="text-content" rows="4">${escapeHTML(i.text)}</textarea></label>${field('Font','fontFamily',i.fontFamily,'text','list="font-families" maxlength="200" autocomplete="off" spellcheck="false"')}<div class="field-row">${field('Size / px','fontSize',i.fontSize,'number','min="1" max="2000" step="any"')}${field('Color','color',i.color,'color')}</div><div class="field-row"><label class="field"><span>Weight</span><select data-property="fontWeight"><option value="400" ${String(i.fontWeight)==='400'?'selected':''}>Regular</option><option value="700" ${String(i.fontWeight)==='700'?'selected':''}>Bold</option></select></label><label class="field"><span>Style</span><select data-property="fontStyle"><option value="normal" ${i.fontStyle==='normal'?'selected':''}>Normal</option><option value="italic" ${i.fontStyle==='italic'?'selected':''}>Italic</option></select></label></div><label class="field"><span>Text alignment</span><select data-property="align">${[['left','Left'],['center','Center'],['right','Right']].map(([v,t])=>`<option value="${v}" ${i.align===v?'selected':''}>${t}</option>`).join('')}</select></label><p class="hint">Uses fonts installed on this computer. SVG does not embed fonts. Press Enter for a new line.</p>`;
 if(i.type==='video'){const a=assetById(i.assetId);box.innerHTML+=`<div class="image-crop-actions"><button id="preview-video" class="button">▶ Preview video</button></div><p class="hint">MP4 · ${a.width} × ${a.height} px · ${a.duration.toFixed(1)} s<br>Embedded in PowerPoint; click the video during Slide Show to play. H.264 video with AAC audio is recommended.<br>PNG, SVG, PDF, and HTML reports use the poster frame.</p>`;}
 if(!['video','html'].includes(i.type))box.innerHTML+=shadowEditorMarkup(i)+formatSection('soft-edges','Soft Edges',softEdgeEditorMarkup(i));
 box.innerHTML+=shapeEditorMarkup(i);
 box.innerHTML+=`<label class="field inline"><input id="object-locked" type="checkbox" ${i.locked?'checked':''}> Lock object</label>`;
 if(canFormat(i)){
  box.innerHTML=formatInspectorMarkup(i,{
   geometry:formatSection('size','Size',`<div class="field-row">${field('Width / px','width',round(i.width),'number',`min="${isLineShape(i)?0:1}" step="1"`)}${field('Height / px','height',round(i.height),'number',`min="${isLineShape(i)?0:1}" step="1"`)}</div>${field('Rotation / °','rotation',round(i.rotation))}`)+formatSection('position','Position',`<div class="field-row">${field('Horizontal / px','x',round(i.x),'number','step="1"')}${field('Vertical / px','y',round(i.y),'number','step="1"')}</div>`),
   opacity:opacityEditorMarkup(i),
   appearance:shapeEditorMarkup(i),
   picture:i.type==='image'?pictureInspectorMarkup(i,asset)+shapeEditorMarkup(i):'',
   effects:shadowEditorMarkup(i),
   softEdges:softEdgeEditorMarkup(i),
   properties:field('Name','name',i.name,'text')+`<label class="field inline"><input id="object-locked" type="checkbox" ${i.locked?'checked':''}> Lock object</label>`,
  });
  bindFormatInspector(box,{beforeSwitch:flushText});
 }
 if(i.type==='image'){
  const source=assetById(i.assetId);
  $('picture-fit').onchange=event=>{
   const fit=event.target.value;
   if(i.locked||fit===(i.imageFit||'stretch'))return;
   change(()=>{
    if(fit==='contain')i.imageFit='contain';
    else delete i.imageFit;
   },slide().id);
   $('picture-fit')?.focus({preventScroll:true});
  };
  if(isHTMLFigure(source)){
   const edit=document.createElement('button');edit.className='button';edit.id='edit-html-figure';edit.textContent='Edit HTML Figure';edit.disabled=i.locked;edit.onclick=()=>editHTMLFigure(i);box.append(edit);
   if(source.htmlFigure){const current=document.createElement('button');current.className='button';current.id='download-edited-html';current.textContent='Download edited HTML';current.onclick=()=>downloadBlob(new Blob([source.htmlFigure.html],{type:'text/html;charset=utf-8'}),source.name.replace(/\.png$/i,'.html'));box.append(current);}
  }
  if(['text/html','application/zip'].includes(source?.originalMime)){
   const download=document.createElement('button');download.className='button';download.id='download-html-source';download.textContent='Download original '+(source.originalMime==='application/zip'?'ZIP':'HTML');
   download.onclick=async()=>{const response=await fetch(source.originalDataUrl);downloadBlob(await response.blob(),source.originalName||('original.'+(source.originalMime==='application/zip'?'zip':'html')));};
   const note=document.createElement('p');note.className='hint';note.textContent='Double-click to edit native HTML text, colors and positions. Exports use the matching rendered image. Original source remains embedded.';box.append(download,note);
  }
  if($('edit-svg'))$('edit-svg').onclick=()=>editSVG(i);
  $('crop-image').onclick=()=>{flushText();cropEditor.show(i,assetById(i.assetId));};
  $('restore-image').onclick=()=>{if(i.locked||!isCropped(i))return;if(change(()=>{const restored=cropImage(i);delete i.crop;Object.assign(i,restored);}))status('Full image restored. Use Undo to return to the crop.');};
 }
 if(i.type==='video')$('preview-video').onclick=()=>previewVideo(assetById(i.assetId));
 if(i.type==='html'){
  const note=document.createElement('p');note.className='hint';note.textContent='Double-click to use the chart’s own controls. Save snapshot saves this view for static exports; you can keep rotating or zooming afterward.';
  const button=document.createElement('button');button.id='interact-html';button.className='button';button.textContent='Interact with chart';button.onclick=()=>openHTMLChart(i);
  box.append(button,note);
 }
 // Rebuilding the layer buttons on field blur can remove the user's next
 // click target between pointerdown and click, leaving the old object selected.
 const finishFieldEdit=()=>{flushText();renderToolbar();};
 box.querySelectorAll('[data-property]').forEach(input=>{
  input.disabled=i.locked;
  const measured=['x','y','width','height','fontSize'].includes(input.dataset.property);
  if(measured)showMeasurement(input,i[input.dataset.property],measurementUnit);
  const apply=()=>{
   const key=input.dataset.property;
   if(input.type==='number'&&input.value==='')return;
   let val=input.type==='number'?Number(input.value):input.value;
   if(measured){try{val=readMeasurement(input,measurementUnit);}catch{return;}}
   if(typeof val==='number'&&!Number.isFinite(val))return;
   if(['width','height'].includes(key))val=Math.max(isLineShape(i)?0:1,Math.min(20000,val));
   if(['x','y'].includes(key))val=Math.max(-100000,Math.min(100000,val));
   if(key==='rotation')val=Math.max(-36000,Math.min(36000,val));
   if(key==='fontSize'||key==='fontFamily'){val=fontValue(key,val);if(val===null)return;}
   if(key==='opacity')val=Math.max(0,Math.min(1,val));if(key==='strokeWidth')val=Math.max(0,Math.min(1000,val));
   if(key==='name')val=val.slice(0,1000);
   if(i[key]===val)return;
   settleObjectGesture();if(!pendingText)pendingText=snapshot();
   if(isMediaItem(i)&&(key==='width'||key==='height')){Object.assign(i,resizeMediaDimension(i,key,val));val=i[key];const other=box.querySelector(`[data-property="${key==='width'?'height':'width'}"]`);if(other)showMeasurement(other,key==='width'?i.height:i.width,measurementUnit);}
   i[key]=val;
   if(key==='name')$('layer-list').querySelector(`[data-layer="${CSS.escape(i.id)}"] .layer-select span`).textContent=val;
   changed(project.activeSlideId);renderStage(i.id);
   if(!input.isConnected)renderInspector();
  };
  input.oninput=()=>{if(input.dataset.property!=='fontFamily')apply();};
  input.onchange=()=>{apply();if(measured)showMeasurement(input,i[input.dataset.property],measurementUnit);else input.value=i[input.dataset.property];finishFieldEdit();};
  input.onblur=finishFieldEdit;
 });
 const inspectorContent=box.firstElementChild;
 const styleBindings={
  begin:()=>{settleObjectGesture();if(!pendingText)pendingText=snapshot();},
  preview:()=>{changed(project.activeSlideId);renderStage(i.id);if(box.firstElementChild!==inspectorContent)renderInspector();},
  commit:finishFieldEdit,
  change,
 };
 bindShadowEditor(i,box,styleBindings);
 bindSoftEdgeEditor(i,box,styleBindings);
 bindShapeEditor(i,box,styleBindings);
 $('object-locked').onchange=e=>change(()=>i.locked=e.target.checked);
 const text=$('text-content');if(text){text.disabled=i.locked;text.maxLength=100000;text.oninput=()=>{updateText(i,text.value);if(!text.isConnected)renderInspector();};text.onblur=finishFieldEdit;}
}
function updateText(item,value){
 const content=value.slice(0,100000);
 if(item.text===content)return;
 settleObjectGesture();if(!pendingText)pendingText=snapshot();
 const rows=content.split('\n').length;
 if(rows>item.text.split('\n').length){
  // An imported box can be tighter than our default line spacing. Keep its
  // original geometry when correcting a word, and grow only for new lines.
  item.height=Math.min(100000,Math.max(item.fontSize*1.2*rows,item.height));
  const field=$('inspector').querySelector('[data-property="height"]');
  if(field)showMeasurement(field,item.height,measurementUnit);
 }
 item.text=content;
 changed(project.activeSlideId);renderStage(item.id);
}
function removeCanvasText(){
 const editor=canvasText;canvasText=null;
 editor.host.remove();
}
function flushText(){
 const editing=!!canvasText;
 if(editing)removeCanvasText();
 if(pendingText){const before=pendingText;pendingText=null;record(before,false,{alreadyChanged:true});renderSlides();}
 if(editing){renderStage();renderToolbar();status('Finished editing text.');}
}
const round=n=>Math.round(n*10)/10;
function renderToolbar(){
 renderFileActions();
 fontTools.render();
 $('undo').disabled=!undoStack.length;$('redo').disabled=!redoStack.length;
 for(const id of ['duplicate','delete-item','bring-forward','send-backward'])$(id).disabled=!selected.size;
 const items=chosen(),editable=items.length>0&&items.every(i=>!i.locked&&!i.hidden);
 for(const mode of ['left','center','right','top','middle','bottom'])$('align-'+mode).disabled=!editable;
 for(const axis of ['x','y']){$('distribute-'+axis).disabled=!editable||items.length<3;$('space-'+axis).disabled=!editable||items.length<2;}
 for(const dimension of ['width','height'])$('equal-'+dimension).disabled=!editable||items.length<2;
 guideEditor.renderControls();
 $('measurement-unit').value=measurementUnit;
 for(const label of document.querySelectorAll('[data-layout-unit],.unit-badge'))label.textContent=measurementUnit;
}
function render(){
 objectMenu.close();
 shapeDrawing?.cancel();
 if(gesture?.mode==='select'&&!marqueeCurrent())finishMarquee(true,false);
 pruneSelection();renderStage();renderSlides();renderAssets();renderLayers();renderInspector();renderToolbar();
 $('project-name').value=project.name;renderCanvasMeasurements();$('canvas-background').value=slide().canvas.background;
}
function renderCanvasMeasurements(){
 for(const key of ['width','height']){const input=$('canvas-'+key);showMeasurement(input,slide().canvas[key],measurementUnit);input.min=fromPixels(64,measurementUnit);input.max=fromPixels(8000,measurementUnit);}
}
function point(event){const p=new DOMPoint(event.clientX,event.clientY).matrixTransform($('stage').getScreenCTM().inverse());return{x:p.x,y:p.y};}
function selectAsset(a){
 flushText();
 const matches=page=>page.items.filter(i=>isMediaItem(i)&&i.assetId===a.id);
 const page=matches(slide()).length?slide():project.slides.find(page=>matches(page).length);
 if(!page){status(`${a.name} is not placed in this project. Click Place to add it to the current slide.`);return;}
 const switched=page.id!==project.activeSlideId;
 if(switched)selectSlide(page.id);
 const items=matches(page);
 // Keep an already selected copy; otherwise prefer the topmost visible copy.
 const item=items.find(i=>selected.has(i.id))||[...items].reverse().find(i=>!i.hidden)||items.at(-1);
 selected=new Set([item.id]);lastTap=null;lastPointerItem=null;
 $('workspace').focus({preventScroll:true});
 renderStage();renderLayers();renderInspector();renderToolbar();syncAssetSelection(a.id);
 if(switched)$('asset-list').querySelector(`[data-asset="${CSS.escape(a.id)}"] .asset-preview`)?.focus({preventScroll:true});
 status(`Selected ${item.name} on ${page.name}.${item.hidden?' This object is hidden; use Layers to show it.':''}${item.locked?' This object is locked.':''}`);
}
function placeAsset(asset) {
 const page=slide();
 if(!change(()=>{
  const item=createAssetItem(page,asset);
  page.items.push(item);
  selected=new Set([item.id]);
 }))return;
 status(`Added ${asset.name} to the canvas.`);
 if(asset.mime==='text/html')openHTMLChart(chosen()[0]);
}
const importTarget=()=>({project,slideId:project.activeSlideId});
function insertPowerPointSlide(deck,warnings){
  const applied=change(()=>{const pages=pasteSlides(project,deck);selectedSlideIds=new Set(pages.map(page=>page.id));slideSelectionAnchor=pages[0].id;selected.clear();lastPaste=null;});
  if(applied){fit();focusCurrentSlide();status(`Imported ${slide().name}. Text, images and shapes are independently editable. Use Undo to remove this slide.${warnings.some(w=>/omitted|not retained/i.test(w))?' Some PowerPoint features were not retained; see the import preview notes.':''}`);}
  else throw new Error($('status').textContent);
  return applied;
}
const targetIsCurrent=target=>target.project===project&&target.slideId===project.activeSlideId&&(!fileOperation||autosaveWriting);
const htmlFigureImport=initHTMLImport({
 captureTarget:()=>({...importTarget(),revision:editRevision}),
 targetIsCurrent:target=>targetIsCurrent(target)&&target.revision===editRevision,
 insert:(deck,warnings)=>{
  const applied=change(()=>{const pages=pasteSlides(project,deck);project.activeSlideId=pages[0].id;selectedSlideIds=new Set(pages.map(page=>page.id));slideSelectionAnchor=pages[0].id;selected=new Set([pages[0].items[0].id]);lastPaste=null;});
  if(!applied)throw new Error($('status').textContent);
  fit();focusCurrentSlide();status(`Imported ${deck.slides.length} HTML figure${deck.slides.length===1?'':'s'} as new slides. Original source is embedded. Each figure is one image; crop, resize or add annotations.${warnings.length?' '+warnings.join(' '):''}`,!!warnings.length);
  return true;
 }
});
initPPTXImport({captureTarget:importTarget,targetIsCurrent,insert:insertPowerPointSlide,openProject:(deck,warnings)=>{
 if(dirty&&!confirm('Opening this presentation as a new project will replace the current local draft. Continue?'))return false;
 replaceProject(deck);changed();
 status(`Opened ${deck.slides.length} slides as a new project. Save to choose its file location. The original PPTX is embedded for unchanged exports.${warnings.some(w=>/omitted|not retained|approximat/i.test(w))?' Some features are approximated on the editable canvas.':''}`);
 return true;
}});
const powerpointPaste=initPowerPointPaste({
 captureTarget:()=>({...importTarget(),revision:editRevision}),
 targetIsCurrent:target=>targetIsCurrent(target)&&target.revision===editRevision,
 insert:insertPowerPointSlide,status,
});
async function importResult(result,position,target,{libraryOnly=false}={}){
 if(!result)return;
 const page=target?.project===project?project.slides.find(s=>s.id===target.slideId):null;
 if(target?.project!==project||(!libraryOnly&&!page)){status('Import cancelled because the target project or slide changed. Please import again.',true);return;}
 const errors=[...result.errors.map(e=>`${e.name}: ${e.message}`),...(result.warnings||[])].join('; ');
 const skipped=result.skipped?` Skipped ${result.skipped} unsupported file${result.skipped===1?'':'s'}.`:'';
 if(result.assets.length){
  const applied=change(()=>{for(const [j,a] of result.assets.entries()){
   project.assets.push(a);if(libraryOnly)continue;
   const i=createAssetItem(page,a,{x:(position?.x??60)+j*22,y:(position?.y??60)+j*22});
   page.items.push(i);if(page.id===project.activeSlideId)selected=new Set([i.id]);
  }});
  if(!applied)return;
  const sources=result.savedSources?` Saved ${result.savedSources} local source file${result.savedSources===1?'':'s'} in local-assets/pasted/. Use Locate to show in Finder.`:'';
  const linked=result.assets.filter(a=>a.sourceKind==='linked'),sessionLinks=linked.filter(a=>a.linkPersistence==='session').length;
  const unlinked=result.assets.filter(a=>a.sourceOrigin==='file'&&a.sourceKind!=='linked').length;
  const links=linked.length?` ${linked.length} original file${linked.length===1?'':'s'} linked; use Refresh after editing the original.${sessionLinks?' Session links need relinking after reloading.':''}`:'';
  const copies=unlinked?` ${unlinked} file${unlinked===1?' was':'s were'} imported as copies because this browser could not keep a file link. Use Locate to select the original.`:'';
  status(`Imported ${result.assets.length} asset${result.assets.length===1?'':'s'} into ${libraryOnly?'Assets':page.name}.${libraryOnly?' Click Place to add an asset to the canvas.':' Portable copies are included.'}${links}${copies}${sources}${skipped}${errors?' '+errors:''}`,!!errors);
  if(!libraryOnly&&page.id===project.activeSlideId&&chosen()[0]?.type==='html')openHTMLChart(chosen()[0]);
 }else if(errors)status(errors+skipped,true);
 else if('skipped' in result)status('No supported media found. Choose a folder containing PNG, JPG, WebP, SVG, MP4, or HTML files.'+skipped);
}
async function importToLibrary(pending,target){
 libraryImports++;renderLibraryImportNotice();
 try{
  const result=await pending;
  if(result===null||(!result.assets.length&&!result.errors.length&&!('skipped' in result))){
   if(result===null)$('folder-input').click();
   return;
  }
  await importResult(result,undefined,target,{libraryOnly:true});
  libraryImportNotice={hidden:false,text:$('status').textContent,error:$('status').classList.contains('error')};
 }
 catch(error){status(error.message,true);libraryImportNotice={hidden:false,text:error.message,error:true};}
 finally{libraryImports--;renderLibraryImportNotice();}
}
function renderLibraryImportNotice(){
 const notice=$('asset-import-status'),busy=libraryImports>0;
 $('assets-panel').setAttribute('aria-busy',String(busy));
 notice.hidden=!busy&&libraryImportNotice.hidden;
 notice.textContent=busy?'Reading images, videos, and subfolders…':libraryImportNotice.text;
 notice.classList.toggle('error',!busy&&libraryImportNotice.error);
}
function beginAssetOperation(asset){
 const target={project,epoch:projectEpoch,asset,original:{...asset}};
 assetOperations.set(asset.id,target);return target;
}
function assetOperationCurrent(target){
 return target&&target.project===project&&target.epoch===projectEpoch&&assetById(target.asset.id)===target.asset&&assetOperations.get(target.asset.id)===target&&Object.keys({...target.original,...target.asset}).every(key=>target.original[key]===target.asset[key]);
}
function applyAssetOperation(target,updated,message){
 if(!assetOperationCurrent(target))return;
 if(change(()=>{project.assets=project.assets.map(asset=>asset===target.asset?updated:asset);},false))status(message);
}
async function relink(a){
 const target=beginAssetOperation(a);
 try{const updated=await linkAsset(a);if(!assetOperationCurrent(target))return;
  if(updated)applyAssetOperation(target,updated,'Local file linked and embedded copy updated.');
  else{relinkTarget=target;$('relink-input').click();status('Select the local file to link.');}
 }catch(e){if(assetOperationCurrent(target)&&e.name!=='AbortError')status(e.message,true);}
}
async function refresh(a){
 const target=beginAssetOperation(a);
 try{applyAssetOperation(target,await refreshAsset(a),'Embedded copy updated from the authorized local file.');}
 catch(e){if(assetOperationCurrent(target))status(e.message,true);}
}
async function locate(a){
 if(locatingAsset)return;
 const targetProject=project;
 locatingAsset=true;for(const button of document.querySelectorAll('[data-action="locate"]'))button.disabled=true;
 status(`Locating ${a.name}…${needsLocalSource(a)?' Saving its local source file.':' Finding its source file.'}`);
 try{
  if(needsLocalSource(a)){
   const saved=await saveClipboardAsset(a);
   if(project!==targetProject||assetById(a.id)!==a){status('Locate cancelled because the project or source image changed.');return;}
   // Source metadata is a persistence update, not a canvas edit or a new undo step.
   settleObjectGesture();Object.assign(a,{relativePath:saved.relativePath,fingerprint:saved.fingerprint});changed(false);renderAssets();
  }
  const result=await locateAsset(a);status(result==='cancelled'?'Locate cancelled.':`Asked Finder to show ${a.name}.`);
 }
 catch(error){status(error.message,true);}
 finally{locatingAsset=false;for(const button of document.querySelectorAll('[data-action="locate"]'))button.disabled=false;}
}
$('add-images').onclick=async()=>{const target=importTarget();try{const result=await pickImages();if(result===null)$('file-input').click();else await importResult(result,undefined,target);}catch(e){status(e.message,true);}};
$('add-html').onclick=()=>$('html-file-input').click();
$('html-file-input').onchange=async e=>{const target=importTarget();status('Importing HTML charts…');await importResult(await importFiles([...e.target.files]),undefined,target);e.target.value='';};
$('file-input').onchange=async e=>{const target=importTarget();await importResult(await importFiles([...e.target.files]),undefined,target);e.target.value='';};
$('add-folders').onclick=async()=>{
 const target=importTarget();
 await importToLibrary(pickFolder(),target);
};
$('folder-input').onchange=async e=>{const files=[...e.target.files];e.target.value='';if(files.length)await importToLibrary(importFolderFiles(files),importTarget());};
$('relink-input').onchange=async e=>{
 const target=relinkTarget,file=e.target.files[0];relinkTarget=null;e.target.value='';
 if(!file||!assetOperationCurrent(target))return;
 try{applyAssetOperation(target,await replaceAsset(target.asset,file),'Asset copy updated. This browser does not retain a local file link.');}
 catch(error){if(assetOperationCurrent(target))status(error.message,true);}
};
$('workspace').ondragover=e=>{if(e.target.closest('#canvas-text-editor')&&!e.dataTransfer.types.includes('Files'))return;e.preventDefault();e.dataTransfer.dropEffect='copy';$('workspace').classList.add('drag-over');};
$('workspace').ondragleave=e=>{if(!$('workspace').contains(e.relatedTarget))$('workspace').classList.remove('drag-over');};
$('workspace').ondrop=async e=>{
 if(e.target.closest('#canvas-text-editor')&&!e.dataTransfer.files.length){$('workspace').classList.remove('drag-over');return;}
 e.preventDefault();$('workspace').classList.remove('drag-over');const target=importTarget(),p=point(e);p.x=Math.max(0,p.x);p.y=Math.max(0,p.y);
 const assetId=e.dataTransfer.getData('application/x-figure-asset');if(assetId){status('Click Place on the asset to add it to the canvas.');return;}
 if(e.dataTransfer.files.length===1&&/\.(html?|zip)$/i.test(e.dataTransfer.files[0].name)){await htmlFigureImport.open(e.dataTransfer.files[0]);return;}
 try{await importResult(await importDroppedFiles(e.dataTransfer),p,target);}catch(error){status(error.message,true);}
};
const libraryDropZone=document.querySelector('.library-panel');
libraryDropZone.ondragover=e=>{if(![...e.dataTransfer.types].includes('Files'))return;e.preventDefault();e.stopPropagation();e.dataTransfer.dropEffect='copy';libraryDropZone.classList.add('drag-over');};
libraryDropZone.ondragleave=e=>{if(!libraryDropZone.contains(e.relatedTarget))libraryDropZone.classList.remove('drag-over');};
libraryDropZone.ondrop=async e=>{e.preventDefault();e.stopPropagation();libraryDropZone.classList.remove('drag-over');await importToLibrary(importDroppedFiles(e.dataTransfer),importTarget());};
function marqueeCurrent(){return gesture.project===project&&gesture.slideId===project.activeSlideId&&gesture.revision===editRevision;}
function releaseGesture(){
 const ended=gesture;gesture=null;$('workspace').classList.remove('selecting');
 if($('stage').hasPointerCapture(ended.pointerId))$('stage').releasePointerCapture(ended.pointerId);
 return ended;
}
const isObjectGesture=()=>gesture?.mode==='move'||gesture?.mode==='resize';
function objectGestureCurrent(){return gesture.project===project&&gesture.slideId===project.activeSlideId&&gesture.revision===editRevision;}
// Finish the drag as its own Undo step before a separate command changes context.
function settleObjectGesture(){if(isObjectGesture())endGesture({type:'pointercancel',pointerId:gesture.pointerId});}
function cancelObjectGesture(message='Drag cancelled because the project changed.'){
 const ended=releaseGesture(),page=ended.project===project&&project.slides.find(page=>page.id===ended.slideId);
 let restored=false;
 if(page)for(const original of ended.items){
  const item=page.items.find(item=>item.id===original.id),last=ended.applied.get(original.id);
  if(!last||item!==ended.targets.get(original.id))continue;
  // Revert only fields still equal to this drag's last write. Other edits and
  // replacement objects belong to the newer context and must remain untouched.
  for(const [key,value] of Object.entries(last))if(item[key]===value&&value!==original[key]){item[key]=original[key];restored=true;}
 }
 if(restored)changed(ended.slideId);
 lastTap=null;render();status(message,true);
}
function finishMarquee(cancel=false,redraw=true){
 const current=marqueeCurrent(),ended=releaseGesture();
 if(cancel&&current)selected=new Set(ended.selection);
 if(redraw)render();
}
function updateMarquee(e){
 if(!marqueeCurrent()){finishMarquee(true);return;}
 if(!gesture.moved&&Math.hypot(e.clientX-gesture.clientX,e.clientY-gesture.clientY)<3)return;
 gesture.moved=true;gesture.current=point(e);$('workspace').classList.add('selecting');
 const ids=enclosedItemIds(slide().items,selectionRect(gesture.start,gesture.current));
 const next=new Set([...(gesture.additive?gesture.selection:[]),...ids]);
 const selectionChanged=selected.size!==next.size||[...next].some(id=>!selected.has(id));
 selected=next;renderStage();
 if(selectionChanged){renderLayers();renderInspector();renderToolbar();syncAssetSelection();}
}
function editCanvasText(item,{offset=item.text.length,selectAll=false}={}){
 if(item.type!=='text'||item.locked||item.hidden||canvasText?.item===item)return;
 settleObjectGesture();
 flushText();
 if(selected.size!==1||!selected.has(item.id)){selected=new Set([item.id]);render();}
 const group=$('stage').querySelector(`[data-item="${CSS.escape(item.id)}"]`);
 if(!group)return;
 const host=svg('foreignObject'),input=document.createElement('textarea');
 input.id='canvas-text-editor';input.setAttribute('aria-label','Edit text on canvas');
 input.value=item.text;input.maxLength=100000;input.wrap='off';input.spellcheck=false;
 Object.assign(input.style,{fontFamily:item.fontFamily+', Arial, sans-serif',fontSize:item.fontSize+'px',lineHeight:(item.fontSize*1.2)+'px',fontWeight:item.fontWeight,fontStyle:item.fontStyle,color:item.color,textAlign:item.align});
 host.append(input);group.append(host);canvasText={item,group,host};
 input.oninput=()=>{
  updateText(item,input.value);
  const field=$('text-content');if(field)field.value=item.text;
 };
 input.onblur=()=>{if(canvasText?.host===host)flushText();};
 input.onkeydown=e=>{
  if(e.key!=='Escape'||e.isComposing||e.keyCode===229)return;
  e.preventDefault();e.stopPropagation();$('workspace').focus({preventScroll:true});
 };
 renderStage();input.focus({preventScroll:true});
 if(selectAll)input.select();else input.setSelectionRange(offset,offset);
 status('Editing text on the canvas. Enter adds a line. Escape finishes editing.');
}
function openFormatPanel(){
 const item=chosen()[0];if(selected.size!==1||!canFormat(item))return;
 flushText();renderInspector();
 document.querySelector('.editor-layout').classList.add('format-panel-open');
 panelWindows?.show('objects',{dock:true});
 document.querySelector('.property-scroll').scrollTop=0;
 $('inspector').querySelector('[role="tab"][aria-selected="true"]')?.focus({preventScroll:true});fit();
}
const objectMenu=createObjectContextMenu({onAction(action){
 if(action==='format'){openFormatPanel();return;}
 if(action==='crop'){openFormatPanel();$('crop-image')?.click();return;}
 if(action==='to-front'||action==='to-back')moveSelectedToEnd(action==='to-front');
 else{
  const button={duplicate:'duplicate',delete:'delete-item',front:'bring-forward',back:'send-backward'}[action];
  if(button)$(button).click();
 }
 $('workspace').focus({preventScroll:true});
}});
function showObjectMenu(event,item){
 if(!canFormat(item)||gesture)return;
 const anchor=event.target.closest('[data-layer]')?$('layer-list'):$('workspace');
 event.preventDefault();event.stopPropagation();flushText();closeHTMLChart();
 selected=new Set([item.id]);lastTap=null;lastPointerItem=item.id;render();$('workspace').focus({preventScroll:true});
 let x=event.clientX,y=event.clientY;
 if(!x&&!y){const bounds=$('stage').querySelector(`[data-item="${CSS.escape(item.id)}"]`)?.getBoundingClientRect()||$('workspace').getBoundingClientRect();x=bounds.left+bounds.width/2;y=bounds.top+bounds.height/2;}
 objectMenu.open({x,y,anchor,title:formatTitle(item),actions:[
  {id:'duplicate',label:'Duplicate',disabled:item.locked},
  {id:'front',label:'Bring Forward',disabled:item.locked},
  {id:'to-front',label:'Bring to Front',disabled:item.locked||slide().items.at(-1)===item},
  {id:'back',label:'Send Backward',disabled:item.locked},
  {id:'to-back',label:'Send to Back',disabled:item.locked||slide().items[0]===item},
  ...(item.type==='image'?[{id:'crop',label:'Crop…',disabled:item.locked,separator:true}]:[]),
  {id:'format',label:formatTitle(item)+'…',separator:true},
  {id:'delete',label:'Delete',disabled:item.locked,separator:true},
 ]});
}
const itemAtTarget=target=>target.dataset.hitItem||target.closest('[data-item]')?.dataset.item;
$('workspace').addEventListener('contextmenu',event=>{
 if(event.target.closest('#html-chart-overlay'))return;
 const id=itemAtTarget(event.target);
 showObjectMenu(event,id?byId(id):(!event.clientX&&!event.clientY&&selected.size===1?chosen()[0]:null));
});
$('layer-list').addEventListener('contextmenu',event=>showObjectMenu(event,byId(event.target.closest('[data-layer]')?.dataset.layer)));
$('workspace').addEventListener('keydown',event=>{
 if(event.key==='ContextMenu'||event.shiftKey&&event.key==='F10'){if(selected.size===1)showObjectMenu(event,chosen()[0]);}
});
$('close-format-panel').onpointerdown=event=>event.stopPropagation();
$('close-format-panel').onclick=()=>{
 flushText();document.querySelector('.editor-layout').classList.remove('format-panel-open');
 panelWindows?.hide('objects');$('workspace').focus({preventScroll:true});fit();
};
for(const id of ['reset-layout','show-all-panels'])$(id).addEventListener('click',()=>{
 document.querySelector('.editor-layout').classList.remove('format-panel-open');fit();
});
$('view-panel-options').addEventListener('change',event=>{
 if(event.target.checked&&['layers','canvas'].includes(event.target.dataset.panel)){
  document.querySelector('.editor-layout').classList.remove('format-panel-open');fit();
 }
});
new MutationObserver(()=>{
 const panel=document.querySelector('[data-window="objects"]');
 if(panel.hidden||panel.classList.contains('is-floating'))document.querySelector('.editor-layout').classList.remove('format-panel-open');
}).observe(document.querySelector('[data-window="objects"]'),{attributes:true,attributeFilter:['hidden','class']});
$('workspace').onpointerdown=e=>{
 if(e.target.closest('#html-chart-overlay,#canvas-text-editor'))return;
 if(e.button!==0||e.ctrlKey&&/Mac/.test(navigator.platform)||gesture)return;
 const id=itemAtTarget(e.target),wasSelected=selected.size===1&&selected.has(id);
 $('workspace').focus({preventScroll:true});flushText();lastPointerItem=id;
 if(!id){
  const start=point(e);lastTap=null;
  gesture={mode:'select',pointerId:e.pointerId,start,current:start,clientX:e.clientX,clientY:e.clientY,selection:new Set(selected),additive:e.shiftKey,moved:false,project,slideId:project.activeSlideId,revision:editRevision};
  if(!e.shiftKey)selected.clear();render();$('stage').setPointerCapture(e.pointerId);e.preventDefault();return;
 }
 const i=byId(id),arrowPoint=e.target.closest('[data-arrow-point]'),arrowInsert=e.target.closest('[data-arrow-insert]');
 if(i.editableArrow&&!i.locked&&(arrowPoint||arrowInsert)){
  e.preventDefault();selected=new Set([id]);
  if(arrowInsert){change(()=>{const index=Number(arrowInsert.dataset.arrowInsert);i.editableArrow.points.splice(index+1,0,arrowMidpoints(i.editableArrow)[index]);rebuildArrow(i);});return;}
  const index=Number(arrowPoint.dataset.arrowPoint);
  if(e.altKey){if(i.editableArrow.points.length>2)change(()=>{i.editableArrow.points.splice(index,1);rebuildArrow(i);});else status('An arrow needs at least two points.');return;}
  gesture={mode:'arrow-point',pointerId:e.pointerId,id,index,start:point(e),original:structuredClone(i),before:snapshot(),moved:false};
  $('stage').setPointerCapture(e.pointerId);return;
 }
 if(e.shiftKey&&!e.target.dataset.resize){selected.has(id)?selected.delete(id):selected.add(id);render();return;}
 let caret=null;
 if(i.type==='text'&&!i.locked&&!e.target.dataset.resize&&!e.target.hasAttribute('data-text-border')&&(wasSelected||!selected.has(id))){
  const group=$('stage').querySelector(`[data-item="${CSS.escape(id)}"]`);
  const hit=textPointerPosition(group,i,e.clientX,e.clientY);
  if(wasSelected||hit.onText)caret=hit.offset;
 }
 if(!selected.has(id)){
  selected=new Set([id]);renderInspector();renderLayers();renderToolbar();renderStage();syncAssetSelection(isMediaItem(i)?i.assetId:undefined);
 }
 if(i.locked)return;
 const start=point(e),resize=!!e.target.dataset.resize;
 const reopenChart=i.type==='html'&&!resize&&lastTap?.id===id&&e.timeStamp-lastTap.time<500&&Math.abs(start.x-lastTap.x)+Math.abs(start.y-lastTap.y)<5;
 lastTap={id,time:e.timeStamp,...start};
 const targets=chosen().filter(item=>!item.locked&&!item.hidden);
 gesture={mode:resize?'resize':'move',pointerId:e.pointerId,handle:e.target.dataset.resizeHandle||'se',id,start,
  items:targets.map(item=>({...item})),targets:new Map(targets.map(item=>[item.id,item])),applied:new Map(),before:null,moved:false,
  project,slideId:project.activeSlideId,revision:editRevision,
  reopenChart,caret,clientX:e.clientX,clientY:e.clientY};
 $('stage').setPointerCapture(e.pointerId);e.preventDefault();
};
$('workspace').onpointermove=e=>{
 if(!gesture||e.pointerId!==gesture.pointerId)return;
 if(gesture.mode==='select'){updateMarquee(e);return;}
 if(isObjectGesture()&&!objectGestureCurrent()){cancelObjectGesture();return;}
 if(gesture.caret!=null&&!gesture.moved&&Math.hypot(e.clientX-gesture.clientX,e.clientY-gesture.clientY)<3)return;
 const p=point(e),dx=p.x-gesture.start.x,dy=p.y-gesture.start.y;if(Math.abs(dx)+Math.abs(dy)<.2)return;
 gesture.before??=snapshot();gesture.moved=true;
 if(gesture.mode==='arrow-point'){const i=byId(gesture.id);Object.assign(i,structuredClone(gesture.original));moveArrowPoint(i,gesture.index,p);}
 else if(gesture.mode==='move'){
  const delta=guideEditor.snap(selectionBounds(gesture.items),dx,dy,e.altKey);
  for(const orig of gesture.items){
   const item=gesture.targets.get(orig.id);
   item.x=orig.x+delta.dx;item.y=orig.y+delta.dy;
   gesture.applied.set(orig.id,{x:item.x,y:item.y});
  }
 }
 else{const orig=gesture.items.find(i=>i.id===gesture.id);
  const item=gesture.targets.get(orig.id);
  Object.assign(item,resizeItem(orig,gesture.handle,dx,dy,{free:e.shiftKey}));
  gesture.applied.set(orig.id,{x:item.x,y:item.y,width:item.width,height:item.height});
 }
 if(gesture.mode==='move'){
  // Resolve groups and separate chart hit areas once per drag, or again after
  // a stage redraw. Moving a group never replaces the decoded image or text.
  if(gesture.stage!==stageRenderState){
   gesture.stage=stageRenderState;gesture.nodes=[];
   for(const node of $('stage').children){
    const item=gesture.targets.get(node.dataset.item??node.dataset.hitItem);
    if(item)gesture.nodes.push([node,item]);
   }
  }
  for(const [node,item] of gesture.nodes){
   node.setAttribute('transform',`translate(${item.x} ${item.y}) rotate(${item.rotation} ${item.width/2} ${item.height/2})`);
  }
 }else renderStage();
};
function endGesture(e){
 if(!gesture||e.pointerId!==gesture.pointerId)return;
 if(isObjectGesture()&&!objectGestureCurrent()){cancelObjectGesture();return;}
 if(gesture.mode==='arrow-point'&&e.type!=='pointerup'){project=gesture.before;restoreSlideSelection(project);releaseGesture();render();return;}
 if(gesture.mode==='select'){
  if(e.type==='pointerup')updateMarquee(e);
  if(gesture)finishMarquee(e.type!=='pointerup');return;
 }
 const tapped=!gesture.moved&&e.type==='pointerup',item=byId(gesture.id),{reopenChart,caret}=gesture;
 if(gesture.moved){
  try{validateDeck(project);record(gesture.before,project.activeSlideId);}
  catch(error){if(isObjectGesture()){cancelObjectGesture(error.message);return;}project=gesture.before;restoreSlideSelection(project);status(error.message,true);}
  lastTap=null;
 }
 const moved=gesture.moved;releaseGesture();if(moved)render();
 // Redrawing selection hit targets can suppress the browser's dblclick event.
 if(tapped&&reopenChart){lastTap=null;openHTMLChart(item);}
 else if(tapped&&caret!=null)editCanvasText(item,{offset:caret});
}
$('workspace').onpointerup=endGesture;$('workspace').onpointercancel=endGesture;
$('stage').onlostpointercapture=e=>{if(gesture?.mode==='select'&&e.pointerId===gesture.pointerId)finishMarquee(true);else if(gesture?.mode==='arrow-point'||isObjectGesture())endGesture(e);};
window.addEventListener('blur',()=>{if(gesture?.mode==='select')finishMarquee(true);else if(gesture?.mode==='arrow-point'||isObjectGesture())endGesture({type:'cancel',pointerId:gesture.pointerId});});
$('stage').ondblclick=e=>{
 if(e.target.closest('#canvas-text-editor,[data-guide],[data-resize],[data-text-border]'))return;
 const i=byId(itemAtTarget(e.target)||lastPointerItem);
 if(i?.type==='html'){openHTMLChart(i);return;}
 if(i?.type==='image'&&isHTMLFigure(assetById(i.assetId))){editHTMLFigure(i);return;}
 if(i?.type==='image'&&editableSVGAsset(assetById(i.assetId))){editSVG(i);return;}
 if(i?.type==='text'&&!i.locked&&selected.size<=1){
  const group=$('stage').querySelector(`[data-item="${CSS.escape(i.id)}"]`);
  editCanvasText(i,textPointerPosition(group,i,e.clientX,e.clientY));
 }
};
$('add-text').onclick=()=>{
 const item={...base('text',60,50,260,44),name:'Text',text:'Type here',fontSize:28,...SAC_TEXT_STYLE};
 if(change(()=>{slide().items.push(item);selected=new Set([item.id]);}))editCanvasText(item,{selectAll:true});
};
function insertGalleryShape(shape){
 if(change(()=>{const i={...base(shape.type),...shape};slide().items.push(i);selected=new Set([i.id]);})){
  $('workspace').focus({preventScroll:true});status(`${shape.name} added.`);
 }
}
shapeDrawing=initShapeDrawing({workspace:$('workspace'),stage:$('stage'),point,
 context:()=>({project,slideId:project.activeSlideId}),insert:insertGalleryShape,status,
 prepare:()=>{flushText();closeHTMLChart();selected.clear();render();}});
initShapeGallery($('shapes-menu'),{insert:insertGalleryShape,draw:tool=>shapeDrawing.start(tool),text:()=>$('add-text').click()});
initSACStyles($('sac-styles-menu'),{insert:async entry=>{
 shapeDrawing.cancel();
 const originalProject=project,originalSlide=slide();
 try{
  const items=createSACStyle(entry.id,originalSlide.canvas);
  const pictures=items.some(item=>item.type==='image') ? await loadPosterPictures(items) : [];
  if(project!==originalProject || slide()!==originalSlide){status('Slide changed. Choose the SAC style again.');return;}
  if(change(()=>{
   attachPosterPictures(project,items,pictures);
   slide().items.push(...items);selected=new Set(items.map(i=>i.id));
  })){
   $('workspace').focus({preventScroll:true});status(`${entry.name} added.`);
  }
 }catch(error){status(error.message,true);}
}});
function positionSACMenu(){
 const button=$('sac-styles-toggle').getBoundingClientRect(),menu=$('sac-styles-menu');
 menu.style.left=`${Math.max(8,Math.min(button.left,innerWidth-menu.offsetWidth-8))}px`;
 menu.style.top=`${Math.max(8,Math.min(button.bottom+6,innerHeight-menu.offsetHeight-8))}px`;
}
$('sac-styles-menu').addEventListener('toggle',event=>{if(event.newState==='open')positionSACMenu();});
$('sac-styles-menu').addEventListener('keydown',event=>event.stopPropagation());
window.addEventListener('resize',()=>{if($('sac-styles-menu').matches(':popover-open'))positionSACMenu();});
function positionShapesMenu(){
 const button=$('shapes-toggle').getBoundingClientRect(), menu=$('shapes-menu');
 menu.style.left=`${Math.max(8,Math.min(button.left,innerWidth-menu.offsetWidth-8))}px`;
 menu.style.top=`${Math.max(8,Math.min(button.bottom+6,innerHeight-menu.offsetHeight-8))}px`;
}
$('shapes-menu').addEventListener('toggle',event=>{if(event.newState==='open')positionShapesMenu();});
$('shapes-menu').addEventListener('keydown',event=>event.stopPropagation());
window.addEventListener('resize',()=>{if($('shapes-menu').matches(':popover-open'))positionShapesMenu();});
function undoEdit(){settleObjectGesture();const keepSlideFocus=slideClipboardTarget(document.activeElement);flushText();if(!undoStack.length)return;redoStack.push(snapshot());project=undoStack.pop();restoreSlideSelection(project);selected.clear();changed();render();fit();if(keepSlideFocus)focusCurrentSlide();status('Undone');}
function redoEdit(){settleObjectGesture();const keepSlideFocus=slideClipboardTarget(document.activeElement);flushText();if(!redoStack.length)return;undoStack.push(snapshot());project=redoStack.pop();restoreSlideSelection(project);selected.clear();changed();render();fit();if(keepSlideFocus)focusCurrentSlide();status('Redone');}
$('undo').onclick=undoEdit;$('redo').onclick=redoEdit;
$('duplicate').onclick=()=>{if(!selected.size)return;change(()=>{const copies=chosen().filter(i=>!i.locked).map(i=>({...i,...cloneShape(i),...(i.crop?{crop:{...i.crop}}:{}),id:uid(),name:i.name+' copy',x:i.x+20,y:i.y+20}));slide().items.push(...copies);selected=new Set(copies.map(i=>i.id));});};
$('delete-item').onclick=()=>{if(!selected.size)return;change(()=>{slide().items=slide().items.filter(i=>!selected.has(i.id)||i.locked);selected=new Set(chosen().map(i=>i.id));});};
function reorder(direction){if(!selected.size)return;change(()=>{if(direction>0){for(let j=slide().items.length-2;j>=0;j--)if(selected.has(slide().items[j].id)&&!slide().items[j].locked&&!selected.has(slide().items[j+1].id))[slide().items[j],slide().items[j+1]]=[slide().items[j+1],slide().items[j]];}else{for(let j=1;j<slide().items.length;j++)if(selected.has(slide().items[j].id)&&!slide().items[j].locked&&!selected.has(slide().items[j-1].id))[slide().items[j],slide().items[j-1]]=[slide().items[j-1],slide().items[j]];}});}
$('bring-forward').onclick=()=>reorder(1);$('send-backward').onclick=()=>reorder(-1);
function moveSelectedToEnd(toFront){
 if(selected.size!==1)return;
 const items=slide().items,index=items.findIndex(item=>selected.has(item.id));
 const destination=toFront?items.length-1:0;
 if(index<0||index===destination||items[index].locked)return;
 change(()=>{
  const [item]=items.splice(index,1);
  items.splice(destination,0,item);
 });
}
function layout(operation){if(!selected.size)return;guideEditor.cancel();change(()=>applyLayout(slide(),[...selected],operation));}
for(const alignment of ['left','center','right','top','middle','bottom'])$('align-'+alignment).onclick=()=>layout({op:'align',alignment});
for(const dimension of ['width','height'])$('equal-'+dimension).onclick=()=>layout({op:'match_size',dimension});
for(const axis of ['x','y']){
 $('distribute-'+axis).onclick=()=>layout({op:'distribute',axis});
 $('space-'+axis).onclick=()=>{try{const gap=readMeasurement($('layout-gap'),measurementUnit);if(gap<0)throw new Error('Gap must be zero or greater.');layout({op:'distribute',axis,gap});}catch(error){status(error.message,true);}};
}
$('project-name').oninput=e=>{const value=e.target.value;settleObjectGesture();e.target.value=value;if(!pendingText)pendingText=snapshot();project.name=value.trim().slice(0,120)||'Untitled figure';changed(false);};$('project-name').onblur=()=>{flushText();renderToolbar();};
$('canvas-preset').onchange=e=>{const presets={single:[321,242],double:[680,454],square:[454,454]};if(presets[e.target.value])for(const [j,key] of ['width','height'].entries())showMeasurement($('canvas-'+key),presets[e.target.value][j],measurementUnit);};
$('apply-canvas').onclick=()=>{try{const w=readMeasurement($('canvas-width'),measurementUnit),h=readMeasurement($('canvas-height'),measurementUnit);if(w<64||h<64||w>8000||h>8000)throw new Error(`Canvas dimensions must be between ${formatMeasurement(64,measurementUnit)} and ${formatMeasurement(8000,measurementUnit)} ${measurementUnit}.`);change(()=>slide().canvas={width:w,height:h,background:$('canvas-background').value});fit();}catch(error){status(error.message,true);}};
showMeasurement($('layout-gap'),16,measurementUnit);
$('measurement-unit').onchange=event=>{
 const nextUnit=event.target.value;
 // Commit the focused field while it still displays the old unit. Removing a
 // focused inspector field can otherwise dispatch a late native change event.
 const active=document.activeElement;if(active!==event.target&&active?.matches('input,textarea,select'))active.blur();
 flushText();guideEditor.cancel();
 const pending={};for(const id of ['canvas-width','canvas-height','layout-gap','guide-position']){try{pending[id]=readMeasurement($(id),measurementUnit);}catch{pending[id]=null;}}
 measurementUnit=nextUnit;
 try{localStorage.setItem('figure-editor-unit',measurementUnit);}catch{}
 renderInspector();renderToolbar();renderCanvasMeasurements();
 for(const [id,value] of Object.entries(pending)){if(value!==null)showMeasurement($(id),value,measurementUnit);else $(id).value='';}
};
for(const name of ['precision','guides']){
 const menu=$(name+'-menu'),button=$(name+'-toggle');
 const position=()=>{const rect=button.getBoundingClientRect();menu.style.left=`${Math.max(12,Math.min(rect.left,innerWidth-menu.offsetWidth-12))}px`;menu.style.top=`${Math.max(12,Math.min(rect.bottom+6,innerHeight-menu.offsetHeight-12))}px`;};
 menu.addEventListener('toggle',event=>{if(event.newState==='open'){flushText();renderToolbar();position();}});
 // Let Save/Undo shortcuts reach the app; normal form keys never operate on objects.
 window.addEventListener('resize',()=>{if(menu.matches(':popover-open'))position();});
}
function setZoom(z){const next=Math.max(.1,Math.min(3,z));if(next===zoom)return;zoom=next;renderStage();}
function fit(){
 if(inSlideSorter()){fitAfterSorter=true;return;}
 const r=$('workspace').getBoundingClientRect();setZoom(Math.min((r.width-100)/slide().canvas.width,(r.height-100)/slide().canvas.height,1));
}
$('zoom-in').onclick=()=>setZoom(zoom*1.2);$('zoom-out').onclick=()=>setZoom(zoom/1.2);$('zoom-fit').onclick=fit;
const filename=()=>project.name.replace(/[^\p{L}\p{N}._ -]/gu,'_').slice(0,80)||'figure';
function renderAutosave(){
 const indicator=$('autosave-status'),toggle=$('autosave-toggle');
 toggle.checked=autosaveEnabled;
 let state='local',label='Local draft',detail='Use Save once to choose a project file. Browser drafts stay in this browser and can be removed by clearing site data.';
 if(autosaveWriting){state='saving';label='Saving…';detail=`Saving to ${projectFileName}.`;}
 else if(dirty&&draftError){state='draft-error';label='Draft not saved';detail=draftError+' Use Save to keep a project file.';}
 else if(autosaveError&&(autosaveEnabled||autosaveError.state==='conflict')){({state,label,detail}=autosaveError);}
 else if(!autosaveEnabled){state='off';label='AutoSave off';detail='File AutoSave is off. Local draft recovery remains on; use Save to update the file.';}
 else if(projectFileHandle&&!dirty){state='saved';label='Saved to file';detail=lastFileSave?`Saved to ${projectFileName} at ${lastFileSave.toLocaleTimeString()}.`:`File: ${projectFileName}. Changes will save automatically.`;}
 else if(dirty&&(projectFileHandle||draftRevision!==editRevision)){state='pending';label='Changes pending';detail=projectFileHandle?`Changes will save to ${projectFileName} after you pause editing.`:'Saving a local draft in this browser…';}
 else if(draftRevision===editRevision){label='Saved locally';}
 if(projectFileHandle&&!projectFilePersistent)detail+=' File access is remembered for this session only.';
 indicator.dataset.state=state;indicator.textContent=label;indicator.title=detail;
}
function scheduleAutosave(){
 clearTimeout(autosaveTimer);
 if(!autosaveEnabled||!dirty||!projectFileHandle||autosaveError)return;
 const epoch=projectEpoch;
 autosaveTimer=setTimeout(()=>{
  if(epoch!==projectEpoch)return;
  if(fileOperation||gesture){scheduleAutosave();return;}
  void saveProject(false,{automatic:true});
 },AUTOSAVE_DELAY);
}
$('autosave-toggle').onchange=e=>{
 autosaveEnabled=e.target.checked;
 try{localStorage.setItem('figure-editor-autosave',autosaveEnabled?'on':'off');}catch{ /* The setting still applies for this session. */ }
 if(autosaveEnabled&&autosaveError?.state!=='conflict')autosaveError=null;
 scheduleAutosave();renderAutosave();
};
function renderFileActions(){
 for(const id of ['save-project','save-project-as','open-project','open-recent-project','new-project','demo-project','import-pptx','paste-powerpoint'])$(id).disabled=fileOperation;
 const destination=projectFileHandle?`Save to ${projectFileName}`:typeof globalThis.showSaveFilePicker==='function'?'Choose where to save this project':'Download project copy (direct saving is unavailable in this browser)';
 $('save-project').title=destination+' (⌘ / Ctrl + S)'+(projectFilePersistent?'':' · File access is remembered for this session only');
 $('save-project').setAttribute('aria-busy',String(fileOperation));
 recentMenu.renderBusy();renderAutosave();
}
async function saveProject(saveAs=false,{automatic=false,agent=false}={}){
 if(fileOperation){if(agent)throw new Error('A file operation is in progress. Read state and retry.');return;}
 if(agent&&!projectFileHandle)throw new Error('No project file is authorized. Click Save in the page once to choose a file, or save destination=draft for browser recovery only.');
 if(automatic&&(!autosaveEnabled||!dirty||!projectFileHandle||autosaveError))return;
 if(!automatic){settleObjectGesture();flushText();}
 clearTimeout(autosaveTimer);
 const savedProject=snapshot(),epoch=projectEpoch,revision=editRevision;
 fileOperation=true;autosaveWriting=automatic;renderFileActions();if(!automatic)status('Saving project…');
 try{
  const result=await writeProjectFile(savedProject,{handle:projectFileHandle,revision:projectFileRevision,name:saveAs?filename()+'.figure.json':projectFileName||filename()+'.figure.json',saveAs,automatic:automatic||agent});
  if(epoch!==projectEpoch){if(agent)throw new Error('The project changed while saving. Read state before continuing.');return;}
  projectFileHandle=result.handle;projectFileName=result.name;projectFileRevision=result.revision??null;
  // Drag geometry changes before its undo/revision entry is committed on pointerup.
  dirty=result.downloaded||revision!==editRevision||Boolean(gesture?.moved&&gesture.mode!=='select');
  autosaveError=null;if(!result.downloaded)lastFileSave=new Date();
  if(!automatic)status(result.downloaded?'Project download started. This browser cannot save back to the original file. Use Chrome or Edge for direct Save.':`Saved to ${projectFileName}.${!dirty?'':autosaveEnabled?' Newer changes will save automatically.':' Newer changes are still unsaved; use Save again.'}`);
  await recentProjects.remember({...result,projectName:savedProject.name});recentMenu.render();
  await saveDraft();
  return {saved:!result.downloaded,destination:'file',name:result.name,savedRevision:`${epoch}:${revision}`,newerChangesPending:dirty,draftSaved:!draftError};
 }catch(error){
  if(epoch!==projectEpoch){if(agent)throw error;return;}
  if(error.name==='ProjectFileConflictError'){
   dirty=true;autosaveError={state:'conflict',label:'File changed — Save As',detail:error.message};
   status(error.message,true);await saveDraft();
  }else if(automatic)autosaveError=error.name==='NotAllowedError'
   ?{state:'permission',label:'Click Save to allow',detail:'AutoSave needs write access. Click Save to grant permission. Local draft recovery remains on.'}
   :{state:'error',label:'AutoSave failed',detail:`Could not save to ${projectFileName}: ${error.message} Click Save to retry; local draft recovery remains on.`};
  else status(error.name==='AbortError'?'Save canceled. Your changes are still in the editor.':`Could not save project: ${error.message}`,error.name!=='AbortError');
  if(agent)throw error;
 }finally{fileOperation=false;autosaveWriting=false;renderFileActions();scheduleAutosave();}
}
$('save-project').onclick=()=>saveProject();
$('save-project-as').onclick=()=>saveProject(true);
function replaceProject(p,{handle=null,name='',revision=null}={}){
 const next=validateDeck(p);
 settleObjectGesture();
 clearTimeout(autosaveTimer);clearTimeout(draftTimer);
 project=next;projectEpoch++;editRevision=0;automationPreviews.clear();projectFileHandle=handle;projectFileName=name;projectFileRevision=revision;projectFilePersistent=true;assetOperations.clear();relinkTarget=null;
 autosaveError=null;draftError=null;draftRevision=-1;lastFileSave=null;
 resetSlideSelection();
 selected.clear();undoStack=[];redoStack=[];pendingText=null;dirty=false;collapsedAssetFolders.clear();$('asset-list').replaceChildren();libraryImportNotice={hidden:true,text:'',error:false};renderLibraryImportNotice();render();fit();saveDraft();
}
$('new-project').onclick=()=>{if(fileOperation)return;if(dirty&&!confirm('Creating a new project will replace the current local draft. Save your project first to keep a copy. Continue?'))return;replaceProject(createDeck());status('New project created. Use Save to choose its file location.');};
$('open-project').onclick=async()=>{
 if(fileOperation)return;
 if(typeof globalThis.showOpenFilePicker!=='function'){$('project-input').click();return;}
 fileOperation=true;renderFileActions();
 try{
  const opened=await pickProjectFile();
  if(dirty&&!confirm('Opening a project will replace the current local draft. Continue?'))return;
  replaceProject(opened.project,opened);status(`Opened ${opened.name}. Save will update this file.`);
  await recentProjects.remember({...opened,projectName:opened.project.name});recentMenu.render();
 }catch(error){
  if(error.name==='SecurityError'){$('project-input').click();}
  else if(error.name!=='AbortError')status('Could not open project: '+error.message,true);
 }finally{fileOperation=false;renderFileActions();}
};
$('project-input').onchange=async e=>{
 if(fileOperation){e.target.value='';return;}
 const file=e.target.files[0];if(!file)return;
 fileOperation=true;renderFileActions();
 try{
  const opened=await readProjectFile(file);
  if(dirty&&!confirm('Opening a project will replace the current local draft. Continue?'))return;
  replaceProject(opened,{name:file.name});status('Editable project opened. Save will ask for a location when supported; otherwise it downloads a copy.');
  await recentProjects.remember({name:file.name,projectName:opened.name});recentMenu.render();
 }catch(error){status('Could not open project: '+error.message,true);}
 finally{e.target.value='';fileOperation=false;renderFileActions();}
};
async function reopenRecentProject(entry){
 if(fileOperation)return;
 if(!entry.handle){recentMenu.close();$('open-project').click();return;}
 fileOperation=true;renderFileActions();recentMenu.message('Opening '+entry.name+'…');
 try{
  const opened=await openRecentProject(entry);
  if(dirty&&!confirm('Opening a project will replace the current local draft. Continue?')){recentMenu.message('Open canceled. Your current project is unchanged.');return;}
  replaceProject(opened.project,opened);recentMenu.close();status(`Opened ${opened.name}. Save will update this file.`);
  await recentProjects.remember({...opened,projectName:opened.project.name});recentMenu.render();
 }catch(error){
  const detail=error.name==='NotFoundError'?'The file was moved or deleted. Use Browse… to choose its current location.':error.name==='NotAllowedError'?'File access was not granted. Try again or use Browse… to choose the file.':error.message;
  recentMenu.message(error.name==='AbortError'?'Open canceled. Your current project is unchanged.':'Could not open '+entry.name+': '+detail,error.name!=='AbortError');
 }finally{fileOperation=false;renderFileActions();scheduleAutosave();}
}
$('source-manifest').onclick=()=>downloadBlob(new Blob([JSON.stringify(deckSourceManifest(project),null,2)],{type:'application/json'}),filename()+'.sources.json');
let exporting=false,exportInfoVersion=0;
function exportInfo(){
 if(exporting)return;
 const version=++exportInfoVersion;
 const originalOption=$('export-format').querySelector('[value="pdf-source"]');
 originalOption.hidden=originalOption.disabled=!project.originalPptx;
 if(originalOption.disabled&&$('export-format').value==='pdf-source')$('export-format').value='pdf';
 const format=$('export-format').value,report=format==='html',ppt=format==='pptx',png=format==='png',pdf=format==='pdf',dpi=Number($('export-dpi').value);
 $('export-title').textContent=ppt?'Export as PPT':report?'Export HTML report':'Export current slide';
 $('export-slide-name').textContent=report||ppt?`All ${project.slides.length} slide${project.slides.length===1?'':'s'} · ${project.name}`:`Slide ${project.slides.indexOf(slide())+1} of ${project.slides.length}: ${slide().name}`;
 $('export-dpi').disabled=!(png||pdf);
 $('export-dpi-label').textContent=pdf?'PDF effects resolution':'PNG resolution';
 $('export-submit').disabled=false;
 if(format==='pdf-source'){
  $('export-title').textContent='Export PDF with PowerPoint';
  $('export-slide-name').textContent=`All ${project.slides.length} slides · ${project.name}`;
  $('export-submit').disabled=true;$('export-info').textContent='Checking the original presentation…';
  (async()=>{
    const original=await unchangedOriginalPPTX(project);
    if(!original)throw new Error('This project has changed since import. Choose PDF · Vector text + shapes to export your edits.');
    if(!(await localAPI()).powerPointPDF)throw new Error('This option requires Microsoft PowerPoint and the current Figure Editor server on this Mac.');
    if(version!==exportInfoVersion)return;
    $('export-info').textContent='Microsoft PowerPoint will open a temporary copy of the unchanged presentation on this Mac and export all pages as a PDF, preserving the original layout.';
    $('export-submit').disabled=false;
  })().catch(e=>{if(version===exportInfoVersion)$('export-info').textContent=e.message;});return;
 }
 if(ppt){
  try{
   const layout=pptxLayout(project);
   $('export-info').textContent=`PowerPoint (.pptx) · ${Number(layout.widthInches.toFixed(2))} × ${Number(layout.heightInches.toFixed(2))} in. All slides, with editable text, shapes, separate images, and embedded MP4 videos (click to play in Slide Show). ${layout.mixedSizes?'Different canvas sizes are fitted proportionally and centered on the first slide’s page size. ':''}${layout.scale!==1?'The first canvas is scaled to fit PowerPoint’s size limits. ':''}Fonts are not embedded.`;
   if(project.originalPptx)unchangedOriginalPPTX(project).then(original=>{
    if(original&&version===exportInfoVersion)$('export-info').textContent='This complete presentation is unchanged. Export keeps the original PowerPoint file, including its masters, layouts, placeholders and embedded media.';
   }).catch(e=>{if(version===exportInfoVersion){$('export-info').textContent=e.message;$('export-submit').disabled=true;}});
  }catch(e){$('export-info').textContent=e.message;$('export-submit').disabled=true;}
  return;
 }
 $('export-info').textContent=report?'One self-contained HTML file with all slides and a contents list. Open it offline in a browser or print it. Text and shapes remain vector; images are embedded. The report is read-only, and fonts are not embedded.':pdf?`Single-page PDF · ${Number((slide().canvas.width*25.4/96).toFixed(2))} × ${Number((slide().canvas.height*25.4/96).toFixed(2))} mm. Text and shapes remain vector; text becomes outlines and is not searchable. Bitmap images remain raster. ${dpi} DPI applies to SVG assets, gradient shapes, shadows and soft edges. Text outlines require the local macOS server.`:png?`${Math.round(slide().canvas.width*dpi/96)} × ${Math.round(slide().canvas.height*dpi/96)} px · ${dpi} DPI. All content is rasterized with transparency preserved. Higher DPI does not add detail to source images.`:'SVG keeps text, shapes and imported SVGs as vectors. Bitmap images remain raster. Fonts are not embedded; recipients need the same fonts installed.';
 if(project.slides.some(page=>page.items.some(i=>i.type==='video'&&!i.hidden)))$('export-info').textContent+=' Videos appear as static poster frames in this format.';
}
$('export-open').onclick=()=>{flushText();exportInfo();$('export-dialog').showModal();};
$('export-format').onchange=exportInfo;$('export-dpi').onchange=exportInfo;$('export-cancel').onclick=()=>$('export-dialog').close();
$('export-dialog').addEventListener('cancel',e=>{if(exporting)e.preventDefault();});
$('export-submit').onclick=async()=>{
 if(exporting)return;
 exporting=true;
 const button=$('export-submit');button.disabled=true;button.textContent='Exporting…';
 $('export-format').disabled=$('export-dpi').disabled=$('export-cancel').disabled=true;
 try{
  flushText();const format=$('export-format').value;let blob,exportName;
  if(format==='pptx'){
   exportName=filename()+'.pptx';blob=await exportPPTX(project);
  }else if(format==='pdf-source'){
   const original=await unchangedOriginalPPTX(project);
   if(!original)throw new Error('The project has changed. Choose the current-slide PDF option to export your edits.');
   const local=await localAPI();if(!local.powerPointPDF)throw new Error('Microsoft PowerPoint PDF export is unavailable on this Mac.');
   const res=await fetch('/api/pptx-source-pdf',{method:'POST',mode:'same-origin',redirect:'error',cache:'no-store',headers:{'Content-Type':'application/json','X-Figure-Token':local.token},
    body:JSON.stringify({name:original.name,data:original.data})});
   const result=await res.json();if(!res.ok)throw new Error(result.error||'PowerPoint could not export the PDF.');
   blob=new Blob([Uint8Array.from(atob(result.data),c=>c.charCodeAt(0))],{type:'application/pdf'});exportName=filename()+'.pdf';
  }else if(format==='html'){
   blob=new Blob([generateHTMLReport(project)],{type:'text/html;charset=utf-8'});exportName=filename()+'-report.html';
  }else{
   const p=slideProject(project);exportName=(project.slides.length>1?`${filename()}-slide-${project.slides.indexOf(slide())+1}`:filename())+'.'+format;
   const usedAssets=new Set(p.items.filter(isMediaItem).map(i=>i.assetId));p.assets=p.assets.filter(a=>usedAssets.has(a.id));
   blob=format==='png'?await exportPNG(p,Number($('export-dpi').value)):format==='pdf'?await exportPDF(p,Number($('export-dpi').value)):new Blob([projectToSVG(p)],{type:'image/svg+xml'});
  }
  if(blob.size>240*1024*1024)throw new Error('Export exceeds 240 MB. Use fewer slides or smaller source images.');
  downloadBlob(blob,exportName);$('export-dialog').close();
  status(format==='pdf-source'?`Exported all ${project.slides.length} pages as PDF using PowerPoint on this Mac.`:format==='pptx'?`PowerPoint exported with all ${project.slides.length} slides. Text, shapes, and images can be edited in PowerPoint. Embedded videos play when clicked in Slide Show.`:format==='html'?`HTML report exported with all ${project.slides.length} slides. Open the file offline; save your project to keep editing.`:`Current slide exported as ${format.toUpperCase()}. Save project to keep all slides editable.`);
 }catch(e){$('export-info').textContent='Export failed: '+e.message;status('Export failed: '+e.message,true);}finally{exporting=false;button.disabled=false;button.textContent='Export file';$('export-format').disabled=$('export-cancel').disabled=false;$('export-dpi').disabled=!['png','pdf'].includes($('export-format').value);}
};
const editingInput = target => /^(INPUT|TEXTAREA|SELECT)$/.test(target?.tagName)||target?.isContentEditable;
const nativeClipboard = e => e.defaultPrevented||editingInput(e.target)||$('export-dialog').open||cropEditor.open||$('video-dialog').open||$('recent-projects-dialog').open;
function slideClipboardTarget(target){
 const focused=target===document||target===document.body?document.activeElement:target;
 return inSlideSorter()||!!focused?.closest?.('#slides-panel');
}
function focusCurrentSlide(){
 const card=$('slide-list').querySelector('[aria-current="true"]');
 card?.focus({preventScroll:true});card?.scrollIntoView({block:'nearest',inline:'nearest'});
}
function writeSlideToClipboard(e){
 if(nativeClipboard(e)||!e.clipboardData)return;
 ++clipboardWriteId;
 try{
  flushText();const payload=createSlidesClipboard(project,selectedSlideIds),text=encodeSlides(payload);
  e.preventDefault();e.clipboardData.setData('text/plain',text);
  try{e.clipboardData.setData(payload.slides.length===1?SLIDE_CLIPBOARD_MIME:SLIDES_CLIPBOARD_MIME,text);}catch{}
  lastPaste=null;status(copiedSlidesMessage(payload));
 }catch(error){e.preventDefault();status('Copy slide failed: '+error.message,true);}
}
function copiedSlidesMessage(payload){return payload.slides.length===1?`Slide copied: ${payload.slides[0].name}. Paste to insert it after the current slide.`:`${payload.slides.length} slides copied. Paste to insert them together after the current slide.`;}
function insertClipboardSlide(payload){
 const applied=change(()=>{const pages=pasteSlides(project,payload);selectedSlideIds=new Set(pages.map(page=>page.id));slideSelectionAnchor=pages[0].id;selected.clear();lastTap=null;lastPointerItem=null;});
 if(applied){lastPaste=null;fit();focusCurrentSlide();status(payload.slides.length===1?`Pasted slide: ${slide().name}. Use Undo to remove it.`:`Pasted ${payload.slides.length} slides in order. Use Undo to remove the whole group.`);}
 return applied;
}
$('copy-slide').onclick=async()=>{
 const writeId=++clipboardWriteId;
 try{
  flushText();const payload=createSlidesClipboard(project,selectedSlideIds),text=encodeSlides(payload);
  if(navigator.clipboard?.writeText)await navigator.clipboard.writeText(text);
  else if(navigator.clipboard?.write&&globalThis.ClipboardItem)await navigator.clipboard.write([new ClipboardItem({'text/plain':new Blob([text],{type:'text/plain'})})]);
  else{
   focusCurrentSlide();
   if(!document.execCommand('copy'))throw new Error('Select a slide and press Cmd/Ctrl+C.');
   return;
  }
  if(writeId===clipboardWriteId){lastPaste=null;status(copiedSlidesMessage(payload));}
 }catch(error){if(writeId===clipboardWriteId)status('Copy slide failed. Select a slide and press Cmd/Ctrl+C. '+error.message,true);}
};
$('paste-slide').onclick=async()=>{
 if(readingSlideClipboard)return;
 const target=importTarget();readingSlideClipboard=true;renderSlides();
 try{
  let text;
  if(navigator.clipboard?.readText)text=await navigator.clipboard.readText();
  else if(navigator.clipboard?.read){
   const items=await navigator.clipboard.read(),item=items.find(value=>value.types.includes('text/plain'));
   text=item?await (await item.getType('text/plain')).text():'';
  }else throw new Error('Select a slide and press Cmd/Ctrl+V to paste.');
  if(target.project!==project||target.slideId!==project.activeSlideId){status('Slide paste cancelled because the target project or slide changed. Paste again.',true);return;}
  const payload=decodeSlides(text);
  if(!payload)throw new Error('Copy a slide in Figure Editor first.');
  insertClipboardSlide(payload);
 }catch(error){status('Could not paste slide. Use Cmd/Ctrl+V if clipboard access is unavailable. '+error.message,true);}
 finally{readingSlideClipboard=false;renderSlides();}
};
async function clipboardHTML(png){
 const blob=await png;
 const url=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(reader.error);reader.readAsDataURL(blob);});
 return new Blob([`<img src="${url}" alt="Figure Editor selection">`],{type:'text/html'});
}
// Native events support both keyboard shortcuts and the browser's Edit menu.
function writeSelectionToClipboard(e,cut=false){
 if(nativeClipboard(e)||!e.clipboardData||!selected.size)return;
 const writeId=++clipboardWriteId;
 const fail=error=>{
  if(writeId!==clipboardWriteId)return;
  status(`${cut?'Cut':'Copy'} failed. ${cut?'Original objects were kept. ':''}The browser could not write to the clipboard; try again or use Export. ${error.message}`,true);
 };
 try{
  flushText();
  const ids=cut?new Set(chosen().filter(item=>!item.locked).map(item=>item.id)):new Set(selected);
  if(cut&&!ids.size){e.preventDefault();status('Locked objects cannot be cut. Unlock them first.');return;}
  const sourceProject=project,sourceSlideId=project.activeSlideId;
  const selection=createSelection(slideProject(project),ids);
  if(!selection)return;
  const text=encodeSelection(selection);
  e.preventDefault();lastPaste=null;
  const complete=(legacy=false)=>{
   if(writeId!==clipboardWriteId)return;
   if(cut){
    // Async encoding may finish after a selection, slide, asset, or project edit.
    // Remove only the captured originals, and only if their copied content still matches.
    const source=project===sourceProject&&project.slides.find(page=>page.id===sourceSlideId);
    const current=source&&createSelection(slideProject(project,sourceSlideId),ids);
    if(!current||encodeSelection(current)!==text){
     status('Copied. Original objects were kept because the source changed during cut.');return;
    }
    if(!change(()=>{source.items=source.items.filter(item=>!ids.has(item.id));selected=new Set([...selected].filter(id=>!ids.has(id)));}))return;
   }
   status(legacy?`Objects ${cut?'cut':'copied'} for this editor. This browser cannot copy images to other apps; use Chrome or Edge, or Export.`:cut?'Cut. Paste into a slide or another app. Use Undo to restore the original objects.':'Copied. Paste into a slide to keep objects editable, or into another app as an image.');
  };
  if(selection.assets.some(asset=>asset.mime==='text/html'&&!asset.hasSnapshot)){
   e.clipboardData.setData(CLIPBOARD_MIME,text);e.clipboardData.setData('text/plain',text);complete();
   status(`Editable objects ${cut?'cut':'copied'}. Save a chart snapshot before copying an image to another app.`);
  }else if(navigator.clipboard?.write&&globalThis.ClipboardItem){
   // Use one writer: committing copy-event data while an async write is pending
   // changes Safari's pasteboard revision and rejects the async image write.
   // Keep the editable payload in the same ClipboardItem as the PNG instead.
   status(cut?'Cutting… Original objects stay until the clipboard is ready.':'Copying image and editable objects…');
   const png=selectionToPNG(selection),html=clipboardHTML(png);
   // Avoid unhandled rejections if the browser rejects ClipboardItem immediately.
   png.catch(()=>{});html.catch(()=>{});
   try{
    const pending=navigator.clipboard.write([new ClipboardItem({'image/png':png,'text/html':html,'text/plain':new Blob([text],{type:'text/plain'})})]);
    pending.then(()=>complete()).catch(fail);
   }catch(error){fail(error);}
  }else{
   // Legacy fallback is used only when there is no competing async writer.
   e.clipboardData.setData('text/plain',text);
   try{e.clipboardData.setData(CLIPBOARD_MIME,text);}catch{}
   complete(true);
  }
 }catch(error){fail(error);}
}
document.addEventListener('copy',e=>slideClipboardTarget(e.target)?writeSlideToClipboard(e):writeSelectionToClipboard(e));
document.addEventListener('cut',e=>{if(!slideClipboardTarget(e.target))writeSelectionToClipboard(e,true);});
document.addEventListener('paste',async e=>{
 if(nativeClipboard(e)||!e.clipboardData)return;
 const data=e.clipboardData,sorting=inSlideSorter();
 try{
  const slideText=data.getData(SLIDES_CLIPBOARD_MIME)||data.getData(SLIDE_CLIPBOARD_MIME),slidePayload=decodeSlides(slideText||data.getData('text/plain'));
  if(slideText&&!slidePayload)throw new Error('The Figure Editor slide clipboard data is invalid. Copy the slide again.');
  if(slidePayload){e.preventDefault();insertClipboardSlide(slidePayload);return;}
  const custom=data.getData(CLIPBOARD_MIME),text=custom||data.getData('text/plain');
  const selection=decodeSelection(text);
  if(custom&&!selection)throw new Error('The Figure Editor clipboard data is invalid. Copy the objects again.');
  if(selection){
   e.preventDefault();
   if(sorting){status('Open a slide for editing to paste objects.');return;}
   const count=lastPaste?.text===text&&lastPaste.project===project&&lastPaste.slideId===project.activeSlideId?lastPaste.count+1:1;
   const applied=change(()=>{selected=new Set(pasteSelection(project,selection,20*count));});
   if(applied){lastPaste={text,project,slideId:project.activeSlideId,count};$('workspace').focus({preventScroll:true});status(`Pasted ${selected.size} object${selected.size===1?'':'s'} into ${slide().name}.`);}
   return;
  }
  const officeText=data.getData(POWERPOINT_MIME);
  if(officeText){e.preventDefault();await powerpointPaste.paste({officeText});return;}
  // Capture File objects synchronously: clipboard access ends with this event.
  const files=[...data.files];
  if(!files.length)for(const item of data.items||[]){if(item.kind==='file'){const file=item.getAsFile();if(file)files.push(file);}}
  const images=files.filter(file=>file.type.startsWith('image/')||/\.(png|jpe?g|webp|svg)$/i.test(file.name));
  if(!images.length)return;
  e.preventDefault();const target=importTarget();lastPaste=null;if(!sorting)$('workspace').focus({preventScroll:true});
  if(images.length===1&&await powerpointPaste.paste({previewFile:images[0]}))return;
  if(sorting){status('Open a slide for editing to paste images.');return;}
  status('Pasting clipboard images…');
  await importResult(await savePastedSources(await importFiles(images)),undefined,target);
 }catch(error){e.preventDefault();status('Could not paste: '+error.message,true);}
});
document.addEventListener('keydown',e=>{
 if(e.defaultPrevented)return;
 if(inSlideSorter()&&e.key==='Escape'&&!document.querySelector('dialog[open], :popover-open')){
  e.preventDefault();setSlideSorter(false);return;
 }
 if(!inSlideSorter()&&e.key==='Escape'&&activeHTMLChart?.interacting){e.preventDefault();closeHTMLChart();$('workspace').focus({preventScroll:true});return;}
 if(cropEditor.open||$('video-dialog').open||$('recent-projects-dialog').open)return;
 if(gesture?.mode==='select'){if(e.key==='Escape')finishMarquee(true);e.preventDefault();return;}
 if(gesture?.mode==='arrow-point'){if(e.key==='Escape')endGesture({type:'cancel',pointerId:gesture.pointerId});e.preventDefault();return;}
 const input=editingInput(e.target),mod=e.metaKey||e.ctrlKey;
 if(mod&&e.key.toLowerCase()==='s'){e.preventDefault();if(!e.repeat)$(e.shiftKey?'save-project-as':'save-project').click();return;}
 if(input||$('export-dialog').open)return;
 if(e.key==='Enter'&&e.target.closest?.('#workspace')&&selected.size===1&&chosen()[0]?.type==='text'&&!chosen()[0].locked){e.preventDefault();editCanvasText(chosen()[0]);}
 else if(mod&&e.key.toLowerCase()==='z'){e.preventDefault();(e.shiftKey?redoEdit:undoEdit)();}
 else if(mod&&e.key.toLowerCase()==='y'){e.preventDefault();redoEdit();}
 else if(mod&&e.key.toLowerCase()==='d'){e.preventDefault();$(slideClipboardTarget(e.target)?'duplicate-slide':'duplicate').click();}
 else if(mod&&e.key.toLowerCase()==='a'){
  e.preventDefault();
  if(slideClipboardTarget(e.target)){selectedSlideIds=new Set(project.slides.map(page=>page.id));selected.clear();render();focusCurrentSlide();status(`${selectedSlideIds.size} slides selected.`);}
  else{selected=new Set(slide().items.filter(i=>!i.hidden).map(i=>i.id));render();$('workspace').focus({preventScroll:true});}
 }
 else if(e.key==='Delete'||e.key==='Backspace'){e.preventDefault();$(slideClipboardTarget(e.target)?'delete-slide':'delete-item').click();}
 else if(e.key==='Escape'){selected.clear();if(slideClipboardTarget(e.target))resetSlideSelection();render();}
 else if(!inSlideSorter()&&['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)&&selected.size){e.preventDefault();const n=e.shiftKey?10:1;change(()=>{for(const i of chosen().filter(i=>!i.locked)){if(e.key==='ArrowLeft')i.x-=n;if(e.key==='ArrowRight')i.x+=n;if(e.key==='ArrowUp')i.y-=n;if(e.key==='ArrowDown')i.y+=n;}});}
});
async function openDraftDB(){return new Promise((resolve,reject)=>{const r=indexedDB.open('figure-editor-drafts',1);r.onupgradeneeded=()=>r.result.createObjectStore('drafts');r.onerror=()=>reject(r.error);r.onsuccess=()=>resolve(r.result);});}
// Asset data records this page last committed to the draft store, by asset ID.
let draftAssetData=new Map();
function writeDraftRecord(savedProject,file,tokens){
 return new Promise((resolve,reject)=>{
  const tx=draftDb.transaction('drafts','readwrite'),store=tx.objectStore('drafts');
  let result={persistent:true},written=null;
  tx.oncomplete=()=>{if(written)draftAssetData=written;resolve(result);};tx.onerror=tx.onabort=()=>reject(tx.error||new Error('Draft transaction aborted.'));
  const request=store.get('current-file');
  request.onsuccess=()=>{
   const stored=request.result,ownsContent=stored?.draftContentToken===tokens.content;
   const commit=hasContent=>{
    if(hasContent&&stored.draftFileToken===tokens.file){result={persistent:!file.handle||!!stored.handle};return;}
    try{
     if(!hasContent){
      const draft=splitDraft(savedProject),writer=token=>typeof token==='string'?token.split(':')[0]:null;
      // Asset data this page stored is still in place unless another tab or version replaced the draft.
      let known=draftAssetData;
      if(writer(stored?.draftContentToken)!==writer(tokens.content)){store.delete(draftAssetRange());known=new Map();}
      for(const id of known.keys())if(!draft.data.has(id))store.delete(draftAssetKey(id));
      for(const [id,record] of draft.data)if(!sameDraftData(known.get(id),record))store.put(record,draftAssetKey(id));
      store.put(draft.project,'current');
      written=draft.data;
     }
     store.put({...file,draftContentToken:tokens.content,draftFileToken:tokens.file},'current-file');
    }catch(error){tx.abort();reject(error);}
   };
   // count() checks existence without cloning the large project back into JS.
   if(ownsContent){const content=store.count('current');content.onsuccess=()=>commit(content.result>0);}
   else commit(false);
  };
 });
}
const draftPersistence=createDraftWriter({
 validate:validateDeck,
 async write(savedProject,file,tokens){
  draftDb??=await openDraftDB();
  try{
   return await writeDraftRecord(savedProject,file,tokens);
  }catch(error){
   if(error.name!=='DataCloneError'||!file.handle)throw error;
   await writeDraftRecord(savedProject,{...file,handle:null},tokens);return {persistent:false};
  }
 },
});
let deferredDraft=null;
const draftFile=()=>({handle:projectFileHandle,name:projectFileName,revision:projectFileRevision,dirty});
const hasTransientDraftGeometry=()=>gesture&&gesture.mode!=='select';
function saveDraft(){
 clearTimeout(draftTimer);
 // Drag geometry is transient until pointerup validates it and advances revision.
 // Guide and marquee previews do not mutate the project and can save immediately.
 // Keep the previous recoverable draft; a separate timer survives changed().
 if(hasTransientDraftGeometry()){
  if(!deferredDraft)deferredDraft=new Promise(resolve=>{
   const retry=()=>{if(hasTransientDraftGeometry()){setTimeout(retry,100);return;}deferredDraft=null;resolve(saveDraft());};
   setTimeout(retry,100);
  });
  return deferredDraft;
 }
 const file=draftFile(),epoch=projectEpoch,revision=editRevision;
 const current=()=>epoch===projectEpoch&&revision===editRevision&&sameDraftFile(file,draftFile());
 return draftPersistence.save({epoch,revision,file,capture:snapshot}).then(result=>{
  if(current()){projectFilePersistent=result.persistent;draftRevision=revision;draftError=null;renderFileActions();}
 }).catch(error=>{if(current()){draftError=error.message;renderAutosave();status('Could not save the local draft. Use Save to keep a project file. '+error.message,true);}});
}
async function loadDraft(){
 const epoch=projectEpoch,revision=editRevision;
 try{
  draftDb=await openDraftDB();
  const store=draftDb.transaction('drafts').objectStore('drafts');
  const read=key=>new Promise((resolve,reject)=>{const req=store.get(key);req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});
  const all=request=>new Promise((resolve,reject)=>{request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);});
  // One transaction, so another tab cannot replace the draft between its records.
  const [stored,file,dataKeys,dataRecords]=await Promise.all([read('current'),read('current-file'),all(store.getAllKeys(draftAssetRange())),all(store.getAll(draftAssetRange()))]);
  const savedProject=mergeDraft(stored,new Map(dataKeys.map((key,index)=>[key,dataRecords[index]])));
  if(!savedProject||epoch!==projectEpoch||revision!==editRevision)return;
  let restored=validateDeck(savedProject),restoredDirty=file?.dirty!==false,restoredRevision=file?.revision??null,problem=null;
  const handle=file?.handle?.kind==='file'&&typeof file.handle.createWritable==='function'?file.handle:null;
  if(handle){
   try{
    if(restoredDirty)await checkProjectFileRevision(handle,restoredRevision);
    else{const latest=await readProjectFileState(await handle.getFile());restored=latest.project;restoredRevision=latest.revision;}
   }catch(error){
    restoredDirty=true;
    problem=error.name==='ProjectFileConflictError'
     ?{state:'conflict',label:'File changed — Save As',detail:error.message}
     :{state:'permission',label:'File not verified',detail:'Your local draft is preserved. File access could not be verified. Use Save to retry, Save As to keep a copy, or Open to read the latest file. '+error.message};
   }
  }
  // Editing controls remain available while the asynchronous startup read runs.
  if(epoch!==projectEpoch||revision!==editRevision)return;
  project=restored;projectEpoch++;resetSlideSelection();
  projectFileHandle=handle;projectFileRevision=restoredRevision;
  projectFileName=typeof file?.name==='string'?file.name:'';
  dirty=restoredDirty;autosaveError=problem;
  draftRevision=editRevision;
  render();fit();status(problem?problem.detail:projectFileHandle?`Local draft restored${dirty?'': ' from the current file'}. Save will update ${projectFileName}.`:'Local draft restored. Use Save to choose a project file location.',!!problem);
  await saveDraft();
 }catch{draftError='Local drafts are unavailable.';renderAutosave();status('Local drafts are unavailable. Use Save to keep a project file.');}
}
$('demo-project').onclick=async()=>{
 if(fileOperation)return;
 if(dirty&&!confirm('The example will replace the current local draft. Continue?'))return;
 const revision=editRevision;
 fileOperation=true;renderFileActions();
 try{const {makeDemo}=await import('./demo.js');const example=await makeDemo();if(revision!==editRevision&&dirty&&!confirm('Replace the current draft with the example?'))return;replaceProject(example);status('Example loaded. Use Save to choose its file location.');}catch(e){status(e.message,true);}
 finally{fileOperation=false;renderFileActions();}
};
function automationRevision(){return `${projectEpoch}:${editRevision}`;}
function automationBusy(){
 return fileOperation?'A file operation is in progress.':gesture||guideEditor.isDragging()?'Finish the current drag.':canvasText||pendingText?'Finish editing text and click outside the field.'
  :exporting?'An export is in progress.':document.querySelector('dialog[open]')?'Close the open dialog first.'
  :$('workspace').classList.contains('shape-drawing')?'Finish drawing the shape first.'
  :libraryImports||readingSlideClipboard?'An import operation is in progress.':null;
}
// Agents usually drive this page unseen, so record how the previous page in this tab ended.
// sessionStorage follows the tab through reloads, discards and a restored browser session.
const pageDiagnostics=(()=>{
 const key='figure-editor-page-run',started=Date.now();let previousExit='first';
 try{
  const previous=JSON.parse(sessionStorage.getItem(key)||'null');
  if(document.wasDiscarded)previousExit='discarded';
  else if(previous)previousExit=previous.clean?'clean':'unexpected';
  const mark=clean=>{try{sessionStorage.setItem(key,JSON.stringify({started,clean}));}catch{}};
  mark(false);
  window.addEventListener('pagehide',()=>mark(true));
  window.addEventListener('pageshow',event=>{if(event.persisted)mark(false);});
 }catch{previousExit='unknown';}
 const megabytes=value=>Math.round(value/1048576*10)/10;
 return ()=>({previousExit,uptimeSeconds:Math.round((Date.now()-started)/1000),
  embeddedMB:megabytes(project.assets.reduce((sum,asset)=>sum+asset.dataUrl.length+(asset.posterDataUrl?.length||0)+(asset.originalDataUrl?.length||0),0)*0.75),
  ...(performance.memory?{jsHeapMB:megabytes(performance.memory.usedJSHeapSize),jsHeapLimitMB:megabytes(performance.memory.jsHeapSizeLimit)}:{})});
})();
function automationState(options){
 return {...describeProject(project,options?.slideId,options),revision:automationRevision(),selectedItemIds:[...selected],selectedSlideIds:[...selectedSlideIds],
  busy:automationBusy(),history:{undo:undoStack.length,redo:redoStack.length},diagnostics:pageDiagnostics(),
  save:{dirty,autoSave:autosaveEnabled,fileName:projectFileName||null,hasFile:Boolean(projectFileHandle),
   savedToFile:Boolean(projectFileHandle)&&!dirty,draftCurrent:draftRevision===editRevision&&!draftError,draftError,
   error:autosaveError?.detail??null,status:$('autosave-status').textContent}};
}
async function executeAutomation(method,params,ensureActive){
 const allowed={
  get_state:['slideId','detail','itemIds','offset','limit'], batch_edit:['expectedRevision','operations','detail'],
  apply_preview:['expectedRevision','previewId','detail'], duplicate_slide:['expectedRevision','slideId','name','detail'],
  import_assets:['expectedRevision','rootId','files'], check_sources:['assetIds'],
  inspect_svg:['slideId','itemId','offset','limit'],
  preview:['slideId','maxSize'], preview_batch:['expectedRevision','operations','slideId','maxSize'],
  check_export:['slideId','format','finalWidthMm','minRasterDpi'], export:['slideId','format','dpi'],
  history:['expectedRevision','action','detail'], save:['expectedRevision','destination','detail'],
 }[method];
 if(!allowed||!params||typeof params!=='object'||Array.isArray(params)||Object.keys(params).some(key=>!allowed.includes(key)))throw new Error('Invalid editor command arguments.');
 if(method==='get_state')return automationState(params);
 // Reject bad response options before an edit can be delivered to change().
 validateStateDetail(params.detail);
 const state=()=>automationState({detail:params.detail});
 const busy=automationBusy();if(busy)throw new Error(`Editor busy: ${busy}`);
 const revision=automationRevision();
 if(allowed.includes('expectedRevision')&&params.expectedRevision!==revision)throw new Error('The project revision changed. Read state and rebuild the operation before retrying.');
 if(method==='check_sources')return {revision,sources:await checkSources(project,params.assetIds,ensureActive)};
 if(method==='inspect_svg')return {revision,...inspectSVG(project,params)};
 if(method==='import_assets'){
  const {assets,newAssets}=await prepareAssetImport(project.assets,{rootId:params.rootId,files:params.files});
  // The editor can change, or the user can pause AI control, while the images are decoding.
  ensureActive();
  if(automationRevision()!==revision)throw new Error('The project revision changed during import. Read state before retrying.');
  const pending=automationBusy();if(pending)throw new Error(`Editor busy: ${pending}`);
  if(newAssets.length){
   if(!change(()=>{project.assets.push(...newAssets);}))throw new Error($('status').textContent);
   status(`Imported ${newAssets.length} new asset${newAssets.length===1?'':'s'}. Undo removes this import.`);
  }
  return {revision:automationRevision(),assets};
 }
 if(method==='check_export')return {...checkExport(project,params),revision};
 if(method==='duplicate_slide'){
  const source=project.slides.find(page=>page.id===params.slideId);
  if(!source)throw new Error(`Unknown slide: ${params.slideId}.`);
  // Prepare the new page without disturbing the active slide or selection on failure.
  const candidate={...project,slides:[...project.slides]};
  const copy=duplicateSlide(candidate,source.id,params.name);
  const itemIdMap=Object.fromEntries(source.items.map((item,index)=>[item.id,copy.items[index].id]));
  if(!change(()=>{
   project.slides=candidate.slides;project.activeSlideId=copy.id;
   resetSlideSelection();selected.clear();lastTap=null;lastPointerItem=null;lastPaste=null;
  },false))throw new Error('The duplicate failed validation and was rolled back.');
  fit();status(`Copied ${source.name} to ${copy.name}. Undo removes the copy.`);
  return {...state(),sourceSlideId:source.id,newSlideId:copy.id,itemIdMap};
 }
 if(method==='batch_edit'||method==='preview_batch'||method==='apply_preview'){
  let operations=params.operations;
  if(method==='apply_preview'){
   const preview=automationPreviews.get(params.previewId);
   if(!preview||preview.revision!==revision)throw new Error('Unknown or expired previewId. Read state and preview the operations again.');
   operations=preview.operations;
  }
  const prepared=prepareBatch(project,operations);
  // SVG edits are validated as documents and decoded before either preview or commit.
  if(prepared.createdAssetIds.length){
   for(const id of prepared.createdAssetIds){const image=new Image();image.src=prepared.project.assets.find(asset=>asset.id===id).dataUrl;await image.decode();}
   ensureActive();
   if(automationRevision()!==revision)throw new Error('The project revision changed during SVG decoding. Read state before retrying.');
   const pending=automationBusy();if(pending)throw new Error(`Editor busy: ${pending}`);
  }
  if(method==='preview_batch'){
   const result=await renderAutomation(prepared.project,{slideId:params.slideId,maxSize:params.maxSize},true);
   ensureActive();
   const currentRevision=automationRevision();
   let previewId;
   if(currentRevision===revision){
    previewId=uid();
    automationPreviews.set(previewId,{revision,operations});
    if(automationPreviews.size>3)automationPreviews.delete(automationPreviews.keys().next().value);
   }
   return {...result,proposed:true,previewId,baseRevision:revision,currentRevision,
    affectedSlideIds:prepared.changedSlideIds,createdSlideIds:prepared.createdSlideIds,warnings:prepared.warnings};
  }
  const activeChanged=project.activeSlideId!==prepared.project.activeSlideId;
  const oldCanvas=slide().canvas,newCanvas=prepared.project.slides.find(page=>page.id===prepared.project.activeSlideId).canvas;
  ensureActive();
  // Unchanged slides keep their identity and cached thumbnails. The tracker
  // notices every replaced page and any changes to shared visual assets.
  const existing=new Map(project.slides.map(page=>[page.id,page]));
  const touched=new Set(prepared.changedSlideIds);
  if(!change(()=>{
   project.slides=prepared.project.slides.map(page=>touched.has(page.id)?page:existing.get(page.id));
   project.activeSlideId=prepared.project.activeSlideId;
   if(prepared.createdAssetIds.length)project.assets=prepared.project.assets;
   if(activeChanged){resetSlideSelection();selected.clear();lastTap=null;lastPointerItem=null;lastPaste=null;}
   pruneSelection(true);
  },false))throw new Error('The edit failed validation and was rolled back.');
  if(activeChanged||oldCanvas.width!==newCanvas.width||oldCanvas.height!==newCanvas.height)fit();
  status(`AI updated ${prepared.changedSlideIds.length} slide(s) and ${prepared.changedItemIds.length} objects. Undo restores the whole batch.`);
  return {...state(),changedItemIds:prepared.changedItemIds,createdItemIds:prepared.createdItemIds,
   createdSlideIds:prepared.createdSlideIds,changedSlideIds:prepared.changedSlideIds,
   deletedItemIds:prepared.deletedItemIds,duplicatedItems:prepared.duplicatedItems,
   createdAssetIds:prepared.createdAssetIds,assetReplacements:prepared.assetReplacements,warnings:prepared.warnings};
 }
 if(method==='history'){
  if(!['undo','redo'].includes(params.action))throw new Error('action must be undo or redo.');
  if(!(params.action==='undo'?undoStack:redoStack).length)throw new Error(`Nothing to ${params.action}.`);
  if(params.action==='undo')undoEdit();else redoEdit();
  return state();
 }
 if(method==='save'){
  if(params.destination==='draft'){
   const savedRevision=automationRevision();await saveDraft();
   if(draftError)throw new Error(`Browser draft was not saved: ${draftError}`);
   return {saved:true,destination:'draft',savedRevision,state:state()};
  }
  if(params.destination!=='file')throw new Error('destination must be file or draft.');
  const result=await saveProject(false,{agent:true});
  return {...result,state:state()};
 }
 const renderedRevision=automationRevision(),target=params.slideId??project.activeSlideId;
 const source=['html','pptx'].includes(params.format)?clone(project)
  :clone({...project,activeSlideId:target,slides:project.slides.filter(page=>page.id===target)});
 const result=await renderAutomation(source,params,method==='preview');
 return {...result,renderedRevision,currentRevision:automationRevision()};
}
function enableAIReference(sessionId){
 automationPreviews.clear();
 const button=$('copy-ai-reference');
 button.disabled=!sessionId;
 if(!sessionId){button.onclick=null;return;}
 button.onclick=async()=>{
  const selectedItemIds=[...selected];
  const reference=JSON.stringify({sessionId,projectId:project.id,slideId:project.activeSlideId,selectedItemIds});
  try{
   await navigator.clipboard.writeText(reference);
   const target=selectedItemIds.length?`${selectedItemIds.length} selected layer${selectedItemIds.length===1?'':'s'}`:'this slide';
   status(`Copied a reference to ${target}. Paste it into Codex or Claude Code with your request.`);
  }catch{
   window.prompt('Copy this reference and paste it into Codex or Claude Code.',reference);
  }
 };
}
render();panelWindows=initWindows({onLayoutChange:fit});requestAnimationFrame(fit);await Promise.all([loadDraft(),recentProjects.load()]);recentMenu.render();fileOperation=false;renderFileActions();scheduleAutosave();
{const exit=pageDiagnostics().previousExit;
 if(exit==='discarded')status('Chrome discarded this background tab to free memory and reloaded it. The local draft was restored. To prevent this, add this site to Chrome Settings → Performance → Always keep these sites active.');
 else if(exit==='unexpected')status('The previous page in this tab ended unexpectedly (a crash, or Chrome was closed by force). The local draft was restored.',true);}
connectAutomation({execute:executeAutomation,summary:()=>({name:project.name,projectId:project.id,slideId:project.activeSlideId,revision:automationRevision()}),button:$('ai-control-toggle'),onSessionChange:enableAIReference});
// Agents drive this page while it sits in a background tab. Chrome does not freeze a tab that holds a Web Lock.
void navigator.locks?.request('figure-editor-ai-bridge',{mode:'shared'},()=>new Promise(()=>{})).catch(()=>{});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden'){if(dirty)void saveDraft();if(!fileOperation&&!gesture)void saveProject(false,{automatic:true});}});
window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue='';}});
