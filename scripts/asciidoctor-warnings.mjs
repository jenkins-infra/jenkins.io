export function hideWarnings({ LoggerManager, LoggerSeverity }) {
  const logger = LoggerManager.getLogger()
  const add = logger.$add
  const ownAdd = Object.hasOwn(logger, '$add')

  // The parser calls Ruby Logger#add through Opal, sometimes with a lazy message block.
  logger.$add = function filteredAdd(severity, ...args) {
    const block = filteredAdd.$$p
    filteredAdd.$$p = null
    if (severity === LoggerSeverity.WARN) {
      if (severity >= this.failureLevel) this.delegate.setFailOnExit()
      return true
    }
    add.$$p = block
    return add.call(this, severity, ...args)
  }

  return () => {
    if (ownAdd) logger.$add = add
    else delete logger.$add
  }
}

// Antora initializes a new Asciidoctor logger before registering scoped extensions.
export function register(registry) {
  hideWarnings(global.Opal.Asciidoctor)
}
