import {snapshot} from '../../src/ledger.js'
import {render} from '../../src/render.js'
import {commands,amount} from '../../src/common.js'
import {normalizeExtra} from './adapter.js'

const key = 'tokko'
export function register(pi, host) {
  const budgets = new Map()
  let timer, view
  function close(ctx) {
    clearTimeout(timer)
    ctx.ui.setWidget(key, undefined)
  }
  pi.on('session_start', (_e, ctx) => { view = null; close(ctx) })
  pi.on('session_shutdown', () => clearTimeout(timer))
  pi.registerCommand(key, {
    description:'View the current branch. Try /tokko tasks or /tokko close.',
    handler(args,ctx) {
      if (!ctx.hasUI) return
      close(ctx)
      const [action='report',value] = args.trim().split(/\s+/).filter(Boolean)
      if (action==='close') return
      const session = ctx.sessionManager, id = session.getSessionId()
      const show = lines => {
        ctx.ui.setWidget(key,lines)
        timer=setTimeout(()=>close(ctx),30000)
        timer.unref?.()
      }
      try {
        if (action==='budget') {
          if(value==='off') budgets.delete(id)
          else budgets.set(id,amount(value))
        }
        if (action==='help' || !commands.includes(action) && !['next','prev','budget'].includes(action))
          return show(['TOKKO  /tokko refreshes the active branch',
            '/tokko tasks | scope | tokens | context | agents | history',
            '/tokko budget 200k | off   session only, advisory',
            '/tokko next | prev | close   auto-hides after 30s'])
        const paging = ['next','prev'].includes(action) && view?.id===id
        const command = paging?view.command:action
        const events = session.getBranch().flatMap(e=>normalizeExtra(e,host))
        const last = events.findLast(e=>e.type==='usage'&&!e.overhead)
        const options = {command,budget:budgets.get(id),width:Math.min(76,(process.stdout.columns||80)-4),
          window:last?.model===ctx.model?.id?ctx.model?.contextWindow:undefined}
        const result=snapshot([{host,id,events,busy:!ctx.isIdle(),mtime:Date.parse(last?.time)||undefined}],options)
        const lines=render(result,options).split('\n')
        const rows=Math.max(4,Math.min(16, (process.stdout.rows||30)-12))
        const max = Math.ceil(lines.length/rows)-1
        const page = paging?Math.max(0,Math.min(max,view.page+(action==='next'?1:-1))):0
        view={id,command,page}
        show([...lines.slice(page*rows,(page+1)*rows),max?
          (page+1)+'/'+(max+1)+'   /tokko next | prev | close':'/tokko tasks | close   ·   hides after 30s'])
      } catch {
        show(['TOKKO   Unavailable. Check the extension version and arguments.','/tokko help | close'])
      }
    }
  })
}
export default pi => register(pi,'pi')
