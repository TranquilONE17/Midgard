'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
require('../src/geometry.js');
const view=require('../src/view.js');
for(const tilt of [.15,.59,.98,1]){
  test('Map picking at tilt '+tilt,()=>{
    for(const height of [-10,0,100,700]){
      const H=new Float32Array(66049).fill(height);
      const cam={angle:1.72,zoom:2.4,dx:11,dy:-7,tilt};
      for(const [x,y] of [[0,0],[1781,-430],[-1900,1869],[-920,149]]){
        const screen=view.project(cam,x,y,height);
        const pt=view.locate(cam,...screen,H);
        assert.ok(pt&&Math.hypot(pt.x-x,pt.y-y)<.01);
      }
      assert.equal(view.locate(cam,1e6,1e6,H),null);
    }
  });
}
test('Map mode keeps north up, positive X right and sea level flat',()=>{
  const cam={angle:0,tilt:1,zoom:1,dx:0,dy:0};
  assert.deepEqual(view.project(cam,0,0,0),[0,18]);
  assert.deepEqual(view.project(cam,15.625,15.625,20),[2.75,15.25]);
});
