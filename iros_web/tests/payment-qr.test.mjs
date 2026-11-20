import test from 'node:test';
import assert from 'node:assert/strict';
import QRCode from 'qrcode';
import jsQR from 'jsqr';
import { paymentLink } from '../static/js/payment-link.mjs';

test('the actual QR encoder and camera decoder round-trip an IROS order', () => {
  const origin = 'https://192.168.1.20:8443';
  const orderPath = '/pay/' + 'a'.repeat(32);
  const url = origin + orderPath;
  const { modules } = QRCode.create(url, { errorCorrectionLevel: 'M' });
  const scale = 6, margin = 4, width = (modules.size + margin * 2) * scale;
  const pixels = new Uint8ClampedArray(width * width * 4).fill(255);
  for (let row = 0; row < modules.size; row++) for (let col = 0; col < modules.size; col++) {
    if (!modules.data[row * modules.size + col]) continue;
    for (let y = 0; y < scale; y++) for (let x = 0; x < scale; x++) {
      const index = (((row + margin) * scale + y) * width + (col + margin) * scale + x) * 4;
      pixels[index] = pixels[index + 1] = pixels[index + 2] = 0;
    }
  }
  assert.equal(jsQR(pixels, width, width).data, url);
  assert.equal(paymentLink(url, origin), orderPath);
  assert.throws(() => paymentLink(url, 'https://localhost:8443'));
  assert.throws(() => paymentLink(url, 'https://192.168.1.20:9443'));
});

test('camera links reject external destinations, scripts and non-order paths', () => {
  for (const link of ['https://evil.example/pay/' + 'a'.repeat(32), 'javascript:alert(1)', '/business', '/pay/short']) {
    assert.throws(() => paymentLink(link, 'https://iros.example'));
  }
});
