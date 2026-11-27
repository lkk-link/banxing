const path = require('node:path');
const {pathToFileURL} = require('node:url');

// Only the main frame of a registered application document may use the bridge.
// Keeping this registry here also prevents a newly created window from inheriting trust.
const documents = new WeakMap();
const protectedSessions = new WeakSet();

function protectWindow(window, file) {
 const contents = window.webContents;
 documents.set(contents, pathToFileURL(path.resolve(file)).href);
 contents.setWindowOpenHandler(() => ({action: 'deny'}));
 const cancel = event => event.preventDefault();
 // loadFile/reload initiated in the main process are unaffected by these events.
 for (const event of ['will-navigate', 'will-frame-navigate', 'will-redirect', 'will-attach-webview']) {
  contents.on(event, cancel);
 }
 const session = contents.session;
 if (!protectedSessions.has(session)) {
  // File pickers, clipboard copying and notifications use the main process;
  // the renderer needs no camera, microphone, location or device permission.
  session.setPermissionCheckHandler(() => false);
  session.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  session.setDevicePermissionHandler(() => false);
  protectedSessions.add(session);
 }
}

function isTrustedSender(event, windows) {
 try {
  const sender = event?.sender, frame = event?.senderFrame;
  if (!sender || !frame || sender.isDestroyed() || frame !== sender.mainFrame) return false;
  if (!windows.some(window => window && !window.isDestroyed() && window.webContents === sender)) return false;
  const expected = documents.get(sender);
  if (!expected) return false;
  const url = new URL(frame.url);
  url.hash = ''; // In-document anchors do not change the loaded application document.
  return url.href === expected;
 } catch {
  // Navigating/destroyed frames can disappear while an IPC message is in flight.
  return false;
 }
}

module.exports = {protectWindow, isTrustedSender};
