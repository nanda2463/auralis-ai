import test from 'node:test';
import assert from 'node:assert/strict';
import { tutor, ChatBudget } from '../../tutor.mjs';
const request = (text, query = '', auth = true, quick = false) => {
  const body = JSON.stringify({ messages: [{role:'user',content:text}], query, quick });
  return new Request('https://example.org/api/tutor', { method:'POST', body, headers: {
    origin:'https://example.org', 'content-type':'application/json', 'content-length':String(Buffer.byteLength(body)),
    ...(auth && { authorization:'Bearer unit-test' }),
  }});
};
test('no inference before identity and quota checks', async t => {
  assert.equal((await tutor(request('question','',false), {})).status,401);
  t.mock.method(globalThis,'fetch',async()=>Response.json({data:{user:{id:1}}}));
  const env = { CHAT_BUDGET:{idFromName:()=>1,get:()=>({fetch:async()=>new Response(null,{status:429})})} };
  assert.equal((await tutor(request('question'),env)).status,429);
});
test('a transient session failure retries once, then rejects an invalid session', async t => {
  const network = t.mock.method(globalThis, 'fetch', async () => new Response(null, {status:401}));
  network.mock.mockImplementationOnce(async () => { throw new Error('connection lost'); });
  assert.equal((await tutor(request('question'), {})).status,401);
  assert.equal(network.mock.callCount(),2);
});
test('quota counts each user and all users together', async () => {
  let value;
  const budget = new ChatBudget({ blockConcurrencyWhile:f=>f(), storage:{get:async()=>value,put:async(k,v)=>{value=v;}} });
  const call = id => budget.fetch(new Request('https://internal',{method:'POST',body:JSON.stringify({id,units:900})}));
  for(let i=0;i<10;i++) assert.equal((await call(1)).status,200);
  assert.equal((await call(1)).status,429);
  assert.equal((await call(7)).status,429);
});
test('source review and citation filtering use only the selected public query', async t => {
  const calls = [];
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    if (url.includes('onrender.com')) return Response.json({data:{user:{id:2}}});
    assert.equal(options.headers.authorization,undefined);
    assert.ok(!url.includes('private'));
    return Response.json({query:{pages:{
      1:{title:'Ice',pageid:1,extract:'Ice is less dense than water.'},
      2:{title:'Ice (disambiguation)',pageid:2,extract:'Songs and movies'},
      3:{title:'Ice hockey',pageid:3,extract:'A sport'},
    }}});
  });
  const env = { CHAT_BUDGET:{idFromName:()=>1,get:()=>({fetch:async()=>new Response()})},
    AI:{run:async(m,args)=>{calls.push(args);return {response:'Ice floats [1] [8]'};}} };
  const data = await (await tutor(request('private question','ice'),env)).json();
  assert.equal(data.checked,true);
  assert.equal(calls.length,2);
  assert.equal(data.sources.length,1);
  assert.equal(data.sources[0].title,'Ice');
  assert.equal(data.reply.trim(),'Ice floats [1]');
  assert.equal((await (await tutor(request('private question'),env)).json()).checked,false);
  assert.equal(calls.at(-1).max_tokens, 520);
  const quick = await tutor(request('quick question', '', true, true), env);
  assert.equal(quick.status, 200);
  assert.equal(calls.length, 4);
  assert.equal(calls.at(-1).max_tokens, 220);
});
