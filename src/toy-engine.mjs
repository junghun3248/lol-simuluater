/** Deterministic demonstration ONLY, not an AI or a League simulation. */
export const roles = ['top','jungle','mid','bot','support'];
export function makeRng(seed) { let x = (seed >>> 0) || 1; return () => { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; return (x >>> 0) / 4294967296; }; }
export function createDemo(seed=42) {
  const rng=makeRng(seed);
  const positions = [[.12,.12],[.35,.34],[.48,.52],[.85,.81],[.77,.72],[.88,.88],[.67,.64],[.51,.48],[.20,.18],[.25,.30]];
  return { seed,tick:0,blue:0,red:0,events:[{time:0,message:'Demo initialized. No AI training is running.'}], players:positions.map(([x,y],i)=>({id:i,team:i<5?'blue':'red',role:roles[i%5],x,y,quest:0,gold:500})) ,_rng:rng};
}
export function stepDemo(s){
  s.tick++; const rand=s._rng;
  s.players.forEach(p=>{
    const drift=(rand()-.5)*.075;
    const home = p.team==='blue' ? [[.16,.18],[.40,.43],[.47,.48],[.77,.77],[.75,.74]][p.id%5] : [[.84,.82],[.61,.60],[.54,.52],[.23,.23],[.26,.27]][p.id%5];
    p.x=Math.max(.07,Math.min(.93,p.x+(home[0]-p.x)*.08+drift));
    p.y=Math.max(.07,Math.min(.93,p.y+(home[1]-p.y)*.08+(rand()-.5)*.075));
    p.quest=Math.min(100,p.quest+Math.round(rand()*5));p.gold+=Math.round(14+rand()*18);
  });
  if(s.tick%8===0){const isBlue=rand()>.5;if(isBlue)s.blue++;else s.red++; s.events.unshift({time:s.tick*10,message:`${isBlue?'Blue':'Red'} team gains a demonstration objective point.`});s.events=s.events.slice(0,8);}
  return s;
}
