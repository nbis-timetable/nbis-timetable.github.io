// Tesseract exposes terminate() only after initialization succeeds. If a
// model cannot load, forward its error to createWorker's errorHandler and
// close this dedicated worker. Leave the normal recognition path untouched.
const send = self.postMessage.bind(self);
self.postMessage = (message, ...args) => {
  send(message, ...args);
  if (message?.status === 'reject') self.close();
  if (message?.action === 'initialize' && message.status === 'resolve') self.postMessage = send;
};
importScripts('./ocr/worker.min.js');
