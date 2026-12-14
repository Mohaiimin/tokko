import {openCodeEvents} from './adapter.js'
import {snapshot} from '../../src/ledger.js'
import {render} from '../../src/render.js'

// OpenCode's palette routes named selections. It does not parse arguments.
export default {
  id:'tokko',
  async tui(api) {
    const {ui, state} = api
    const commands = ['report','tasks','tokens','context','scope'].map(command => {
      const slashName = command==='report'?'tokko':'tokko-'+command
      return {
        name:'tokko.'+command, namespace:'palette', category:'Tokko', slashName,
        title:'Tokko · '+command,
        run() {
          const route=api.route.current
          const id=route.name==='session'?route.params?.sessionID:null
          if (!id) return ui.toast({message:'Open a session to use Tokko.',variant:'info'})
          const messages=state.session.messages(id).filter(m=>m.sessionID===id)
          const events=messages.flatMap(m=>openCodeEvents(m,state.part(m.id)))
          const last=events.findLast(e=>e.type==='usage')
          const source=last && messages.find(m=>m.id===last.id)
          if (source) last.window=state.provider?.find(p=>p.id===source.providerID)?.models?.[source.modelID]?.limit?.context
          const result=snapshot([{host:'opencode',id,events,busy:state.session.status(id)?.type==='busy'}])
          const message=render(result,{command,width:54})
          ui.dialog.replace(()=>ui.DialogAlert({title:'Tokko · loaded messages · Esc closes',message}))
        }
      }
    })
    api.keymap.registerLayer({commands})
  }
}
