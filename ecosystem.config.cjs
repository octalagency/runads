module.exports = {
  apps: [{
    name: 'runads-api',
    script: '/var/www/runads/backend/server.js',
    cwd: '/var/www/runads/backend',
    instances: 1,
    autorestart: true,
    watch: false,
    max_memory_restart: '400M',
    env: {
      NODE_ENV: 'production',
      PORT: 3001,
    },
    error_file: '/var/log/runads/error.log',
    out_file: '/var/log/runads/out.log',
    log_file: '/var/log/runads/combined.log',
    time: true,
  }]
};
