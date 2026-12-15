const mocks=vi.hoisted(()=>({stages:[],create:vi.fn()}));
vi.mock('./nodeStage',()=>({createNodeStage:(...args)=>mocks.create(...args)}));
import {createGraphRack} from './graphRack';
import {makeNode} from './patchGraph';

function param(){return {value:0,setValueAtTime:vi.fn(),setTargetAtTime:vi.fn(),cancelScheduledValues:vi.fn()};}
function audio(name){return {name,connect:vi.fn(),disconnect:vi.fn(),gain:param()};}
function context(){return {currentTime:1,createGain:()=>audio('gain')};}
function stage(node){const s={node,input:audio('in:'+node.id),output:audio('out:'+node.id),patch:vi.fn(),clear:vi.fn(),dispose:vi.fn(),meters:{reduction:-2}};mocks.stages.push(s);return s;}
const byId=id=>mocks.stages.filter(s=>s.node.id===id);
const e=(a,b)=>({from:{node:a,port:'audio.out'},to:{node:b,port:'audio.in'}});
const graph=(extra=[],edges=[e('source','a'),e('a','b'),e('b','output'),e('source','b')],nodes=[])=>({version:1,nodes:[makeNode('source','source'),makeNode('output','output'),makeNode('a','delay'),makeNode('b','reverb'),...extra,...nodes],edges});
const hosts=()=>({source:{output:audio('source')},output:{input:audio('output')}});
beforeEach(()=>{vi.useFakeTimers();mocks.stages=[];mocks.create.mockReset().mockImplementation(async(_c,node)=>stage(node));});
afterEach(()=>vi.useRealTimers());

