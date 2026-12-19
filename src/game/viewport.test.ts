import test from 'node:test';
import assert from 'node:assert/strict';
import {getCamera, getViewport, project, unproject} from './viewport';

const sizes = [[360,740],[390,844],[844,390],[1100,600],[1280,720],[1440,900]];

test('screen and world round trips use the actual camera, including shake and world limits', () => {
  let count=0;
  for (const [w,h] of sizes) for (const wave of [1,10,11,12,18]) {
    const v=getViewport(w,h,wave);
    const span=wave===11?546:486;
    assert(Math.abs(v.scale-Math.min(1,v.width/span,v.height/span))<1e-9);
    for (const cameraX of [70,385,1200,2330]) for (const cameraY of [70,375,1210,1730]) {
      for (const cameraTrauma of [0,0.3,1]) for (const elapsed of [3,3.3,3.48]) {
        const camera=getCamera({cameraX,cameraY,cameraTrauma,elapsed,wave},w,h);
        const hero=project(camera,cameraX,cameraY);
        assert(hero.x>=v.x && hero.x<=v.x+v.width && hero.y>=v.y && hero.y<=v.y+v.height);
        for (const x of [v.x,v.x+v.width/3,v.x+v.width]) for(const y of [v.y,v.y+v.height/2,v.y+v.height]) {
          const pos=unproject(camera,x,y);
          const screen=project(camera,pos.x,pos.y);
          assert(Math.hypot(x-screen.x,y-screen.y)<1e-8);
          count++;
        }
      }
    }
  }
  assert.equal(count,38880);
});

test('standing UI leaves a centered battlefield large enough for a complete charge in any direction', () => {
  let count=0;
  for(const [w,h] of sizes) {
    const c=getCamera({cameraX:1200,cameraY:900,cameraTrauma:0,elapsed:3,wave:11},w,h);
    for(const length of [0,1,20,40,65,120,160,200,250,300,319]) {
      for(const radius of [65,85,87,95]) for(let degree=0;degree<360;degree++) {
        const angle=degree*Math.PI/180;
        for(const sign of [-1,1]) {
          const p=project(c,1200+sign*length/2*Math.cos(angle),900+sign*length/2*Math.sin(angle));
          const margin=(radius+18)*c.scale;
          assert(p.x>=c.x+margin && p.x<=c.x+c.width-margin && p.y>=c.y+margin && p.y<=c.y+c.height-margin);
        }
        count++;
      }
    }
  }
  assert.equal(count,95040);
});
