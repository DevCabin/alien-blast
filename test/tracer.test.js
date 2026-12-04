import { tracerSegment } from '../src/tracer.js';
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
