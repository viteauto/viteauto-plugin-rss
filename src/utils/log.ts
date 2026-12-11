import type { RssLogger } from '../types'

const PREFIX = '[viteauto-plugin-rss]'

export function createLogger(quiet: boolean): RssLogger {
  return {
    warn(message: string): void {
      if (!quiet) console.warn(`${PREFIX} ${message}`)
    },
    info(message: string): void {
      if (!quiet) console.log(`${PREFIX} ${message}`)
    },
  }
}
