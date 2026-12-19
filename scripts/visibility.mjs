import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {getCamera, project} from '../src/game/viewport.ts';
import {sampleBoundary, beginTelegraph, advanceTelegraph, zoneCenter} from '../src/engine/telegraph.ts';
import {warningLabels} from '../src/game/warningOverlay.ts';

const directory = process.argv[2];
const {log} = JSON.parse(await readFile(directory+'/results.json','utf8'));
const cases = [[3,'华雄',150],[6,'张角',150],[8,'雅丹',150],[15,'司马懿',150],[18,'吕布',195],
  [18,'吕布',90],[18,'吕布',195,'ring'],[15,'铁骑',75,'line'],
  ...[0,Math.PI/2,Math.PI/4].map(a=>[11,'曹真',65,'capsule',a])];
const report=[];
const inside = (p,b)=>p.x>=b.x && p.y>=b.y && p.x<b.x+b.width && p.y<b.y+b.height;
for(const {filename,hudRects} of log) {
  const [w,h]=filename.split('x').map(Number);
  assert(hudRects.length>=2);
  let samples=0,frames=0,obscured=0,worst=1,directions=0,edgeClips=0;
  for(const [wave,name,radius,kind='circle',angle=0] of cases) {
    const dx = kind==='capsule'?159.5*Math.cos(angle):0;
    const dy = kind==='capsule'?159.5*Math.sin(angle):0;
    const zone={x:1200+dx,y:900+dy,kind,radius,fromX:1200-dx,fromY:900-dy,innerRadius:130};
    const center=zoneCenter(zone);
    const paths=sampleBoundary(zone);
    for(const [sx,sy] of [[0,0],[1,0],[-1,0],[0,1],[0,-1],[1,1]]){
      const e={id:11,name,x:1100,y:760};
      const s={wave,elapsed:0,timeScale:1,cameraTrauma:0,enemies:[e],kongming:{x:1200,y:1360},hero:{...center}};
      beginTelegraph(s,e,zone);
      const view=getCamera({...s,cameraX:center.x,cameraY:center.y},w,h);
      while(e.telegraphTimer>0){
        const progress=Math.min(1,s.elapsed*1.85);
        s.cameraX=center.x+sx*progress*(view.width/2+50)/view.scale;
        s.cameraY=center.y+sy*progress*(view.height/2+50)/view.scale;
        const camera=getCamera(s,w,h);
        const labels=warningLabels(s,camera);
        assert.equal(labels.length,1);
        const label=labels[0];
        const projected=project(camera,center.x,center.y);
        if(label.offscreen){
          directions++;
          const a=Math.atan2(projected.y-camera.y-camera.height/2,projected.x-camera.x-camera.width/2);
          assert(Math.abs(a-label.angle)<Math.PI/18);
        }
        assert(label.seconds>0 && label.id===e.id && label.x>=camera.x && label.y>=camera.y &&
          label.x+label.width<=camera.x+camera.width && label.y+label.height<=camera.y+camera.height);
        for(const path of paths){
          let n=0,opaque=0;
          for(const pt of path){
            const p=project(camera,pt.x,pt.y);
            if(!inside(p,camera)){
              if(!sx&&!sy)edgeClips++;
              continue;
            }
            n++;
            if(inside(p,label)||hudRects.some(b=>inside(p,b))) opaque++;
          }
          if(n)worst=Math.min(worst,(n-opaque)/n);
          samples+=n;
          obscured+=opaque;
        }
        advanceTelegraph(e,1/60,1);
        s.elapsed+=1/60;
        frames++;
      }
      assert.equal(warningLabels(s,view).length,0);
    }
  }
  report.push({filename,samples,frames,obscured,worst,directions,edgeClips});
  console.log(...Object.values(report.at(-1)));
}
await writeFile(directory+'/visibility.json',JSON.stringify(report,null,2));
for (const r of report) assert(r.worst>=.85 && !r.edgeClips && r.directions>0);

