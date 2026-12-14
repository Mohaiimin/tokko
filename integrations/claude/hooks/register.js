// This module runs inside the Claude Code mods runtime, without Node imports.
const help = [
  'TOKKO  ·  local view of this session',
  '/tokko     refresh     /tokko close     dismiss',
  '/tokko tasks | context | tokens | scope | history | agents',
  '/tokko report [--redact]     preview a detailed report',
  '/tokko budget 200k | off     advisory until reload or session change',
  'For project history or files, use the shell CLI.'
].join('\n')

const views = ['', 'tasks', 'context', 'tokens', 'scope', 'history', 'agents', 'report']

let body = ''
let budget = ''
let owner = ''
let revision = 0
let timer

function show($, text) {
  timer?.cancel()
  body = text
  $.ui.invalidate('ui.render')
  if (text) timer = $.clock.after(45000, () => show($, ''))
  else timer = undefined
}

export function register(on) {
  on('session.start', async ($, e, next) => {
    owner = budget = ''
    revision++
    show($, '')
    await $.command.register({
      name: 'tokko',
      description: 'See task and token usage privately while Claude works',
      argumentHint: '[tasks | context | tokens | scope | help | close]',
      immediate: true
    })
    return next(e)
  })

  on('command.run', { command: 'tokko' }, async ($, e) => {
    const ticket = ++revision
    const display = text => {
      if (ticket === revision) show($, text)
    }
    try {
      const words = e.args.trim().split(/\s+/)
      let view = words[0]
      if (view === 'close') {
        display('')
        return {}
      }
      const setBudget = view === 'budget' && words.length === 2 && /^(off|[1-9]\d{0,11}[km]?)$/i.test(words[1])
      const redact = words.length === 2 && words[1] === '--redact'
      if (!setBudget && (!views.includes(view) || !(redact || words.length === 1))) {
        display(help)
        return {}
      }

      const { transcriptPath } = await $.session.info()
      if (ticket !== revision) return {}
      if (owner !== transcriptPath) {
        owner = transcriptPath
        budget = ''
      }
      if (setBudget) {
        budget = words[1].toLowerCase() === 'off' ? '' : words[1].toLowerCase()
        view = ''
      }
      const note = budget || setBudget
        ? 'Advisory session limit ' + (budget || 'off') + ' · until reload or session change\n'
        : ''
      let context
      try {
        // No "full" breakdown, which can request an API token count.
        context = (await $.session.usage()).context
      } catch { /* The log can still supply usage. */ }
      const window = context?.window
      const estimate = Number.isSafeInteger(context?.tokens)
        ? 'Latest input ' + context.tokens + ' / ' + (window || '?') + '\n' : ''
      if (!transcriptPath) {
        display(note + estimate + 'Waiting for a local transcript. No session selected.')
        return {}
      }
      display(note + estimate + 'Reading this session…')
      const args = ['node', $.plugin.root + '/../../bin/tokko.js', '--file', transcriptPath, '--no-color']
      if (view) args.push(view === 'report' ? 'detail' : view)
      if (redact) args.push('--redact')
      if (budget) args.push('--budget', budget)
      if (Number.isSafeInteger(window) && window > 0) args.push('--window', String(window))
      const result = await $.process.run(args, { timeoutMs: 5000 })
      if ((result.exitCode === 0 || result.exitCode === 2) && result.stdout.trim()) {
        const report = result.stdout.trimEnd()
        const clipped = result.isStdoutTruncated || report.length > 96000
        const warning = result.exitCode === 2 ? 'Over budget · advisory only\n' : ''
        display(note + warning + report.slice(0, 96000) + (clipped ? '\nTruncated · use the shell CLI.' : ''))
      } else {
        display(note + estimate + 'Waiting for a readable session. Verify Node and the Tokko package location.')
      }
    } catch {
      display('Tokko unavailable. Check Node, local mod permissions and the package location.')
    }
    // Never forward a command, return text, submit a prompt or touch the queue.
    return {}
  })

  on('ui.render', { component: 'AbovePrompt' }, ($, e, next) => {
    if (!body || e.props.hasSurvey || e.props.view?.agentId) return next(e)
    const { Box, Text } = $.ui.resolve(e)
    return Box({
      flexDirection: 'column',
      children: [
        Text({ bold: true, children: ['Tokko  ·  /tokko tasks  ·  /tokko close  ·  45s'] }),
        Text({ children: [body] })
      ]
    })
  })
}
