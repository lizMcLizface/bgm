// Physical bench arrangement: branch pedals above the source, keybed below;
// mixer, master pedals and final analysers form the right-hand column.
import {busBinding} from './parallelModel';

export function wetDryPoses(layout){
 const objects=new Map(layout.objects.map(o=>[o.binding,o]));
 const size=(id,w,h)=>{const s=objects.get(id)?.size;return {w:s?.w||w,h:s?.h||h};};
 const source=size('source',1840,860),keys=size('keyboard',1802,250),mixer=size('mixer',980,710),sounds=size('sounds',1160,470);
 const drive=busBinding('drive','overdrive'),zplane=busBinding('wet','zplane'),chorus=busBinding('wet','chorus'),vibrato=busBinding('wet','vibrato'),delay=busBinding('wet','delay');
 const zp=size(zplane,540,337),ch=size(chorus,264,322),vb=size(vibrato,192,322),dl=size(delay,440,337),od=size(drive,192,322);
 const row=Math.max(zp.h,ch.h,dl.h,od.h),sourceY=row+64,right=source.w+48;
 const masterY=Math.max(mixer.h+64,sourceY+source.h-337),scopeY=Math.max(sourceY+source.h+64,masterY+337+64);
 const point=(x,y)=>({x,y,angle:0});
 // The sounds grid sits to the left of the source; the keybed goes under the source.
 return {
  source:point(0,sourceY),keyboard:point((source.w-keys.w)/2,sourceY+source.h+64),mixer:point(right,0),sounds:point(-sounds.w-64,sourceY),
  [drive]:point(24,(row-od.h)/2),[zplane]:point(source.w-zp.w-ch.w-vb.w-dl.w-72,0),
  [chorus]:point(source.w-ch.w-vb.w-dl.w-48,(row-ch.h)/2),[vibrato]:point(source.w-vb.w-dl.w-24,(row-vb.h)/2),[delay]:point(source.w-dl.w,0),
  [busBinding('master','reverb')]:point(right,masterY),[busBinding('master','delay')]:point(right+540,masterY),
  scope:point(right,scopeY),spectrum:point(right+540,scopeY),
  rack:point(right+980+64,0),output:point(right+980+64,900),setup:point(right+980+64,1250),
 };
}
export function placeWetDryRig(store){
 const layout=store.snapshot(),poses=wetDryPoses(layout);
 store.restore({...layout,objects:layout.objects.map(o=>poses[o.binding]?{...o,pose:poses[o.binding]}:o)});
}
/** When the source box has grown down over the keybed (a taller synth's panel), the keybed moves down to clear it. */
export function keysBelowSource(store,gap=64){
 const layout=store.snapshot(),src=layout.objects.find(o=>o.binding==='source'),keys=layout.objects.find(o=>o.binding==='keyboard');
 if(!src?.pose||!keys?.pose||!src.size?.h||!keys.size?.w)return false;
 const bottom=src.pose.y+src.size.h,across=keys.pose.x<src.pose.x+src.size.w&&keys.pose.x+keys.size.w>src.pose.x;
 if(!across||keys.pose.y>=bottom+16||keys.pose.y+keys.size.h<=src.pose.y)return false;
 store.restore({...layout,objects:layout.objects.map(o=>o===keys?{...o,pose:{...o.pose,y:bottom+gap}}:o)});
 return true;
}
