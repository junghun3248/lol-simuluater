import {test} from 'node:test'; import {strict as assert} from 'node:assert';
import {createDemo,stepDemo} from '../src/toy-engine.mjs';
test('ten players and unique ids',()=>{let s=createDemo();assert.equal(s.players.length,10);assert.equal(new Set(s.players.map(p=>p.id)).size,10);});
test('deterministic movement and progress for same seed',()=>{let a=createDemo(7),b=createDemo(7);for(let i=0;i<30;i++){stepDemo(a);stepDemo(b);}assert.deepEqual(a.players,b.players);assert.equal(a.blue,b.blue);assert.equal(a.red,b.red);});
test('quest bounded',()=>{let s=createDemo(3);for(let i=0;i<400;i++)stepDemo(s);assert.ok(s.players.every(p=>p.quest>=0&&p.quest<=100));});
