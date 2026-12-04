// The packaged outlines use the same Web Mercator projection as Leaflet.
// Keep only the selected city's geometry in memory. No viewport coordinates
// are sent to the server when the visitor pans or zooms this layer.
const halfWorld = Math.PI * 6378137;
const credit = '<a href="https://openfreemap.org/">OpenFreeMap</a> · <a href="https://openmaptiles.org/">© OpenMapTiles</a>';
const styles = {
  green: ['#c8dfc1',0], water: ['#93c8e1',0], stream: ['#82bdd8',1.6],
  minor: ['#c8c3b8',1], road: ['#998e79',1.6], highway: ['#db9633',2.6]
};

function context(canvas, width, height) {
  const ratio = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = width * ratio;
  canvas.height = height * ratio;
  canvas.style.width = width + 'px';
  canvas.style.height = height + 'px';
  const c = canvas.getContext('2d');
  c.scale(ratio,ratio);
  return c;
}

function draw(map, base, names, data, showNames) {
  const {x:width,y:height} = map.getSize();
  const margin = 80;
  const origin = map.containerPointToLayerPoint([-margin,-margin]);
  const w = width+2*margin, h = height+2*margin;
  for (const canvas of [base,names]) L.DomUtil.setPosition(canvas, origin);
  const c = context(base,w,h), towns = context(names,w,h);
  if (!data) return;
  const z = map.getZoom(), scale = map.options.crs.scale(z)/(2*halfWorld);
  const offset = map.getPixelBounds().min.subtract([margin,margin]);
  const x = m => (m+halfWorld)*scale-offset.x;
  const y = m => (halfWorld-m)*scale-offset.y;
  c.fillStyle = '#f6f3eb';
  c.fillRect(0,0,w,h);
  c.lineCap = c.lineJoin = 'round';
  for (const [key,[colour,weight]] of Object.entries(styles)) {
    if (key==='minor' && z<12) continue;
    c.fillStyle = c.strokeStyle = colour;
    c.lineWidth = weight*Math.min(2.4,Math.max(.55,2**((z-12)/4)));
    for (const shape of data.layers[key]) {
      if (shape.maxX<offset.x/scale-halfWorld || shape.minX>(offset.x+w)/scale-halfWorld ||
          shape.minY>halfWorld-offset.y/scale || shape.maxY<halfWorld-(offset.y+h)/scale) continue;
      c.beginPath();
      for (const path of shape.paths) {
        c.moveTo(x(path[0]),y(path[1]));
        for(let i=2;i<path.length;i+=2) c.lineTo(x(path[i]),y(path[i+1]));
      }
      if (weight) c.stroke();
      else c.fill('evenodd');
    }
  }
  const used = [], seen = new Set();
  for (const [rank,mx,my,text] of data.labels) {
    if (z<[0,9,11,12,12,14][rank] || seen.has(text)) continue;
    const ctx = rank<4 && showNames ? towns : c;
    const px=x(mx), py=y(my);
    if (px<0 || px>w || py<12 || py>h-14) continue;
    ctx.font = rank<2 ? 'bold 14px system-ui' : rank<4 ? 'bold 12px system-ui' : '11px system-ui';
    const half=ctx.measureText(text).width/2+6;
    if (px<half || px>w-half || used.some(([a,b,l])=>Math.abs(py-b)<24 && Math.abs(px-a)<half+l)) continue;
    used.push([px,py,half]);
    seen.add(text);
    ctx.textAlign='center';
    ctx.textBaseline='middle';
    ctx.lineJoin='round';
    ctx.strokeStyle='rgba(255,255,255,.96)';
    ctx.lineWidth=4;
    ctx.strokeText(text,px,py);
    ctx.fillStyle=rank<4 ? '#203b45' : '#484238';
    ctx.fillText(text,px,py);
  }
}

function indexed(paths) {
  let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
  for(const path of paths) for(let i=0;i<path.length;i+=2) {
    if(i) {path[i]+=path[i-2]; path[i+1]+=path[i-1];}
    minX=Math.min(minX,path[i]); maxX=Math.max(maxX,path[i]);
    minY=Math.min(minY,path[i+1]); maxY=Math.max(maxY,path[i+1]);
  }
  return {paths,minX,minY,maxX,maxY};
}

