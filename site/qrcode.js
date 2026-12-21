/* ==========================================================================
   Ping Alert — Self-Contained Client-Side QR Code Encoder (Zero Network)
   ISO/IEC 18004 Model 2 · Byte Mode · Error Correction Level M · V1..V10
   ========================================================================== */
(function (root) {
  'use strict';

  // GF(256) with primitive polynomial x^8 + x^4 + x^3 + x^2 + 1 (0x11D)
  var GF_EXP = new Uint8Array(512);
  var GF_LOG = new Uint8Array(256);
  (function initGF() {
    var x = 1;
    for (var i = 0; i < 255; i += 1) {
      GF_EXP[i] = x;
      GF_LOG[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11d;
    }
    for (var j = 255; j < 512; j += 1) {
      GF_EXP[j] = GF_EXP[j - 255];
    }
  })();

  function gfMul(a, b) {
    if (a === 0 || b === 0) return 0;
    return GF_EXP[GF_LOG[a] + GF_LOG[b]];
  }

  function rsGeneratorPoly(degree) {
    var poly = new Uint8Array([1]);
    for (var i = 0; i < degree; i += 1) {
      var next = new Uint8Array(poly.length + 1);
      var factor = GF_EXP[i];
      for (var j = 0; j < poly.length; j += 1) {
        next[j] ^= poly[j];
        next[j + 1] ^= gfMul(poly[j], factor);
      }
      poly = next;
    }
    return poly;
  }

  function rsComputeEC(data, ecCount) {
    var gen = rsGeneratorPoly(ecCount);
    var res = new Uint8Array(ecCount);
    for (var i = 0; i < data.length; i += 1) {
      var factor = data[i] ^ res[0];
      for (var j = 0; j < ecCount - 1; j += 1) {
        res[j] = res[j + 1] ^ gfMul(gen[j + 1], factor);
      }
      res[ecCount - 1] = gfMul(gen[ecCount], factor);
    }
    return res;
  }

  // [version]: { maxBytes, totalData, ecPerBlock, g1Count, g1Data, g2Count, g2Data, align }
  var VERSION_TABLE_M = [
    null,
    { maxBytes: 14, totalData: 16, ecPerBlock: 10, g1Count: 1, g1Data: 16, g2Count: 0, g2Data: 0, align: [] },
    { maxBytes: 26, totalData: 28, ecPerBlock: 16, g1Count: 1, g1Data: 28, g2Count: 0, g2Data: 0, align: [6, 18] },
    { maxBytes: 42, totalData: 44, ecPerBlock: 26, g1Count: 1, g1Data: 44, g2Count: 0, g2Data: 0, align: [6, 22] },
    { maxBytes: 62, totalData: 64, ecPerBlock: 18, g1Count: 2, g1Data: 32, g2Count: 0, g2Data: 0, align: [6, 26] },
    { maxBytes: 84, totalData: 86, ecPerBlock: 24, g1Count: 2, g1Data: 43, g2Count: 0, g2Data: 0, align: [6, 30] },
    { maxBytes: 106, totalData: 108, ecPerBlock: 16, g1Count: 4, g1Data: 27, g2Count: 0, g2Data: 0, align: [6, 34] },
    { maxBytes: 122, totalData: 124, ecPerBlock: 18, g1Count: 4, g1Data: 31, g2Count: 0, g2Data: 0, align: [6, 22, 38] },
    { maxBytes: 152, totalData: 154, ecPerBlock: 22, g1Count: 2, g1Data: 38, g2Count: 2, g2Data: 39, align: [6, 24, 42] },
    { maxBytes: 180, totalData: 182, ecPerBlock: 22, g1Count: 3, g1Data: 36, g2Count: 2, g2Data: 37, align: [6, 26, 46] },
    { maxBytes: 213, totalData: 216, ecPerBlock: 26, g1Count: 4, g1Data: 43, g2Count: 1, g2Data: 44, align: [6, 28, 50] }
  ];

  function toUtf8Bytes(str) {
    var s = String(str || '');
    if (typeof TextEncoder !== 'undefined') {
      return new TextEncoder().encode(s);
    }
    var out = [];
    for (var i = 0; i < s.length; i += 1) {
      var c = s.charCodeAt(i);
      if (c < 0x80) out.push(c);
      else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
      else out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
    }
    return new Uint8Array(out);
  }

  function pickVersion(byteLen) {
    for (var v = 1; v < VERSION_TABLE_M.length; v += 1) {
      if (byteLen <= VERSION_TABLE_M[v].maxBytes) return v;
    }
    throw new Error('QR payload too long (' + byteLen + ' bytes; max 213)');
  }

  function BitBuffer() {
    this.bits = [];
  }
  BitBuffer.prototype.put = function (val, len) {
    for (var i = len - 1; i >= 0; i -= 1) {
      this.bits.push((val >>> i) & 1);
    }
  };

  function encodeDataAndEC(bytes, version) {
    var spec = VERSION_TABLE_M[version];
    var bb = new BitBuffer();
    // Byte mode indicator = 0100
    bb.put(4, 4);
    // Character count indicator: 8 bits for V1..V9, 16 bits for V10+
    bb.put(bytes.length, version >= 10 ? 16 : 8);
    for (var i = 0; i < bytes.length; i += 1) bb.put(bytes[i], 8);

    var totalDataBits = spec.totalData * 8;
    // Terminator (up to 4 zero bits)
    var term = Math.min(4, totalDataBits - bb.bits.length);
    if (term > 0) bb.put(0, term);
    // Byte alignment padding
    while (bb.bits.length % 8 !== 0) bb.bits.push(0);

    var codewords = new Uint8Array(spec.totalData);
    var idx = 0;
    for (var b = 0; b < bb.bits.length; b += 8) {
      var byte = 0;
      for (var k = 0; k < 8; k += 1) byte = (byte << 1) | bb.bits[b + k];
      codewords[idx] = byte;
      idx += 1;
    }
    // Pad codewords alternating 0xEC, 0x11
    var padToggle = true;
    while (idx < spec.totalData) {
      codewords[idx] = padToggle ? 0xec : 0x11;
      padToggle = !padToggle;
      idx += 1;
    }

    // Split into blocks and compute Reed-Solomon EC for each block
    var dataBlocks = [];
    var ecBlocks = [];
    var offset = 0;
    var g;
    for (g = 0; g < spec.g1Count; g += 1) {
      var db1 = codewords.subarray(offset, offset + spec.g1Data);
      dataBlocks.push(db1);
      ecBlocks.push(rsComputeEC(db1, spec.ecPerBlock));
      offset += spec.g1Data;
    }
    for (g = 0; g < spec.g2Count; g += 1) {
      var db2 = codewords.subarray(offset, offset + spec.g2Data);
      dataBlocks.push(db2);
      ecBlocks.push(rsComputeEC(db2, spec.ecPerBlock));
      offset += spec.g2Data;
    }

    // Interleave data codewords, then EC codewords
    var out = [];
    var maxDataLen = Math.max(spec.g1Data, spec.g2Data);
    var c;
    for (c = 0; c < maxDataLen; c += 1) {
      for (g = 0; g < dataBlocks.length; g += 1) {
        if (c < dataBlocks[g].length) out.push(dataBlocks[g][c]);
      }
    }
    for (c = 0; c < spec.ecPerBlock; c += 1) {
      for (g = 0; g < ecBlocks.length; g += 1) {
        out.push(ecBlocks[g][c]);
      }
    }
    return new Uint8Array(out);
  }

  function bchFormatInfo(eclBits, maskPattern) {
    // eclBits: M = 0 (00)
    var data = ((eclBits & 3) << 3) | (maskPattern & 7);
    var rem = data << 10;
    for (var i = 4; i >= 0; i -= 1) {
      if (rem & (1 << (i + 10))) rem ^= 0x537 << i;
    }
    return ((data << 10) | rem) ^ 0x5412;
  }

  function bchVersionInfo(version) {
    var rem = version << 12;
    for (var i = 5; i >= 0; i -= 1) {
      if (rem & (1 << (i + 12))) rem ^= 0x1f25 << i;
    }
    return (version << 12) | rem;
  }

  function createMatrix(size) {
    var modules = new Array(size);
    var isFunc = new Array(size);
    for (var r = 0; r < size; r += 1) {
      modules[r] = new Uint8Array(size);
      isFunc[r] = new Uint8Array(size);
    }
    return { size: size, modules: modules, isFunc: isFunc };
  }

  function setFunc(m, r, c, dark) {
    if (r < 0 || c < 0 || r >= m.size || c >= m.size) return;
    m.modules[r][c] = dark ? 1 : 0;
    m.isFunc[r][c] = 1;
  }

  function drawFinder(m, row, col) {
    for (var dr = -1; dr <= 7; dr += 1) {
      for (var dc = -1; dc <= 7; dc += 1) {
        var r = row + dr;
        var c = col + dc;
        if (r < 0 || c < 0 || r >= m.size || c >= m.size) continue;
        var onBorder = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
        var dark = false;
        if (onBorder) {
          var isOuter = dr === 0 || dr === 6 || dc === 0 || dc === 6;
          var isInner = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
          dark = isOuter || isInner;
        }
        setFunc(m, r, c, dark);
      }
    }
  }

  function drawAlignment(m, cx, cy) {
    for (var dr = -2; dr <= 2; dr += 1) {
      for (var dc = -2; dc <= 2; dc += 1) {
        var dist = Math.max(Math.abs(dr), Math.abs(dc));
        setFunc(m, cx + dr, cy + dc, dist !== 1);
      }
    }
  }

  function placeFunctionPatterns(m, version) {
    var size = m.size;
    drawFinder(m, 0, 0);
    drawFinder(m, 0, size - 7);
    drawFinder(m, size - 7, 0);

    // Timing patterns
    for (var i = 8; i < size - 8; i += 1) {
      setFunc(m, 6, i, i % 2 === 0);
      setFunc(m, i, 6, i % 2 === 0);
    }

    // Alignment patterns
    var centers = VERSION_TABLE_M[version].align;
    for (var a = 0; a < centers.length; a += 1) {
      for (var b = 0; b < centers.length; b += 1) {
        var r = centers[a];
        var c = centers[b];
        // Skip only the three centers that coincide with finder patterns
        // (top-left, top-right, bottom-left). Alignment patterns that sit on
        // the timing patterns (V7+) are drawn and overwrite timing modules.
        var last = centers[centers.length - 1];
        if ((r === 6 && c === 6) || (r === 6 && c === last) || (r === last && c === 6)) continue;
        drawAlignment(m, r, c);
      }
    }

    // Dark module
    setFunc(m, 4 * version + 9, 8, true);

    // Reserve format info modules
    var k;
    for (k = 0; k <= 8; k += 1) {
      if (k !== 6) {
        setFunc(m, 8, k, false);
        setFunc(m, k, 8, false);
      }
    }
    for (k = 0; k < 8; k += 1) {
      setFunc(m, 8, size - 1 - k, false);
    }
    for (k = 0; k < 7; k += 1) {
      setFunc(m, size - 1 - k, 8, false);
    }

    // Version info for V7+
    if (version >= 7) {
      var vInfo = bchVersionInfo(version);
      for (var vi = 0; vi < 18; vi += 1) {
        var bit = ((vInfo >>> vi) & 1) === 1;
        var row = Math.floor(vi / 3);
        var col = size - 11 + (vi % 3);
        setFunc(m, row, col, bit);
        setFunc(m, col, row, bit);
      }
    }
  }

  function drawFormatInfo(m, maskPattern) {
    var bits = bchFormatInfo(0, maskPattern); // ECL M = 0
    var size = m.size;
    var i;
    // First copy (around top-left finder)
    // Format info is placed MSB first (bit 14) starting at (8,0).
    for (i = 0; i <= 5; i += 1) m.modules[8][i] = (bits >>> (14 - i)) & 1;
    m.modules[8][7] = (bits >>> 8) & 1;
    m.modules[8][8] = (bits >>> 7) & 1;
    m.modules[7][8] = (bits >>> 6) & 1;
    for (i = 9; i < 15; i += 1) m.modules[14 - i][8] = (bits >>> (14 - i)) & 1;

    // Second copy (bottom-left bits 0..6, top-right bits 7..14; leaves dark module at size-8,8 intact)
    for (i = 0; i <= 6; i += 1) m.modules[size - 1 - i][8] = (bits >>> (14 - i)) & 1;
    for (i = 7; i < 15; i += 1) m.modules[8][size - 15 + i] = (bits >>> (14 - i)) & 1;
  }

  function placeDataBits(m, codewords) {
    var size = m.size;
    var bitIdx = 0;
    var totalBits = codewords.length * 8;
    var upward = true;
    for (var col = size - 1; col >= 1; col -= 2) {
      if (col === 6) col -= 1; // Skip vertical timing pattern
      for (var step = 0; step < size; step += 1) {
        var row = upward ? size - 1 - step : step;
        for (var dx = 0; dx < 2; dx += 1) {
          var c = col - dx;
          if (!m.isFunc[row][c]) {
            var dark = 0;
            if (bitIdx < totalBits) {
              dark = (codewords[bitIdx >>> 3] >>> (7 - (bitIdx & 7))) & 1;
              bitIdx += 1;
            }
            m.modules[row][c] = dark;
          }
        }
      }
      upward = !upward;
    }
  }

  function maskBit(pattern, r, c) {
    switch (pattern) {
      case 0: return (r + c) % 2 === 0;
      case 1: return r % 2 === 0;
      case 2: return c % 3 === 0;
      case 3: return (r + c) % 3 === 0;
      case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
      case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
      case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
      case 7: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
      default: return false;
    }
  }

  function cloneMatrix(m) {
    var copy = createMatrix(m.size);
    for (var r = 0; r < m.size; r += 1) {
      copy.modules[r].set(m.modules[r]);
      copy.isFunc[r].set(m.isFunc[r]);
    }
    return copy;
  }

  function applyMask(m, pattern) {
    var size = m.size;
    for (var r = 0; r < size; r += 1) {
      for (var c = 0; c < size; c += 1) {
        if (!m.isFunc[r][c] && maskBit(pattern, r, c)) {
          m.modules[r][c] ^= 1;
        }
      }
    }
  }

  function scoreLine(arr, size) {
    var pen = 0;
    var runColor = arr[0];
    var runLen = 1;
    for (var i = 1; i < size; i += 1) {
      if (arr[i] === runColor) {
        runLen += 1;
      } else {
        if (runLen >= 5) pen += 3 + (runLen - 5);
        runColor = arr[i];
        runLen = 1;
      }
    }
    if (runLen >= 5) pen += 3 + (runLen - 5);

    // Finder-like pattern 1:1:3:1:1 with 4 white on either side
    for (var j = 0; j <= size - 11; j += 1) {
      var a = arr[j] === 1 && arr[j + 1] === 0 && arr[j + 2] === 1 && arr[j + 3] === 1 && arr[j + 4] === 1 &&
              arr[j + 5] === 0 && arr[j + 6] === 1 && arr[j + 7] === 0 && arr[j + 8] === 0 && arr[j + 9] === 0 && arr[j + 10] === 0;
      var b = arr[j] === 0 && arr[j + 1] === 0 && arr[j + 2] === 0 && arr[j + 3] === 0 && arr[j + 4] === 1 &&
              arr[j + 5] === 0 && arr[j + 6] === 1 && arr[j + 7] === 1 && arr[j + 8] === 1 && arr[j + 9] === 0 && arr[j + 10] === 1;
      if (a || b) pen += 40;
    }
    return pen;
  }

  function computePenalty(m) {
    var size = m.size;
    var pen = 0;
    var colBuf = new Uint8Array(size);
    var r;
    var c;
    var darkCount = 0;

    for (r = 0; r < size; r += 1) {
      pen += scoreLine(m.modules[r], size);
      for (c = 0; c < size; c += 1) {
        if (m.modules[r][c]) darkCount += 1;
      }
    }
    for (c = 0; c < size; c += 1) {
      for (r = 0; r < size; r += 1) colBuf[r] = m.modules[r][c];
      pen += scoreLine(colBuf, size);
    }

    // Rule 2: 2x2 blocks
    for (r = 0; r < size - 1; r += 1) {
      for (c = 0; c < size - 1; c += 1) {
        var v = m.modules[r][c];
        if (v === m.modules[r][c + 1] && v === m.modules[r + 1][c] && v === m.modules[r + 1][c + 1]) {
          pen += 3;
        }
      }
    }

    // Rule 4: dark/light balance
    var pct = (darkCount * 100) / (size * size);
    var k = Math.floor(Math.abs(pct - 50) / 5);
    pen += k * 10;
    return pen;
  }

  function encode(text) {
    var bytes = toUtf8Bytes(text);
    var version = pickVersion(bytes.length);
    var size = version * 4 + 17;
    var base = createMatrix(size);
    placeFunctionPatterns(base, version);
    var codewords = encodeDataAndEC(bytes, version);
    placeDataBits(base, codewords);

    var bestMask = 0;
    var bestPenalty = Infinity;
    var bestMatrix = null;
    for (var mask = 0; mask < 8; mask += 1) {
      var candidate = cloneMatrix(base);
      applyMask(candidate, mask);
      drawFormatInfo(candidate, mask);
      var penalty = computePenalty(candidate);
      if (penalty < bestPenalty) {
        bestPenalty = penalty;
        bestMask = mask;
        bestMatrix = candidate;
      }
    }

    return {
      version: version,
      size: size,
      mask: bestMask,
      modules: bestMatrix.modules
    };
  }

  function toSVG(text, opts) {
    var options = opts || {};
    var margin = typeof options.margin === 'number' ? options.margin : 4;
    var pxSize = typeof options.size === 'number' ? options.size : 196;
    var darkColor = options.darkColor || '#000000';
    var lightColor = options.lightColor || '#FFFFFF';
    var qr = encode(text);
    var total = qr.size + margin * 2;
    var parts = [];
    for (var r = 0; r < qr.size; r += 1) {
      var row = qr.modules[r];
      var runStart = -1;
      for (var c = 0; c <= qr.size; c += 1) {
        var on = c < qr.size && row[c] === 1;
        if (on && runStart === -1) {
          runStart = c;
        } else if (!on && runStart !== -1) {
          var len = c - runStart;
          parts.push('M' + (runStart + margin) + ',' + (r + margin) + 'h' + len + 'v1h-' + len + 'z');
          runStart = -1;
        }
      }
    }
    return '<svg xmlns="http://www.w3.org/2000/svg" width="' + pxSize + '" height="' + pxSize +
      '" viewBox="0 0 ' + total + ' ' + total + '" shape-rendering="crispEdges" role="img" aria-label="Pairing QR code">' +
      '<rect width="' + total + '" height="' + total + '" fill="' + lightColor + '"/>' +
      '<path d="' + parts.join('') + '" fill="' + darkColor + '"/></svg>';
  }

  var api = {
    encode: encode,
    toSVG: toSVG
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.PingAlertQR = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
