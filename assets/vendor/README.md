# Third-party code

Files here are copied unchanged from their authors. Do not edit them.

## qrcode.js

- Package: [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) 2.0.4, file `dist/qrcode.js`
- Published archive: `sha512-mZSiP6RnbHl4xL2Ap5HfkjLnmxfKcPWpWe/c+5XxCuetEenqmNFf1FH/ftXPCtFG5/TDobjsjz6sSNL0Sr8Z9g==` (npm)
- License: MIT, see below
- Purpose: draws coupon QR codes on the device. It makes no network requests.

Use: `const qr = qrcode(0, 'M'); qr.addData(code); qr.make();`, then read `qr.getModuleCount()` and `qr.isDark(row, column)`.

"QR Code" is a registered trademark of DENSO WAVE INCORPORATED.

### MIT License

Copyright (c) 2009 Kazuhiko Arase

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

## jsQR.js

- Package: [jsqr](https://github.com/cozmo/jsQR) 1.4.0, file `dist/jsQR.js`
- Published archive: `sha512-dxLob7q65Xg2DvstYkRpkYtmKm2sPJ9oFhrhmudT1dZvNFFTlroai3AWSpLey/w5vMcLBXRgOJsbXpdN9HzU/A==` (npm)
- License: Apache License 2.0, full text in [jsQR.LICENSE.txt](jsQR.LICENSE.txt)
- Purpose: reads a coupon QR code from a camera picture on the device. It makes no network requests.

Use: `const found = jsQR(imageData.data, imageData.width, imageData.height, { inversionAttempts: 'dontInvert' });`, then read `found?.data` (text that must be treated as untrusted).
