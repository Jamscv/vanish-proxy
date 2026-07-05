'use strict'

const fs = require('fs')
const path = require('path')
const crypto = require('crypto')

const DATA_DIR = path.join(__dirname, '..', 'data')
const ACCOUNTS_FILE = path.join(DATA_DIR, 'accounts.json')
const LINK_CODES_FILE = path.join(DATA_DIR, 'link-codes.json')

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const CODE_LEN = 6
const CODE_TTL_MS = 15 * 60 * 1000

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

function getAccountsDb () {
  return readJson(ACCOUNTS_FILE, { accounts: {} })
}

function saveAccountsDb (db) {
  writeJson(ACCOUNTS_FILE, db)
}

function getLinkCodesDb () {
  return readJson(LINK_CODES_FILE, { codes: {} })
}

function saveLinkCodesDb (db) {
  writeJson(LINK_CODES_FILE, db)
}

function genLinkCode () {
  const bytes = crypto.randomBytes(CODE_LEN)
  let out = ''
  for (let i = 0; i < CODE_LEN; i++) {
    out += CODE_CHARS[bytes[i] % CODE_CHARS.length]
  }
  return out
}

function pruneExpiredCodes (db) {
  const now = Date.now()
  for (const [code, entry] of Object.entries(db.codes)) {
    if (!entry || entry.expiresAt <= now) delete db.codes[code]
  }
}

function upsertWebAccount (profile) {
  const db = getAccountsDb()
  const id = profile.id
  if (!id) return null

  const existing = db.accounts[id] || {}
  db.accounts[id] = {
    id,
    displayName: profile.displayName || existing.displayName || 'Player',
    email: profile.email || existing.email || null,
    xuid: profile.xuid || existing.xuid || null,
    mcUuid: profile.mcUuid || existing.mcUuid || null,
    minecraft: existing.minecraft || null,
    createdAt: existing.createdAt || Date.now(),
    lastLoginAt: Date.now()
  }
  saveAccountsDb(db)
  return db.accounts[id]
}

function getAccount (id) {
  const db = getAccountsDb()
  return db.accounts[id] || null
}

function createLinkCode (accountId) {
  const db = getLinkCodesDb()
  pruneExpiredCodes(db)

  for (const entry of Object.values(db.codes)) {
    if (entry.accountId === accountId && entry.expiresAt > Date.now()) {
      return { code: entry.code, expiresAt: entry.expiresAt }
    }
  }

  let code = genLinkCode()
  while (db.codes[code]) code = genLinkCode()

  const expiresAt = Date.now() + CODE_TTL_MS
  db.codes[code] = { code, accountId, createdAt: Date.now(), expiresAt }
  saveLinkCodesDb(db)
  return { code, expiresAt }
}

function consumeLinkCode (code, minecraftProfile) {
  const normalized = String(code || '').trim().toUpperCase()
  if (!normalized) return { ok: false, error: 'missing_code' }

  const codesDb = getLinkCodesDb()
  pruneExpiredCodes(codesDb)
  const entry = codesDb.codes[normalized]
  if (!entry) return { ok: false, error: 'invalid_code' }
  if (entry.expiresAt <= Date.now()) {
    delete codesDb.codes[normalized]
    saveLinkCodesDb(codesDb)
    return { ok: false, error: 'expired_code' }
  }

  const accountsDb = getAccountsDb()
  const account = accountsDb.accounts[entry.accountId]
  if (!account) {
    delete codesDb.codes[normalized]
    saveLinkCodesDb(codesDb)
    return { ok: false, error: 'account_missing' }
  }

  const uuid = minecraftProfile.uuid || minecraftProfile.xuid || null
  const name = minecraftProfile.name || null
  if (!uuid && !name) return { ok: false, error: 'no_profile' }

  for (const other of Object.values(accountsDb.accounts)) {
    if (other.id === account.id) continue
    if (other.minecraft?.uuid && uuid && other.minecraft.uuid === uuid) {
      return { ok: false, error: 'already_linked_other' }
    }
  }

  account.minecraft = {
    uuid: uuid ? String(uuid) : null,
    name: name ? String(name) : null,
    linkedAt: Date.now()
  }
  accountsDb.accounts[account.id] = account
  delete codesDb.codes[normalized]
  saveAccountsDb(accountsDb)
  saveLinkCodesDb(codesDb)

  return { ok: true, account }
}

function findAccountByMinecraft (uuid, name) {
  const db = getAccountsDb()
  for (const account of Object.values(db.accounts)) {
    if (!account.minecraft) continue
    if (uuid && account.minecraft.uuid && account.minecraft.uuid === String(uuid)) return account
    if (name && account.minecraft.name &&
        account.minecraft.name.toLowerCase() === String(name).toLowerCase()) {
      return account
    }
  }
  return null
}

module.exports = {
  DATA_DIR,
  upsertWebAccount,
  getAccount,
  createLinkCode,
  consumeLinkCode,
  findAccountByMinecraft,
  CODE_TTL_MS
}