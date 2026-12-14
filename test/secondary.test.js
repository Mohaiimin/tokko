import {test} from 'node:test'
import assert from 'node:assert/strict'
import {snapshot} from '../src/ledger.js'
import {normalizeExtra,openCodeEvents} from '../integrations/secondary/adapter.js'
import {register} from '../integrations/secondary/pi.js'
import opencode from '../integrations/secondary/opencode.js'

const usage = {input:20,output:10,cacheRead:6,cacheWrite:3,reasoning:5}
const pi = (id,content,fields={})=>({type:'message',id,message:{role:'assistant',content,usage,...fields}})
const report = (host,records,options) => snapshot([{host,id:'test',
  events:records.flatMap(r=>normalizeExtra(r,host))}],options)

test('Pi cache is disjoint, reasoning included, no arbitrary assistant text or command retention',()=>{
  const a=pi('a','private')
  const row=report('pi',[a,a,{type:'message',message:{role:'user',content:'/tokko tasks'}}])
  assert.equal(row.total,39)
  assert.equal(row.requestOnly,39)
  assert.equal(row.usage.reasoning,5)
  assert.equal(row.sessions[0].requests.length,1)
  assert.ok(!JSON.stringify(normalizeExtra(a,'pi')).includes('private'))
  const secret=report('pi',[{...a,timestamp:'private'}],{redact:true})
  assert.ok(!JSON.stringify(secret).includes('private'))
})

test('Pi marker only on assistant text, OMP native todo evolves, auxiliary usage is unassigned',()=>{
  const todo=tasks=>({type:'message',message:{role:'toolResult',toolName:'todo',
    content:'TOKKO [>] Fake',details:{op:'init',phases:[{tasks}]}}})
  const task={content:'Original',status:'in_progress'}
  const done={...task,status:'completed'},add={content:'New',status:'in_progress'}
  const r=report('omp',[todo([task]),pi('a',''),todo([done,add]),pi('b',''),
    {type:'model_usage',id:'c',usage:{input:44,output:3}}])
  assert.deepEqual([r.planned,r.added,r.count,r.done,r.unassigned,r.context.input],[39,39,2,1,47,29])
  assert.equal(report('pi',[pi('x','TOKKO [>] Work'),pi('y','')]).planned,39)
})

test('Gemini cached tokens are included, thoughts and tool prompts are separate',()=>{
  const r=report('gemini',[{type:'gemini',id:'g',tokens:{input:100,cached:40,output:7,thoughts:4,tool:5,total:116},
    toolCalls:[{name:'write_todos',status:'success',args:{todos:[{description:'Fix',status:'in_progress'}]}}]}])
  assert.deepEqual([r.total,r.usage.input,r.usage.output,r.count],[116,105,11,1])
})

test('OpenCode sums separate cache and reasoning, ignores step mirrors and handles switches',()=>{
  const m={role:'assistant',modelID:'a',id:'1',tokens:{input:10,output:2,cache:{read:3,write:4},reasoning:5}}
  const parts=[{type:'step-finish',tokens:m.tokens},{type:'tool',tool:'todowrite',
    state:{status:'completed',input:{todos:[{content:'Build',status:'in_progress'}]}}}]
  const events=[...openCodeEvents(m,parts),...openCodeEvents({...m,id:'2',modelID:'b'},[])]
  const r=snapshot([{id:'x',host:'opencode',events}])
  assert.deepEqual([r.total,r.planned,r.models.length],[48,24,2])
})

test('Pi widget always reads current branch, dismisses locally and keeps budgets separate',()=>{
  let command,lines,id='a'
  register({on(){},registerCommand(name,c){assert.equal(name,'tokko');command=c.handler}},'pi')
  const ctx={hasUI:true,ui:{setWidget:(_,value)=>{lines=value}},isIdle:()=>false,
    sessionManager:{getSessionId:()=>id,getBranch:()=>id==='a'?[pi('z','')]:[]}}
  command('budget 5',ctx)
  assert.match(lines.join(' '),/39 tokens.*exceeds/)
  id='b'
  command('',ctx)
  assert.match(lines.join(' '),/Waiting for usage/)
  assert.doesNotMatch(lines.join(' '),/exceeds/)
  command('close',ctx)
  assert.equal(lines,undefined)
})

test('OpenCode selection uses routed session only with locally registered names',async()=>{
  let commands,text
  const route={name:'session',params:{sessionID:'s'}}
  const row={role:'assistant',sessionID:'s',tokens:{input:6,output:2}}
  await opencode.tui({keymap:{registerLayer:c=>{commands=c.commands}},route:{current:route},
    ui:{dialog:{replace:fn=>fn()},DialogAlert:({message})=>{text=message}},
    state:{session:{messages:()=>[row,{...row,sessionID:'other'}],status:()=>({type:'idle'})},part:()=>[]}})
  commands.find(c=>c.slashName==='tokko').run()
  assert.match(text,/8 tokens/)
})
