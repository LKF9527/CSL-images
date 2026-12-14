(() => {
  'use strict';

  const text = new TextEncoder();

  function uint(value, width = 1) {
    while (value >= 256 ** width) width++;
    const bytes = new Uint8Array(width);
    for (let i = width - 1; i >= 0; i--) {
      bytes[i] = value % 256;
      value = Math.floor(value / 256);
    }
    return bytes;
  }

  function join(...parts) {
    const data = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    let offset = 0;
    for (const part of parts) {
      data.set(part, offset);
      offset += part.length;
    }
    return data;
  }

  function elementHeader(id, size) {
    let width = 1;
    // An all-ones EBML size denotes an unknown size and is reserved.
    while (size >= 2 ** (width * 7) - 1) width++;
    const encodedSize = uint(size, width);
    encodedSize[0] |= 1 << (8 - width);
    return join(uint(id), encodedSize);
  }

  function element(id, ...parts) {
    const size = parts.reduce((n, p) => n + p.length, 0);
    return join(elementHeader(id, size), ...parts);
  }

  function unsigned(id, value, width) { return element(id, uint(value, width)); }
  function string(id, value) { return element(id, text.encode(value)); }

  // Keep completed clusters as Blobs so wrapping the final Segment does not
  // require a second contiguous allocation the size of the entire video.
  function webmTrack(canvas, codecId, totalUs, frameCount, fps) {
    const clusters = [];
    let parts = [], clusterTime = 0, bytes = 0, written = 0;
    const startUs = index => Math.round(index * 1e6 / fps);

    function finishCluster() {
      if (!parts.length) return;
      const blob = new Blob([elementHeader(0x1f43b675, bytes), ...parts]);
      clusters.push({time:clusterTime, blob});
      parts = [];
    }

    function write(data, timestamp, key) {
      if (written >= frameCount || timestamp !== startUs(written)) {
        throw new Error('编码器返回的帧时间与演播时间轴不一致。');
      }
      const time = Math.round(timestamp / 1000);
      if (!written || (key && time - clusterTime >= 1950)) {
        if (!key) throw new Error('视频缺少起始关键帧。');
        finishCluster();
        clusterTime = time;
        parts = [unsigned(0xe7, time)];
        bytes = parts[0].length;
      }
      const relative = time - clusterTime;
      if (relative > 32767) throw new Error('编码器未能在规定时间内生成关键帧。');
      const last = written === frameCount - 1;
      let prefix, suffix = new Uint8Array();
      const block = Uint8Array.of(0x81, relative >> 8, relative & 255, !last && key ? 0x80 : 0);
      if (last) {
        if (!key) throw new Error('视频缺少末尾关键帧。');
        // A partial final frame ends at the configured scene boundary.
        suffix = unsigned(0x9b, Math.max(1, Math.round(totalUs / 1000) - time));
        const blockHeader = elementHeader(0xa1, 4 + data.length);
        prefix = join(elementHeader(0xa0, blockHeader.length + 4 + data.length + suffix.length), blockHeader, block);
      } else {
        prefix = join(elementHeader(0xa3, 4 + data.length), block);
      }
      parts.push(prefix, data, suffix);
      bytes += prefix.length + data.length + suffix.length;
      written++;
    }

    function finish(colorSpace) {
      if (written !== frameCount) throw new Error('编码器未输出全部画面。');
      finishCluster();
      const header = element(0x1a45dfa3, unsigned(0x4286, 1), unsigned(0x42f7, 1),
        unsigned(0x42f2, 4), unsigned(0x42f3, 8), string(0x4282, 'webm'), unsigned(0x4287, 4), unsigned(0x4285, 2));
      const duration = new Uint8Array(8);
      new DataView(duration.buffer).setFloat64(0, totalUs / 1000);
      const info = element(0x1549a966, unsigned(0x2ad7b1, 1000000), string(0x4d80, 'Lineup Studio'),
        string(0x5741, 'Lineup Studio'), element(0x4489, duration));
      let color = new Uint8Array();
      if (colorSpace) {
        const common = {bt709:1, bt470bg:5, smpte170m:6};
        const matrices = {...common, rgb:0, 'bt2020-ncl':9};
        const transfers = {...common, 'iec61966-2-1':13, linear:8};
        color = element(0x55b0, unsigned(0x55b1, matrices[colorSpace.matrix] ?? 2),
          unsigned(0x55ba, transfers[colorSpace.transfer] ?? 2), unsigned(0x55bb, common[colorSpace.primaries] ?? 2),
          unsigned(0x55b9, colorSpace.fullRange == null ? 0 : colorSpace.fullRange ? 2 : 1));
      }
      const track = element(0xae, unsigned(0xd7, 1), unsigned(0x73c5, 1), unsigned(0x83, 1),
        unsigned(0x9c, 0), string(0x86, codecId), unsigned(0x23e383, Math.round(1e9 / fps)),
        element(0xe0, unsigned(0xb0, canvas.width), unsigned(0xba, canvas.height), color));
      const tracks = element(0x1654ae6b, track);
      function seek(id, position) {
        return element(0x4dbb, element(0x53ab, uint(id)), unsigned(0x53ac, position, 8));
      }
      const seekLength = element(0x114d9b74, seek(0x1549a966, 0), seek(0x1654ae6b, 0), seek(0x1c53bb6b, 0)).length;
      const cuesAt = seekLength + info.length + tracks.length;
      const seekHead = element(0x114d9b74, seek(0x1549a966, seekLength),
        seek(0x1654ae6b, seekLength + info.length), seek(0x1c53bb6b, cuesAt));
      function cuesAtOffset(offset) {
        return element(0x1c53bb6b, ...clusters.map(({time, blob}) => {
          const cue = element(0xbb, unsigned(0xb3, time), element(0xb7, unsigned(0xf7, 1), unsigned(0xf1, offset, 8)));
          offset += blob.size;
          return cue;
        }));
      }
      const cues = cuesAtOffset(cuesAt + cuesAtOffset(0).length);
      const segmentSize = cuesAt + cues.length + clusters.reduce((n, c) => n + c.blob.size, 0);
      return new Blob([header, elementHeader(0x18538067, segmentSize), seekHead, info, tracks,
        cues, ...clusters.map(c => c.blob)], {type:'video/webm'});
    }
    return {write, finish};
  }

  function checkCancel(signal) {
    if (signal?.aborted) throw new DOMException('已取消视频导出。', 'AbortError');
  }
  class CodecFailure extends Error {}

  async function useWebCodecs(options, format, track) {
    const {painter, signal, frameCount, fps, frames} = options;
    let encoder, failure, colorSpace;
    try {
      encoder = new VideoEncoder({
        output(chunk, metadata) {
          if (failure) return;
          try {
            colorSpace ??= metadata?.decoderConfig?.colorSpace;
            const data = new Uint8Array(chunk.byteLength);
            chunk.copyTo(data);
            track.write(data, chunk.timestamp, chunk.type === 'key', metadata?.decoderConfig);
          } catch (error) { failure = error; }
        },
        error(error) { failure = error; }
      });
      encoder.configure(format);
    } catch (error) {
      if (encoder && encoder.state !== 'closed') encoder.close();
      throw new CodecFailure(error.message);
    }
    const close = () => { if (encoder.state !== 'closed') encoder.close(); };
    signal?.addEventListener('abort', close, {once:true});
    try {
      await frames(async (i, timestamp, duration) => {
        try {
          if (failure) throw failure;
          const frame = new VideoFrame(painter.canvas, {timestamp, duration});
          try { encoder.encode(frame, {keyFrame:i % (2 * fps) === 0 || i === frameCount - 1}); }
          finally { frame.close(); }
          if (encoder.encodeQueueSize >= 8) await encoder.flush();
          if (failure) throw failure;
        } catch (error) {
          checkCancel(signal);
          throw new CodecFailure(error.message);
        }
      });
      try {
        await encoder.flush();
        if (failure) throw failure;
        return track.finish(colorSpace);
      } catch (error) {
        checkCancel(signal);
        throw new CodecFailure(error.message);
      }
    } finally {
      signal?.removeEventListener('abort', close);
      close();
    }
  }

  // A browser with a lossy WebP encoder can also produce independent VP8
  // video frames directly. This path works without WebCodecs on plain HTTP.
  async function vp8Picture(canvas) {
    const blob = canvas.convertToBlob
      ? await canvas.convertToBlob({type:'image/webp',quality:.84})
      : await new Promise(resolve => canvas.toBlob(resolve, 'image/webp', .84));
    if (blob?.type === 'image/webp') {
      const bytes = new Uint8Array(await blob.arrayBuffer());
      const view = new DataView(bytes.buffer);
      // RIFF stores each chunk's size little-endian and pads odd sizes.
      for (let p = 12; p + 8 <= bytes.length;) {
        const size = view.getUint32(p + 4, true);
        if (p + 8 + size > bytes.length) break;
        if (view.getUint32(p) === 0x56503820) return bytes.subarray(p + 8, p + 8 + size);
        p += 8 + size + (size % 2);
      }
    }
    throw new Error('当前浏览器无法在本机编码 WebM 视频，请用新版 Chrome 或 Edge 打开此页面。');
  }

  function codecCandidates(container, canvas, fps) {
    const pixels = canvas.width * canvas.height;
    const pixelsPerSecond = pixels * fps;
    const vp9Level = pixelsPerSecond <= 36864000 && pixels <= 983040 ? 31 :
                     pixelsPerSecond <= 83558400 ? 40 : 41;
    const vp9 = 'vp09.00.' + vp9Level + '.08';
    if (container === 'webm') return [vp9, 'vp8'];
    const blocks = Math.ceil(canvas.width / 16) * Math.ceil(canvas.height / 16);
    const rate = blocks * fps;
    let level = '2a'; // AVC 4.2: up to 1080p60.
    if (blocks <= 3600 && rate <= 108000) level = '1f';
    else if (blocks <= 5120 && rate <= 216000) level = '20';
    else if (blocks <= 8192 && rate <= 245760) level = '28';
    return ['avc1.4200'+level, 'avc1.4d00'+level];
  }

  async function encodeLineupVideo({painter, duration, format = 'webm', fps = 30, signal, onProgress = () => {}}) {
    checkCancel(signal);
    if (!['mp4','webm'].includes(format)) throw new Error('请选择 MP4 或 WebM 视频格式。');
    if (![24,25,30,50,60].includes(fps)) throw new Error('不支持此导出帧率。');
    const totalUs = Math.round(duration * 1e6);
    if (!Number.isSafeInteger(totalUs) || totalUs <= 0) throw new Error('视频时长无效。');
    const frameCount = Math.ceil(totalUs * fps / 1e6);
    async function frames(encode) {
      let lastYield = performance.now();
      onProgress(0);
      for (let i = 0; i < frameCount; i++) {
        checkCancel(signal);
        const timestamp = Math.round(i * 1e6 / fps);
        const end = Math.min(totalUs, Math.round((i + 1) * 1e6 / fps));
        await painter.draw(timestamp / 1e6);
        checkCancel(signal);
        await encode(i, timestamp, end - timestamp);
        if (performance.now() - lastYield >= 70) {
          onProgress(.99 * (i + 1) / frameCount);
          if (globalThis.scheduler?.yield) await scheduler.yield();
          else await new Promise(resolve => setTimeout(resolve, 0));
          lastYield = performance.now();
        }
      }
    }
    let blob, codecLabel;
    const canvas = painter.canvas;
    const bitrate = Math.round(6e6 * canvas.width * canvas.height / (1280*720) * Math.sqrt(fps / 30));
    if (typeof VideoEncoder === 'function' && typeof VideoFrame === 'function') {
      for (const codec of codecCandidates(format, canvas, fps)) {
        checkCancel(signal);
        const avc = codec.startsWith('avc1.');
        const settings = {codec, width:canvas.width, height:canvas.height, framerate:fps, bitrate,
          latencyMode:format === 'mp4' ? 'realtime' : 'quality'};
        if (avc) settings.avc = {format:'avc'};
        let supported = false;
        try { supported = (await VideoEncoder.isConfigSupported(settings)).supported; } catch {}
        if (!supported) continue;
        const track = format === 'mp4'
          ? window.createLineupMP4Track(canvas,totalUs,frameCount,fps)
          : webmTrack(canvas,codec === 'vp8' ? 'V_VP8' : 'V_VP9',totalUs,frameCount,fps);
        try {
          blob = await useWebCodecs({painter, signal, frameCount, fps, frames}, settings, track);
          codecLabel = avc ? 'H.264' : codec === 'vp8' ? 'VP8' : 'VP9';
          break;
        } catch (error) {
          if (!(error instanceof CodecFailure)) throw error;
        }
      }
    }
    if (!blob && format === 'mp4' && typeof window.encodeSoftwareAvc === 'function') {
      checkCancel(signal);
      blob = await window.encodeSoftwareAvc({painter,frames,bitrate,fps,signal,totalUs});
      codecLabel = 'H.264';
    }
    if (!blob) {
      checkCancel(signal);
      if (format === 'mp4') throw new Error('此浏览器无法按所选参数编码 MP4。请尝试较低分辨率或帧率，或用新版 Chrome、Edge 通过本地文件或 HTTPS 打开。也可选择 WebM。');
      const track = webmTrack(canvas, 'V_VP8', totalUs, frameCount, fps);
      await frames(async (_, timestamp) => {
        const data = await vp8Picture(painter.canvas);
        checkCancel(signal);
        track.write(data, timestamp, true);
      });
      blob = track.finish();
      codecLabel = 'VP8';
    }
    checkCancel(signal);
    onProgress(1);
    return {blob, extension:format, codecLabel};
  }
  window.encodeLineupVideo = encodeLineupVideo;
})();
