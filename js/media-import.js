/* ==========================================================================
   SmartBoard – Image & PDF Import Engine (IndexedDB Assets + PDF.js)
   ========================================================================== */

(function (global) {
  'use strict';

  const SmartBoard = (global.SmartBoard = global.SmartBoard || {});

  const IMAGE_MIME_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);
  const IMAGE_EXT_RE = /\.(png|jpe?g|webp|gif)$/i;
  const PDF_EXT_RE = /\.pdf$/i;
  const MAX_IMAGE_BYTES = 35 * 1024 * 1024;
  const MAX_PDF_BYTES = 120 * 1024 * 1024;
  const MAX_PDF_BITMAPS = 18;
  const MAX_PDF_DOCS = 6;

  // Map<assetId, { bitmap, width, height }>
  const imageBitmapCache = new Map();
  // LRU Map<`${assetId}::${pageNum}`, { canvas, scale, origW, origH }>
  const pdfPageCache = new Map();
  // LRU Map<assetId, PDFDocumentProxy>
  const pdfDocCache = new Map();
  // Set of `${assetId}::${pageNum}` currently loading asynchronously
  const pendingLoads = new Set();

  let workerConfigured = false;
  let onBitmapReadyCallback = null;

  function configurePdfWorker() {
    if (workerConfigured) return;
    if (global.pdfjsLib && global.pdfjsLib.GlobalWorkerOptions) {
      global.pdfjsLib.GlobalWorkerOptions.workerSrc = 'js/vendor/pdf.worker.min.js';
      workerConfigured = true;
    }
  }

  function rotPt(lx, ly, cx, cy, angle) {
    const c = Math.cos(angle || 0);
    const s = Math.sin(angle || 0);
    return { x: cx + lx * c - ly * s, y: cy + lx * s + ly * c };
  }

  function toLocalPt(wx, wy, cx, cy, angle) {
    const dx = wx - cx;
    const dy = wy - cy;
    const c = Math.cos(-(angle || 0));
    const s = Math.sin(-(angle || 0));
    return { x: dx * c - dy * s, y: dx * s + dy * c };
  }

  function computeBBox(obj) {
    const hw = Math.max(12, (obj.width || 100) * 0.5);
    const hh = Math.max(12, (obj.height || 100) * 0.5);
    const c = Math.cos(obj.rotation || 0);
    const s = Math.sin(obj.rotation || 0);
    const corners = [
      [-hw, -hh],
      [hw, -hh],
      [hw, hh],
      [-hw, hh]
    ];
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const [lx, ly] of corners) {
      const wx = obj.cx + lx * c - ly * s;
      const wy = obj.cy + lx * s + ly * c;
      if (wx < minX) minX = wx;
      if (wy < minY) minY = wy;
      if (wx > maxX) maxX = wx;
      if (wy > maxY) maxY = wy;
    }
    return { minX, minY, maxX, maxY };
  }

  function hitTest(obj, wx, wy, tol = 8) {
    if (!obj || obj.type !== 'media' || obj.visible === false || obj.locked === true) return false;
    const lp = toLocalPt(wx, wy, obj.cx, obj.cy, obj.rotation || 0);
    const hw = (obj.width || 100) * 0.5 + tol;
    const hh = (obj.height || 100) * 0.5 + tol;
    return Math.abs(lp.x) <= hw && Math.abs(lp.y) <= hh;
  }

  function translateMedia(obj, dx, dy) {
    const next = { ...obj, cx: obj.cx + dx, cy: obj.cy + dy };
    next.bbox = computeBBox(next);
    return next;
  }

  function getEditHandles(obj, zoom = 1) {
    if (!obj || obj.type !== 'media' || obj.locked === true) return [];
    const hw = (obj.width || 100) * 0.5;
    const hh = (obj.height || 100) * 0.5;
    const inv = 1 / Math.max(0.25, zoom);
    const c = (lx, ly, kind, color) => {
      const p = rotPt(lx, ly, obj.cx, obj.cy, obj.rotation || 0);
      return { kind, x: p.x, y: p.y, color };
    };
    return [
      c(-hw, -hh, 'media-nw', '#38bdf8'),
      c(hw, -hh, 'media-ne', '#38bdf8'),
      c(hw, hh, 'media-se', '#38bdf8'),
      c(-hw, hh, 'media-sw', '#38bdf8'),
      c(0, -hh - 26 * inv, 'media-rotate', '#fbbf24')
    ];
  }

  function hitTestHandle(obj, wx, wy, zoom = 1) {
    if (!obj || obj.type !== 'media' || obj.locked === true) return null;
    const tol = 16 / Math.max(0.25, zoom);
    for (const h of getEditHandles(obj, zoom)) {
      if (Math.hypot(wx - h.x, wy - h.y) <= tol) return h;
    }
    return null;
  }

  function applyHandleDrag(origObj, handle, wx, wy, shiftKey = false) {
    const next = { ...origObj };
    if (handle.kind === 'media-rotate') {
      let ang = Math.atan2(wy - next.cy, wx - next.cx) + Math.PI * 0.5;
      if (shiftKey) ang = Math.round(ang / (Math.PI / 12)) * (Math.PI / 12);
      next.rotation = ang;
    } else if (handle.kind.startsWith('media-')) {
      const lp = toLocalPt(wx, wy, origObj.cx, origObj.cy, origObj.rotation || 0);
      const ratio = (origObj.origWidth && origObj.origHeight)
        ? origObj.origWidth / origObj.origHeight
        : (origObj.width / Math.max(1, origObj.height));
      const rawW = Math.max(36, Math.abs(lp.x) * 2);
      const rawH = Math.max(36, Math.abs(lp.y) * 2);
      // Preserve aspect ratio cleanly during resize
      if (rawW / ratio >= rawH) {
        next.width = Math.min(3200, Math.round(rawW));
        next.height = Math.max(24, Math.round(next.width / ratio));
      } else {
        next.height = Math.min(3200, Math.round(rawH));
        next.width = Math.max(24, Math.round(next.height * ratio));
      }
      if (next.mediaKind === 'pdf-page' && next.baseWidth) {
        next.pdfScale = Math.max(0.3, Math.min(4, Number((next.width / next.baseWidth).toFixed(2))));
      }
    }
    next.bbox = computeBBox(next);
    return next;
  }

  function computePdfRenderScale(targetWidth, origWidth, pdfScale = 1) {
    const ratio = (targetWidth || origWidth || 1) / Math.max(1, origWidth || targetWidth || 1);
    return Math.max(1.6, Math.min(3.5, Math.max(ratio, 1.15) * (pdfScale > 1 ? 1.35 : 1.3)));
  }

  function fitSizeToBox(origW, origH, maxW, maxH) {
    const w = Math.max(1, origW);
    const h = Math.max(1, origH);
    const scale = Math.min(Math.max(40, maxW) / w, Math.max(40, maxH) / h);
    return {
      width: Math.max(40, Math.round(w * scale)),
      height: Math.max(40, Math.round(h * scale))
    };
  }

  function fitObjectToPage(obj, stageW, stageH, camera) {
    const zoom = Math.max(0.1, camera?.zoom || 1);
    const worldW = Math.round(Math.max(80, (stageW || 960) / zoom) * 0.94);
    const worldH = Math.round(Math.max(80, (stageH || 600) / zoom) * 0.92);
    const origW = Math.max(1, obj.origWidth || obj.width);
    const origH = Math.max(1, obj.origHeight || obj.height);
    const fit = fitSizeToBox(origW, origH, worldW, worldH);
    const next = {
      ...obj,
      width: fit.width,
      height: fit.height,
      cx: (stageW * 0.5 - (camera?.panX || 0)) / zoom,
      cy: (stageH * 0.5 - (camera?.panY || 0)) / zoom
    };
    if (next.mediaKind === 'pdf-page') {
      next.fitBoxW = worldW;
      next.fitBoxH = worldH;
      next.baseWidth = fit.width;
      next.baseHeight = fit.height;
      next.pdfScale = 1;
    }
    next.bbox = computeBBox(next);
    return next;
  }

  function fitObjectToWidth(obj, stageW, camera, stageH = 600) {
    const zoom = Math.max(0.1, camera?.zoom || 1);
    const panX = camera?.panX || 0;
    const panY = camera?.panY || 0;
    const worldW = Math.max(80, (stageW || 960) / zoom) * 0.94;
    const worldStageH = Math.max(80, (stageH || 600) / zoom);
    const ratio = (obj.origWidth || obj.width) / Math.max(1, obj.origHeight || obj.height);
    const w = Math.max(40, Math.round(worldW));
    const h = Math.max(40, Math.round(w / ratio));
    const cy = h <= worldStageH * 0.92
      ? (stageH * 0.5 - panY) / zoom
      : (-panY) / zoom + h * 0.5 + 12 / zoom;
    const next = {
      ...obj,
      width: w,
      height: h,
      cx: (stageW * 0.5 - panX) / zoom,
      cy
    };
    if (next.mediaKind === 'pdf-page' && next.baseWidth) {
      next.pdfScale = Math.max(0.3, Math.min(4, Number((next.width / next.baseWidth).toFixed(2))));
    }
    next.bbox = computeBBox(next);
    return next;
  }

  function centerObjectInView(obj, stageW, stageH, camera) {
    if (!obj) return obj;
    const zoom = Math.max(0.1, camera?.zoom || 1);
    const next = {
      ...obj,
      cx: ((stageW || 960) * 0.5 - (camera?.panX || 0)) / zoom,
      cy: ((stageH || 600) * 0.5 - (camera?.panY || 0)) / zoom
    };
    next.bbox = computeBBox(next);
    return next;
  }

  function resetObjectToOriginalSize(obj) {
    const w = Math.round(obj.origWidth || obj.baseWidth || obj.width);
    const h = Math.round(obj.origHeight || obj.baseHeight || obj.height);
    const next = { ...obj, width: w, height: h };
    if (next.mediaKind === 'pdf-page') {
      next.pdfScale = next.baseWidth ? Number((w / next.baseWidth).toFixed(2)) : 1;
    }
    next.bbox = computeBBox(next);
    return next;
  }

  function setPdfZoom(obj, targetScale) {
    if (!obj || obj.type !== 'media' || obj.mediaKind !== 'pdf-page') return obj;
    const clamped = Math.max(0.5, Math.min(3.0, Math.round(Number(targetScale || 1) * 10) / 10));
    const baseW = obj.baseWidth || obj.origWidth || obj.width;
    const baseH = obj.baseHeight || obj.origHeight || obj.height;
    const next = {
      ...obj,
      pdfScale: clamped,
      width: Math.max(40, Math.round(baseW * clamped)),
      height: Math.max(40, Math.round(baseH * clamped))
    };
    next.bbox = computeBBox(next);
    return next;
  }

  function evictPdfPageCacheIfNeeded() {
    while (pdfPageCache.size > MAX_PDF_BITMAPS) {
      const oldestKey = pdfPageCache.keys().next().value;
      const entry = pdfPageCache.get(oldestKey);
      if (entry && entry.canvas) {
        entry.canvas.width = 0;
        entry.canvas.height = 0;
      }
      pdfPageCache.delete(oldestKey);
    }
  }

  function evictPdfDocCacheIfNeeded() {
    while (pdfDocCache.size > MAX_PDF_DOCS) {
      const oldestKey = pdfDocCache.keys().next().value;
      const doc = pdfDocCache.get(oldestKey);
      pdfDocCache.delete(oldestKey);
      try {
        if (doc && typeof doc.destroy === 'function') doc.destroy();
      } catch (_err) {
        // Ignore cleanup errors
      }
    }
  }

  function blobToImage(blob) {
    return new Promise((resolve, reject) => {
      if (typeof global.createImageBitmap === 'function') {
        global.createImageBitmap(blob).then((bm) => resolve({ bitmap: bm, width: bm.width, height: bm.height }))
          .catch(() => fallbackImg(blob, resolve, reject));
      } else {
        fallbackImg(blob, resolve, reject);
      }
    });
  }

  function fallbackImg(blob, resolve, reject) {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve({ bitmap: img, width: img.naturalWidth || img.width, height: img.naturalHeight || img.height });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Image file is corrupted or cannot be decoded.'));
    };
    img.src = url;
  }

  function isSupportedImageFile(file) {
    if (!file) return false;
    return IMAGE_MIME_TYPES.has((file.type || '').toLowerCase()) || IMAGE_EXT_RE.test(file.name || '');
  }

  function isSupportedPdfFile(file) {
    if (!file) return false;
    return (file.type || '').toLowerCase() === 'application/pdf' || PDF_EXT_RE.test(file.name || '');
  }

  function inferImageMime(file) {
    const t = (file.type || '').toLowerCase();
    if (IMAGE_MIME_TYPES.has(t)) return t;
    const ext = (file.name || '').split('.').pop().toLowerCase();
    if (ext === 'png') return 'image/png';
    if (ext === 'webp') return 'image/webp';
    if (ext === 'gif') return 'image/gif';
    return 'image/jpeg';
  }

  async function importImageFiles(files, { center, maxWidth = 680, maxHeight = 460, locked = false, onProgress } = {}) {
    const list = Array.from(files || []);
    if (list.length === 0) return { objects: [], errors: [] };

    const created = [];
    const errors = [];
    for (let i = 0; i < list.length; i++) {
      const file = list[i];
      if (!isSupportedImageFile(file)) {
        errors.push(`Unsupported image format: "${file.name}". Use PNG, JPG, WEBP, or GIF.`);
        continue;
      }
      if (file.size > MAX_IMAGE_BYTES) {
        errors.push(`"${file.name}" exceeds 35 MB limit.`);
        continue;
      }
      if (onProgress) onProgress({ phase: 'image', current: i + 1, total: list.length, label: `Importing ${file.name}...` });
      try {
        const mimeType = inferImageMime(file);
        const buf = await file.arrayBuffer();
        const blob = new Blob([buf], { type: mimeType });
        const decoded = await blobToImage(blob);
        if (!decoded.width || !decoded.height) {
          throw new Error('Decoded image has zero dimensions.');
        }

        // Convert GIF / huge images softly or preserve crisp decoded bitmap
        const assetId = SmartBoard.Storage.createId('asset');
        await SmartBoard.Storage.saveAsset({
          id: assetId,
          kind: 'image',
          mimeType,
          name: file.name,
          data: buf,
          width: decoded.width,
          height: decoded.height,
          createdAt: Date.now()
        });
        imageBitmapCache.set(assetId, decoded);

        const fit = fitSizeToBox(decoded.width, decoded.height, maxWidth, maxHeight);
        // Preserve native size if already smaller than viewport fit bounds
        const w = decoded.width <= maxWidth && decoded.height <= maxHeight ? decoded.width : fit.width;
        const h = decoded.width <= maxWidth && decoded.height <= maxHeight ? decoded.height : fit.height;
        const offset = i * 28;
        const cx = (center?.x ?? 500) + offset;
        const cy = (center?.y ?? 320) + offset;
        const obj = {
          id: SmartBoard.Storage.createId('media'),
          type: 'media',
          mediaKind: 'image',
          assetId,
          name: file.name,
          cx,
          cy,
          width: w,
          height: h,
          origWidth: decoded.width,
          origHeight: decoded.height,
          rotation: 0,
          layer: 'back',
          locked: Boolean(locked),
          visible: true,
          bbox: null
        };
        obj.bbox = computeBBox(obj);
        created.push(obj);
      } catch (err) {
        errors.push(`Failed to import "${file.name}": ${err?.message || 'Corrupted image.'}`);
      }
    }
    return { objects: created, errors };
  }

  async function openPdfDocumentFromBuffer(assetId, buffer) {
    if (pdfDocCache.has(assetId)) {
      const existing = pdfDocCache.get(assetId);
      // Touch LRU order
      pdfDocCache.delete(assetId);
      pdfDocCache.set(assetId, existing);
      return existing;
    }
    configurePdfWorker();
    if (!global.pdfjsLib) {
      throw new Error('PDF rendering engine (PDF.js) is not loaded.');
    }
    const copy = buffer instanceof ArrayBuffer ? buffer.slice(0) : new Uint8Array(buffer).slice().buffer;
    const task = global.pdfjsLib.getDocument({ data: copy });
    const pdfDoc = await task.promise;
    pdfDocCache.set(assetId, pdfDoc);
    evictPdfDocCacheIfNeeded();
    return pdfDoc;
  }

  async function renderPdfPageToCache(assetId, pdfDoc, pageNum, renderScale = 1.75) {
    const key = `${assetId}::${pageNum}`;
    const existing = pdfPageCache.get(key);
    if (existing && existing.scale >= renderScale * 0.95) {
      pdfPageCache.delete(key);
      pdfPageCache.set(key, existing);
      return existing;
    }
    const page = await pdfDoc.getPage(pageNum);
    const baseVp = page.getViewport({ scale: 1 });
    const vp = page.getViewport({ scale: renderScale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(vp.width));
    canvas.height = Math.max(1, Math.round(vp.height));
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport: vp }).promise;
    try { page.cleanup(); } catch (_err) { /* ignore */ }

    const entry = {
      canvas,
      scale: renderScale,
      origW: Math.round(baseVp.width),
      origH: Math.round(baseVp.height)
    };
    if (existing && existing.canvas) {
      existing.canvas.width = 0;
      existing.canvas.height = 0;
    }
    pdfPageCache.set(key, entry);
    evictPdfPageCacheIfNeeded();
    return entry;
  }

  async function importPdfFile(file, { importMode = 'pages', pageNum = 1, center, maxWidth = 760, maxHeight = 560, locked = false, onProgress } = {}) {
    if (!isSupportedPdfFile(file)) {
      throw new Error(`Unsupported document format: "${file?.name || 'file'}". Please choose a .pdf file.`);
    }
    if (file.size > MAX_PDF_BYTES) {
      throw new Error(`PDF "${file.name}" exceeds 120 MB limit.`);
    }
    if (onProgress) onProgress({ phase: 'pdf-load', current: 0, total: 1, label: `Loading PDF "${file.name}"...` });

    const buf = await file.arrayBuffer();
    const assetId = SmartBoard.Storage.createId('asset');
    let pdfDoc;
    try {
      pdfDoc = await openPdfDocumentFromBuffer(assetId, buf);
    } catch (err) {
      throw new Error(`Unable to open PDF "${file.name}": ${err?.message || 'Corrupted or invalid PDF file.'}`);
    }

    const totalPages = pdfDoc.numPages || 1;
    await SmartBoard.Storage.saveAsset({
      id: assetId,
      kind: 'pdf',
      mimeType: 'application/pdf',
      name: file.name,
      data: buf,
      pageCount: totalPages,
      createdAt: Date.now()
    });

    const baseName = file.name.replace(/\.pdf$/i, '') || 'PDF';

    const refBoxW = Math.round(maxWidth);
    const refBoxH = Math.round(maxHeight);

    if (importMode === 'object') {
      const targetPage = Math.max(1, Math.min(totalPages, Number(pageNum) || 1));
      if (onProgress) onProgress({ phase: 'pdf-render', current: 1, total: 1, label: `Rendering page ${targetPage} / ${totalPages}...` });
      const pdfPage = await pdfDoc.getPage(targetPage);
      const baseVp = pdfPage.getViewport({ scale: 1 });
      try { pdfPage.cleanup(); } catch (_err) { /* ignore */ }
      const origW = Math.round(baseVp.width);
      const origH = Math.round(baseVp.height);
      const fit = fitSizeToBox(origW, origH, refBoxW, refBoxH);
      const rScale = computePdfRenderScale(fit.width, origW, 1);
      const rendered = await renderPdfPageToCache(assetId, pdfDoc, targetPage, rScale);
      const obj = {
        id: SmartBoard.Storage.createId('media'),
        type: 'media',
        mediaKind: 'pdf-page',
        assetId,
        name: file.name,
        pageNum: targetPage,
        totalPages,
        cx: center?.x ?? 500,
        cy: center?.y ?? 340,
        width: fit.width,
        height: fit.height,
        baseWidth: fit.width,
        baseHeight: fit.height,
        fitBoxW: refBoxW,
        fitBoxH: refBoxH,
        origWidth: rendered.origW,
        origHeight: rendered.origH,
        pdfScale: 1,
        rotation: 0,
        layer: 'back',
        locked: Boolean(locked),
        visible: true,
        bbox: null
      };
      obj.bbox = computeBBox(obj);
      return { importMode: 'object', assetId, totalPages, objects: [obj] };
    }

    // Mode A: PDF as Board Pages — read page sizes quickly & rasterize Page 1 immediately, render remaining pages lazily on demand
    const descriptors = [];
    for (let p = 1; p <= totalPages; p++) {
      if (onProgress) {
        onProgress({ phase: 'pdf-pages', current: p, total: totalPages, label: `Preparing PDF page ${p} / ${totalPages}...` });
      }
      const pdfPage = await pdfDoc.getPage(p);
      const vp = pdfPage.getViewport({ scale: 1 });
      const origW = Math.round(vp.width);
      const origH = Math.round(vp.height);
      const fit = fitSizeToBox(origW, origH, refBoxW, refBoxH);
      const obj = {
        id: SmartBoard.Storage.createId('media'),
        type: 'media',
        mediaKind: 'pdf-page',
        assetId,
        name: file.name,
        pageNum: p,
        totalPages,
        cx: center?.x ?? 540,
        cy: center?.y ?? 340,
        width: fit.width,
        height: fit.height,
        baseWidth: fit.width,
        baseHeight: fit.height,
        fitBoxW: refBoxW,
        fitBoxH: refBoxH,
        origWidth: origW,
        origHeight: origH,
        pdfScale: 1,
        rotation: 0,
        layer: 'back',
        locked: Boolean(locked),
        visible: true,
        bbox: null
      };
      obj.bbox = computeBBox(obj);
      descriptors.push({
        pageName: `${baseName} p.${p}`,
        mediaObj: obj
      });
      try { pdfPage.cleanup(); } catch (_err) { /* ignore */ }
      if (p === 1) {
        const rScale = computePdfRenderScale(fit.width, vp.width, 1);
        await renderPdfPageToCache(assetId, pdfDoc, 1, rScale);
      }
      // Yield every 10 pages for huge PDFs so the browser never freezes
      if (p % 10 === 0) {
        await new Promise((r) => setTimeout(r, 0));
      }
    }
    return { importMode: 'pages', assetId, totalPages, pages: descriptors };
  }

  async function ensureMediaLoaded(obj) {
    if (!obj || obj.type !== 'media' || !obj.assetId) return false;
    if (obj.mediaKind === 'image') {
      if (imageBitmapCache.has(obj.assetId)) return true;
      const asset = await SmartBoard.Storage.getAsset(obj.assetId);
      if (!asset || !asset.data) return false;
      const blob = asset.data instanceof Blob ? asset.data : new Blob([asset.data], { type: asset.mimeType || 'image/png' });
      const decoded = await blobToImage(blob);
      imageBitmapCache.set(obj.assetId, decoded);
      return true;
    }
    if (obj.mediaKind === 'pdf-page') {
      const pNum = obj.pageNum || 1;
      const key = `${obj.assetId}::${pNum}`;
      const desiredScale = computePdfRenderScale(obj.width, obj.origWidth, obj.pdfScale || 1);
      const cached = pdfPageCache.get(key);
      if (cached && cached.scale >= desiredScale * 0.9) return true;
      const asset = await SmartBoard.Storage.getAsset(obj.assetId);
      if (!asset || !asset.data) return false;
      const pdfDoc = await openPdfDocumentFromBuffer(obj.assetId, asset.data);
      await renderPdfPageToCache(obj.assetId, pdfDoc, pNum, desiredScale);
      return true;
    }
    return false;
  }

  function triggerLazyLoad(obj) {
    const key = obj.mediaKind === 'pdf-page' ? `${obj.assetId}::${obj.pageNum || 1}` : obj.assetId;
    if (!key || pendingLoads.has(key)) return;
    pendingLoads.add(key);
    ensureMediaLoaded(obj)
      .then((ok) => {
        pendingLoads.delete(key);
        if (ok && onBitmapReadyCallback) onBitmapReadyCallback();
      })
      .catch(() => {
        pendingLoads.delete(key);
      });
  }

  async function ensurePageMediaReady(page) {
    if (!page || !Array.isArray(page.objects)) return;
    const mediaObjs = page.objects.filter((o) => o.type === 'media' && o.visible !== false);
    for (const m of mediaObjs) {
      try {
        await ensureMediaLoaded(m);
      } catch (_err) {
        // Skip broken asset cleanly during export
      }
    }
  }

  async function setPdfObjectPage(obj, nextPageNum) {
    if (!obj || obj.type !== 'media' || obj.mediaKind !== 'pdf-page') return obj;
    const total = obj.totalPages || 1;
    const target = Math.max(1, Math.min(total, Math.round(Number(nextPageNum) || 1)));
    const next = { ...obj, pageNum: target };
    const asset = await SmartBoard.Storage.getAsset(obj.assetId);
    if (asset && asset.data) {
      const pdfDoc = await openPdfDocumentFromBuffer(obj.assetId, asset.data);
      const pdfPage = await pdfDoc.getPage(target);
      const vp = pdfPage.getViewport({ scale: 1 });
      try { pdfPage.cleanup(); } catch (_err) { /* ignore */ }
      const origW = Math.round(vp.width);
      const origH = Math.round(vp.height);
      const refBoxW = obj.fitBoxW || obj.baseWidth || obj.width;
      const refBoxH = obj.fitBoxH || obj.baseHeight || obj.height;
      const curScale = obj.pdfScale || 1;
      const baseFit = fitSizeToBox(origW, origH, refBoxW, refBoxH);
      const scaledFit = fitSizeToBox(origW, origH, refBoxW * curScale, refBoxH * curScale);
      const renderScale = computePdfRenderScale(scaledFit.width, origW, curScale);
      await renderPdfPageToCache(obj.assetId, pdfDoc, target, renderScale);
      next.origWidth = origW;
      next.origHeight = origH;
      next.fitBoxW = refBoxW;
      next.fitBoxH = refBoxH;
      next.baseWidth = baseFit.width;
      next.baseHeight = baseFit.height;
      next.width = scaledFit.width;
      next.height = scaledFit.height;
    }
    next.bbox = computeBBox(next);
    return next;
  }

  function renderMediaObject(ctx, obj) {
    if (!obj || obj.type !== 'media' || obj.visible === false) return;
    const w = obj.width || 100;
    const h = obj.height || 100;

    ctx.save();
    ctx.translate(obj.cx, obj.cy);
    if (obj.rotation) ctx.rotate(obj.rotation);

    if (obj.mediaKind === 'image') {
      const entry = imageBitmapCache.get(obj.assetId);
      if (entry && entry.bitmap) {
        ctx.drawImage(entry.bitmap, -w * 0.5, -h * 0.5, w, h);
      } else {
        drawLoadingPlaceholder(ctx, w, h, obj.name || 'Loading image...');
        triggerLazyLoad(obj);
      }
    } else if (obj.mediaKind === 'pdf-page') {
      const key = `${obj.assetId}::${obj.pageNum || 1}`;
      const entry = pdfPageCache.get(key);
      // Paper backing & subtle border for crisp PDF contrast over dark chalkboard
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-w * 0.5, -h * 0.5, w, h);
      if (entry && entry.canvas) {
        ctx.drawImage(entry.canvas, -w * 0.5, -h * 0.5, w, h);
      } else {
        drawLoadingPlaceholder(ctx, w, h, `Loading PDF p.${obj.pageNum || 1}...`);
        triggerLazyLoad(obj);
      }
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.28)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(-w * 0.5, -h * 0.5, w, h);
    }

    ctx.restore();
  }

  function drawLoadingPlaceholder(ctx, w, h, text) {
    ctx.fillStyle = 'rgba(30, 41, 59, 0.72)';
    ctx.fillRect(-w * 0.5, -h * 0.5, w, h);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.5)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(-w * 0.5, -h * 0.5, w, h);
    ctx.fillStyle = '#e2e8f0';
    ctx.font = '600 13px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 0, 0);
  }

  function renderSelectionHandles(ctx, obj, zoom = 1) {
    const handles = getEditHandles(obj, zoom);
    if (!handles.length) return;
    const inv = 1 / Math.max(0.25, zoom);
    const rotH = handles.find((h) => h.kind === 'media-rotate');
    if (rotH) {
      const topCenter = rotPt(0, -(obj.height || 100) * 0.5, obj.cx, obj.cy, obj.rotation || 0);
      ctx.save();
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 1.4 * inv;
      ctx.beginPath();
      ctx.moveTo(topCenter.x, topCenter.y);
      ctx.lineTo(rotH.x, rotH.y);
      ctx.stroke();
      ctx.restore();
    }
    const r = 5.5 * inv;
    ctx.save();
    for (const h of handles) {
      ctx.beginPath();
      ctx.arc(h.x, h.y, r, 0, Math.PI * 2);
      ctx.fillStyle = h.color || '#38bdf8';
      ctx.fill();
      ctx.lineWidth = 1.6 * inv;
      ctx.strokeStyle = '#0f172a';
      ctx.stroke();
    }
    ctx.restore();
  }

  async function downloadOriginalPdfAsset(assetId) {
    const asset = await SmartBoard.Storage.getAsset(assetId);
    if (!asset || asset.kind !== 'pdf' || !asset.data) {
      throw new Error('Original PDF data not found.');
    }
    const blob = asset.data instanceof Blob ? asset.data : new Blob([asset.data], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = asset.name || 'document.pdf';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    return asset.name || 'document.pdf';
  }

  SmartBoard.Media = {
    init: ({ onBitmapReady } = {}) => {
      onBitmapReadyCallback = onBitmapReady || null;
      configurePdfWorker();
    },
    isSupportedImageFile,
    isSupportedPdfFile,
    importImageFiles,
    importPdfFile,
    ensureMediaLoaded,
    ensurePageMediaReady,
    setPdfObjectPage,
    computeBBox,
    hitTest,
    translateMedia,
    getEditHandles,
    hitTestHandle,
    applyHandleDrag,
    fitObjectToPage,
    fitObjectToWidth,
    centerObjectInView,
    resetObjectToOriginalSize,
    setPdfZoom,
    renderMediaObject,
    renderSelectionHandles,
    downloadOriginalPdfAsset,
    clearCaches: () => {
      for (const e of pdfPageCache.values()) {
        if (e.canvas) { e.canvas.width = 0; e.canvas.height = 0; }
      }
      pdfPageCache.clear();
      imageBitmapCache.clear();
    }
  };
})(window);
