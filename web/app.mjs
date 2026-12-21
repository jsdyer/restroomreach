import {background} from './background.mjs';
import {validateCapture,coordinates,distance,label,tagLabel,selectRecords,sourceUrl,changes,csv,fetchJSON,TAGS} from './model.mjs';
const $=id=>document.getElementById(id),el=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;};
let config,index,capture,filtered=[],selected,point=null,page=0,previous=null,loadId=0,map,markers,showBackground,pointMarker;
let initialView = new URLSearchParams(location.search);
const fmt=s=>new Date(s).toLocaleString('en-CA',{dateStyle:'medium',timeStyle:'short',timeZone:'UTC'})+' UTC';
function link(text,url){const a=el('a',text);a.href=url;a.target='_blank';a.rel='noopener';return a;}
function save(content,name,type='application/json'){const a=el('a');a.href=URL.createObjectURL(new Blob([content],{type}));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);}
function setStatus(message){$('status').textContent=message;}
function options(select,entries){select.replaceChildren();for(const [value,text] of entries){const o=el('option',text);o.value=value;select.append(o);}}
function makeMap(){if(!globalThis.L)throw Error('The map library did not load. Reload to try again.');map=L.map('map',{scrollWheelZoom:false,maxZoom:19,minZoom:3}).setView([49.16,-122.9],10);map.attributionControl.setPrefix('Leaflet');map.attributionControl.addAttribution('<a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>');markers=L.layerGroup().addTo(map);showBackground=background(map,config);map.on('zoomend',resizePoints);}
function color(r) {
  return ({yes:'#17614c', limited:'#af6a18', no:'#a44343'})[r.tags.wheelchair] || '#675b7c';
}
function resizePoints(){
  const small = map.getZoom() <= 10;
  markers.eachLayer(marker=>{
    marker.setRadius(marker.active ? 9 : small ? 4 : 6);
    marker.setStyle({weight:marker.active ? 3 : small ? 1 : 2});
    if(marker.active) marker.bringToFront();
  });
}
function drawMap(fit=false){
  const region=capture.regions.find(r=>r.id===$('region').value);
  showBackground(region);
markers.clearLayers();for(const r of filtered){const marker=L.circleMarker([r.lat,r.lon],{radius:r.id===selected?9:6,color:r.id===selected?'#131c29':'#fff',weight:2,fillColor:color(r),fillOpacity:.92});marker.active=r.id===selected;const box=el('div');box.append(el('strong',label(r)),el('div','Wheelchair: '+tagLabel('wheelchair',r.tags.wheelchair)));marker.bindTooltip(box);marker.on('click',()=>{selectPlace(r, false);});marker.addTo(markers);}resizePoints();if(pointMarker)map.removeLayer(pointMarker);if(point){pointMarker=L.circleMarker([point.lat,point.lon],{radius:8,color:'#49325f',weight:3,fillColor:'#fff',fillOpacity:1}).addTo(map);pointMarker.bindTooltip('Your reference point');}if(fit){const r=region;if(r)map.fitBounds([[r.bbox[0],r.bbox[1]],[r.bbox[2],r.bbox[3]]],{padding:[15,15]});} }
// Keep the list page and record in sync for map clicks and keyboard navigation.
function visit(node) {
  node.focus({preventScroll:true});
  node.scrollIntoView({block:'start',behavior:'instant'});
}
function revealSelection() {
  const index=filtered.findIndex(r=>r.id===selected);
  if(index>=0)page=Math.floor(index/config.pageSize);
  render();
}
function selectPlace(r,zoom) {
  selected=r.id;
  revealSelection();
  drawMap(false);
  if(zoom)map.setView([r.lat,r.lon],Math.max(14,map.getZoom()));
  visit($('record'));
}
$('distance-link').onclick=()=>{
  $('distance-picker').open=true;
  visit($('distance-picker').querySelector('summary'));
};
$('return').onclick=()=>{
  revealSelection();
  visit($('results').querySelector('[aria-pressed="true"]')||$('places'));
};
function aiming(enabled) {
  $('aim').setAttribute('aria-pressed',String(enabled));
  $('aim').textContent=enabled?'Cancel':'Pick a point on the map';
  $('target').hidden=$('place-point').hidden=!enabled;
  $('remove-point').hidden=!point||enabled;
  $('point-hint').textContent=enabled
    ? 'Drag the map or use the arrow keys to move a spot under the crosshair. Then choose Use map centre.'
    : point ? 'List sorted by straight-line distance from your point. Change the radius above.'
    : 'Sort by straight-line distance without sharing your location.';
}
$('aim').onclick=()=>{
  const enabled=$('target').hidden;
  aiming(enabled);
  if(enabled){
    map.getContainer().focus({preventScroll:true});
    $('map').scrollIntoView({block:'center',behavior:'instant'});
  }
};
$('place-point').onclick=()=>{
  map.stop();
  const {lat,lng}=map.getCenter().wrap();
  usePoint(lat,lng);
  visit($('places'));
};
$('remove-point').onclick=()=>{
  $('clear-point').click();
  $('aim').focus();
};
function filters(){return {region:$('region').value,query:$('query').value,wheelchair:$('wheelchair').value,access:$('access').value,fee:$('fee').value,changing:$('changing').value,point,maxDistance:point&&$('radius').value?Number($('radius').value):null};}
function update(fit=false){if(!capture)return;aiming(false);$('aim').disabled=false;filtered=selectRecords(capture.records,filters());page=0;if(!filtered.some(r=>r.id===selected))selected=filtered[0]?.id;render();drawMap(fit);const r=capture.regions.find(x=>x.id===$('region').value);let message=`${filtered.length.toLocaleString()} matching mapped places in ${r?.name||'this capture'}.`;if(point)message+=' Sorted by straight-line distance.';if(point&&r&&!(r.bbox[0]<=point.lat&&point.lat<=r.bbox[2]&&r.bbox[1]<=point.lon&&point.lon<=r.bbox[3]))message+=' Your point is outside the selected extract; nearby coverage may be missing.';setStatus(message);}
function render(){
  $('list-count').textContent='List ('+filtered.length.toLocaleString()+')';
  const start=page*config.pageSize,items=filtered.slice(start,start+config.pageSize);$('results').replaceChildren();for(const r of items){const button=el('button',undefined,'place');button.setAttribute('aria-pressed',String(selected===r.id));button.append(el('strong',label(r)));if(r.distance!==null)button.append(el('span',`${r.distance<1?Math.round(r.distance*1000)+' m':r.distance.toFixed(1)+' km'} straight-line`,'distance'));button.append(el('span','Wheelchair: '+tagLabel('wheelchair',r.tags.wheelchair)),el('span','Access: '+tagLabel('access',r.tags.access)));button.append(el('span','Fee: '+tagLabel('fee',r.tags.fee)+' · Changing table: '+tagLabel('changing_table',r.tags.changing_table)));
button.addEventListener('click',()=>{selectPlace(r, true);});$('results').append(button);}$('result-count').textContent=`${filtered.length.toLocaleString()} places on this map`;$('page-label').textContent=filtered.length?`${start+1}–${Math.min(start+config.pageSize,filtered.length)} of ${filtered.length}`:'No results';$('previous').disabled=page===0;$('next').disabled=start+config.pageSize>=filtered.length;$('empty').hidden=filtered.length!==0;$('export').disabled=!filtered.length;$('save').disabled=false;details();}
function details(){const r=filtered.find(x=>x.id===selected);$('detail-tags').replaceChildren();$('detail-links').replaceChildren();$('raw-tags').textContent='';if(!r){$('detail-title').textContent='No place selected';$('detail-location').textContent='Change the filters or choose another region.';return;}$('detail-title').textContent=label(r);$('detail-location').textContent=`${r.lat.toFixed(5)}°, ${r.lon.toFixed(5)}° · ${r.id}`;const dl=el('dl');for(const tag of TAGS){if(!r.tags[tag]&&!['access','wheelchair','fee','opening_hours','changing_table'].includes(tag))continue;const names={wheelchair:'Wheelchair access',access:'Access',fee:'Fee',opening_hours:'Opening hours · source text',changing_table:'Changing table',unisex:'Unisex',female:'Female',male:'Male',operator:'Operator',indoor:'Indoors',level:'Level','wheelchair:description':'Accessibility notes',description:'Description',note:'Mapper note',check_date:'Recorded check date','survey:date':'Recorded survey date'};dl.append(el('dt',names[tag]||tag),el('dd',tagLabel(tag,r.tags[tag])));}dl.append(el('dt','OSM object last edited'),el('dd',r.osmUpdatedAt?fmt(r.osmUpdatedAt):'Not recorded'));$('detail-tags').append(dl);$('detail-links').append(link('View nearby streets on OpenStreetMap',`https://www.openstreetmap.org/?mlat=${r.lat}&mlon=${r.lon}#map=17/${r.lat}/${r.lon}`), el('br'), link('Open the original OSM record',sourceUrl(r)));$('raw-tags').textContent=JSON.stringify(r.tags,null,2);}
function setCapture(data) {
  capture = validateCapture(data);
  const existing = $('region').value;
  options($('region'), capture.regions.map(r => [r.id, r.name]));
  const requested = initialView?.get('region') || existing;
  const region = capture.regions.find(r => r.id === requested)
    || capture.regions.find(r => r.id === config.defaultRegion) || capture.regions[0];
  $('region').value = region.id;
  const presets = (config.presets || []).filter(preset => capture.regions.some(area => area.id === preset.region));
  $('presets').replaceChildren(...presets.map(preset => {
    const button = el('button', preset.name);
    button.type = 'button';
    button.addEventListener('click', () => usePoint(preset.lat, preset.lon));
    return button;
  }));
  if (existing && existing !== region.id && point) {
    point = null;
    $('latitude').value = '';
    $('longitude').value = '';
  }
  let linkedPlace;
  if (initialView && region.id === requested) {
    for (const id of ['wheelchair', 'access', 'fee', 'changing']) {
      const wanted = initialView.get(id);
      if (wanted && Array.from($(id).options).some(option => option.value === wanted)) $(id).value = wanted;
    }
    linkedPlace = capture.records.find(r => r.id === initialView.get('place') && r.regions.includes(region.id));
    if (linkedPlace) selected = linkedPlace.id;
  }
  initialView = null;
  $('coverage').textContent = `${capture.records.length.toLocaleString()} mapped toilets · ${capture.regions.length} regional extracts`;
  $('captured').textContent = 'Captured ' + fmt(capture.capturedAt) + ' · OSM database ' + fmt(capture.sourceUpdatedAt);
  const delta = changes(previous, capture);
  $('changes').textContent = !delta ? 'The first available capture establishes a baseline.'
    : !delta.comparable ? 'The configured coverage differs. These captures are not compared.'
    : `${delta.added.length} newly present · ${delta.absent.length} no longer present · ${delta.changed.length} with changed tags or location. Absence does not prove closure. Compared with ${fmt(previous.capturedAt)}.`;
  update(true);
  if (linkedPlace && selected === linkedPlace.id) {revealSelection();map.setView([linkedPlace.lat, linkedPlace.lon], 16);}
}
async function loadCapture(file){const token=++loadId;setStatus('Loading the selected capture…');try{if(!/^captures\/[a-zA-Z0-9TZ-]+\.json$/.test(file))throw Error('Invalid capture path.');const data=validateCapture(await fetchJSON('./data/'+file));const i=index.captures.findIndex(e=>e.file===file);let prior=null;if(index.captures[i+1]){try{prior=validateCapture(await fetchJSON('./data/'+index.captures[i+1].file));}catch{}}if(token!==loadId)return;previous=prior;setCapture(data);}catch(e){if(token===loadId)setStatus(e.message+' The previous view is unchanged.');}}
function usePoint(lat,lon){point=coordinates(lat,lon);$('latitude').value=point.lat;$('longitude').value=point.lon;const region=capture.regions.find(r=>r.bbox[0]<=point.lat&&point.lat<=r.bbox[2]&&r.bbox[1]<=point.lon&&point.lon<=r.bbox[3]);if(region)$('region').value=region.id;selected=null;update(true);map.setView([point.lat,point.lon],13);}
$('query').addEventListener('input',()=>update());for(const id of ['wheelchair','access','fee','changing','radius'])$(id).addEventListener('change',()=>update());$('region').addEventListener('change',()=>update(true));$('capture').addEventListener('change',()=>loadCapture($('capture').value));$('reset').addEventListener('click',()=>{for(const id of ['query','wheelchair','access','fee','changing'])$(id).value='';update();});$('previous').addEventListener('click',()=>{page--;render();visit($('places'));});$('next').addEventListener('click',()=>{page++;render();visit($('places'));});$('point-form').addEventListener('submit',e=>{e.preventDefault();if(!capture)return;try{usePoint($('latitude').value,$('longitude').value);}catch(error){setStatus(error.message);}});$('clear-point').addEventListener('click',()=>{point=null;$('latitude').value='';$('longitude').value='';update(true);});$('locate').addEventListener('click',()=>{if(!capture)return;if(!navigator.geolocation){setStatus('Location is not available in this browser. Enter coordinates instead.');return;}setStatus('Waiting for your browser’s location permission…');navigator.geolocation.getCurrentPosition(position=>usePoint(position.coords.latitude,position.coords.longitude),()=>setStatus('Location was not available or permission was declined. You can enter coordinates instead.'),{enableHighAccuracy:false,timeout:10000,maximumAge:60000});});
$('save').addEventListener('click',()=>save(JSON.stringify(capture,null,2),'restroom-reach-'+capture.capturedAt.slice(0,10)+'.json'));$('export').addEventListener('click',()=>save(csv(filtered,capture),'restroom-reach-results.csv','text/csv;charset=utf-8'));$('import').addEventListener('change',async()=>{const file=$('import').files[0];if(!file)return;try{if(file.size>16*1024*1024)throw Error('Use a receipt smaller than 16 MB.');const data=validateCapture(JSON.parse(await file.text()));++loadId;previous=capture&&Date.parse(capture.capturedAt)<Date.parse(data.capturedAt)?capture:null;const option=el('option','Imported · '+fmt(data.capturedAt));option.value='imported';$('capture').append(option);$('capture').value='imported';setCapture(data);setStatus('Imported receipt loaded in this tab. Save it to keep a copy.');}catch(e){setStatus(e.message+' The previous view is unchanged.');}finally{$('import').value='';}});
try{[config,index]=await Promise.all([fetchJSON('./config.json',128*1024),fetchJSON('./data/index.json',256*1024)]);config.pageSize=Math.min(100,Math.max(1,Number(config.pageSize)||30));if(!Array.isArray(index.captures)||!index.captures.length)throw Error('No retained capture is available.');makeMap();options($('capture'),index.captures.map(c=>[c.file,fmt(c.capturedAt)]));await loadCapture(index.captures[0].file);}catch(e){setStatus('The map could not load: '+e.message);}
