'use strict'

const http = require('node:http')
const app = require('./server')

const host = '127.0.0.1'
const port = 8080
const { randomBytes } = require('node:crypto')
const adminKey = process.env.VANISH_PROXY_ADMIN_KEY || randomBytes(24).toString('hex')
app.set('localProxyControl', { origin: `http://${host}:${port}`, adminKey })
if (!process.env.VANISH_PROXY_ADMIN_KEY) console.log(`Local proxy control key: ${adminKey}`)
const upstream = app.listen(0, host, () => {
  const upstreamPort = upstream.address().port
  const proxy = http.createServer((req, res) => {
    const headers = { ...req.headers }
    for (const header of (headers.connection || '').split(',')) {
      delete headers[header.trim().toLowerCase()]
    }
    delete headers.connection
    delete headers['transfer-encoding']
    headers['x-forwarded-for'] = req.socket.remoteAddress
    headers['x-forwarded-host'] = `${host}:${port}`
    headers['x-forwarded-proto'] = 'http'

    const forwarded = http.request({
      host,
      port: upstreamPort,
      method: req.method,
      path: req.url,
      headers
    }, response => {
      res.writeHead(response.statusCode, response.headers)
      response.on('error', err => res.destroy(err))
      response.pipe(res)
    })
    forwarded.on('error', err => {
      if (res.headersSent) return res.destroy(err)
      res.writeHead(502, { 'Content-Type': 'text/plain' })
      res.end('Vanish Proxy web server is unavailable.')
    })
    res.on('close', () => forwarded.destroy())
    req.pipe(forwarded)
  })
  proxy.on('error', err => {
    console.error(err.message)
    upstream.close()
    process.exitCode = 1
  })
  proxy.listen(port, host, () => console.log(`Vanish Proxy: http://${host}:${port}`))
})