it('connects every edge output to input, fans out natively and returns through a gate in front of the endpoint',async()=>{
 const end=hosts(),rack=await createGraphRack(context(),graph(),{endpoints:end}),[a,b]=['a','b'].map(id=>byId(id)[0]);
 expect(end.source.output.connect.mock.calls.map(c=>c[0])).toEqual(expect.arrayContaining([a.input,b.input]));expect(a.output.connect).toHaveBeenCalledWith(b.input);
 const gate=b.output.connect.mock.calls[0][0];expect(gate).not.toBe(end.output.input);expect(gate.connect).toHaveBeenCalledWith(end.output.input);expect(rack.tap('output','audio.in')).toBe(gate);
 expect(rack.tap('source','audio.out')).toBe(end.source.output);expect(rack.tap('a','audio.out')).toBe(a.output);expect(rack.meters).toEqual({a:{reduction:-2},b:{reduction:-2}});
 expect(a.patch).toHaveBeenCalledWith(expect.objectContaining({id:'a'}),true);rack.clear();expect(a.clear).toHaveBeenCalledOnce();
 rack.dispose();rack.dispose();expect(a.dispose).toHaveBeenCalledOnce();expect(b.dispose).toHaveBeenCalledOnce();expect(gate.disconnect).toHaveBeenCalled();
});
it('patches parameter-only edits in place without relinking or new stages',async()=>{
 const end=hosts(),g=graph(),rack=await createGraphRack(context(),g,{endpoints:end}),a=byId('a')[0],links=end.source.output.connect.mock.calls.length;
 const next=structuredClone(g);next.nodes.find(n=>n.id==='a').params['effects.delayMs']=900;rack.patch(next);
 expect(a.patch).toHaveBeenLastCalledWith(expect.objectContaining({params:expect.objectContaining({'effects.delayMs':900})}),false);
 expect(mocks.create).toHaveBeenCalledTimes(2);expect(end.source.output.connect.mock.calls).toHaveLength(links);expect(a.output.disconnect).not.toHaveBeenCalled();expect(rack.graph).toBe(next);
});
it('prepares a new stage first, fades the returns, relinks, fades back and disposes removed nodes after the relink',async()=>{
 const end=hosts(),rack=await createGraphRack(context(),graph(),{endpoints:end}),[a,b]=[byId('a')[0],byId('b')[0]],gate=rack.tap('output','audio.in');
 const added=graph([makeNode('c','chorus')],[e('source','a'),e('a','c'),e('c','b'),e('b','output')]);
 rack.patch(added);await vi.advanceTimersByTimeAsync(5);
 expect(byId('c')).toHaveLength(1);expect(gate.gain.setTargetAtTime).toHaveBeenCalledWith(0,1,.004);expect(a.output.disconnect).not.toHaveBeenCalled(); // still the old wiring while it fades
 await vi.advanceTimersByTimeAsync(30);const c=byId('c')[0];
 expect(a.output.disconnect).toHaveBeenCalledWith(b.input);expect(a.output.connect).toHaveBeenCalledWith(c.input);expect(c.output.connect).toHaveBeenCalledWith(b.input);
 expect(gate.gain.setTargetAtTime).toHaveBeenLastCalledWith(1,1,.012);expect(c.patch).toHaveBeenCalled();expect(rack.graph).toBe(added);
 // removing a node: its stage goes, the others stay
 const removed=graph([],[e('source','a'),e('a','output')],[]);removed.nodes=removed.nodes.filter(n=>n.id!=='b');
 rack.patch(removed);await vi.advanceTimersByTimeAsync(40);expect(b.dispose).toHaveBeenCalledOnce();expect(c.dispose).toHaveBeenCalledOnce();expect(a.dispose).not.toHaveBeenCalled();expect(mocks.create).toHaveBeenCalledTimes(3);
 rack.dispose();expect(a.dispose).toHaveBeenCalledOnce();
});
it('keeps the surviving stages across edits and only builds what is new',async()=>{
 const rack=await createGraphRack(context(),graph(),{endpoints:hosts()}),a=byId('a')[0];
 rack.patch(graph([makeNode('c','chorus')]));await vi.advanceTimersByTimeAsync(40);rack.patch(graph([makeNode('c','chorus'),makeNode('d','eq')]));await vi.advanceTimersByTimeAsync(40);
 expect(mocks.stages.map(s=>s.node.id)).toEqual(['a','b','c','d']);expect(a.dispose).not.toHaveBeenCalled();
});
it('disposes a late stage without wiring it or reporting an error after the rack has closed',async()=>{
 const onError=vi.fn(),end=hosts(),rack=await createGraphRack(context(),graph(),{endpoints:end});let resolve;
 mocks.create.mockImplementationOnce(()=>new Promise(r=>resolve=r));rack.patch(graph([makeNode('c','chorus')]));await Promise.resolve();rack.dispose();
 const late=stage(makeNode('c','chorus'));resolve(late);await vi.runAllTimersAsync();expect(late.dispose).toHaveBeenCalledOnce();expect(late.input.connect).not.toHaveBeenCalled();expect(late.output.connect).not.toHaveBeenCalled();expect(onError).not.toHaveBeenCalled();
});
it('follows the newest graph when another edit arrives while stages are loading',async()=>{
 const end=hosts(),rack=await createGraphRack(context(),graph(),{endpoints:end});let resolve;
 mocks.create.mockImplementationOnce(()=>new Promise(r=>resolve=r));rack.patch(graph([makeNode('c','chorus')],[e('source','a'),e('a','c'),e('c','b'),e('b','output')]));await Promise.resolve();
 const newest=graph([],[e('source','a'),e('a','b'),e('b','output')]);rack.patch(newest);resolve(stage(makeNode('c','chorus')));await vi.runAllTimersAsync();
 expect(rack.graph).toBe(newest);expect(byId('c')[0].dispose).toHaveBeenCalledOnce(); // built for an older edit, never wired
 expect(byId('c')[0].output.connect).not.toHaveBeenCalled();expect(byId('a')[0].output.connect).not.toHaveBeenCalledWith(byId('c')[0].input);
});
it('refuses an invalid edit whole, with the reason, and keeps what is playing',async()=>{
 const onError=vi.fn(),g=graph(),rack=await createGraphRack(context(),g,{endpoints:hosts(),onError}),a=byId('a')[0];
 rack.patch(graph([],[e('source','a'),e('a','b'),e('b','a'),e('b','output')]));await vi.runAllTimersAsync();
 expect(onError.mock.lastCall[0].message).toMatch(/loop/);expect(rack.graph).toBe(g);expect(mocks.create).toHaveBeenCalledTimes(2);expect(a.output.disconnect).not.toHaveBeenCalled();
 rack.patch(graph([],[e('source','ghost')]));expect(onError.mock.lastCall[0].message).toMatch(/missing node/);
});
it('rejects an invalid graph or a missing endpoint at creation, and disposes the stages it already built when one fails',async()=>{
 await expect(createGraphRack(context(),graph([],[e('a','a')]),{endpoints:hosts()})).rejects.toThrow(/loop/);
 await expect(createGraphRack(context(),graph(),{endpoints:{source:hosts().source}})).rejects.toThrow(/endpoint for "output"/);
 mocks.create.mockImplementation(async(_c,node)=>{if(node.id==='b')throw new Error('kernel failed');return stage(node);});
 await expect(createGraphRack(context(),graph(),{endpoints:hosts()})).rejects.toThrow('kernel failed');expect(byId('a')[0].dispose).toHaveBeenCalledOnce();
});
it('does not patch a stage again when its node has not changed',async()=>{
 const g=graph(),rack=await createGraphRack(context(),g,{endpoints:hosts()}),[a,b]=['a','b'].map(id=>byId(id)[0]);
 rack.patch(structuredClone(g));expect(a.patch).toHaveBeenCalledTimes(1);expect(b.patch).toHaveBeenCalledTimes(1);
 const next=structuredClone(g);next.nodes.find(n=>n.id==='b').enabled=false;rack.patch(next);expect(a.patch).toHaveBeenCalledTimes(1);expect(b.patch).toHaveBeenCalledTimes(2);
});
