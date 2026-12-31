const { contextBridge, ipcRenderer } = require('electron');

// Main can push before React has subscribed (a command-line PDF is sent on
// did-finish-load; the first update state right after). Listen from preload
// time and hand over on subscribe, so nothing is dropped — and keep ONE
// listener per channel, so re-subscribing replaces the handler instead of
// stacking listeners (which would open the same PDF twice).
let pdfCb = null;
const pendingPdfs = [];
ipcRenderer.on('open-pdf-path', (_event, p) => {
  if (pdfCb) pdfCb(p);
  else pendingPdfs.push(p);
});
const sideCbs = new Map(); // by the window's name
const lastSideStates = new Map();
ipcRenderer.on('side-window-state', (_event, name, state) => {
  lastSideStates.set(name, state);
  sideCbs.get(name)?.(state);
});
let updateCb = null;
let lastUpdateState = null;
ipcRenderer.on('update-state', (_event, state) => {
  lastUpdateState = state;
  if (updateCb) updateCb(state);
});

contextBridge.exposeInMainWorld('painttakeoff', {
  /** Main pushes a PDF path here (command-line arg / file association). */
  onOpenPdfPath(cb) {
    pdfCb = cb;
    while (pendingPdfs.length) cb(pendingPdfs.shift());
  },
  /** Read a PDF's bytes from disk (validated .pdf-only in main). */
  readPdf(p) {
    return ipcRenderer.invoke('read-pdf', p);
  },
  /** Window controls for the custom (frameless) title bar. */
  windowControls: {
    minimize() {
      ipcRenderer.send('window-minimize');
    },
    toggleMaximize() {
      ipcRenderer.send('window-toggle-maximize');
    },
    close() {
      ipcRenderer.send('window-close');
    },
    isMaximized() {
      return ipcRenderer.invoke('window-is-maximized');
    },
    onMaximizeChange(cb) {
      ipcRenderer.on('window-maximize-change', (_event, maximized) => cb(maximized));
    },
  },
  /** The second sheet's own window, and the Measurements list's: 'minimize',
   *  'full' (screen) or 'next' (monitor). */
  sideWindow: {
    act(what, name) {
      ipcRenderer.send('side-window', what, name);
    },
    onState(cb, name) {
      if (cb) sideCbs.set(name, cb);
      else sideCbs.delete(name);
      if (cb && lastSideStates.has(name)) cb(lastSideStates.get(name));
    },
  },
  /** Auto-update events (packaged builds only; manual download flow). */
  updates: {
    onState(cb) {
      updateCb = cb;
      if (lastUpdateState) cb(lastUpdateState);
    },
    download() {
      ipcRenderer.send('update-download');
    },
    restart() {
      ipcRenderer.send('update-restart');
    },
    /** Force an update check now (user clicked the version label). */
    checkNow() {
      return ipcRenderer.invoke('update-check-now');
    },
  },
  /** Open Discord's "connect" page in the browser (checked in main). */
  openDiscord(url) {
    ipcRenderer.send('open-discord', url);
  },
  /** Write the saves out to disk now. */
  flushSaves() {
    ipcRenderer.send('flush-saves');
  },
  /** Save the page that's open as a PDF, where the user picks. Returns the
   *  path, or null if they cancelled. */
  printPdf(fileName) {
    return ipcRenderer.invoke('print-pdf', fileName);
  },
});
