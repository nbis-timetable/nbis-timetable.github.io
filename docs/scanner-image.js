// Work on the rectified RGBA buffer. The bundled Leptonica reader accepts
// binary grayscale (P5 PGM), so no per-cell canvas or PNG encoding is needed.
// Inspect the container before asking the browser to allocate a decoded bitmap.
// A JPEG can have long EXIF or ICC segments. Skip them by length, without
// scanning their contents for a thumbnail's frame marker.
export function photoDimensions(bytes,type){
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  if(type==='image/png' && bytes.length>=24 && view.getUint32(12)===0x49484452)
    return [view.getUint32(16),view.getUint32(20)];
  if(type==='image/webp' && bytes.length>=30){
    switch(view.getUint32(12)){
      case 0x56503858: // VP8X canvas fields are 24-bit, little endian.
        return [24,27].map(i=>1+view.getUint16(i,true)+65536*bytes[i+2]);
      case 0x5650384c: { // VP8L
        if(bytes[20]!==0x2f)return;
        const packed=view.getUint32(21,true);
        return [1+(packed&16383),1+((packed>>>14)&16383)];
      }
      case 0x56503820: // VP8 key frame
        if(bytes[23]===157 && bytes[24]===1 && bytes[25]===42)
          return [view.getUint16(26,true)&16383,view.getUint16(28,true)&16383];
    }
  }
  if(type==='image/jpeg'){
    let i=2;
    while(i<bytes.length && bytes[i]===255){
      while(bytes[i]===255)i++;
      const marker=bytes[i++];
      if(marker===0xda || marker===0xd9 || i+2>bytes.length)return;
      const length=view.getUint16(i);
      if(length<2)return;
      if(marker>=0xc0 && marker<=0xcf && ![0xc4,0xc8,0xcc].includes(marker)){
        if(length>=7 && i+7<=bytes.length)return [view.getUint16(i+5),view.getUint16(i+3)];
        return;
      }
      i+=length;
    }
  }
}

function quantile(bins,count,fraction) {
  const target=Math.max(1,Math.ceil(count*fraction));
  let sum=0;
  for(let i=0;i<256;i++)if((sum+=bins[i])>=target)return i;
  return 0;
}

// Digital exports can contain thousands of perfectly flat empty cells.
// Test for an exact match before allocating any per-crop buffers.
function uniformColor({data,width:stride},left,top,width,height){
  const start=4*(top*stride+left);
  const r=data[start],g=data[start+1],b=data[start+2];
  for(let y=0;y<height;y++){
    let k=start+4*y*stride;
    for(let x=0;x<width;x++,k+=4){
      if(data[k]!==r||data[k+1]!==g||data[k+2]!==b)return null;
    }
  }
  return [r,g,b];
}

const encoder=new TextEncoder();
const border=10;
// Preserve the first pass, including its PGM header. Reinforce faint strokes
// in small times or lighten midtones between touching class characters.
export function adjustInk(cell,darken){
  const {im}=cell,bytes=im.bytes.slice();
  const pixels=bytes.subarray(bytes.length-im.pixels.length);
  for(let i=0;i<pixels.length;i++)pixels[i]=darken?
    Math.max(0,255-(255-pixels[i])*1.3):Math.min(255,pixels[i]*1.6);
  return {...cell,im:{...im,bytes,pixels}};
}