export function background(map, config) {
  const status=document.getElementById('background-status');
  const toggle=document.getElementById('tiles');
  const retry=document.getElementById('retry-map');
  const canvas=(name,z)=>{
    const pane=map.createPane(name);
    pane.style.zIndex=z;
    pane.style.pointerEvents='none';
    return L.DomUtil.create('canvas','leaflet-zoom-hide',pane);
  };
  const base=canvas('local-map',180), names=canvas('placeNames',415);
  map.attributionControl.addAttribution(credit);
  L.control.scale({imperial:false}).addTo(map);
  let region, outline, data, token=0, note='', online, failed=false;
  function describe() {
    const outside=data && !map.getBounds().intersects(bounds());
    const message=outside ? 'You moved outside the washroom search area. Choose “Fit area” to return.' : note;
    status.textContent=message + (failed ? ' Some street tiles failed to load. The local map remains underneath wherever available.' :
      toggle.checked ? ' Detailed street tiles are on.' : data && map.getZoom()>=14 ? ' For smaller streets, turn on detailed streets.' : '');
    retry.hidden=!failed;
  }
  let last;
  function redraw() {
    last=map.getPixelBounds().min;
    draw(map,base,names,data,!toggle.checked);
    describe();
  }
  function bounds() {
    const [s,w,n,e]=region.bbox;
    return L.latLngBounds([[s,w],[n,e]]);
  }
  map.on('moveend resize',redraw);
  // Leaflet translates both canvases while dragging. Refresh before reaching their margins.
  let frame;
  map.on('move',()=>{
    if (last && last.distanceTo(map.getPixelBounds().min)>60 && !frame) frame=requestAnimationFrame(()=>{frame=null;redraw();});
  });
  document.getElementById('fit-area').onclick=()=>{
    if(region) map.fitBounds(bounds(),{padding:[15,15]});
  };
  function streets() {
    if(online) map.removeLayer(online);
    online=null;
    failed=false;
    if(toggle.checked) {
      if(new URL(config.tileUrl).protocol!=='https:') throw Error('Street tiles require HTTPS.');
      const layer=L.tileLayer(config.tileUrl,{
        maxZoom:19, attribution:config.tileAttribution||'© OpenStreetMap contributors'
      });
      online=layer;
      layer.on('tileerror',e=>{
        if(online!==layer) return;
        e.tile.style.visibility='hidden';
        failed=true;
        describe();
      });
      layer.addTo(map);
    }
    redraw();
  }
  function change() {
    try { streets(); }
    catch {
      toggle.checked=false;
      streets();
      status.textContent+=' Detailed streets are unavailable.';
    }
  }
  toggle.onchange=retry.onclick=change;
  toggle.checked=false;
  return async next=>{
    if(region===next) return;
    region=next;
    if(outline) map.removeLayer(outline);
    outline=L.rectangle(bounds(),{interactive:false,fill:false,color:'#3d505b',weight:1.5,dashArray:'6 5'}).addTo(map).bringToBack();
    const job=++token;
    data=null;
    note='Loading the local map…';
    redraw();
    try {
      const response=await fetch('./background/index.json');
      if(!response.ok) throw Error();
      const {edition,regions}=await response.json();
      if(!/^[a-z0-9-]+$/.test(next.id) || JSON.stringify(regions[next.id])!==JSON.stringify(next.bbox)) throw Error();
      async function read(part) {
        const file=await fetch('./background/'+next.id+'-'+part+'.bin?v='+encodeURIComponent(edition));
        if(!file.ok) throw Error();
        return new Response(file.body.pipeThrough(new DecompressionStream('gzip'))).json();
      }
      const [result,terrain]=await Promise.all([read('roads'),read('terrain')]);
      Object.assign(result.layers,terrain.layers);
      if(job!==token) return;
      for(const key of Object.keys(styles)) result.layers[key]=result.layers[key].map(indexed);
      data=result;
      note='Local map · '+edition.slice(0,4)+'-'+edition.slice(4,6)+'-'+edition.slice(6,8)+' · The dashed outline marks the search area. Street detail varies by area.';
    } catch {
      if(job!==token) return;
      note='The local map is unavailable for this area. Turn on detailed streets or use the place list.';
    }
    redraw();
  };
}
