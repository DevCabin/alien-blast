import { groundTraceRange, shotEffectOrigin, tracerSegment } from '../src/tracer.js';
import test from 'node:test';
import assert from 'node:assert/strict';

test('machine-gun tracer travels as a short dash without drawing a full beam',()=>{
  for(const distance of [1.2,15,45,90]){
    let prior=-1;
    for(const progress of [0,.18,.41,.77,1]){
      const [tail,head]=tracerSegment(distance,progress);
      assert.ok(tail>=0&&head<=distance);
      assert.ok(head-tail<=1.55001&&head-tail<distance);
      assert.ok(head>prior);prior=head;
    }
    assert.equal(prior,distance);
  }
});

test('desktop shot effects stay at the same lower-center point regardless of aim or canvas size',async()=>{
  const { NullEngine }=await import('@babylonjs/core/Engines/nullEngine.js');
  const { Scene }=await import('@babylonjs/core/scene.js');
  const { FreeCamera }=await import('@babylonjs/core/Cameras/freeCamera.js');
  const { Vector3, Matrix }=await import('@babylonjs/core/Maths/math.vector.js');
  await import('@babylonjs/core/Culling/ray.js');
  for(const [width,height] of [[1024,540],[390,844]]){
    const engine=new NullEngine({renderWidth:width,renderHeight:height});
    try{
      const scene=new Scene(engine),camera=new FreeCamera('test',new Vector3(0,1.75,-7),scene);
      camera.setTarget(new Vector3(0,7.4,52));camera.minZ=.08;
      const world=Matrix.Identity(),rayAt=(x,y)=>scene.createPickingRay(x,y,world,camera);
      const transform=camera.getViewMatrix().multiply(camera.getProjectionMatrix());
      const viewport=camera.viewport.toGlobal(width,height);
      for(const [x,y] of [[width*.12,height*.24],[width*.88,height*.7]]){
        const aim=rayAt(x,y),before=[aim.origin.asArray(),aim.direction.asArray()];
        const source=shotEffectOrigin(aim,{width,height,rayAt});
        const point=Vector3.Project(source,world,transform,viewport);
        assert.ok(Math.abs(point.x/width-.5)<.00001);
        assert.ok(Math.abs(point.y/height-.84)<.00001);
        assert.deepEqual([aim.origin.asArray(),aim.direction.asArray()],before);
      }
    }finally{engine.dispose();}
  }
});

test('XR shot effects still start along the tracked controller ray',async()=>{
  const { Vector3 }=await import('@babylonjs/core/Maths/math.vector.js');
  const aim={origin:new Vector3(2,3,4),direction:new Vector3(1,0,0)};
  assert.deepEqual(shotEffectOrigin(aim).asArray(),[2.62,3,4]);
  assert.deepEqual(aim.origin.asArray(),[2,3,4]);
});


test('a missed ground tracer stays on the aim line and stops just above the floor',()=>{
  const origin={y:1.8};
  const down={y:-.5}, range=groundTraceRange({origin,direction:down});
  assert.ok(Math.abs(origin.y+down.y*range-.06)<1e-10);
  assert.equal(groundTraceRange({origin,direction:{y:-.001}}),44);
  assert.equal(groundTraceRange({origin,direction:{y:.2}}),44);
});
