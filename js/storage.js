/* ==========================================================================
   SmartBoard – Storage Module (IndexedDB + LocalStorage)
   ========================================================================== */

(function (global) {
  'use strict';

  const SmartBoard = (global.SmartBoard = global.SmartBoard || {});

  const DB_NAME = 'SmartBoardDB';
  const DB_VERSION = 1;
  const STORE_BOARDS = 'boards';
  const PREFS_KEY = 'smartboard_prefs_v1';
  const ACTIVE_BOARD_KEY = 'smartboard_active_board_id_v1';
  const FALLBACK_KEY = 'smartboard_fallback_boards_v1';

  let dbInstance = null;
  let useFallbackStorage = false;

  function createId(prefix) {
    const rand = Math.random().toString(36).slice(2, 8);
    return `${prefix}_${Date.now().toString(36)}_${rand}`;
  }

  function createDefaultPage(index = 1, mode = 'blackboard', background = 'plain') {
    return {
      id: createId('page'),
      name: `Page ${index}`,
      mode,
      background,
      camera: { panX: 0, panY: 0, zoom: 1 },
      objects: []
    };
  }

  function createDefaultBoard(name = 'Class Notes 1') {
    const firstPage = createDefaultPage(1, 'blackboard', 'plain');
    const now = Date.now();
    return {
      id: createId('board'),
      name,
      createdAt: now,
      updatedAt: now,
      activePageId: firstPage.id,
      pages: [firstPage]
    };
  }

  function openDatabase() {
    return new Promise((resolve) => {
      if (dbInstance) {
        resolve(dbInstance);
        return;
      }
      if (!('indexedDB' in global)) {
        useFallbackStorage = true;
        resolve(null);
        return;
      }

      try {
        const request = global.indexedDB.open(DB_NAME, DB_VERSION);

        request.onupgradeneeded = (event) => {
          const db = event.target.result;
          if (!db.objectStoreNames.contains(STORE_BOARDS)) {
            const store = db.createObjectStore(STORE_BOARDS, { keyPath: 'id' });
            store.createIndex('updatedAt', 'updatedAt', { unique: false });
          }
        };

        request.onsuccess = (event) => {
          dbInstance = event.target.result;
          dbInstance.onversionchange = () => {
            if (dbInstance) {
              dbInstance.close();
              dbInstance = null;
            }
          };
          resolve(dbInstance);
        };

        request.onerror = () => {
          useFallbackStorage = true;
          resolve(null);
        };
      } catch (_err) {
        useFallbackStorage = true;
        resolve(null);
      }
    });
  }

  function readFallbackBoards() {
    try {
      const raw = global.localStorage.getItem(FALLBACK_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (_err) {
      return {};
    }
  }

  function writeFallbackBoards(map) {
    try {
      global.localStorage.setItem(FALLBACK_KEY, JSON.stringify(map));
      return true;
    } catch (_err) {
      return false;
    }
  }

  function sanitizeBoardForStorage(board) {
    return {
      id: board.id,
      name: String(board.name || 'Untitled Board'),
      createdAt: Number(board.createdAt || Date.now()),
      updatedAt: Number(board.updatedAt || Date.now()),
      activePageId: board.activePageId,
      pages: (board.pages || []).map((p, idx) => ({
        id: p.id || createId('page'),
        name: String(p.name || `Page ${idx + 1}`),
        mode: p.mode === 'whiteboard' ? 'whiteboard' : 'blackboard',
        background: p.background || 'plain',
        camera: {
          panX: Number(p.camera?.panX || 0),
          panY: Number(p.camera?.panY || 0),
          zoom: Number(p.camera?.zoom || 1)
        },
        objects: Array.isArray(p.objects) ? p.objects : []
      }))
    };
  }

  async function listBoards() {
    const db = await openDatabase();
    if (!db || useFallbackStorage) {
      const map = readFallbackBoards();
      return Object.values(map).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    }

    return new Promise((resolve, reject) => {
      try {
        const tx = db.transaction(STORE_BOARDS, 'readonly');
        const store = tx.objectStore(STORE_BOARDS);
        const req = store.getAll();
        req.onsuccess = () => {
          const items = (req.result || []).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
          resolve(items);
        };
        req.onerror = () => reject(req.error);
      } catch (err) {
        reject(err);
      }
    });
  }

  async function getBoard(id) {
    if (!id) return null;
    const db = await openDatabase();
    if (!db || useFallbackStorage) {
      const map = readFallbackBoards();
      return map[id] || null;
    }

    return new Promise((resolve, reject) => {
      try {
        const tx = db.transaction(STORE_BOARDS, 'readonly');
        const store = tx.objectStore(STORE_BOARDS);
        const req = store.get(id);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => reject(req.error);
      } catch (err) {
        reject(err);
      }
    });
  }

  async function saveBoard(board) {
    const clean = sanitizeBoardForStorage(board);
    clean.updatedAt = Date.now();
    const db = await openDatabase();

    if (!db || useFallbackStorage) {
      const map = readFallbackBoards();
      map[clean.id] = clean;
      const ok = writeFallbackBoards(map);
      if (!ok) {
        const err = new Error('Local storage quota exceeded.');
        err.name = 'QuotaExceededError';
        throw err;
      }
      return clean;
    }

    return new Promise((resolve, reject) => {
      try {
        const tx = db.transaction(STORE_BOARDS, 'readwrite');
        const store = tx.objectStore(STORE_BOARDS);
        const req = store.put(clean);
        tx.oncomplete = () => resolve(clean);
        tx.onabort = () => reject(tx.error || new Error('IndexedDB write aborted.'));
        req.onerror = () => reject(req.error);
      } catch (err) {
        reject(err);
      }
    });
  }

  async function deleteBoard(id) {
    const db = await openDatabase();
    if (!db || useFallbackStorage) {
      const map = readFallbackBoards();
      delete map[id];
      writeFallbackBoards(map);
      return true;
    }

    return new Promise((resolve, reject) => {
      try {
        const tx = db.transaction(STORE_BOARDS, 'readwrite');
        const store = tx.objectStore(STORE_BOARDS);
        const req = store.delete(id);
        req.onsuccess = () => resolve(true);
        req.onerror = () => reject(req.error);
      } catch (err) {
        reject(err);
      }
    });
  }

  function loadPrefs() {
    const defaults = {
      tool: 'pen',
      shape: 'line',
      fillMode: 'none',
      fillColor: '#38bdf8',
      color: '#f5f7f2',
      adaptiveInk: true,
      size: 4,
      eraserSize: 30,
      eraserMode: 'area',
      eraserShape: 'circle',
      opacity: 1,
      fontSize: 26,
      bold: false,
      italic: false,
      uiScale: 1,
      selectionMode: 'rectangle'
    };
    try {
      const raw = global.localStorage.getItem(PREFS_KEY);
      if (!raw) return defaults;
      return { ...defaults, ...JSON.parse(raw) };
    } catch (_err) {
      return defaults;
    }
  }

  function savePrefs(prefs) {
    try {
      global.localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
    } catch (_err) {
      // Ignore storage quota errors cleanly
    }
  }

  function getActiveBoardId() {
    try {
      return global.localStorage.getItem(ACTIVE_BOARD_KEY);
    } catch (_err) {
      return null;
    }
  }

  function setActiveBoardId(id) {
    try {
      if (id) {
        global.localStorage.setItem(ACTIVE_BOARD_KEY, id);
      }
    } catch (_err) {
      // Ignore storage quota errors
    }
  }

  SmartBoard.Storage = {
    createId,
    createDefaultPage,
    createDefaultBoard,
    init: openDatabase,
    listBoards,
    getBoard,
    saveBoard,
    deleteBoard,
    loadPrefs,
    savePrefs,
    getActiveBoardId,
    setActiveBoardId
  };
})(window);
