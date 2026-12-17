import { fileURLToPath } from 'node:url'
import { apply } from '../lib/index.js'

export const example = name => fileURLToPath(new URL(`../examples/${name}`, import.meta.url))

export function createHarness(config) {
  const tools = new Map()
  const skills = []
  const context = {
    logger: { info() {}, warn() {} },
    effect(callback) { return callback() },
    tools: {
      register(definition) {
        if (tools.has(definition.name)) throw new Error(`duplicate tool: ${definition.name}`)
        tools.set(definition.name, definition)
        return () => tools.delete(definition.name)
      },
    },
    skills: {
      register(definition) {
        skills.push(definition)
        return () => {}
      },
    },
  }
  apply(context, config)
  return { tools, skills }
}

export async function invoke(harness, name, args) {
  const tool = harness.tools.get(name)
  if (!tool) throw new Error(`tool not registered: ${name}`)
  return tool.execute(args)
}

export function expectSuccess(result) {
  if (result.kind !== 'success') throw new Error(result.text)
  return result
}
