'use strict'

const fs = require('fs')
const path = require('path')
const crypto = require('crypto')

const DATA_DIR = path.join(__dirname, '..', 'data')
const ACCOUNTS_FILE = path.join(DATA_DIR, 'accounts.json')
const PENDING_JOINS_FILE = path.join(DATA_DIR, 'pending-joins.json')

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const CODE_LEN = 6
const CODE_TTL_MS = 20 * 60 * 1000
const ARM_TTL_MS = 20 * 60 * 1000

const SERVERS = {
  lifeboat: {
    id: 'lifeboat',
    name: 'Lifeboat Network',
    protocol: '1.26.30',
    host: '127.0.0.1',
    port: 19132,
    active: true
  }
}

function ensureDataDir () {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true })
}

function readJson (file, fallback) {
  ensureDataDir()
  try {
    if (!fs.existsSync(file)) return fallback
    return JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch (e) {
    return fallback
  }
}

function writeJson (file, data) {
  ensureDataDir()
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8')
  fs.renameSync(tmp, file)
}

function getDb () {
  return readJson(ACCOUNTS_FILE, { accounts: {} })
}

function saveDb (db) {
  writeJson(ACCOUNTS_FILE, db)
}

function genLinkCode () {
  const bytes = crypto.randomBytes(CODE_LEN)
  let out = ''
  for (let i = 0; i < CODE_LEN; i++) out += CODE_CHARS[bytes[i] % CODE_CHARS.length]
  return out
}

function hashPassword (password, salt) {
  return crypto.scryptSync(password, salt, 64).toString('hex')
}

function createPasswordRecord (password) {
  const salt = crypto.randomBytes(16).toString('hex')
  return `scrypt:${salt}:${hashPassword(password, salt)}`
}

function verifyPassword (password, stored) {
  if (!stored || !password) return false
  const parts = stored.split(':')
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false
  return hashPassword(password, parts[1]) === parts[2]
}

function normalizeUsername (u) {
  return String(u || '').trim().toLowerCase()
}

function findByUsername (db, username) {
  const key = normalizeUsername(username)
  for (const acc of Object.values(db.accounts)) {
    if (normalizeUsername(acc.username) === key) return acc
  }
  return null
}

function findByEmail (db, email) {
  const key = String(email || '').trim().toLowerCase()
  for (const acc of Object.values(db.accounts)) {
    if (acc.email && acc.email.toLowerCase() === key) return acc
  }
  return null
}

function normalizeAccount (acc) {
  if (!acc) return null
  let changed = false
  if (!acc.username) {
    acc.username = acc.displayName ||
      acc.microsoft?.displayName ||
      (acc.email ? String(acc.email).split('@')[0] : null) ||
      'User'
    changed = true
  }
  if (acc.whitelisted === undefined) {
    acc.whitelisted = !!acc.minecraft?.name
    changed = true
  }
  return { acc, changed }
}

function createWebAccount ({ username, email, password }) {
  const db = getDb()
  const uname = String(username || '').trim()
  const mail = String(email || '').trim().toLowerCase()

  if (uname.length < 3 || uname.length > 24) return { ok: false, error: 'invalid_username' }
  if (!/^[a-zA-Z0-9_]+$/.test(uname)) return { ok: false, error: 'invalid_username' }
  if (!mail.includes('@')) return { ok: false, error: 'invalid_email' }
  if (!password || password.length < 8) return { ok: false, error: 'weak_password' }
  if (findByUsername(db, uname)) return { ok: false, error: 'username_taken' }
  if (findByEmail(db, mail)) return { ok: false, error: 'email_taken' }

  const id = crypto.randomUUID()
  db.accounts[id] = {
    id,
    username: uname,
    email: mail,
    passwordHash: createPasswordRecord(password),
    serverMode: null,
    minecraft: null,
    microsoft: null,
    linkArmed: null,
    whitelisted: false,
    createdAt: Date.now(),
    lastLoginAt: Date.now()
  }
  saveDb(db)
  return { ok: true, account: publicAccount(db.accounts[id]) }
}

function authenticateWebUser (login, password) {
  const db = getDb()
  const key = String(login || '').trim()
  let acc = key.includes('@') ? findByEmail(db, key) : findByUsername(db, key)
  if (!acc || !verifyPassword(password, acc.passwordHash)) {
    return { ok: false, error: 'invalid_credentials' }
  }
  acc.lastLoginAt = Date.now()
  db.accounts[acc.id] = acc
  saveDb(db)
  return { ok: true, account: publicAccount(acc) }
}

function publicAccount (acc) {
  if (!acc) return null
  return {
    id: acc.id,
    username: acc.username,
    email: acc.email,
    serverMode: acc.serverMode,
    minecraft: acc.minecraft ? {
      name: acc.minecraft.name,
      linkedAt: acc.minecraft.linkedAt
    } : null,
    microsoft: acc.microsoft ? {
      xuid: acc.microsoft.xuid,
      displayName: acc.microsoft.displayName,
      linkedAt: acc.microsoft.linkedAt
    } : null,
    linkArmed: acc.linkArmed ? {
      code: acc.linkArmed.code,
      gamertag: acc.linkArmed.gamertag,
      expiresAt: acc.linkArmed.expiresAt
    } : null
  }
}

function getAccount (id) {
  const db = getDb()
  const acc = db.accounts[id] || null
  if (!acc) return null
  const { acc: normalized, changed } = normalizeAccount(acc)
  if (changed) {
    db.accounts[id] = normalized
    saveDb(db)
  }
  return normalized
}

function getPublicAccount (id) {
  return publicAccount(getAccount(id))
}

function setServerMode (accountId, mode) {
  if (!SERVERS[mode]?.active) return { ok: false, error: 'invalid_server' }
  const db = getDb()
  const acc = db.accounts[accountId]
  if (!acc) return { ok: false, error: 'not_found' }
  acc.serverMode = mode
  db.accounts[accountId] = acc
  saveDb(db)
  return { ok: true, account: publicAccount(acc), server: SERVERS[mode] }
}

function clearServerMode (accountId) {
  const db = getDb()
  const acc = db.accounts[accountId]
  if (!acc) return { ok: false, error: 'not_found' }
  if (acc.minecraft?.name) return { ok: false, error: 'minecraft_linked' }
  acc.serverMode = null
  acc.linkArmed = null
  db.accounts[accountId] = acc
  saveDb(db)
  return { ok: true, account: publicAccount(acc) }
}

function armMinecraftLink (accountId, gamertag) {
  const db = getDb()
  const acc = db.accounts[accountId]
  if (!acc) return { ok: false, error: 'not_found' }
  if (!acc.serverMode) return { ok: false, error: 'no_server' }
  if (acc.minecraft?.name) return { ok: false, error: 'already_linked' }

  const tag = String(gamertag || '').trim()
  if (tag.length < 2) return { ok: false, error: 'invalid_gamertag' }

  const code = genLinkCode()
  const expiresAt = Date.now() + ARM_TTL_MS
  acc.linkArmed = { code, gamertag: tag, expiresAt, armedAt: Date.now() }
  db.accounts[accountId] = acc
  saveDb(db)

  return {
    ok: true,
    code,
    gamertag: tag,
    expiresAt,
    command: `/?link ${code}`,
    server: SERVERS[acc.serverMode]
  }
}

function clearExpiredArms (acc) {
  if (acc.linkArmed && acc.linkArmed.expiresAt <= Date.now()) acc.linkArmed = null
  return acc
}

function findArmedLinkForGamertag (name) {
  const db = getDb()
  const key = String(name || '').trim().toLowerCase()
  if (!key) return null

  for (const acc of Object.values(db.accounts)) {
    clearExpiredArms(acc)
    if (!acc.linkArmed) continue
    if (acc.minecraft?.name) continue
    if (acc.linkArmed.gamertag.toLowerCase() === key) {
      return { account: acc, code: acc.linkArmed.code }
    }
  }
  return null
}

function getPendingDb () {
  return readJson(PENDING_JOINS_FILE, { entries: [] })
}

function savePendingDb (db) {
  writeJson(PENDING_JOINS_FILE, db)
}

function prunePendingDb (db) {
  const now = Date.now()
  db.entries = (db.entries || []).filter(e => e.expiresAt > now)
  return db
}

/** Proxy calls this when an unlinked player joins — code is shown in disconnect message. */
function createJoinLinkCode (minecraftProfile) {
  const uuid = minecraftProfile.uuid || minecraftProfile.xuid || null
  const name = String(minecraftProfile.name || '').trim()
  if (!name) return { ok: false, error: 'no_profile' }

  const db = getDb()
  for (const acc of Object.values(db.accounts)) {
    if (acc.minecraft?.name &&
        acc.minecraft.name.toLowerCase() === name.toLowerCase()) {
      return { ok: false, error: 'already_linked' }
    }
    if (uuid && acc.minecraft?.uuid &&
        acc.minecraft.uuid === String(uuid)) {
      return { ok: false, error: 'already_linked' }
    }
  }

  let pending = prunePendingDb(getPendingDb())
  const key = name.toLowerCase()
  pending.entries = pending.entries.filter(e => e.gamertag.toLowerCase() !== key)

  const code = genLinkCode()
  const entry = {
    code,
    gamertag: name,
    uuid: uuid ? String(uuid) : null,
    expiresAt: Date.now() + CODE_TTL_MS,
    createdAt: Date.now()
  }
  pending.entries.push(entry)
  try {
    savePendingDb(pending)
  } catch (e) {
    console.error('[AccountStore] save pending-joins failed:', e.message)
    return { ok: false, error: 'store_error' }
  }

  return { ok: true, code, gamertag: name, expiresAt: entry.expiresAt }
}

/** Dashboard redeems a code from an in-game disconnect message. */
function redeemJoinCode (accountId, code) {
  const normalized = String(code || '').trim().toUpperCase()
  if (!normalized) return { ok: false, error: 'missing_code' }

  const db = getDb()
  const acc = db.accounts[accountId]
  if (!acc) return { ok: false, error: 'not_found' }
  if (!acc.serverMode) return { ok: false, error: 'no_server' }
  if (acc.minecraft?.name) return { ok: false, error: 'already_linked' }

  let pending = prunePendingDb(getPendingDb())
  const idx = pending.entries.findIndex(e => e.code === normalized)
  if (idx < 0) {
    savePendingDb(pending)
    return { ok: false, error: 'invalid_code' }
  }

  const entry = pending.entries[idx]
  if (entry.expiresAt <= Date.now()) {
    pending.entries.splice(idx, 1)
    savePendingDb(pending)
    return { ok: false, error: 'expired_code' }
  }

  const name = entry.gamertag
  const uuid = entry.uuid

  for (const other of Object.values(db.accounts)) {
    if (other.id === acc.id) continue
    if (other.minecraft?.uuid && uuid && other.minecraft.uuid === String(uuid)) {
      return { ok: false, error: 'already_linked_other' }
    }
    if (other.minecraft?.name &&
        other.minecraft.name.toLowerCase() === name.toLowerCase()) {
      return { ok: false, error: 'already_linked_other' }
    }
  }

  acc.minecraft = {
    uuid: uuid ? String(uuid) : null,
    name: String(name),
    linkedAt: Date.now()
  }
  acc.whitelisted = true
  acc.linkArmed = null
  db.accounts[accountId] = acc
  saveDb(db)

  pending.entries.splice(idx, 1)
  savePendingDb(pending)

  return { ok: true, account: publicAccount(acc) }
}

function consumeLinkCode (code, minecraftProfile) {
  const normalized = String(code || '').trim().toUpperCase()
  if (!normalized) return { ok: false, error: 'missing_code' }

  const db = getDb()
  let matched = null

  for (const acc of Object.values(db.accounts)) {
    clearExpiredArms(acc)
    if (!acc.linkArmed) continue
    if (acc.linkArmed.code !== normalized) continue
    if (acc.linkArmed.expiresAt <= Date.now()) {
      acc.linkArmed = null
      continue
    }
    matched = acc
    break
  }

  if (!matched) return { ok: false, error: 'invalid_code' }

  const uuid = minecraftProfile.uuid || minecraftProfile.xuid || null
  const name = minecraftProfile.name || null
  if (!name) return { ok: false, error: 'no_profile' }

  if (matched.linkArmed.gamertag.toLowerCase() !== name.toLowerCase()) {
    return { ok: false, error: 'gamertag_mismatch' }
  }

  for (const other of Object.values(db.accounts)) {
    if (other.id === matched.id) continue
    if (other.minecraft?.uuid && uuid && other.minecraft.uuid === String(uuid)) {
      return { ok: false, error: 'already_linked_other' }
    }
    if (other.minecraft?.name &&
        other.minecraft.name.toLowerCase() === name.toLowerCase()) {
      return { ok: false, error: 'already_linked_other' }
    }
  }

  matched.minecraft = {
    uuid: uuid ? String(uuid) : null,
    name: String(name),
    linkedAt: Date.now()
  }
  matched.whitelisted = true
  matched.linkArmed = null
  db.accounts[matched.id] = matched
  saveDb(db)

  return { ok: true, account: publicAccount(matched) }
}

function isPlayerPlayAllowed (account) {
  if (!account) return false
  if (!account.minecraft?.name) return false
  if (account.whitelisted === false) return false
  return true
}

function findAccountByMinecraft (uuid, name) {
  const db = getDb()
  for (const acc of Object.values(db.accounts)) {
    normalizeAccount(acc)
    if (!acc.minecraft) continue
    if (uuid && acc.minecraft.uuid && acc.minecraft.uuid === String(uuid)) return acc
    if (name && acc.minecraft.name &&
        acc.minecraft.name.toLowerCase() === String(name).toLowerCase()) {
      return acc
    }
  }
  return null
}

function linkMicrosoftToAccount (accountId, msProfile) {
  const db = getDb()
  const acc = db.accounts[accountId]
  if (!acc) return { ok: false, error: 'not_found' }
  if (!msProfile?.xuid || !msProfile?.displayName) return { ok: false, error: 'invalid_microsoft_profile' }
  const duplicate = Object.values(db.accounts).find(other => other.id !== accountId && other.microsoft?.xuid === String(msProfile.xuid))
  if (duplicate) return { ok: false, error: 'microsoft_account_already_added' }
  // Microsoft Bedrock profile is the verified player identity; no in-game link code is needed.
  acc.minecraft = { uuid: String(msProfile.xuid), name: String(msProfile.displayName), linkedAt: Date.now() }
  acc.whitelisted = true

  acc.microsoft = {
    xuid: msProfile.xuid ? String(msProfile.xuid) : null,
    displayName: msProfile.displayName || 'Player',
    mcUuid: msProfile.mcUuid || null,
    linkedAt: Date.now()
  }
  db.accounts[accountId] = acc
  saveDb(db)
  return { ok: true, account: publicAccount(acc) }
}

function removeMicrosoftAccount (accountId) {
  const db = getDb()
  const acc = db.accounts[accountId]
  if (!acc) return { ok: false, error: 'not_found' }
  acc.microsoft = null
  acc.minecraft = null
  acc.whitelisted = false
  db.accounts[accountId] = acc
  saveDb(db)
  return { ok: true }
}

function getDashboardState (accountId) {
  const acc = getAccount(accountId)
  if (!acc) return null
  clearExpiredArms(acc)
  const pub = publicAccount(acc)
  const server = acc.serverMode ? SERVERS[acc.serverMode] : null
  let step = 'select_server'
  if (!acc.microsoft?.displayName) step = 'link_microsoft'
  else if (acc.minecraft?.name && acc.microsoft?.displayName) step = 'complete'
  return { ...pub, server, step }
}

module.exports = {
  DATA_DIR,
  SERVERS,
  CODE_TTL_MS,
  ARM_TTL_MS,
  createWebAccount,
  authenticateWebUser,
  getAccount,
  getPublicAccount,
  setServerMode,
  clearServerMode,
  armMinecraftLink,
  createJoinLinkCode,
  redeemJoinCode,
  findArmedLinkForGamertag,
  consumeLinkCode,
  findAccountByMinecraft,
  isPlayerPlayAllowed,
  linkMicrosoftToAccount,
  removeMicrosoftAccount,
  getDashboardState,
  publicAccount
}
