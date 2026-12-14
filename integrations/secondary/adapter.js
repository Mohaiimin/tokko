import {clean} from '../../src/common.js'

const arr = x => Array.isArray(x) ? x : []
const number = n => Number.isSafeInteger(n) && n >= 0 ? n : null
const warning = message => ({type:'warning',message})
function plain(parts) {
  if (typeof parts === 'string') return parts
  return arr(parts).map(b => typeof b==='string'?b:b?.text).join('\n')
}
function prompt(parts, {titles}) {
  const text = plain(parts)
  if (/^\s*\/tokko(?:\s|$)/i.test(text)) return []
  return [{type:'prompt',title:titles?clean(text,64):undefined}]
}
function tasks(rows, source) {
  if (!Array.isArray(rows) || rows.some(t => !clean(t?.content ?? t?.description)))
    return warning('Unreadable task update ignored.')
  return {type:'plan',source,tasks:rows.map(t=>({
    title:clean(t.content ?? t.description), id:t.id,
    status:['abandoned','cancelled'].includes(t.status)?'removed':t.status
  }))}
}

function measured(id, model, u, format, time) {
  if (number(u?.input)===null || number(u.output)===null) return warning('Missing request token counts.')
  const read = number(format==='gemini'?u.cached:format==='opencode'?u.cache?.read:u.cacheRead)
  const write = number(format==='opencode'?u.cache?.write:u.cacheWrite)
  const reasoning = number(format==='gemini'?u.thoughts:u.reasoning)
  // Pi includes reasoning in output. OpenCode and Gemini report it separately.
  const input = u.input + (format==='gemini'?number(u.tool):read+write)
  const output = u.output + (format==='pi'?0:reasoning)
  const stamp = Number.isFinite(Date.parse(time))?new Date(time).toISOString():undefined
  return {type:'usage',id:clean(id),time:stamp,model:clean(model),usage:{input,output,read,write,reasoning}}
}

function pi(record, options) {
  const {type,id,message:m,timestamp} = record
  const events = []
  if (type==='session') return [warning('Pi file totals span all recorded branches. Use the extension for the active branch.')]
  if (type==='compaction') events.push({type:'compact'})
  if (['compaction','branch_summary','usage','model_usage'].includes(type) && record.usage)
    events.push({...measured(id, record.model, record.usage, 'pi', timestamp), overhead:true})
  if (type==='message' && m?.role==='user') return prompt(m.content,options)
  if (type==='message' && m?.role==='assistant') {
    events.push(measured(id,m.model,m.usage,'pi',timestamp))
    const blocks = arr(m.content)
    if (typeof m.content==='string'||blocks.every(b=>b?.type==='text')) {
      const text = plain(m.content)
      if (text.startsWith('TOKKO ') && text.length <= 32768) events.push({type:'appMessage',text})
    }
    for (const block of blocks) if (block?.type==='toolCall') events.push({type:'tool'})
  }
  // Only structured native task metadata, never tool output text.
  const phases = type==='custom' && record.customType==='user_todo_edit' ? record.data?.phases :
    type==='message' && m?.role==='toolResult' && !m.isError && m.toolName==='todo' && m.details?.op!=='view'
      ? m.details?.phases : undefined
  if (Array.isArray(phases)) events.push(tasks(phases.flatMap(p=>arr(p?.tasks)), 'OMP todo'))
  return events
}

function gemini(r, options) {
  if (r.$patch || r.$rewindTo) return [warning('Gemini edits and rewinds omitted. Counts cover observed messages.')]
  if (r.type==='user') return prompt(r.content,options)
  if (r.type!=='gemini') return []
  const events = []
  if (r.tokens) {
    const e = measured(r.id,r.model,r.tokens,'gemini',r.timestamp)
    events.push(e)
    if (e.usage && r.tokens.total && r.tokens.total!==e.usage.input+e.usage.output)
      events.push(warning('Gemini total differs from the component sum. Check usage coverage.'))
  }
  for (const call of arr(r.toolCalls)) if (call?.name==='write_todos' && call.status==='success')
    events.push(tasks(call.args?.todos,'Gemini write_todos'))
  return events
}

export function normalizeExtra(record, host, options={}) {
  if (host==='pi'||host==='omp') return pi(record,options)
  if (host==='gemini') return gemini(record,options)
  return []
}

export function openCodeEvents(message, parts) {
  if (message.role==='user') return prompt(arr(parts).filter(p=>p?.type==='text'),{})
  if (message.role!=='assistant') return []
  const events = []
  const t = message.time?.completed
  if (message.tokens && (t || message.tokens.input || message.tokens.output || message.tokens.cache?.read))
    events.push(measured(message.id,message.modelID,message.tokens,'opencode',t?new Date(t).toISOString():undefined))
  for (const p of arr(parts)) if (p?.type==='tool' && p.tool==='todowrite' && p.state?.status==='completed')
    events.push(tasks(p.state.input?.todos,'OpenCode todowrite'))
  return events
}