// Tiny JPEGs can break individual subscript digits into multiple components.
// Look for a vertical gutter between the class and the lower line of print.
// For short, single-baseline labels, isolate just the final letter instead.
export function splitLabel({im},subscript){
  const {width:w,height:h,pixels}=im;
  const height=h-2*border;
  const spans=[];
  for(let x=border;x<w-border;x++){
    let top=h,bottom=-1;
    for(let y=border;y<h-border;y++)if(pixels[y*w+x]<120){
      top=Math.min(top,y);
      bottom=y;
    }
    if(bottom<0)continue;
    const last=spans.at(-1);
    if(last && x===last.end){
      last.end++;
      last.top=Math.min(top,last.top);
      last.bottom=Math.max(bottom,last.bottom);
    }else spans.push({start:x,end:x+1,top,bottom});
  }
  if(spans.length<2)return;
  const piece=(x,y,width,height)=>({im:scaleCrop(im,[x,y,width,height]),blank:false});
  const end=w-border;
  if(!subscript){
    const last=spans.at(-1);
    if(spans.length>3 || last.bottom-last.top<height*.65 || last.start-border<height*.36 ||
      end-last.start>height*1.3 || end-last.start<height*.32)return;
    return [piece(border,border,last.start-border,height),piece(last.start,border,end-last.start,height)];
  }
  for(let i=1;i<spans.length;i++){
    const gap=spans[i].start-spans[i-1].end;
    if(gap<height*.2 || spans[i].start-border<height || end-spans[i].start<height*.5)continue;
    const tail=spans.slice(i);
    if(tail.some(s=>s.top<border+.30*height) || !tail.some(s=>s.bottom>border+.82*height))continue;
    const x=spans[i-1].end+Math.floor(gap/2),y=border+Math.round(height*.35);
    const bottom=Math.max(...spans.slice(0,i).map(s=>s.bottom));
    return [piece(border,border,x-border,bottom-border+1),piece(x,y,end-x,h-border-y)];
  }
}

export function scaleCrop(image,[left,top,w,h],turn=false,target=49) {
  const across=turn?h:w,down=turn?w:h;
  const scale=Math.min(5,Math.max(1,target/down),1000/across,600/down);
  const nx=Math.max(1,Math.round(w*scale)),ny=Math.max(1,Math.round(h*scale));
  const width=(turn?ny:nx)+20,height=(turn?nx:ny)+20;
  const header=encoder.encode('P5\n'+width+' '+height+'\n255\n');
  const bytes=new Uint8Array(header.length+width*height);
  bytes.set(header);
  const pixels=bytes.subarray(header.length);
  pixels.fill(255);
  // Interpolate within the crop, keeping a clean ten-pixel border even
  // when a small room number touches the class code.
  const src=image.pixels,stride=image.width;
  for(let y=0;y<ny;y++){
    const sy=Math.min(h-1,Math.max(0,(y+.5)*h/ny-.5)),y0=Math.floor(sy),fy=sy-y0;
    const a=(top+y0)*stride+left,b=y0+1<h?a+stride:a;
    for(let x=0;x<nx;x++){
      const sx=Math.min(w-1,Math.max(0,(x+.5)*w/nx-.5)),x0=Math.floor(sx),fx=sx-x0;
      const x1=Math.min(w-1,x0+1);
      const at=turn?(10+x)*width+9+ny-y:(10+y)*width+10+x;
      pixels[at]=Math.round((1-fy)*((1-fx)*src[a+x0]+fx*src[a+x1])+fy*((1-fx)*src[b+x0]+fx*src[b+x1]));
    }
  }
  return {width,height,bytes,pixels};
}

