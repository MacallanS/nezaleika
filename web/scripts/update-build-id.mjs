#!/usr/bin/env node
/**
 * Stamp public/app-build-id.txt before nuxt generate (fintech-style deploy fingerprint).
 */
import { writeFileSync, mkdirSync } from 'fs'
import { dirname, join } from 'path'
import { fileURLToPath } from 'url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const out = join(root, 'public', 'app-build-id.txt')
const id = String(Date.now())
mkdirSync(dirname(out), { recursive: true })
writeFileSync(out, `${id}\n`, 'utf8')
console.log(`[update-build-id] ${id}`)
