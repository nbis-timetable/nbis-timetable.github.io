// All coordinates refer to the oriented source image. A projective transform
// maps the four selected corners to the unit square, including rotated photos.
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const mean = a => a.reduce((s, n) => s + n, 0) / Math.max(1, a.length);
const median = a => a.slice().sort((a, b) => a - b)[Math.floor(a.length / 2)] || 0;
export function project(corners) {
  const [a,b,c,d] = corners;
  const dx1=b.x-c.x, dx2=d.x-c.x, dx3=a.x-b.x+c.x-d.x;
  const dy1=b.y-c.y, dy2=d.y-c.y, dy3=a.y-b.y+c.y-d.y;
  const den=dx1*dy2-dx2*dy1;
  if (!Number.isFinite(den)||Math.abs(den)<1) throw Error('Choose four distinct corners around the table.');
  const g=(dx3*dy2-dx2*dy3)/den, h=(dx1*dy3-dx3*dy1)/den;
  const x1=b.x-a.x+g*b.x, x2=d.x-a.x+h*d.x;
  const y1=b.y-a.y+g*b.y, y2=d.y-a.y+h*d.y;
  return (u,v) => ({x:(a.x+x1*u+x2*v)/(1+g*u+h*v), y:(a.y+y1*u+y2*v)/(1+g*u+h*v)});
}
export function makeCanvas(w,h) {
  const c=document.createElement('canvas');
  c.width=Math.max(1,Math.round(w)); c.height=Math.max(1,Math.round(h)); return c;
}
export function canvasData(c) {
  const {width,height}=c;
  const {data}=c.getContext('2d',{willReadFrequently:true}).getImageData(0,0,width,height);
  // Keep the original colors for curriculum detection. For geometric probes
  // on dark sheets only, treat light rules as dark on white.
  let dark=0,bright=0,count=0;
  for(let i=0;i<data.length;i+=4*Math.max(1,Math.floor(width*height/4096))){
    const v=lum(data[i],data[i+1],data[i+2]);
    if(v<80)dark++;
    if(v>160)bright++;
    count++;
  }
  return {data,width,height,inverted:dark>count*.7 && bright>count*.005};
}
const lum = (r,g,b) => .299*r+.587*g+.114*b;
function light(im,x,y) {
  const i=4*(clamp(Math.round(y),0,im.height-1)*im.width+clamp(Math.round(x),0,im.width-1));
  const v=lum(im.data[i],im.data[i+1],im.data[i+2]);
  return im.inverted?255-v:v;
}
// Compare a rule with the paper beside it. Absolute cutoffs lose gray lines
// and turn large areas in shadow into solid ink.
export function rulePixel(im,x,y,vertical,offset=4) {
  const dx=vertical?offset:0,dy=vertical?0:offset;
  const v=light(im,x,y);
  return v<235 && Math.max(light(im,x-dx,y-dy),light(im,x+dx,y+dy))-v>=20;
}
export function rectify(im,corners,maxWidth=1550,maxHeight=1950) {
  const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
  const w=(dist(corners[0],corners[1])+dist(corners[3],corners[2]))/2;
  const h=(dist(corners[0],corners[3])+dist(corners[1],corners[2]))/2;
  const k=Math.min(maxWidth/w,maxHeight/h,1.5),c=makeCanvas(w*k,h*k);
  const ctx=c.getContext('2d',{willReadFrequently:true}), dst=ctx.createImageData(c.width,c.height);
  const map=project(corners);
  for(let y=0;y<c.height;y++) for(let x=0;x<c.width;x++) {
    const p=map(x/(c.width-1||1),y/(c.height-1||1));
    const px=clamp(p.x,0,im.width-1),py=clamp(p.y,0,im.height-1);
    const l=Math.floor(px),t=Math.floor(py), r=Math.min(l+1,im.width-1),b=Math.min(t+1,im.height-1);
    const fx=px-l,fy=py-t, a0=(t*im.width+l)*4,a1=(t*im.width+r)*4,a2=(b*im.width+l)*4,a3=(b*im.width+r)*4;
    const out=(y*c.width+x)*4;
    for(let ch=0;ch<3;ch++) dst.data[out+ch]=
      (1-fy)*((1-fx)*im.data[a0+ch]+fx*im.data[a1+ch])+fy*((1-fx)*im.data[a2+ch]+fx*im.data[a3+ch]);
    dst.data[out+3]=255;
  }
  ctx.putImageData(dst,0,0);return c;
}
function runs(values,threshold,gap=2) {
  const out=[];
  for(let i=0;i<values.length;i++) {
    if(values[i]<threshold)continue;
    let end=i, peak=i;
    while(end+1<values.length && values[end+1]>=threshold) {end++; if(values[end]>values[peak])peak=end;}
    const center=Math.round((i+end)/2);
    if(out.length && center-out.at(-1).at<gap) {
      if(values[peak]>out.at(-1).strength)out[out.length-1]={at:center,strength:values[peak]};
    } else out.push({at:center,strength:values[peak]});
    i=end;
  }
  return out;
}
function probe(im,axis,at,reach) {
  const length=axis==='x'?im.width:im.height;
  const scores=new Float32Array(length);
  for(let i=0;i<length;i++) {
    let best=0;
    for(const slope of [-.09,0,.09]) {
      let hits=0,count=0;
      for(let j=-reach;j<=reach;j+=2) {
        const x=axis==='x'?i+j*slope:at+j,y=axis==='x'?at+j:i+j*slope;
        if(rulePixel(im,x,y,axis==='x',3))hits++;
        count++;
      }
      best=Math.max(best,hits/count);
    }
    scores[i]=best;
  }
  return runs(scores,.65,Math.max(3,Math.round(length*.002))).map(p=>p.at);
}
function rowBlock(lines,length) {
  let best=[];
  for(let start=0;start+5<lines.length;start++) {
    const seq=[lines[start]];
    let typical=lines[start+1]-lines[start];
    if(typical<length*.007||typical>length*.07)continue;
    for(let k=start+1;k<lines.length;k++) {
      const delta=lines[k]-seq.at(-1);
      if(delta<typical*.6)continue;
      if(delta>typical*1.7)break;
      seq.push(lines[k]);
      typical=.62*typical+.38*delta;
    }
    if(seq.length>best.length)best=seq;
  }
  return best;
}
function pickBand(lines,kind,width,cols) {
  if(kind==='teachers') {
    for(let i=0;i+3<lines.length;i++) {
      const a=lines[i+1]-lines[i], b=lines[i+2]-lines[i+1], c=lines[i+3]-lines[i+2];
      if(a>width*.012 && b>2*a && c>1.7*a && c<2*b && lines[i]<width*.5) return [lines[i],lines[i+3]];
    }
  } else {
    let best=null,bestScore=Infinity;
    for(let i=0;i+cols<lines.length;i++) {
      const group=lines.slice(i,i+cols+1), ds=group.slice(1).map((v,j)=>v-group[j]), m=mean(ds);
      if(m<width*.016) continue;
      const spread=mean(ds.map(d=>((d-m)/m)**2));
      const center=Math.abs((group[0]+group.at(-1))/width-1);
      const edge = (i===0 || i+cols===lines.length-1)?0:.006;
      const score=spread+.018*center+edge;
      if(score<bestScore){bestScore=score; best=[group[0],group.at(-1)];}
    }
    if(bestScore<.14)return best;
  }
  return null;
}
function dayBandFromHeader(im,good,cols,t,b) {
  const w=im.width;
  const mx=median(good.map(v=>v.x));
  const top=good.map(v=>[v.x,v.lines[0]]);
  const slopes=top.flatMap(([x,y],i)=>top.slice(i+1).map(([x2,y2])=>(y2-y)/(x2-x)));
  const slope=median(slopes),step=median(good.flatMap(v=>v.lines.slice(1).map((y,i)=>y-v.lines[i])));
  const yAt=(x,d)=>t+slope*(x-mx)+d;
  const midXs=probe(im,'x',(t+b)/2,8);
  const ds=midXs.slice(1).map((v,i)=>v-midXs[i]).filter(d=>d>w*.016 && d<w*.15);
  if(!ds.length || step<3)return null;
  const pitch=median(ds),votes=[];
  for(let d=-step*6;d<-step*1.6;d+=Math.max(1,step/7)) {
    const scores=Array.from({length:w},(_,x)=>{
      let count=0;
      for(let dy=-3;dy<=3;dy++){
        if(rulePixel(im,x,yAt(x,d)+dy,true,3))count++;
      }
      return count/7;
    });
    const points=runs(scores,.7,3).map(p=>p.at);
    for(let i=0;i<points.length;i++)for(let j=i+1;j<Math.min(i+4,points.length);j++){
      const a=points[i],z=points[j],ratio=(z-a)/(pitch*cols);
      if(ratio<.75 || ratio>1.26)continue;
      // Each day name spans a wide merged band between two tall rules.
      const centered=1-.30*Math.abs((a+z)/w-1);
      const score=centered*(1-Math.abs(1-ratio)*2)/(j-i);
      const bin=votes.find(v=>Math.abs(v.a-a)<5 && Math.abs(v.z-z)<5);
      if(bin)bin.weight+=score;
      else votes.push({a,z,y:t+d,weight:score});
    }
  }
  const best=votes.sort((a,b)=>b.weight-a.weight)[0];
  if(!best || best.weight<1.4)return null;
  function track(start,side) {
    let pos=start,slopeX=0,previous=best.y;
    const seen=[];
    for(let y=best.y+8;y<=b-step*.2;y+=Math.max(6,step*.6)) {
      const guess=pos+(y-previous)*slopeX;
      const lines=probe(im,'x',y,Math.max(3,Math.round(step*.32)));
      const hit=lines.sort((a,b)=>Math.abs(a-guess)-Math.abs(b-guess))[0];
      if(hit!==undefined && Math.abs(hit-guess)<Math.min(pitch*.26,Math.max(4,(y-previous)*.22))) {
        slopeX=clamp(.55*slopeX+.45*(hit-pos)/(y-previous),-.20,.20);
        pos=hit;previous=y;seen.push({x:hit,y});
      }
    }
    return y=>{
      if(!seen.length)return start;
      const nearest=seen.slice().sort((a,b)=>Math.abs(a.y-y)-Math.abs(b.y-y)).slice(0,8);
      const x0=mean(nearest.map(p=>p.x)),y0=mean(nearest.map(p=>p.y));
      const slope=nearest.reduce((s,p)=>s+(p.y-y0)*(p.x-x0),0)/(nearest.reduce((s,p)=>s+(p.y-y0)**2,0)||1);
      return x0+(y-y0)*clamp(slope,-.20,.20);
    };
  }
  return [track(best.a,0),track(best.z,1)];
}
// Estimate skew on the thumbnail without rotating or resampling the photo.
// Project a sparse set of ink pixels onto trial row axes. Long, parallel
// rules concentrate many more votes in the same bins than individual glyphs.
function sheetSlope(im) {
  const step=Math.max(1,Math.ceil(im.width/80)),xs=[],ys=[];
  for(let x=0;x<im.width;x+=step)for(let y=0;y<im.height;y++){
    if(rulePixel(im,x,y,false)){
      xs.push(x-im.width/2);ys.push(y);
    }
  }
  const bins=new Uint16Array(im.height);
  let slope=0,best=0;
  function score(m){
    bins.fill(0);
    for(let i=0;i<xs.length;i++){
      const row=Math.round(ys[i]-m*xs[i]);
      if(row>=0&&row<bins.length)bins[row]++;
    }
    let value=0;
    for(const n of bins)if(n>im.width/step*.25)value+=n*n;
    if(value>best){best=value;slope=m;}
  }
  score(0);
  for(let i=-40;i<=40;i++)score(i/200);
  const coarse=slope;
  for(let i=-5;i<=5;i++)score(coarse+i/1000);
  return slope;
}
// Short standalone sheets can have just a few tall rows. Use full-length
// parallel rules when both axes are clear, leaving the perspective probes
// below for larger sheets and trapezoidal grids.
function straightTable(im,kind,cols,rows) {
  const m=sheetSlope(im);
  const xs=runs(axisScores(im,'x',m),.34,4).map(p=>p.at);
  if(xs.length!==(kind==='teachers'?3:cols)+1)return null;
  const band=pickBand(xs,kind,im.width,cols);
  if(!band)return null;
  const [left,right]=band;
  const lines=runs(axisScores(im,'y',m),.6*(right-left)/im.width,4).map(p=>p.at);
  if(lines.length<Math.max(3,rows+1))return null;
  const bottom=lines.at(-1),step=bottom-lines.at(-2);
  let start=lines.length-2;
  while(start>0 && (!rows || lines.length-1-start<rows)){
    const gap=lines[start]-lines[start-1];
    if(Math.abs(gap-step)>step*.2)break;
    start--;
  }
  if(lines.length-1-start<(rows||2))return null;
  const top=lines[start];
  function intersection(x,y){
    const u=x-im.width/2,v=y-im.height/2;
    return {x:im.width/2+(u-m*v)/(1+m*m),y:im.height/2+(v+m*u)/(1+m*m)};
  }
  return [intersection(left,top),intersection(right,top),intersection(right,bottom),intersection(left,bottom)];
}
export function suggestCorners(im,kind,cols,rows=0) {
  const table=straightTable(im,kind,cols,rows);
  if(table)return table;
  const w=im.width,h=im.height, reach=Math.max(5,Math.round(w*.019));
  const blocks=[];
  for(let f=.12;f<.97;f+=.09) {
    const x=f*w, lines=rowBlock(probe(im,'y',x,reach),h);
    if(lines.length>5)blocks.push({x,lines});
  }
  if(blocks.length) {
    const count=median(blocks.map(v=>v.lines.length));
    let good=blocks.filter(v=>Math.abs(v.lines.length-(rows?rows+1:count))<=1);
    if(!good.length)good=blocks;
    const expected=rows?rows+1:count;
    good=good.map(q=>({...q,lines:q.lines.slice(0,expected)}));
    const t=median(good.map(v=>v.lines[0])),b=median(good.map(v=>v.lines.at(-1)));
    const borders=[.17,.81].map(f=>{
      const y=t+(b-t)*f;
      return {y,xs:pickBand(probe(im,'x',y,Math.max(6,Math.round(h*.011))),kind,w,cols)};
    });
    const xs=borders.find(z=>z.xs)?.xs;
    const tracks=kind==='day'?dayBandFromHeader(im,good,cols,t,b):null;
    if(xs || tracks) {
      const xAt=(n,y)=>tracks?tracks[n](y):!borders.every(v=>v.xs)?xs[n]:
        borders[0].xs[n]+(borders[1].xs[n]-borders[0].xs[n])*(y-borders[0].y)/(borders[1].y-borders[0].y);
      function yAt(n,x) {
        let v=good.filter(q=>Math.abs(q.lines.at(n)-(n===0?t:b))<h*.072);
        const slopes=v.flatMap((a,i)=>v.slice(i+1).map(z=>(z.lines.at(n)-a.lines.at(n))/(z.x-a.x)));
        const sl=median(slopes), base=median(v.map(q=>q.lines.at(n)-q.x*sl));
        v=v.filter(q=>Math.abs(q.lines.at(n)-q.x*sl-base)<h*.008);
        const mx=mean(v.map(q=>q.x)),my=mean(v.map(q=>q.lines.at(n)));
        const cov=v.reduce((s,q)=>s+(q.x-mx)*(q.lines.at(n)-my),0);
        const variance=v.reduce((s,q)=>s+(q.x-mx)**2,0);
        return v.length?my+(x-mx)*cov/(variance||1):(n===0?t:b);
      }
      return [[0,0],[1,0],[1,-1],[0,-1]].map(([ix,iy])=>{
        const y=yAt(iy,xAt(ix,iy===0?t:b));
        return {x:clamp(xAt(ix,y),0,w-1),y:clamp(y,0,h-1)};
      });
    }
  }
  const left=kind==='teachers'?.07:.11,right=kind==='teachers'?.38:.92;
  return [[left,.33],[right,.33],[right,.86],[left,.86]].map(([x,y])=>({x:x*w,y:y*h}));
}
// The thumbnail gives the right region but can miss a thin rule by several
// source pixels. Fit the two long horizontal boundaries at full resolution.
export function snapHorizontalRules(im, corners, rowCount) {
  const refined=corners.map(p=>({...p}));
  const height=(corners[2].y+corners[3].y-corners[0].y-corners[1].y)/2;
  const radius=Math.max(4,Math.min(32,Math.round(rowCount?height/rowCount*.5:height*.022)));
  const shifts=[0];
  for(let n=1;n<=radius;n++)shifts.push(-n,n);
  for(const [left,right] of [[0,1],[3,2]]){
    const a=corners[left],b=corners[right];
    let best=.62,offsets=[0,0];
    // Search outward and stop sampling a candidate as soon as its best
    // possible score (all remaining pixels are hits) cannot win.
    for(const l of shifts)for(const r of shifts){
      const penalty=.0025*(Math.abs(l)+Math.abs(r))/radius;
      if(1-penalty<=best)break;
      let score=0;
      for(let i=1;i<90;i++){
        const t=i/90,x=a.x+(b.x-a.x)*t,y=a.y+l+(b.y+r-a.y-l)*t;
        const center=light(im,x,y),paper=Math.max(light(im,x,y-5),light(im,x,y+5));
        score+=Math.max(0,Math.min(1,(paper-center)/90));
        if(score+89-i<=(best+penalty)*89)break;
      }
      score=score/89-penalty;
      if(score>best){best=score;offsets=[l,r];}
    }
    if(best>.62){refined[left].y+=offsets[0];refined[right].y+=offsets[1];}
  }
  return refined;
}
function axisScores(im,axis,slope=0) {
  const along=axis==='x'?im.height:im.width,across=axis==='x'?im.width:im.height;
  const out=new Float32Array(across);
  const stride=Math.max(1,Math.round(along/400));
  for(let n=0;n<across;n++) {
    let dark=0,samples=0;
    for(let p=2;p<along-2;p+=stride) {
      const x=axis==='x'?n-slope*(p-along/2):p,y=axis==='y'?n+slope*(p-along/2):p;
      if(rulePixel(im,x,y,axis==='x',6))dark++;
      samples++;
    }
    out[n]=dark/(samples||1);
  }
  return out;
}
export function detectGrid(im,kind,rows,cols) {
  const sx=axisScores(im,'x'),sy=axisScores(im,'y');
  function bounds(scores,length,expected) {
    const margin=Math.min(5,length*.007);
    const candidates=runs(scores,expected ? .34 : .62,Math.max(3,length*.002)).filter(p=>p.at>margin && p.at<length-1-margin);
    if(!expected || candidates.length===expected-1) return [0,...candidates.map(p=>p.at),length-1];
    // Match detected rules monotonically to the expected number of bands.
    // The cost allows nonuniform teacher heights and penalizes synthetic lines.
    const count=expected-1, step=(length-1)/expected;
    const layers=[[{at:0,cost:0,prev:null}]];
    for(let k=1;k<=count;k++) {
      const choices=candidates.filter(p=>Math.abs(p.at-k*step)<step*Math.min(3,Math.max(1,expected*.12)));
      choices.push({at:Math.round(k*step),strength:0});
      const layer=[];
      for(const p of choices) {
        let winner=null,cost=Infinity;
        for(const prev of layers[k-1]) {
          const d=(p.at-prev.at)/step;
          if(d<.45 || d>2.1)continue;
          const val=prev.cost+2*(d-1)**2+(p.strength?1-p.strength:2);
          if(val<cost){cost=val;winner=prev;}
        }
        if(winner)layer.push({at:p.at,prev:winner,cost});
      }
      layers.push(layer);
    }
    const last=layers.at(-1).filter(p=>length-1-p.at>=step*.45)
      .sort((a,b)=>(a.cost+((length-1-a.at)/step-1)**2)-(b.cost+((length-1-b.at)/step-1)**2))[0];
    if(!last)return Array.from({length:expected+1},(_,i)=>Math.round(i*step));
    const result=[length-1];
    for(let p=last;p;p=p.prev)result.unshift(p.at);
    return result;
  }
  let xs;
  if(kind==='teachers' && cols===6){
    const lines=runs(sx,.50,Math.max(3,im.width*.005)).filter(p=>p.at>im.width*.015 && p.at<im.width*.985)
      .sort((a,b)=>b.strength-a.strength).slice(0,5).sort((a,b)=>a.at-b.at);
    xs=lines.length===5?[0,...lines.map(p=>p.at),im.width-1]:bounds(sx,im.width,6);
  }else if(kind==='teachers'){
    const candidates=runs(sx,.36,Math.max(3,im.width*.005)).filter(p=>p.at>im.width*.025 && p.at<im.width*.97)
      .sort((a,b)=>b.strength-a.strength).slice(0,2).sort((a,b)=>a.at-b.at);
    xs=candidates.length===2?[0,...candidates.map(p=>p.at),im.width-1]:[0,Math.round(im.width*.11),Math.round(im.width*.57),im.width-1];
  } else xs=bounds(sx,im.width,cols);
  return {xs,ys:bounds(sy,im.height,rows)};
}
export function linePresent(im,x1,y1,x2,y2) {
  const vertical=x1===x2;
  const length=Math.hypot(x2-x1,y2-y1), inset=Math.min(.24,4/Math.max(1,length));
  let dark=0;
  const radius=Math.min(4,Math.max(1,Math.round(im.width/580)));
  for(let i=0;i<45;i++) {
    const t=inset+(1-2*inset)*i/44,x=x1+(x2-x1)*t,y=y1+(y2-y1)*t;
    for(let d=-radius;d<=radius;d++)if(rulePixel(im,x+(vertical?d:0),y+(vertical?0:d),vertical)){
      dark++;break;
    }
  }
  return dark>=24;
}
// Perspective correction flattens the page; a folded sheet can still bow
// within the rectangle. Locate each short section of ruling independently.
export function localRulings(im, grid) {
  const {xs,ys}=grid;
  function rule(at,lo,hi,radius,vertical) {
    let best=0,position=at;
    const steps=Math.max(3,Math.min(35,Math.round(hi-lo)));
    // Start at the calibrated line. A perfect match cannot be improved
    // farther away. Do not repeatedly sample the same pixel on short edges.
    for(let d=0;d<=radius*2;d++){
      const shift=d%2?-(d+1)/2:d/2;
      const cross=at+shift;
      if(cross<0 || cross>=(vertical?im.width:im.height))continue;
      const penalty=.04*Math.abs(shift)/(radius||1);
      if(best>=1-penalty)break;
      let hits=0;
      for(let i=1;i<steps;i++){
        const along=lo+(hi-lo)*i/steps;
        const x=vertical?cross:along,y=vertical?along:cross;
        if(rulePixel(im,x,y,vertical,6))hits++;
      }
      const score=hits/(steps-1)-penalty;
      if(score>best){best=score;position=at+shift;}
    }
    return {at:best>.59?position:at,present:best>.59,partial:best>.26};
  }
  const vertical=ys.slice(1).map((end,r)=>xs.map((x,c)=>rule(x,ys[r],end,Math.min(24,Math.round((xs[c+1]-x || x-xs[c-1])*.16)),true)));
  const horizontal=xs.slice(1).map((end,c)=>ys.map((y,r)=>rule(y,xs[c],end,Math.min(14,Math.round((ys[r+1]-y || y-ys[r-1])*.20)),false)));
  return {vertical,horizontal};
}
export function mergedGroups(im,{xs,ys},rulings) {
  const nr=ys.length-1,nc=xs.length-1;
  const parents=Array.from({length:nr*nc},(_,i)=>i);
  const root=n=>{while(n!==parents[n])n=parents[n];return n;};
  const merge=(a,b)=>{parents[root(b)]=root(a);};
  // A missing divider only indicates a merge if the same divider exists
  // elsewhere. Unruled or broken grids must not spread one reading to all cells.
  const supported=(sections,positions)=>positions.map((_,i)=>sections.some(s=>s[i].present));
  const cols=supported(rulings.vertical,xs),rows=supported(rulings.horizontal,ys);
  const missing=rule=>!rule.present && !rule.partial;
  for(let r=0;r<nr;r++)for(let c=0;c<nc;c++) {
    const i=r*nc+c;
    if(c+1<nc && cols[c+1] && missing(rulings.vertical[r][c+1]))merge(i,i+1);
    if(r+1<nr && rows[r+1] && missing(rulings.horizontal[c][r+1]))merge(i,i+nc);
  }
  const out=new Map();
  for(let r=0;r<nr;r++)for(let c=0;c<nc;c++) {
    const id=root(r*nc+c);if(!out.has(id))out.set(id,[]);
    out.get(id).push({r,c});
  }
  return [...out.values()].flatMap(group=>{
    if(group.length===1)return [group];
    const height=new Set(group.map(p=>p.r)).size,width=new Set(group.map(p=>p.c)).size;
    // The bounding box of an L-shaped group would include unrelated text.
    const start=group[0];
    const solid=group.length===height*width && group.every(({r,c})=>
      (c===start.c||missing(rulings.vertical[r][c])) && (r===start.r||missing(rulings.horizontal[c][r])));
    return solid?[group]:group.map(point=>[point]);
  });
}
