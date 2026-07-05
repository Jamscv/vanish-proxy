module.exports = {
  apps: [
    {
      name: 'paradox-proxy',
      script: 'proxy.js',
      cwd: '/root/paradox-network',
      instances: 1,
      autorestart: true,
      max_memory_restart: '512M'
    },
    {
      name: 'paradox-web',
      script: 'web/server.js',
      cwd: '/root/paradox-network',
      instances: 1,
      autorestart: true,
      max_memory_restart: '256M'
    }
  ]
}