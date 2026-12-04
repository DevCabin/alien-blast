import test from 'node:test';
import assert from 'node:assert/strict';
import { controllerGripSpecial, controllerPrimarySpecial, desktopRightSpecial } from '../src/controls.js';

test('VR grip uses the shotgun on ground if owned, otherwise the A/X fallback',()=>{
  assert.equal(controllerGripSpecial('ground',true,false),'shotgun');
  assert.equal(controllerGripSpecial('ground',false,false),controllerPrimarySpecial('ground'));
  assert.equal(controllerGripSpecial('ground',false,false),'grenade');
  assert.equal(controllerGripSpecial('sky',true,false),'seeker');
  assert.equal(controllerGripSpecial('convoy',false,false),null);
  assert.equal(controllerGripSpecial('win',true,true),null);
  assert.equal(desktopRightSpecial('ground',{iceGrenade:1,grenade:3}),'iceGrenade');
});
