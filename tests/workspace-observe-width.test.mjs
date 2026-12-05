import test from "node:test";
import assert from "node:assert/strict";
import { createScopeLifecycle } from "../js/shared/lifecycle/scope.js";
import { observeWidth } from "../js/shared/lifecycle/observe-width.js";

function fixture() {
  let callback, disconnected=0, serial=0;
  const frames=new Map();
  const win={
    ResizeObserver: class {
      constructor(cb){callback=cb;}
      observe(){}
      disconnect(){disconnected++;}
    },
    requestAnimationFrame(cb){frames.set(++serial,cb);return serial;},
    cancelAnimationFrame(id){frames.delete(id);}
  };
  const element={isConnected:true,ownerDocument:{defaultView:win}};
  return {element,frames,emit(width,height=200){callback([{target:element,contentRect:{width,height}}]);},
    flush(){const pending=[...frames.values()];frames.clear();for(const cb of pending)cb();},
    get disconnected(){return disconnected;}};
}
test("width notifications defer layout writes and coalesce to latest width",()=>{
  const f=fixture(),scope=createScopeLifecycle(),widths=[];
  const release=observeWidth(f.element,w=>widths.push(w),scope);
  assert.equal(typeof release,"function");
  f.emit(320);f.emit(390);f.emit(768);
  assert.deepEqual(widths,[]);assert.equal(f.frames.size,1);
  f.flush();assert.deepEqual(widths,[768]);
  f.emit(768,400);f.emit(768,600);f.flush();
  assert.deepEqual(widths,[768]);assert.equal(f.frames.size,0);
  f.emit(1024);f.flush();assert.deepEqual(widths,[768,1024]);
  scope.dispose();assert.equal(f.disconnected,1);
});
test("returning to previously delivered width before frame avoids redundant update",()=>{
  const f=fixture(),scope=createScopeLifecycle(),widths=[];
  observeWidth(f.element,w=>widths.push(w),scope);
  f.emit(900);f.flush();f.emit(800);f.emit(900);f.flush();
  assert.deepEqual(widths,[900]);scope.dispose();
});
test("reset/dispose cancels pending frame and ignores late observer delivery",()=>{
  const f=fixture(),scope=createScopeLifecycle(),widths=[];
  observeWidth(f.element,w=>widths.push(w),scope);
  f.emit(320);assert.equal(f.frames.size,1);
  scope.reset();assert.equal(f.frames.size,0);assert.equal(f.disconnected,1);
  f.emit(390);f.flush();assert.deepEqual(widths,[]);
  scope.dispose();assert.equal(f.disconnected,1);
});
test("unsupported or detached environment returns safe fallback",()=>{
  const scope=createScopeLifecycle();
  assert.equal(observeWidth({isConnected:true,ownerDocument:{}},()=>{},scope),null);
  const f=fixture();f.element.isConnected=false;
  assert.equal(observeWidth(f.element,()=>{},scope),null);
  scope.dispose();
});
