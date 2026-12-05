/* ==========================================================================
   SmartBoard – Export Module (PNG Page Export & Pure JS Multi-Page PDF Writer)
   ========================================================================== */

(function (global) {
  'use strict';

  const SmartBoard = (global.SmartBoard = global.SmartBoard || {});

  function sanitizeFilename(name) {
    return String(name || 'smartboard')
      .trim()
      .replace(/[<>:"/\\|?*\x00-\x1f]+/g, '_')
      .replace(/\s+/g, '-')
      .slice(0, 64) || 'smartboard';
  }

  function triggerDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  function computeExportFrame(page) {
    const vp = SmartBoard.Canvas.getViewportSize();
    const minW = Math.max(1280, vp.width || 1280);
    const minH = Math.max(720, vp.height || 720);
    const bounds = SmartBoard.Canvas.getContentBounds(page);

    if (!bounds) {
      return {
        cssW: minW,
        cssH: minH,
        camera: { panX: 0, panY: 0, zoom: 1 }
      };
    }

    const pad = 64;
    const minX = Math.min(0, bounds.minX - pad);
    const minY = Math.min(0, bounds.minY - pad);
    const maxX = Math.max(minW, bounds.maxX + pad);
    const maxY = Math.max(minH, bounds.maxY + pad);

    const worldW = maxX - minX;
    const worldH = maxY - minY;

    // Keep export canvas within practical dimensions while preserving full content
    const maxDim = 2560;
    const scale = Math.min(1, maxDim / Math.max(worldW, worldH));
    const cssW = Math.round(worldW * scale);
    const cssH = Math.round(worldH * scale);

    return {
      cssW,
      cssH,
      camera: {
        zoom: scale,
        panX: -minX * scale,
        panY: -minY * scale
      }
    };
  }

  function renderPageToOffscreenCanvas(page, pixelRatio = 2) {
    const frame = computeExportFrame(page);
    // Clamp pixelRatio if frame is already large
    const safeDpr = frame.cssW * pixelRatio > 3840 || frame.cssH * pixelRatio > 3840 ? 1.5 : pixelRatio;

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(frame.cssW * safeDpr));
    canvas.height = Math.max(1, Math.round(frame.cssH * safeDpr));
    const ctx = canvas.getContext('2d');

    SmartBoard.Canvas.renderPageToContext(ctx, frame.cssW, frame.cssH, page, frame.camera, safeDpr);
    return { canvas, cssW: frame.cssW, cssH: frame.cssH };
  }

  function canvasToBlob(canvas, mimeType = 'image/png', quality = 0.95) {
    return new Promise((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Failed to encode canvas image.'));
      }, mimeType, quality);
    });
  }

  function base64ToUint8Array(base64) {
    const bin = atob(base64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    return bytes;
  }

  function asciiToBytes(str) {
    const arr = new Uint8Array(str.length);
    for (let i = 0; i < str.length; i++) {
      arr[i] = str.charCodeAt(i) & 0xff;
    }
    return arr;
  }

  /**
   * Pure Vanilla JS PDF 1.4 Binary Writer embedding JPEG images per page.
   * Requires zero external libraries and works completely offline.
   */
  function buildPdfBlob(pageDescriptors) {
    const chunks = [];
    let byteOffset = 0;

    const pushBytes = (bytes) => {
      chunks.push(bytes);
      byteOffset += bytes.length;
    };

    const pushAscii = (str) => pushBytes(asciiToBytes(str));

    // PDF Header with binary comment marker
    pushBytes(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a, 0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));

    const pageCount = pageDescriptors.length;
    const totalObjs = 2 + pageCount * 3;
    const offsets = new Array(totalObjs + 1).fill(0);

    const kidsRefs = [];
    for (let k = 0; k < pageCount; k++) {
      kidsRefs.push(`${3 + k * 3} 0 R`);
    }

    // 1: Catalog
    offsets[1] = byteOffset;
    pushAscii('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

    // 2: Pages root
    offsets[2] = byteOffset;
    pushAscii(`2 0 obj\n<< /Type /Pages /Kids [ ${kidsRefs.join(' ')} ] /Count ${pageCount} >>\nendobj\n`);

    // Each Page = Page Obj + Content Stream + Image XObject
    for (let k = 0; k < pageCount; k++) {
      const desc = pageDescriptors[k];
      const pageObjId = 3 + k * 3;
      const contentsObjId = 4 + k * 3;
      const imageObjId = 5 + k * 3;

      const ptW = Math.max(100, Math.round(desc.cssW * 0.75));
      const ptH = Math.max(100, Math.round(desc.cssH * 0.75));
      const contentStr = `q\n${ptW} 0 0 ${ptH} 0 0 cm\n/Im0 Do\nQ\n`;

      offsets[pageObjId] = byteOffset;
      pushAscii(
        `${pageObjId} 0 obj\n` +
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${ptW} ${ptH}] ` +
        `/Resources << /XObject << /Im0 ${imageObjId} 0 R >> >> /Contents ${contentsObjId} 0 R >>\nendobj\n`
      );

      offsets[contentsObjId] = byteOffset;
      pushAscii(`${contentsObjId} 0 obj\n<< /Length ${contentStr.length} >>\nstream\n${contentStr}endstream\nendobj\n`);

      offsets[imageObjId] = byteOffset;
      pushAscii(
        `${imageObjId} 0 obj\n` +
        `<< /Type /XObject /Subtype /Image /Width ${desc.pxW} /Height ${desc.pxH} ` +
        `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${desc.jpegBytes.length} >>\nstream\n`
      );
      pushBytes(desc.jpegBytes);
      pushAscii('\nendstream\nendobj\n');
    }

    const xrefOffset = byteOffset;
    pushAscii(`xref\n0 ${totalObjs + 1}\n`);
    pushAscii('0000000000 65535 f \n');
    for (let i = 1; i <= totalObjs; i++) {
      pushAscii(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
    }

    pushAscii(`trailer\n<< /Size ${totalObjs + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`);
    return new Blob(chunks, { type: 'application/pdf' });
  }

  async function exportPagePng(board, page) {
    if (SmartBoard.Media) {
      await SmartBoard.Media.ensurePageMediaReady(page);
    }
    const { canvas } = renderPageToOffscreenCanvas(page, 2);
    const blob = await canvasToBlob(canvas, 'image/png', 1.0);
    const filename = `${sanitizeFilename(board.name)}-${sanitizeFilename(page.name)}.png`;
    triggerDownload(blob, filename);
    return filename;
  }

  async function exportPagesPdf(board, pages, filenameSuffix = '') {
    const descriptors = [];
    for (const page of pages) {
      if (SmartBoard.Media) {
        await SmartBoard.Media.ensurePageMediaReady(page);
      }
      const { canvas, cssW, cssH } = renderPageToOffscreenCanvas(page, 1.5);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.92);
      const base64 = dataUrl.split(',')[1];
      descriptors.push({
        pxW: canvas.width,
        pxH: canvas.height,
        cssW,
        cssH,
        jpegBytes: base64ToUint8Array(base64)
      });
    }

    const pdfBlob = buildPdfBlob(descriptors);
    const suffix = filenameSuffix ? `-${sanitizeFilename(filenameSuffix)}` : '';
    const filename = `${sanitizeFilename(board.name)}${suffix}.pdf`;
    triggerDownload(pdfBlob, filename);
    return filename;
  }

  function renderPageThumbnail(canvasEl, page) {
    const w = 220;
    const h = 138;
    const dpr = Math.min(global.devicePixelRatio || 1, 2);
    canvasEl.width = Math.round(w * dpr);
    canvasEl.height = Math.round(h * dpr);
    const ctx = canvasEl.getContext('2d');

    const frame = computeExportFrame(page);
    const scale = Math.min(w / frame.cssW, h / frame.cssH);
    const cam = {
      zoom: frame.camera.zoom * scale,
      panX: frame.camera.panX * scale + (w - frame.cssW * scale) / 2,
      panY: frame.camera.panY * scale + (h - frame.cssH * scale) / 2
    };
    SmartBoard.Canvas.renderPageToContext(ctx, w, h, page, cam, dpr);
  }

  SmartBoard.Export = {
    exportPagePng,
    exportPagesPdf,
    renderPageThumbnail,
    buildPdfBlob
  };
})(window);