// Correct gradual lighting changes using opposite paper margins. The median
// resists a few letters and thin rules better than an average intensity.
export function normalized(image,[x,y,w,h],orientation='horizontal') {
  const left=Math.max(0,Math.round(x)),top=Math.max(0,Math.round(y));
  const width=Math.min(image.width,Math.round(x+w))-left;
  const height=Math.min(image.height,Math.round(y+h))-top;
  if(width<2||height<2)return {blank:true,weak:true,rgb:[255,255,255]};
  const solid=uniformColor(image,left,top,width,height);
  if(solid)return {blank:true,weak:.299*solid[0]+.587*solid[1]+.114*solid[2]<110,rgb:solid};
  const count=width*height,gray=new Uint8Array(count);
  const [red,green,blue,lum,l,r,t,b]=Array.from({length:8},()=>new Uint32Array(256));
  const sw=Math.ceil(width/4),sh=Math.ceil(height/4),data=image.data;
  for(let j=0;j<height;j++){
    let k=((j+top)*image.width+left)*4;
    for(let i=0;i<width;i++,k+=4){
      const v=(77*data[k]+150*data[k+1]+29*data[k+2]+128)>>8;
      gray[j*width+i]=v;
      red[data[k]]++;green[data[k+1]]++;blue[data[k+2]]++;lum[v]++;
      if(i<sw)l[v]++;
      if(i>=width-sw)r[v]++;
      if(j<sh)t[v]++;
      if(j>=height-sh)b[v]++;
    }
  }
  const rgb=[red,green,blue].map(c=>quantile(c,count,.5));
  const bg=quantile(lum,count,.5);
  const invert=bg<112 && quantile(lum,count,.995)>bg+32;
  const horizontal=quantile(r,sw*height,.5)-quantile(l,sw*height,.5);
  const vertical=quantile(b,sh*width,.5)-quantile(t,sh*width,.5);
  const dx=Math.abs(horizontal)>8?horizontal/(width-sw):0;
  const dy=Math.abs(vertical)>8?vertical/(height-sh):0;
  const contrast=new Uint32Array(256);
  for(let j=0;j<height;j++){
    const base=bg+dy*(j-(height-1)/2)-dx*(width-1)/2;
    for(let i=0;i<width;i++){
      const at=j*width+i,delta=Math.round(base+dx*i)-gray[at];
      gray[at]=Math.min(255,Math.max(0,invert?-delta:delta));
      contrast[gray[at]]++;
    }
  }
  // Adapt the ink cutoff to both the local noise floor and faint text.
  const peak=quantile(contrast,count,.995);
  const noise=quantile(contrast,count,.65);
  const threshold=Math.round(Math.max(12,Math.min(55,peak*.3),Math.min(34,3*noise+4)));
  const col=new Uint32Array(width),row=new Uint32Array(height);
  let candidates=0;
  for(let j=0;j<height;j++)for(let i=0;i<width;i++){
    if(gray[j*width+i]>=threshold){col[i]++;row[j]++;candidates++;}
  }
  const dark=bg<110;
  if(!candidates)return {blank:true,weak:dark||peak>=8,rgb};
  let minX=width,minY=height,maxX=-1,maxY=-1,ink=0;
  contrast.fill(0);
  for(let j=0;j<height;j++){
    const rule=(j<height*.20||j>=height*.80)&&row[j]>width*.64;
    // Count only retained ink for line detection. A vertical border can
    // otherwise fill the gap between two lines of a wrapped subject.
    row[j]=0;
    for(let i=0;i<width;i++){
      const at=j*width+i,v=gray[at];
      if(rule || (i<width*.10||i>=width*.90)&&col[i]>height*.72){gray[at]=0;continue;}
      if(v<threshold)continue;
      // Isolated hot pixels and JPEG speckles should not enlarge the text box.
      if(!(i>0&&gray[at-1]>=threshold || i+1<width&&gray[at+1]>=threshold ||
           j>0&&gray[at-width]>=threshold || j+1<height&&gray[at+width]>=threshold)){
        gray[at]=0;continue;
      }
      minX=Math.min(minX,i);minY=Math.min(minY,j);
      maxX=Math.max(maxX,i);maxY=Math.max(maxY,j);
      contrast[v]++;row[j]++;ink++;
    }
  }
  const minInk=Math.max(3,Math.min(16,Math.round(count*.0005)));
  if(ink<minInk)return {blank:true,weak:dark||ink>0,rgb};
  const tw=maxX-minX+1,th=maxY-minY+1;
  // A lone row or column of ink can be a clipped grid line. It cannot
  // resolve a character. Keep it in review instead of trusting it as empty.
  if(tw===1 || th===1)return {blank:true,weak:true,rgb};
  const turn=orientation==='vertical'||orientation==='auto'&&th>tw*1.2;
  const paper=threshold*.56,black=Math.max(threshold+4,quantile(contrast,ink,.75)*.8);
  const gain=255/(black-paper);
  for(let j=minY;j<=maxY;j++)for(let i=minX;i<=maxX;i++){
    const at=j*width+i;
    gray[at]=Math.round(Math.min(255,Math.max(0,255-(gray[at]-paper)*gain)));
  }
  // A clear gap through the middle of the ink box suggests a wrapped
  // subject or name. Ignore gaps near the top, such as dots on letters.
  let gap=0,multiline=false;
  for(let j=minY+Math.floor(th*.3);j<=minY+th*.7;j++){
    gap=row[j]?0:gap+1;
    if(gap>=Math.max(2,th*.07))multiline=true;
  }
  const im=scaleCrop({width,pixels:gray},[minX,minY,tw,th],turn,multiline&&!turn?90:49);
  return {blank:false,weak:dark||ink<minInk*3||Math.min(tw,th)<4||black<24,
    inkHeight:turn?tw:th,small:(turn?tw:th)<18,multiline,im,rgb,turn};
}
