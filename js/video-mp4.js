(() => {
  'use strict';
  const text = new TextEncoder();
  // All supported frame rates divide this timescale exactly.
  const timescale = 90000;
  const zeros = length => new Uint8Array(length);
  function words(values) {
    const bytes = zeros(values.length * 4);
    const view = new DataView(bytes.buffer);
    values.forEach((value, i) => view.setUint32(i * 4, value));
    return bytes;
  }
  const u32 = (...values) => words(values);
  function u16(...values) {
    const bytes = zeros(values.length * 2);
    const view = new DataView(bytes.buffer);
    values.forEach((value, i) => view.setUint16(i * 2, value));
    return bytes;
  }
  function box(type, ...parts) {
    const bytes = zeros(8 + parts.reduce((size, part) => size + part.length, 0));
    new DataView(bytes.buffer).setUint32(0, bytes.length);
    bytes.set(text.encode(type), 4);
    let offset = 8;
    for (const part of parts) { bytes.set(part, offset); offset += part.length; }
    return bytes;
  }
  const fullBox = (type, versionAndFlags, ...parts) => box(type, u32(versionAndFlags), ...parts);
  const matrix = u32(0x10000,0,0, 0,0x10000,0, 0,0,0x40000000);

  // The software encoder emits one constant-duration video track. Reuse our
  // timestamp table when a custom timeline ends partway through its final frame.
  window.finishSoftwareMp4 = function(bytes, canvas, totalUs, fps) {
    if (totalUs * fps % 1000000 === 0) return new Blob([bytes], {type:'video/mp4'});
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const read = offset => view.getUint32(offset);
    const root = {start:0, end:bytes.length};
    function find(parent, type, skip=0) {
      for (let p=parent.start+skip; p+8<=parent.end;) {
        const size=read(p) || parent.end-p;
        if (size<8 || size>parent.end-p) break;
        if (String.fromCharCode(...bytes.subarray(p+4,p+8))===type) return {start:p+8, end:p+size};
        p+=size;
      }
      return null;
    }
    const stbl=['moov','trak','mdia','minf','stbl'].reduce((parent,type)=>parent && find(parent,type),root);
    if (!stbl) throw new Error('无法读取软件编码器的视频轨道。');
    const entry=find(find(stbl,'stsd'),'avc1',8);
    const avcc=find(entry,'avcC',78);
    const sizes=find(stbl,'stsz').start, chunks=find(stbl,'stsc').start;
    const offsets=find(stbl,'stco') || find(stbl,'co64');
    const wide=String.fromCharCode(...bytes.subarray(offsets.start-4,offsets.start))==='co64';
    const sync=find(stbl,'stss');
    const keyframes=sync && new Set(Array.from({length:read(sync.start+4)},(_,i)=>read(sync.start+8+4*i)));
    const count=read(sizes+8), fixed=read(sizes+4);
    if (count!==Math.ceil(totalUs*fps/1000000)) throw new Error('软件编码器输出的帧数不完整。');
    const track=window.createLineupMP4Track(canvas,totalUs,count,fps);
    const config={description:bytes.subarray(avcc.start,avcc.end)};
    let i=0, run=0;
    for (let c=0;c<read(offsets.start+4);c++) {
      if (run+1<read(chunks+4) && read(chunks+8+12*(run+1))===c+1) run++;
      const pos=offsets.start+8+c*(wide?8:4);
      let offset=wide ? Number(view.getBigUint64(pos)) : read(pos);
      const perChunk=read(chunks+12+12*run);
      for (let j=0;j<perChunk && i<count;j++,i++) {
        const size=fixed || read(sizes+12+i*4);
        track.write(bytes.subarray(offset,offset+size),Math.round(i*1000000/fps),!sync || keyframes.has(i+1),i===0?config:undefined);
        offset+=size;
      }
    }
    return track.finish();
  };

  function sampleEntry(width, height, description, color = {}) {
    const codes = {bt709:1, bt470bg:5, smpte170m:6, linear:8, 'iec61966-2-1':13, 'bt2020-ncl':9};
    const primaries = codes[color.primaries] ?? 2;
    const transfer = codes[color.transfer] ?? 2;
    const matrixId = codes[color.matrix] ?? 2;
    const fullRange = color.fullRange ? 1 : 0;
    if (!description || description[0] !== 1 || description.length < 7)
      throw new Error('浏览器未提供 MP4 所需的 H.264 解码参数。');
    const config = box('avcC', description);
    const colorBox = box('colr',text.encode('nclx'),u16(primaries,transfer,matrixId),Uint8Array.of(fullRange << 7));
    return box('avc1', zeros(6),u16(1),zeros(16),u16(width,height),
      u32(0x480000,0x480000,0),u16(1),zeros(32),u16(24,0xffff),config,colorBox);
  }

  // One video track with a single contiguous chunk. Samples arrive in decode
  // and presentation order from the requested low-latency encoder configuration.
  window.createLineupMP4Track = function(canvas, totalUs, frameCount, fps) {
    const sizes = [], sync = [], blocks = [];
    let pending = [], payloadSize = 0, description;
    function write(data, timestamp, key, decoderConfig) {
      const index = sizes.length;
      if (index >= frameCount || timestamp !== Math.round(index * 1e6 / fps))
        throw new Error('MP4 编码器返回的帧顺序与演播时间轴不一致。');
      if (!index && !key) throw new Error('MP4 视频缺少起始关键帧。');
      if (decoderConfig?.description) {
        const bytes = new Uint8Array(decoderConfig.description);
        if (description && (bytes.length !== description.length || bytes.some((v,i) => v !== description[i])))
          throw new Error('编码器在导出途中更换了 MP4 解码参数。');
        description = bytes;
      }
      if (key) sync.push(index + 1);
      sizes.push(data.length);
      payloadSize += data.length;
      pending.push(data);
      if (pending.length === 150) { blocks.push(new Blob(pending)); pending = []; }
    }
    function finish(color) {
      if (sizes.length !== frameCount || !sizes.length) throw new Error('MP4 视频的帧数不完整。');
      if (pending.length) { blocks.push(new Blob(pending)); pending = []; }
      const ticks = Math.round(totalUs * timescale / 1e6);
      const frameTicks = timescale / fps;
      const finalTicks = Math.max(1, ticks - (frameCount - 1) * frameTicks);
      const runs = [];
      if (finalTicks === frameTicks) runs.push(frameCount, frameTicks);
      else {
        if (frameCount > 1) runs.push(frameCount - 1, frameTicks);
        runs.push(1, finalTicks);
      }
      const ftyp = box('ftyp',text.encode('isom'),u32(0x200),text.encode('isomiso2mp41'));
      const large = payloadSize + 8 > 0xffffffff;
      const mdatSize = payloadSize + (large ? 16 : 8);
      const mdatHeader = large ? [u32(1),text.encode('mdat'),u32(Math.floor(mdatSize / 2**32),mdatSize)]
                               : [u32(mdatSize),text.encode('mdat')];
      const {width,height} = canvas;
      const mvhd = fullBox('mvhd',0,u32(0,0,timescale,ticks,0x10000),u16(0x100),zeros(10),matrix,zeros(24),u32(2));
      const tkhd = fullBox('tkhd',7,u32(0,0,1,0,ticks),zeros(16),matrix,u32(width*65536,height*65536));
      const mdhd = fullBox('mdhd',0,u32(0,0,timescale,ticks),u16(0x55c4,0));
      const hdlr = fullBox('hdlr',0,u32(0),text.encode('vide'),zeros(12),text.encode('Video\0'));
      const vmhd = fullBox('vmhd',1,zeros(8));
      const dinf = box('dinf',fullBox('dref',0,u32(1),fullBox('url ',1)));
      const stsd = fullBox('stsd',0,u32(1),sampleEntry(width,height,description,color));
      const stts = fullBox('stts',0,u32(runs.length / 2),words(runs));
      const stss = fullBox('stss',0,u32(sync.length),words(sync));
      const stsc = fullBox('stsc',0,u32(1,1,frameCount,1));
      const stsz = fullBox('stsz',0,u32(0,frameCount),words(sizes));
      const stco = fullBox('stco',0,u32(1,0));
      const stbl = box('stbl',stsd,stts,stss,stsc,stsz,stco);
      const mdia = box('mdia',mdhd,hdlr,box('minf',vmhd,dinf,stbl));
      const moov = box('moov',mvhd,box('trak',tkhd,mdia));
      // stco is the last box in moov; patch its only chunk offset after sizing.
      const dataOffset = ftyp.length + moov.length + (large ? 16 : 8);
      new DataView(moov.buffer).setUint32(moov.length - 4, dataOffset);
      return new Blob([ftyp,moov,...mdatHeader,...blocks],{type:'video/mp4'});
    }
    return {write,finish};
  };
})();
